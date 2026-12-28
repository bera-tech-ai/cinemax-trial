import type { Novel, NovelChapter } from "@shared/content";
import type { H2HGroup, LiveTvChannel, MatchEventItem, MatchLineup, MatchStatPeriod, SportMatch, SportMatchGroup, StandingGroup } from "@shared/live";

/** Bera API via Cinemax web proxy (key stays server-side). Replaces dead tRPC app server. */
export const CINEMAX_WEB = "https://cinemax.beratech.loc.cc";
export async function beraJson(path: string): Promise<any> {
  const r = await fetch(`${CINEMAX_WEB}/api/bera?path=${encodeURIComponent(path)}`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" } });
  if (!r.ok) throw new Error(`Cinemax ${r.status}`);
  const j = await r.json();
  if (j && j.success === false) throw new Error(j.message || j.error || "failed");
  return j;
}
const s = (v: any) => (v == null ? "" : String(v));

// Novels
const toNovel = (x: any): Novel => ({ id: s(x.id), title: s(x.title), cover: s(x.cover), author: s(x.author), description: s(x.description), score: s(x.score), totalChapters: Number(x.totalChapters || 0), genres: Array.isArray(x.genres) ? x.genres.map(s) : [], detailPath: s(x.detailPath) });
export async function novelsSearch(keyword: string): Promise<Novel[]> {
  const j = await beraJson(`/api/novels/search?q=${encodeURIComponent(keyword || "werewolf")}&limit=40`);
  return (j.results || []).map(toNovel).filter((n: Novel) => n.id && n.title);
}
export async function novelChapters(novelId: string): Promise<NovelChapter[]> {
  const j = await beraJson(`/api/novels/${encodeURIComponent(novelId)}/chapters`);
  return (j.chapters || []).map((x: any, i: number) => ({ id: s(x.id), number: Number(x.number ?? i + 1), title: s(x.title) || `Chapter ${i + 1}`, fileUrl: s(x.fileUrl) })).filter((c: NovelChapter) => c.id);
}
export async function novelChapterText(novelId: string, chapterId: string): Promise<string> {
  const j = await beraJson(`/api/novels/${encodeURIComponent(novelId)}/chapters/${encodeURIComponent(chapterId)}`);
  return s(j.text || j.content || j.chapter?.text || "");
}
export async function novelRecommendations(novelId: string): Promise<Novel[]> {
  try {
    const j = await beraJson(`/api/novels/${encodeURIComponent(novelId)}/recommendations`);
    const list = (j.results || []).map(toNovel).filter((n: Novel) => n.id && n.title && n.id !== novelId);
    if (list.length) return list.slice(0, 12);
  } catch { /* fall through */ }
  return (await novelsSearch("werewolf")).filter((n) => n.id !== novelId).slice(0, 12);
}

// Live TV
export async function liveTvChannels(): Promise<{ channels: LiveTvChannel[] }> {
  const j = await beraJson("/api/tv/featured");
  const rows = j.featured || j.channels || j.results || [];
  const channels = rows.map((x: any): LiveTvChannel | null => {
    const url = s(x.stream || x.streams?.[0]?.url || x.url);
    if (!x.id || !x.name || !url) return null;
    return { id: s(x.id), name: s(x.name), url, kind: "hls", category: s(x.categoryNames?.[0] || x.categories?.[0] || "General") };
  }).filter(Boolean) as LiveTvChannel[];
  return { channels };
}

// Football / sports
function toMatch(x: any, country = "", league = ""): SportMatch | null {
  const home = x.home || {}, away = x.away || {};
  if (!x.id || !home.name || !away.name) return null;
  const st = x.status || {};
  const live = x.live === true || st.state === "in";
  const ended = x.finished === true || st.completed === true || st.state === "post";
  return {
    id: s(x.id), status: s(st.name || st.detail), statusLive: live ? "live" : "", playType: "", playPath: "",
    league: s(x.league || league), leagueId: s(x.leagueSlug || ""), round: s(x.minute || st.clock || ""), season: "", result: "",
    startTime: Date.parse(s(x.date)) || 0, endTime: 0,
    team1: { id: s(home.id), name: s(home.name), abbreviation: s(home.abbreviation), avatar: s(home.logo), score: s(home.score ?? "") },
    team2: { id: s(away.id), name: s(away.name), abbreviation: s(away.abbreviation), avatar: s(away.logo), score: s(away.score ?? "") },
    channels: [], highlights: [], replays: [], live, ended, hasLiveVideo: false,
  };
}
export async function footballGroups(dateISO?: string): Promise<SportMatchGroup[]> {
  const date = dateISO || new Date().toISOString().slice(0, 10);
  const j = await beraJson(`/api/sports/fixtures?date=${date}`);
  const map = new Map<string, SportMatchGroup>();
  for (const m of j.matches || []) {
    const match = toMatch(m, m.country, m.league); if (!match) continue;
    const key = `${m.country || ""} • ${m.league || "Football"}`;
    if (!map.has(key)) map.set(key, { league: key, leagueId: s(m.leagueSlug), matches: [] });
    map.get(key)!.matches.push(match);
  }
  return [...map.values()];
}
export async function footballTodayList(dateISO: string) {
  const groups = await footballGroups(dateISO);
  return groups.flatMap((g) => g.matches.map((m) => ({
    id: m.id, home: m.team1.name, away: m.team2.name, homeLogo: m.team1.avatar, awayLogo: m.team2.avatar,
    homeScore: m.team1.score, awayScore: m.team2.score, league: g.league.split(" • ")[1] || g.league,
    country: g.league.split(" • ")[0] || "", startTime: m.startTime, live: m.live, ended: m.ended, status: m.status,
  }))).sort((a, b) => a.startTime - b.startTime);
}
export type FootballStream = { name: string; url: string; kind: string; alive: boolean | null };
export type FootballStreamsResult = { available: boolean; note: string; leagueChannelOnly: boolean; streams: FootballStream[] };
/**
 * Streams for a match. Bera API usually returns live LEAGUE channels
 * (kind "channel"/"league-channel"), not a feed of this exact match —
 * callers must label them honestly and never as "this match live".
 */
export async function footballMatchStreams(id: string, home: string, away: string): Promise<FootballStreamsResult> {
  const j = await beraJson(`/api/sports/match/${encodeURIComponent(id)}/streams?home=${encodeURIComponent(home)}&away=${encodeURIComponent(away)}`);
  const rows = Array.isArray(j.streams) ? j.streams : [];
  const streams: FootballStream[] = rows.map((x: any) => ({ name: s(x.name || x.channel || x.title || "Stream"), url: s(x.url || x.stream || x.hls), kind: s(x.kind), alive: typeof x.alive === "boolean" ? x.alive : null })).filter((x: FootballStream) => x.url);
  const leagueChannelOnly = streams.length > 0 && streams.every((x) => !x.kind || x.kind.includes("channel"));
  return { available: j.available === true && streams.length > 0, note: s(j.note), leagueChannelOnly, streams };
}
export async function footballStreams(id: string, home: string, away: string): Promise<FootballStream[]> {
  return (await footballMatchStreams(id, home, away)).streams;
}

export type FootballMatchDetail = { match: SportMatch; events: MatchEventItem[]; stats: MatchStatPeriod[]; lineup: MatchLineup; h2h: H2HGroup[] };
/** Match centre data from Bera API (replaces the dead tRPC app server). */
export async function footballMatchDetail(id: string): Promise<FootballMatchDetail> {
  const j = await beraJson(`/api/sports/match/${encodeURIComponent(id)}`);
  const match = toMatch(j.match || {}, s(j.match?.country), s(j.match?.league));
  if (!match) throw new Error("Match not found");
  const events: MatchEventItem[] = (Array.isArray(j.events) ? j.events : []).map((x: any, i: number) => ({
    id: s(x.id || i), type: s(x.type || x.kind).toUpperCase(), period: s(x.period), side: s(x.side || x.teamSide),
    minute: s(x.minute ?? x.clock ?? ""), playerName: s(x.playerName || x.player || x.name), relatedPlayerName: s(x.relatedPlayerName || x.relatedPlayer),
    homeScore: Number(x.homeScore ?? match.team1.score ?? 0) || 0, awayScore: Number(x.awayScore ?? match.team2.score ?? 0) || 0, reason: s(x.reason),
  }));
  const stats: MatchStatPeriod[] = (Array.isArray(j.stats) ? j.stats : []).map((x: any) => ({
    period: s(x.period), label: s(x.label || x.period || "Full time"),
    items: (Array.isArray(x.items) ? x.items : Array.isArray(x.stats) ? x.stats : []).map((y: any) => ({ code: s(y.code || y.label || y.name), label: s(y.label || y.name || y.code), home: s(y.home ?? y.homeValue ?? ""), away: s(y.away ?? y.awayValue ?? "") })),
  })).filter((x: MatchStatPeriod) => x.items.length);
  const toTeam = (x: any) => x && (Array.isArray(x.starters) || Array.isArray(x.players)) ? {
    formation: s(x.formation), color: s(x.color),
    starters: (x.starters || x.players || []).map((y: any) => ({ name: s(y.name), shirtNumber: Number(y.shirtNumber ?? y.number ?? 0) || 0, position: s(y.position), captain: y.captain === true, rating: s(y.rating) })),
    substitutes: (x.substitutes || x.bench || []).map((y: any) => ({ name: s(y.name), shirtNumber: Number(y.shirtNumber ?? y.number ?? 0) || 0, position: s(y.position), captain: y.captain === true, rating: s(y.rating) })),
  } : null;
  const rawLineups = Array.isArray(j.lineups) ? j.lineups : [];
  const lineup: MatchLineup = { status: "", home: toTeam(j.lineups?.home || rawLineups[0]), away: toTeam(j.lineups?.away || rawLineups[1]) };
  const h2hRows = Array.isArray(j.headToHead) ? j.headToHead : Array.isArray(j.h2h) ? j.h2h : [];
  const h2h: H2HGroup[] = h2hRows.length ? [{ scope: "H2H_SCOPE_HEAD_TO_HEAD", stageName: "", matches: h2hRows.map((x: any) => ({
    startTime: Date.parse(s(x.date || x.startTime)) || 0, status: s(x.status?.detail || x.status),
    homeName: s(x.home?.name || x.homeName), homeIcon: s(x.home?.logo || x.homeIcon), homeScore: s(x.home?.score ?? x.homeScore ?? ""),
    awayName: s(x.away?.name || x.awayName), awayIcon: s(x.away?.logo || x.awayIcon), awayScore: s(x.away?.score ?? x.awayScore ?? ""),
  })) }] : [];
  return { match, events, stats, lineup, h2h };
}

/** League table. Only ESPN-style slugs (eng.1) have tables; ls-* leagues return []. */
export async function footballStandings(leagueId: string): Promise<StandingGroup[]> {
  if (!leagueId || leagueId.startsWith("ls-") || !leagueId.includes(".")) return [];
  const j = await beraJson(`/api/sports/standings?league=${encodeURIComponent(leagueId)}`);
  return (Array.isArray(j.groups) ? j.groups : []).map((g: any) => ({
    group: s(g.name || g.group),
    rows: (Array.isArray(g.table) ? g.table : []).map((x: any) => ({
      rank: Number(x.position ?? x.rank ?? 0) || 0, teamName: s(x.team?.name || x.teamName), abbreviation: s(x.team?.abbreviation || x.abbreviation),
      avatar: s(x.team?.logo || x.avatar), played: Number(x.played ?? 0) || 0, won: Number(x.won ?? 0) || 0, drawn: Number(x.drawn ?? 0) || 0,
      lost: Number(x.lost ?? 0) || 0, goalsFor: Number(x.goalsFor ?? 0) || 0, goalsAgainst: Number(x.goalsAgainst ?? 0) || 0,
      goalDifference: Number(x.goalDifference ?? 0) || 0, points: Number(x.points ?? 0) || 0,
    })),
  })).filter((g: StandingGroup) => g.rows.length);
}

export type TvCatChannel = { id: string; name: string; logo: string; country: string; category: string; streamUrl: string };
const toTvCat = (x: any): TvCatChannel | null => x?.id && x?.name ? { id: s(x.id), name: s(x.name), logo: s(x.logo), country: s(x.countryName || x.country), category: s(x.categoryNames?.[0] || x.categories?.[0] || x.category || "General"), streamUrl: s(x.stream || x.streams?.[0]?.url || x.streamUrl || x.url) } : null;
export async function tvFeatured(): Promise<TvCatChannel[]> { const j = await beraJson("/api/tv/featured"); return (j.featured || []).map(toTvCat).filter(Boolean); }
export async function tvCountries(): Promise<{ code: string; name: string; count: number }[]> { const j = await beraJson("/api/tv/countries"); return (j.countries || j.results || []).map((x: any) => ({ code: s(x.code || x.id), name: s(x.name || x.country), count: Number(x.count || 0) })).filter((x: any) => x.code); }
export async function tvCategories(): Promise<string[]> { const j = await beraJson("/api/tv/categories"); const rows = j.categories || []; return [...new Set(rows.map((x: any) => s(x.name || x.category || x.id || x)).filter(Boolean))] as string[]; }
export async function tvCatalogue(input: { q: string; country: string; category: string; page: number }): Promise<TvCatChannel[]> {
  const path = input.q ? `/api/tv/channels/search?q=${encodeURIComponent(input.q)}` : `/api/tv/channels?country=${encodeURIComponent(input.country)}&category=${encodeURIComponent(input.category)}&page=${input.page}&limit=60`;
  const j = await beraJson(path); return (j.channels || j.results || []).map(toTvCat).filter(Boolean);
}
export async function tvStream(id: string): Promise<{ url: string; verified: boolean }> { const j = await beraJson(`/api/tv/channels/${encodeURIComponent(id)}/stream`); const url = s(j.stream || j.url || j.streams?.[0]?.url); return { url, verified: Boolean(url) }; }
