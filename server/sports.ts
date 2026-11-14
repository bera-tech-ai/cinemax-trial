import crypto from "node:crypto";
import type { SportChannel, SportClip, SportEvent, SportMatch, SportTeam, SportsData } from "../shared/live";

const API = "https://h5-sport-api.aoneroom.com";
const SITE = "https://goalnivo.com";
const BFF = "/wefeed-h5api-bff";
const STREAM_HOST = "https://sohsjodhegsiejeh.shop/";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const AES_KEY = Buffer.from("M8mkKlNL75K4nl15", "utf8");
const AES_IV = Buffer.from("kN7m5Kl1pN5nk4xK", "utf8");
let goalToken = "";
let goalTokenExpiresAt = 0;

function text(value: unknown): string { return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim(); }
function number(value: unknown): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function epoch(value: unknown): number { const parsed = number(value); return parsed > 0 && parsed < 100000000000 ? parsed * 1000 : parsed; }
function query(path: string, params: Record<string, string | number | undefined> = {}): string { const url = new URL(path, API); for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value)); return url.toString(); }

async function request(url: string, init: RequestInit = {}, attempts = 3): Promise<Response> {
  let last: unknown;
  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (![408, 429, 500, 502, 503, 504].includes(response.status) || attempt === attempts) return response;
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 * 2 ** attempt)));
    } catch (error) { last = error; if (attempt === attempts) throw error; } finally { clearTimeout(timer); }
  }
  throw last instanceof Error ? last : new Error("Sports provider request failed");
}

async function bodyJson(response: Response): Promise<Record<string, unknown>> {
  const body = await response.text();
  if (!response.ok) throw new Error(`Sports provider failed (HTTP ${response.status}).`);
  try { return JSON.parse(body) as Record<string, unknown>; } catch { throw new Error("Sports provider returned an invalid response."); }
}
function unwrap(payload: Record<string, unknown>): Record<string, unknown> { if (Number(payload.code ?? -1) === 0) return (payload.data as Record<string, unknown> | undefined) ?? {}; throw new Error(text(payload.message) || "Sports provider request failed."); }

function sportHeaders(token = ""): Record<string, string> {
  return { accept: "application/json", "accept-language": "en-GB,en-US;q=0.9,en;q=0.8", origin: SITE, referer: `${SITE}/`, "user-agent": USER_AGENT, "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }), "x-request-lang": "en", ...(token ? { authorization: `Bearer ${token}` } : {}) };
}

function tokenFromCookie(response: Response): string {
  const cookie = response.headers.get("set-cookie") ?? "";
  return cookie.match(/(?:^|[,;]\s*)token=([^;,]+)/)?.[1] ?? "";
}
function tokenExpiry(token: string): number {
  try { const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { exp?: number }; if (payload.exp) return payload.exp * 1000; } catch { /* Conservative fallback below. */ }
  return Date.now() + 3_600_000;
}
async function ensureGoalToken(force = false): Promise<string> {
  if (!force && goalToken && Date.now() < goalTokenExpiresAt - 300_000) return goalToken;
  const response = await request(`${SITE}/`, { headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "accept-language": "en-GB,en-US;q=0.9,en;q=0.8", "user-agent": USER_AGENT, referer: `${SITE}/` } });
  goalToken = tokenFromCookie(response);
  goalTokenExpiresAt = tokenExpiry(goalToken);
  return goalToken;
}
async function sportGet(path: string, params: Record<string, string | number | undefined> = {}): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = await ensureGoalToken(attempt === 1);
    const response = await request(query(`${BFF}${path}`, params), { headers: sportHeaders(token) });
    if ((response.status === 401 || response.status === 403) && attempt < 2) continue;
    return unwrap(await bodyJson(response));
  }
  throw new Error("Sports provider refused the request.");
}

