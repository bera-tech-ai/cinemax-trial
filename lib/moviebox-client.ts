import { useQuery } from "@tanstack/react-query";
import type { UseQueryOptions } from "@tanstack/react-query";

import { getApiBaseUrl } from "@/constants/oauth";
import * as direct from "@/lib/moviebox-direct";
import { createTRPCClient } from "@/lib/trpc";
import type { ActorPage, MovieDetail, MovieHome, MoviePlayback, MovieTitle } from "@shared/moviebox";

/**
 * Movie catalog facade: when a server URL is configured the Cinemax server
 * (tRPC) is the primary source — the proven path the original app used — with
 * direct-to-provider fetching (lib/moviebox-direct) as backup. Without a
 * server URL, direct fetching is the only source. Errors say "Cinemax".
 */

type Options<TData> = Omit<UseQueryOptions<TData, Error>, "queryKey" | "queryFn">;

function brandError(error: unknown): Error {
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  return new Error(message.replace(/moviebox/gi, "Cinemax"));
}

type ServerClient = ReturnType<typeof createTRPCClient>;
let cachedClient: ServerClient | null = null;

function server(): ServerClient {
  if (!cachedClient) cachedClient = createTRPCClient();
  return cachedClient;
}

async function withFallback<T>(directCall: () => Promise<T>, serverCall: (client: ServerClient) => Promise<T>): Promise<T> {
  // When a server URL is configured, the server is the primary source — it is
  // the proven path the original app used. Direct fetching is the backup.
  if (getApiBaseUrl()) {
    try {
      return await serverCall(server());
    } catch (serverError) {
      try {
        return await directCall();
      } catch {
        throw brandError(serverError);
      }
    }
  }
  try {
    return await directCall();
  } catch (directError) {
    throw brandError(directError);
  }
}

export function useMovieHome(options?: Options<MovieHome>) {
  return useQuery<MovieHome, Error>({
    queryKey: ["cinemax", "home"],
    queryFn: () => webHome().catch(() => withFallback(() => direct.home(), (client) => client.moviebox.home.query())),
    ...options,
  });
}

export function useMovieTrending(input: { page: number; perPage: number }, options?: Options<MovieTitle[]>) {
  return useQuery<MovieTitle[], Error>({
    queryKey: ["cinemax", "trending", input.page, input.perPage],
    queryFn: () => withFallback(
      () => direct.trending(input.page, input.perPage),
      (client) => client.moviebox.trending.query(input),
    ),
    ...options,
  });
}

export function useMovieSearch(input: { keyword: string; page: number; perPage: number }, options?: Options<MovieTitle[]>) {
  return useQuery<MovieTitle[], Error>({
    queryKey: ["cinemax", "search", input.keyword, input.page, input.perPage],
    queryFn: () => webSearch(input.keyword, input.page, input.perPage).catch(() => withFallback(
      () => direct.search(input.keyword, input.page, input.perPage),
      (client) => client.moviebox.search.query(input),
    )),
    ...options,
  });
}

export function useMovieDetail(input: { subjectId: string }, options?: Options<MovieDetail>) {
  return useQuery<MovieDetail, Error>({
    queryKey: ["cinemax", "detail", input.subjectId],
    queryFn: () => webDetail(input.subjectId).catch(() => withFallback(
      () => direct.detail(input.subjectId),
      (client) => client.moviebox.detail.query(input),
    )),
    ...options,
  });
}

export function fetchMovieDetail(subjectId: string): Promise<MovieDetail> {
  return webDetail(subjectId).catch(() => withFallback(
    () => direct.detail(subjectId),
    (client) => client.moviebox.detail.query({ subjectId }),
  ));
}

export function useMoviePlayback(input: { subjectId: string; detailPath: string; season: number; episode: number }, options?: Options<MoviePlayback>) {
  return useQuery<MoviePlayback, Error>({
    queryKey: ["cinemax", "playback", input.subjectId, input.detailPath, input.season, input.episode],
    queryFn: () => fetchMoviePlayback(input),
    ...options,
  });
}

