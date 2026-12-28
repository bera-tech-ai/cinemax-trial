import type { Novel, NovelChapter } from "@shared/content";
import type { LiveTvChannel, SportMatch, SportMatchGroup } from "@shared/live";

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
    league: s(x.league || league), leagueId: s(x.leagueSlug || ""), round: "", season: "", result: "",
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
export async function footballStreams(id: string, home: string, away: string): Promise<{ name: string; url: string }[]> {
  const j = await beraJson(`/api/sports/match/${encodeURIComponent(id)}/streams?home=${encodeURIComponent(home)}&away=${encodeURIComponent(away)}`);
  const rows = j.streams || j.channels || j.results || [];
  return rows.map((x: any) => ({ name: s(x.name || x.channel || x.title || "Stream"), url: s(x.url || x.stream || x.hls) })).filter((x: any) => x.url);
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
