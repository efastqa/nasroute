import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { getNasrouteUserBySession } from "../db";
import { parse } from "cookie";

export const NASROUTE_SESSION_COOKIE = "nasroute_session";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  const cookies = parse(opts.req.headers.cookie ?? "");
  const appUser = await getNasrouteUserBySession(cookies[NASROUTE_SESSION_COOKIE]);
  const user: User | null = appUser ? {
    id: appUser.id,
    openId: `nasroute:${appUser.username}`,
    name: appUser.username,
    email: null,
    loginMethod: "nasroute-password",
    role: appUser.role,
    createdAt: appUser.createdAt,
    updatedAt: appUser.updatedAt,
    lastSignedIn: appUser.updatedAt,
  } : null;

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