function image(value: Record<string, unknown> | undefined, ...keys: string[]): string { for (const key of keys) { const raw = value?.[key]; const candidate = raw && typeof raw === "object" ? text((raw as Record<string, unknown>).url) : text(raw); if (candidate.startsWith("//")) return `https:${candidate}`; if (candidate.startsWith("http")) return candidate; } return ""; }
function team(value: unknown): SportTeam { const item = value && typeof value === "object" ? value as Record<string, unknown> : {}; return { id: text(item.id), name: text(item.name), abbreviation: text(item.abbreviation), avatar: image(item, "avatar", "avator", "iconUrl"), score: text(item.score) }; }
function clip(value: unknown): SportClip | null { const item = value && typeof value === "object" ? value as Record<string, unknown> : {}; const url = text(item.path); if (!url) return null; return { id: text(item.id), title: text(item.title), url, cover: image(item, "cover"), source: text(item.source), matchId: text(item.matchId), durationSec: number(item.duration) }; }
function clips(value: unknown): SportClip[] { return Array.isArray(value) ? value.map(clip).filter((item): item is SportClip => Boolean(item)) : []; }
function sportChannel(value: unknown): SportChannel | null { const item = value && typeof value === "object" ? value as Record<string, unknown> : {}; const path = text(item.path); let url = path.split("|", 1)[0].trim(); try { const parsed = new URL(url); const nested = parsed.searchParams.get("url") || parsed.searchParams.get("playUrl") || parsed.searchParams.get("videoUrl") || parsed.searchParams.get("src"); if (nested?.includes(".m3u8")) url = nested.split("|", 1)[0].trim(); else if (!parsed.pathname.endsWith(".m3u8")) url = ""; } catch { url = ""; } if (!url) return null; return { name: text(item.title) || "Live stream", url, scheme: "", api: "", tokenApi: "", tag: "", colorHex: "" }; }
function match(value: unknown): SportMatch | null { const item = value && typeof value === "object" ? value as Record<string, unknown> : {}; const id = text(item.id); if (!id) return null; const startTime = epoch(item.startTime); let endTime = epoch(item.endTime); if (!endTime && startTime) endTime = startTime + 10_800_000; const channels = Array.isArray(item.playSource) ? item.playSource.map(sportChannel).filter((item): item is SportChannel => Boolean(item)) : []; const status = text(item.status); const statusLive = text(item.statusLive); const ended = status === "MatchEnded" || (endTime > 0 && Date.now() >= endTime); const live = !ended && (!startTime || Date.now() >= startTime) && (status === "MatchIng" || statusLive === "Living"); return { id, status, statusLive, playType: text(item.playType), playPath: text(item.playPath), league: text(item.league), leagueId: text(item.leagueId), round: text(item.matchRound), season: text(item.season), result: text(item.matchResult), startTime, endTime, team1: team(item.team1), team2: team(item.team2), channels, highlights: clips(item.highlights), replays: clips(item.replay), live, ended, hasLiveVideo: !ended && text(item.playType) === "PlayTypeVideo" && (text(item.playPath).includes(".m3u8") || channels.length > 0) }; }