const CINEMAX_WEB = "https://cinemax.beratech.loc.cc";
async function webJson(path:string){const r=await fetch(`${CINEMAX_WEB}/api/bera?path=${encodeURIComponent(path)}`);if(!r.ok)throw new Error('Cinemax web '+r.status);const j=await r.json();if(j&&j.success===false)throw new Error(j.message||j.error||'failed');return j;}
function toTitle(x:any):MovieTitle{return{id:String(x.id||x.subjectId||''),title:x.title||'',cover:x.cover||x.poster||'',backdrop:x.backdrop||x.cover||'',year:String(x.year||''),rating:String(x.rating||x.score||''),description:x.description||'',genre:x.genre||(x.genres||[]).join(', '),isSeries:x.type==='tv'||x.subjectType===2||!!x.isSeries,hasResource:true};}
async function webSearch(keyword:string,page:number,perPage:number){const j=await webJson(`/api/movies/search?q=${encodeURIComponent(keyword)}&page=${page}&perPage=${perPage}`);const arr=j.results||j.items||j.data||[];return arr.map(toTitle).filter((t:MovieTitle)=>t.id&&t.title);}
async function webHome(){const j=await webJson('/api/movies/home');const rows=j.rows||j.sections||[];return{hero:(j.hero||rows[0]?.items||[]).map(toTitle),sections:rows.map((s:any)=>({title:s.title||'',comingSoon:false,items:(s.items||[]).map(toTitle)}))};}
async function webDetail(subjectId:string){const j=await webJson(`/api/movies/detail?subjectId=${encodeURIComponent(subjectId)}`);const s=j.subject||j.detail||j;const seasons=(s.seasons||[]).map((x:any)=>({season:x.season||x.se||1,maxEpisode:x.maxEpisode||x.episodes||x.maxEp||0}));return{...toTitle(s),detailPath:s.detailPath||'',duration:s.duration||'',contentRating:s.contentRating||'',country:s.country||'',trailerUrl:s.trailerUrl||'',genres:s.genres||[],cast:s.cast||[],seasons,episodes:s.episodes||{},related:(s.related||[]).map(toTitle)};}


/**
 * Real playback via Bera API HLS (Cloudflare seg route) — the same route
 * Cinemax web plays. MovieBox h5 now returns only a 23s "App Upgrade
 * Notice" placeholder MP4, so direct/server playback must not be primary.
 * Playlist is validated (#EXTM3U + seg host) before it is offered.
 */
async function beraHlsPlayback(input: { subjectId: string; season: number; episode: number }): Promise<MoviePlayback> {
  const qualities = [360, 480, 720];
  const probe = async (quality: number) => {
    const path = `/api/movies/hls/${encodeURIComponent(input.subjectId)}?season=${input.season}&episode=${input.episode}&quality=${quality}`;
    const url = `${CINEMAX_WEB}/api/stream?path=${encodeURIComponent(path)}`;
    const res = await fetch(url, { headers: { Accept: "application/vnd.apple.mpegurl" } });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.startsWith("#EXTM3U") || !text.includes("seg.beratech.loc.cc")) return null;
    return { id: `bera-hls-${quality}`, url, label: `${quality}p`, format: "HLS", resolution: quality, size: 0 };
  };
  const streams = (await Promise.all(qualities.map((q) => probe(q).catch(() => null)))).filter(Boolean) as MoviePlayback["streams"];
  if (!streams.length) throw new Error("No HLS stream available.");
  return { streams, subtitles: [] };
}

export function fetchMoviePlayback(input: { subjectId: string; detailPath: string; season: number; episode: number }): Promise<MoviePlayback> {
  // Hard cap: resolving a stream must never spin forever (a slow provider
  // lookup once left "Preparing download…" hanging for minutes). With the
  // fast probing on both paths, healthy lookups land in a few seconds.
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("Preparing took too long — the provider is slow right now. Please try again.")), 35_000);
  });
  return Promise.race([
    beraHlsPlayback(input).catch(() =>
      withFallback(
        () => direct.playback(input.subjectId, input.detailPath, input.season, input.episode),
        (client) => client.moviebox.playback.query(input),
      ),
    ),
    timeout,
  ]);
}

/**
 * Download playback resolution: phone-direct FIRST. The provider signs CDN
 * URLs for the resolving IP; a URL signed for the server's datacenter IP is
 * rejected by the CDN on the phone (HTTP 426 on every episode in the Vercel
 * test build, whose server IP differs from Manus). Resolving on the phone
 * signs the URL for the phone's own IP. Server is the fallback.
 */
export function fetchDownloadPlayback(input: { subjectId: string; detailPath: string; season: number; episode: number }): Promise<MoviePlayback> {
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("Preparing took too long — the provider is slow right now. Please try again.")), 35_000);
  });
  return Promise.race([
    (async () => {
      try {
        return await beraHlsPlayback(input);
      } catch { try {
        return await direct.playback(input.subjectId, input.detailPath, input.season, input.episode);
      } catch (directError) {
        if (!getApiBaseUrl()) throw brandError(directError);
        return server().moviebox.playback.query(input);
      } }
    })(),
    timeout,
  ]);
}

export function fetchMovieSearch(input: { keyword: string; page: number; perPage: number }): Promise<MovieTitle[]> {
  return webSearch(input.keyword, input.page, input.perPage).catch(() => withFallback(
    () => direct.search(input.keyword, input.page, input.perPage),
    (client) => client.moviebox.search.query(input),
  ));
}

export function useActorPage(input: { staffId: string; name: string; page: number; perPage: number; detailPath: string; avatar: string }, options?: Options<ActorPage>) {
  return useQuery<ActorPage, Error>({
    queryKey: ["cinemax", "actor", input.staffId, input.page],
    queryFn: async () => {
      // Actor pages live on the Cinemax server (the direct provider path has
      // no actor client), so this one is server-only.
      if (!getApiBaseUrl()) throw new Error("Actor pages need the Cinemax server.");
      try {
        return await server().moviebox.actor.query(input);
      } catch (error) {
        throw brandError(error);
      }
    },
    ...options,
  });
}
