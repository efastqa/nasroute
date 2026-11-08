import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { countNasrouteUsers, createNasrouteSession, createNasrouteUser, deleteNasrouteSession, getNasrouteState, getNasrouteUserByUsername, saveNasrouteState, verifyNasroutePassword } from "./db";
import { NASROUTE_SESSION_COOKIE } from "./_core/context";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    setupStatus: publicProcedure.query(async () => ({ needsSetup: (await countNasrouteUsers()) === 0 })),
    setup: publicProcedure
      .input(z.object({ adminUsername: z.string(), adminPassword: z.string(), driverUsername: z.string(), driverPassword: z.string() }))
      .mutation(async ({ ctx, input }) => {
        if (await countNasrouteUsers() > 0) throw new TRPCError({ code: "FORBIDDEN", message: "Nasroute accounts are already configured." });
        const adminUsername = input.adminUsername.trim().toLowerCase();
        const driverUsername = input.driverUsername.trim().toLowerCase();
        if (adminUsername === driverUsername) throw new TRPCError({ code: "BAD_REQUEST", message: "Admin and Driver usernames must be different." });
        if (input.adminPassword.length < 8 || input.driverPassword.length < 8) throw new TRPCError({ code: "BAD_REQUEST", message: "Both passwords must be at least 8 characters." });
        try {
          const admin = await createNasrouteUser({ username: input.adminUsername, password: input.adminPassword, role: "admin" });
          await createNasrouteUser({ username: input.driverUsername, password: input.driverPassword, role: "driver" });
          const session = await createNasrouteSession(admin.id);
          ctx.res.cookie(NASROUTE_SESSION_COOKIE, session.id, { httpOnly: true, path: "/", sameSite: "none", secure: true, maxAge: 1000 * 60 * 60 * 24 * 30 });
          return { username: admin.username, role: admin.role };
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Account setup failed." });
        }
      }),
    login: publicProcedure
      .input(z.object({ username: z.string(), password: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const user = await getNasrouteUserByUsername(input.username);
        if (!user || !(await verifyNasroutePassword(input.password, user.passwordHash))) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect username or password." });
        }
        const session = await createNasrouteSession(user.id);
        ctx.res.cookie(NASROUTE_SESSION_COOKIE, session.id, { httpOnly: true, path: "/", sameSite: "none", secure: true, maxAge: 1000 * 60 * 60 * 24 * 30 });
        return { username: user.username, role: user.role };
      }),
    me: publicProcedure.query(opts => opts.ctx.user ? { username: opts.ctx.user.name, name: opts.ctx.user.name, email: opts.ctx.user.email, role: opts.ctx.user.role } : null),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      const sessionId = ctx.req.headers.cookie?.match(/(?:^|;\s*)nasroute_session=([^;]+)/)?.[1];
      void deleteNasrouteSession(sessionId);
      ctx.res.clearCookie(NASROUTE_SESSION_COOKIE, { httpOnly: true, path: "/", sameSite: "none", secure: true, maxAge: -1 });
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  nasroute: router({
    getState: protectedProcedure.query(async () => {
      const state = await getNasrouteState();
      if (!state) return { exists: false as const, products: [], deliveries: [], masterItems: [], updatedAt: null };
      return {
        exists: true as const,
        products: JSON.parse(state.products) as unknown[],
        deliveries: JSON.parse(state.deliveries) as unknown[],
        masterItems: JSON.parse(state.masterItems || "[]") as unknown[],
        updatedAt: state.updatedAt.toISOString(),
      };
    }),
    saveState: protectedProcedure
      .input(z.object({ products: z.array(z.unknown()), deliveries: z.array(z.unknown()), masterItems: z.array(z.unknown()).optional() }))
      .mutation(async ({ input }) => {
        await saveNasrouteState({ products: JSON.stringify(input.products), deliveries: JSON.stringify(input.deliveries), ...(input.masterItems ? { masterItems: JSON.stringify(input.masterItems) } : {}) });
        return { ok: true as const };
      }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
