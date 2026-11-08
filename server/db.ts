import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertNasrouteState, InsertUser, nasrouteSessions, nasrouteState, nasrouteUsers, users } from "../drizzle/schema";
import { ENV } from './_core/env';
import { promisify } from "node:util";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const scrypt = promisify(scryptCallback);

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getNasrouteState() {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(nasrouteState).where(eq(nasrouteState.id, 1)).limit(1);
  return result[0];
}

export async function saveNasrouteState(state: Omit<InsertNasrouteState, "id" | "updatedAt" | "masterItems"> & { masterItems?: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const updateSet: { products: string; deliveries: string; masterItems?: string; updatedAt: Date } = { products: state.products, deliveries: state.deliveries, updatedAt: new Date() };
  if (state.masterItems !== undefined) updateSet.masterItems = state.masterItems;
  await db.insert(nasrouteState).values({ id: 1, masterItems: state.masterItems ?? "[]", ...state }).onDuplicateKeyUpdate({ set: updateSet });
}

function normalizeUsername(username: string) {
  return username.trim().toLowerCase();
}

export async function countNasrouteUsers() {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ id: nasrouteUsers.id }).from(nasrouteUsers);
  return result.length;
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyNasroutePassword(password: string, stored: string) {
  const [, salt, encoded] = stored.split("$");
  if (!salt || !encoded) return false;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(encoded, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

export async function createNasrouteUser(input: { username: string; password: string; role: "admin" | "driver" }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const username = normalizeUsername(input.username);
  if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw new Error("Username must be 3-64 characters using letters, numbers, dot, dash, or underscore.");
  if (input.password.length < 8) throw new Error("Password must be at least 8 characters.");
  const [existing] = await db.select({ id: nasrouteUsers.id }).from(nasrouteUsers).where(eq(nasrouteUsers.username, username)).limit(1);
  if (existing) throw new Error("That username is already in use.");
  const passwordHash = await hashPassword(input.password);
  await db.insert(nasrouteUsers).values({ username, passwordHash, role: input.role });
  const [created] = await db.select().from(nasrouteUsers).where(eq(nasrouteUsers.username, username)).limit(1);
  if (!created) throw new Error("Account could not be created.");
  return created;
}

export async function updateNasroutePassword(username: string, password: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  const user = await getNasrouteUserByUsername(username);
  if (!user) throw new Error("Nasroute account not found.");
  await db.update(nasrouteUsers).set({ passwordHash: await hashPassword(password), updatedAt: new Date() }).where(eq(nasrouteUsers.id, user.id));
}

export async function getNasrouteUserByUsername(username: string) {
  const db = await getDb();
  if (!db) return undefined;
  const [user] = await db.select().from(nasrouteUsers).where(eq(nasrouteUsers.username, normalizeUsername(username))).limit(1);
  return user;
}

export async function createNasrouteSession(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const id = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
  await db.insert(nasrouteSessions).values({ id, userId, expiresAt });
  return { id, expiresAt };
}

export async function getNasrouteUserBySession(sessionId: string | undefined) {
  const db = await getDb();
  if (!db || !sessionId) return undefined;
  const [session] = await db.select().from(nasrouteSessions).where(eq(nasrouteSessions.id, sessionId)).limit(1);
  if (!session) return undefined;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.delete(nasrouteSessions).where(eq(nasrouteSessions.id, sessionId));
    return undefined;
  }
  const [user] = await db.select().from(nasrouteUsers).where(eq(nasrouteUsers.id, session.userId)).limit(1);
  return user;
}

export async function deleteNasrouteSession(sessionId: string | undefined) {
  const db = await getDb();
  if (!db || !sessionId) return;
  await db.delete(nasrouteSessions).where(eq(nasrouteSessions.id, sessionId));
}

// TODO: add feature queries here as your schema grows.
