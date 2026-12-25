import {
  getSessionCookieName,
  getSessionCookieOptions,
} from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import * as moviebox from "./moviebox";
import * as shorts from "./shorts";
import * as liveTv from "./live-tv";
import * as sports from "./sports";
import * as music from "./music";
import * as novels from "./novels";
import * as news from "./news";
import * as update from "./update";
import * as beraApi from "./bera-api";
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
    actor: publicProcedure
      .input(z.object({ staffId: z.string().min(1), name: z.string().default(""), page: z.number().int().min(1).default(1), perPage: z.number().int().min(1).max(50).default(30), detailPath: z.string().default(""), avatar: z.string().default("") }))
      .query(({ input }) => moviebox.actor(input.staffId, input.name, input.page, input.perPage, input.detailPath, input.avatar)),
  }),
  shorts: router({
    feed: publicProcedure
      .input(z.object({ kind: z.enum(["latest", "trending"]).default("latest"), page: z.number().int().min(1).default(1), perPage: z.number().int().min(1).max(20).default(8) }).optional())
      .query(({ input }) => shorts.shortsFeed(input?.kind ?? "latest", input?.page ?? 1, input?.perPage ?? 8)),
    info: publicProcedure
      .input(z.object({ subjectId: z.string().min(1) }))
      .query(({ input }) => shorts.shortInfo(input.subjectId)),
    episodes: publicProcedure
      .input(z.object({ subjectId: z.string().min(1) }))
      .query(({ input }) => shorts.shortEpisodes(input.subjectId)),
    categoryFilters: publicProcedure
      .input(z.object({ tabId: z.number().int().min(0).default(0) }).optional())
      .query(({ input }) => shorts.categoryFilters(input?.tabId ?? 0)),
    categoryList: publicProcedure
      .input(z.object({ tabId: z.number().int().min(0).default(0), page: z.number().int().min(1).default(1), perPage: z.number().int().min(1).max(24).default(12) }))
      .query(({ input }) => shorts.categoryList(input.tabId, input.page, input.perPage)),
  }),
  liveTv: router({
    channels: publicProcedure.query(() => liveTv.liveTv()),
    featured: publicProcedure.query(() => beraApi.tvFeatured()),
    catalogue: publicProcedure
      .input(z.object({ q: z.string().default(""), country: z.string().default(""), category: z.string().default(""), page: z.number().int().min(1).default(1) }).optional())
      .query(({ input }) => beraApi.tvChannels(input ?? {})),
    countries: publicProcedure.query(() => beraApi.tvCountries()),
    categories: publicProcedure.query(() => beraApi.tvCategories()),
    stream: publicProcedure.input(z.object({ id: z.string().min(1) })).query(({ input }) => beraApi.tvStream(input.id)),
  }),
  sports: router({
    home: publicProcedure.query(() => sports.sportsHome()),
    events: publicProcedure.query(() => sports.sportsEvents()),
    leagues: publicProcedure.query(() => sports.sportLeagues()),
    channels: publicProcedure.input(z.object({ link: z.string().min(1) })).query(({ input }) => sports.eventChannels(input.link)),
    dayMatches: publicProcedure
      .input(z.object({ startTime: z.number().int(), endTime: z.number().int() }))
      .query(({ input }) => sports.dayMatches(input.startTime, input.endTime)),
    leagueMatches: publicProcedure
      .input(z.object({ leagueId: z.string().min(1), page: z.number().int().min(1).default(1), pageSize: z.number().int().min(1).max(50).default(20) }))
      .query(({ input }) => sports.leagueMatches(input.leagueId, input.page, input.pageSize)),
    matchDetail: publicProcedure
      .input(z.object({ matchId: z.string().min(1) }))
      .query(({ input }) => sports.matchDetail(input.matchId)),
    matchEvents: publicProcedure
      .input(z.object({ matchId: z.string().min(1) }))
      .query(({ input }) => sports.matchEvents(input.matchId)),
    matchStats: publicProcedure
      .input(z.object({ matchId: z.string().min(1) }))
      .query(({ input }) => sports.matchStats(input.matchId)),
    matchLineup: publicProcedure
      .input(z.object({ matchId: z.string().min(1) }))
      .query(({ input }) => sports.matchLineup(input.matchId)),
    matchH2h: publicProcedure
      .input(z.object({ matchId: z.string().min(1) }))
      .query(({ input }) => sports.matchH2h(input.matchId)),
    matchFlow: publicProcedure
      .input(z.object({ matchId: z.string().min(1), lastSort: z.string().default("") }))
      .query(({ input }) => sports.matchFlow(input.matchId, input.lastSort)),
    footballToday: publicProcedure.input(z.object({ date: z.string().min(10) })).query(({ input }) => beraApi.footballToday(input.date)),
    footballLive: publicProcedure.query(() => beraApi.footballLive()),
    footballStreams: publicProcedure.input(z.object({ id: z.string().min(1), home: z.string().default(""), away: z.string().default("") })).query(({ input }) => beraApi.footballStreams(input.id, input.home, input.away)),
    standings: publicProcedure
      .input(z.object({ leagueId: z.string().min(1) }))
      .query(({ input }) => sports.leagueStandings(input.leagueId)),
  }),
  music: router({
    search: publicProcedure.input(z.object({ keyword: z.string().default("Afrobeats"), page: z.number().int().min(1).default(1) }).optional()).query(({ input }) => music.search(input?.keyword, input?.page ?? 1)),
  }),
  novels: router({
    search: publicProcedure.input(z.object({ keyword: z.string().default("werewolf") }).optional()).query(({ input }) => novels.search(input?.keyword)),
    chapters: publicProcedure.input(z.object({ novelId: z.string().min(1) })).query(({ input }) => novels.chapters(input.novelId)),
    chapter: publicProcedure.input(z.object({ novelId: z.string().min(1).optional(), chapterId: z.string().min(1).optional(), fileUrl: z.string().url().optional() })).query(({ input }) => input.novelId && input.chapterId ? novels.chapterText(input.novelId, input.chapterId) : novels.chapterContent(input.fileUrl ?? "")),
    recommendations: publicProcedure.input(z.object({ novelId: z.string().min(1) })).query(({ input }) => novels.recommendations(input.novelId)),
  }),
  news: router({
    list: publicProcedure.query(() => news.news()),
  }),
  appUpdate: router({
    check: publicProcedure.input(z.object({ currentVersion: z.string().default("1.0.0") }).optional()).query(({ input }) => update.checkUpdate(input?.currentVersion ?? "1.0.0")),
  }),
});

export type AppRouter = typeof appRouter;