function restoreAlphabet(value: string): string { const source = "fFgGjJkKaApPbBmMoOzZeEnNcCdDrRqQtTvVuUxXhHiIwWyYlLsS"; const target = "aAbBcCdDeEfFgGhHiIjJkKlLmMnNoOpPqQrRsStTuUvVwWxXyYzZ"; return [...value].map((char) => { const index = source.indexOf(char); return index >= 0 && index < 52 ? target[index] : char; }).join(""); }
function decodeFeed(value: string): string { const trimmed = value.trim(); if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed; try { const decipher = crypto.createDecipheriv("aes-128-cbc", AES_KEY, AES_IV); return Buffer.concat([decipher.update(Buffer.from(restoreAlphabet(trimmed), "base64")), decipher.final()]).toString("utf8").trim(); } catch { return trimmed; } }
function parseEvent(value: unknown, index: number): SportEvent | null { const wrapper = value && typeof value === "object" ? value as Record<string, unknown> : {}; if (wrapper.visible === false) return null; let item: Record<string, unknown> = wrapper; const rawEvent = text(wrapper.event); if (rawEvent.startsWith("{|")) { try { item = JSON.parse(`{${rawEvent.slice(2)}`) as Record<string, unknown>; } catch { /* Try wrapper fields. */ } } else if (rawEvent.startsWith("{")) { try { item = JSON.parse(rawEvent) as Record<string, unknown>; } catch { /* Try wrapper fields. */ } } const startMs = parseEventTime(text(item.date), text(item.time)); const endMs = text(item.end_date) && text(item.end_time) ? parseEventTime(text(item.end_date), text(item.end_time)) : 0; const ended = endMs > 0 && Date.now() >= endMs; return { id: text(item.id) || text(item.eventId) || String(index), category: text(item.category) || "Other", name: text(item.eventName), teamA: text(item.teamAName), teamB: text(item.teamBName), teamAFlag: text(item.teamAFlag), teamBFlag: text(item.teamBFlag), logo: text(item.eventLogo), date: text(item.date), time: text(item.time), endDate: text(item.end_date), endTime: text(item.end_time), links: text(item.links), linkNames: Array.isArray(item.link_names) ? item.link_names.map(text) : [], startMs, endMs, live: !ended && startMs > 0 && Date.now() >= startMs && (!endMs || Date.now() < endMs), ended }; }
function parseEventTime(date: string, time: string): number { if (!date) return 0; const parsed = Date.parse(`${date} ${time || "23:59"} UTC`); return Number.isFinite(parsed) ? parsed : 0; }
async function streamEvents(): Promise<SportEvent[]> { const response = await request(`${STREAM_HOST}events.txt`, { headers: { accept: "application/json, text/plain, */*", "user-agent": "Movie Room Android" } }); const body = decodeFeed(await response.text()); const parsed = JSON.parse(body) as unknown; const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? ((parsed as Record<string, unknown>).events ?? (parsed as Record<string, unknown>).data ?? (parsed as Record<string, unknown>).items ?? (parsed as Record<string, unknown>).results) : []; return Array.isArray(list) ? list.map(parseEvent).filter((item): item is SportEvent => Boolean(item)) : []; }

export async function sportsHome(): Promise<SportsData> { const aggregate = await sportGet("/sport/aggregate-v2", { sportType: "football" }); let highlights = clips(aggregate.highlightList); try { const banner = await sportGet("/sport/highlight-banner", { sportType: "football" }); const seen = new Set(highlights.map((item) => item.id)); highlights = [...highlights, ...clips(banner.bannerList).filter((item) => !seen.has(item.id))]; } catch { /* Banner is optional. */ } const matches = Array.isArray(aggregate.latestMatchList) ? aggregate.latestMatchList.map(match).filter((item): item is SportMatch => Boolean(item)) : []; let events: SportEvent[] = []; try { events = await streamEvents(); } catch { /* The GoalNivo aggregate remains usable without the stream feed. */ } return { events, matches, highlights, replays: clips(aggregate.replayList) }; }
export async function sportsEvents(): Promise<SportEvent[]> {
  try {
    return await streamEvents();
  } catch {
    return [];
  }
}
export async function sportLeagues(): Promise<{ id: string; name: string }[]> { const data = await sportGet("/live/league-tab", { sportType: "football" }); const list = Array.isArray(data.list) ? data.list : []; return list.map((value) => { const item = value as Record<string, unknown>; return { id: text(item.id), name: text(item.localName) || text(item.name) || "All" }; }).filter((item) => item.id); }
export async function eventChannels(link: string): Promise<SportChannel[]> { if (!link) return []; try { const url = link.startsWith("http") ? link : `${STREAM_HOST}${link.replace(/^\//, "")}`; const response = await request(url, { headers: { accept: "application/json, text/plain, */*", "user-agent": "Movie Room Android" } }); const body = JSON.parse(decodeFeed(await response.text())) as unknown; const list = Array.isArray(body) ? body : body && typeof body === "object" ? ((body as Record<string, unknown>).links ?? (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).items ?? (body as Record<string, unknown>).results) : []; return Array.isArray(list) ? list.map(sportChannel).filter((item): item is SportChannel => Boolean(item)) : []; } catch { return []; } }
