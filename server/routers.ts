import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { getNasrouteState, saveNasrouteState } from "./db";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  nasroute: router({
    getState: publicProcedure.query(async () => {
      const state = await getNasrouteState();
      if (!state) return { exists: false as const, products: [], deliveries: [], updatedAt: null };
      return {
        exists: true as const,
        products: JSON.parse(state.products) as unknown[],
        deliveries: JSON.parse(state.deliveries) as unknown[],
        updatedAt: state.updatedAt.toISOString(),
      };
    }),
    saveState: publicProcedure
      .input(z.object({ products: z.array(z.unknown()), deliveries: z.array(z.unknown()) }))
      .mutation(async ({ input }) => {
        await saveNasrouteState({ products: JSON.stringify(input.products), deliveries: JSON.stringify(input.deliveries) });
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
