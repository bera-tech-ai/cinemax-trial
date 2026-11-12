import {
  getSessionCookieName,
  getSessionCookieOptions,
} from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import * as moviebox from "./moviebox";
import * as liveTv from "./live-tv";
import * as sports from "./sports";
import * as music from "./music";
import * as novels from "./novels";
import * as news from "./news";
import * as update from "./update";
import { z } from "zod";

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(getSessionCookieName(ctx.req), {
        ...cookieOptions,
        maxAge: -1,
      });
      return {
        success: true,
      } as const;
    }),
  }),

  moviebox: router({
    home: publicProcedure.query(() => moviebox.home()),
    trending: publicProcedure
      .input(z.object({ page: z.number().int().min(1).default(1), perPage: z.number().int().min(1).max(50).default(30) }).optional())
      .query(({ input }) => moviebox.trending(input?.page ?? 1, input?.perPage ?? 30)),
    search: publicProcedure
      .input(z.object({ keyword: z.string().min(1), page: z.number().int().min(1).default(1), perPage: z.number().int().min(1).max(50).default(30) }))
      .query(({ input }) => moviebox.search(input.keyword, input.page, input.perPage)),
    detail: publicProcedure
      .input(z.object({ subjectId: z.string().min(1) }))
      .query(({ input }) => moviebox.detail(input.subjectId)),
    playback: publicProcedure
      .input(z.object({ subjectId: z.string().min(1), detailPath: z.string().default(""), season: z.number().int().min(0).default(0), episode: z.number().int().min(0).default(0) }))
      .query(({ input }) => moviebox.playback(input.subjectId, input.detailPath, input.season, input.episode)),
  }),
  liveTv: router({
    channels: publicProcedure.query(() => liveTv.liveTv()),
  }),
  sports: router({
    home: publicProcedure.query(() => sports.sportsHome()),
    events: publicProcedure.query(() => sports.sportsEvents()),
    leagues: publicProcedure.query(() => sports.sportLeagues()),
    channels: publicProcedure.input(z.object({ link: z.string().min(1) })).query(({ input }) => sports.eventChannels(input.link)),
  }),
  music: router({
    search: publicProcedure.input(z.object({ keyword: z.string().default("Afrobeats"), page: z.number().int().min(1).default(1) }).optional()).query(({ input }) => music.search(input?.keyword, input?.page ?? 1)),
  }),
  novels: router({
    search: publicProcedure.input(z.object({ keyword: z.string().default("werewolf") }).optional()).query(({ input }) => novels.search(input?.keyword)),
    chapters: publicProcedure.input(z.object({ novelId: z.string().min(1) })).query(({ input }) => novels.chapters(input.novelId)),
    chapter: publicProcedure.input(z.object({ fileUrl: z.string().url() })).query(({ input }) => novels.chapterContent(input.fileUrl)),
  }),
  news: router({
    list: publicProcedure.query(() => news.news()),
  }),
  appUpdate: router({
    check: publicProcedure.input(z.object({ currentVersion: z.string().default("1.0.0") }).optional()).query(({ input }) => update.checkUpdate(input?.currentVersion ?? "1.0.0")),
  }),
});

export type AppRouter = typeof appRouter;
