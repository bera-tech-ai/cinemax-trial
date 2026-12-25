// Bera API (Movies + Sports + TV) — server-side only.
// The unlimited key never ships in the APK: it comes from the Cinemax
// Admin Settings (masked, changeable there) via an internal-secret
// endpoint, cached 60s, with BERA_API_KEY env as fallback.
const API_BASE = (process.env.BERA_API_BASE || "https://api.beratech.loc.cc").replace(/\/$/, "");
const ADMIN_BASE = (process.env.CINEMAX_ADMIN_URL || "https://admin.beratech.loc.cc").replace(/\/$/, "");
let cachedKey = "";
let cachedAt = 0;

async function apiKey(): Promise<string> {
  if (cachedKey && Date.now() - cachedAt < 60_000) return cachedKey;
  const secret = process.env.CINEMAX_INTERNAL_SECRET || "";
  if (secret) {
    try {
      const res = await fetch(`${ADMIN_BASE}/api/internal/bera-api-key`, {
        headers: { "x-internal-secret": secret },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as { key?: string };
        if (data.key) { cachedKey = data.key; cachedAt = Date.now(); return cachedKey; }
      }
    } catch { /* fall through to env */ }
  }
  cachedKey = process.env.BERA_API_KEY || "";
  cachedAt = Date.now();
  return cachedKey;
}

export async function beraGet(path: string): Promise<Record<string, unknown>> {
  const key = await apiKey();
  if (!key) throw new Error("Bera API key not configured on server");
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "x-api-key": key, accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Bera API HTTP ${res.status}`);
  return data;
}

function arr(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter((v) => v && typeof v === "object") as Record<string, unknown>[];
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const k of ["channels", "results", "data", "items", "matches", "fixtures", "countries", "categories", "featured", "streams", "live"]) {
      const found = arr(obj[k]);
      if (found.length) return found;
    }
  }
  return [];
}
const s = (v: unknown) => (v == null ? "" : String(v).trim());

export interface TvChannel { id: string; name: string; logo: string; country: string; category: string; streamUrl: string }
function tvChannel(raw: Record<string, unknown>): TvChannel | null {
  const id = s(raw.id || raw.channelId || raw.slug);
  const name = s(raw.name || raw.title);
  if (!id || !name) return null;
  const streams = arr(raw.streams);
  const streamUrl = s(raw.streamUrl || raw.stream || raw.url || raw.hls || (streams[0] && (streams[0].url || streams[0].streamUrl)));
  const cats = Array.isArray(raw.categories) ? raw.categories.map(s).filter(Boolean) : [];
  return {
    id, name,
    logo: s(raw.logo || raw.icon || raw.image),
    country: s(raw.country || raw.countryName || raw.countryCode),
    category: s(raw.category) || cats[0] || "General",
    streamUrl,
  };
}
const tvList = (data: unknown) => arr(data).map(tvChannel).filter((c): c is TvChannel => Boolean(c));

export async function tvFeatured(): Promise<TvChannel[]> {
  try { return tvList(await beraGet("/api/tv/featured")); } catch { return []; }
}
export async function tvChannels(input: { q?: string; country?: string; category?: string; page?: number }): Promise<TvChannel[]> {
  const params = new URLSearchParams();
  if (input.country) params.set("country", input.country);
  if (input.category) params.set("category", input.category);
  params.set("page", String(input.page || 1));
  params.set("limit", "60");
  const path = input.q
    ? `/api/tv/channels/search?q=${encodeURIComponent(input.q)}`
    : `/api/tv/channels?${params.toString()}`;
  return tvList(await beraGet(path));
}
export async function tvCountries(): Promise<{ code: string; name: string; count: number }[]> {
  const data = await beraGet("/api/tv/countries");
  return arr(data).map((c) => ({
    code: s(c.code || c.countryCode || c.id),
    name: s(c.name || c.country) || s(c.code),
    count: Number(c.count || c.channels || 0) || 0,
  })).filter((c) => c.code).sort((a, b) => (a.code === "KE" ? -1 : b.code === "KE" ? 1 : b.count - a.count));
}
export async function tvCategories(): Promise<string[]> {
  const data = await beraGet("/api/tv/categories");
  const names = arr(data).map((c) => s(c.name || c.category || c.id)).filter(Boolean);
  const flat = Array.isArray((data as Record<string, unknown>).categories)
    ? ((data as Record<string, unknown>).categories as unknown[]).map(s).filter(Boolean) : [];
  return [...new Set([...names, ...flat])];
}
export async function tvStream(id: string): Promise<{ url: string; verified: boolean }> {
  const data = await beraGet(`/api/tv/channels/${encodeURIComponent(id)}/stream`);
  const streams = arr(data.streams || data);
  const url = s(data.streamUrl || data.url || data.hls || (streams[0] && (streams[0].url || streams[0].streamUrl)));
  return { url, verified: data.verified === true || (streams[0] && streams[0].verified === true) || Boolean(url) };
}

export interface FootballMatch {
  id: string; home: string; away: string; homeLogo: string; awayLogo: string;
  homeScore: string; awayScore: string; league: string; country: string;
  startTime: number; live: boolean; ended: boolean; status: string;
}
function footballMatch(raw: Record<string, unknown>): FootballMatch | null {
  const home = (raw.home && typeof raw.home === "object" ? raw.home : {}) as Record<string, unknown>;
  const away = (raw.away && typeof raw.away === "object" ? raw.away : {}) as Record<string, unknown>;
  const homeName = s(raw.homeName || home.name || raw.team1);
  const awayName = s(raw.awayName || away.name || raw.team2);
  const id = s(raw.id || raw.matchId);
  if (!id || !homeName || !awayName) return null;
  const startRaw = raw.startTime || raw.kickoff || raw.date || raw.time;
  const startTime = typeof startRaw === "number" ? (startRaw < 1e11 ? startRaw * 1000 : startRaw) : Date.parse(s(startRaw)) || 0;
  const status = s(raw.status || raw.state);
  const live = raw.live === true || /live|in.?play|1h|2h|ht/i.test(status);
  return {
    id, home: homeName, away: awayName,
    homeLogo: s(home.logo || home.icon || raw.homeLogo),
    awayLogo: s(away.logo || away.icon || raw.awayLogo),
    homeScore: s(raw.homeScore ?? home.score), awayScore: s(raw.awayScore ?? away.score),
    league: s(raw.league || raw.competition), country: s(raw.country),
    startTime, live, ended: raw.ended === true || /ft|ended|finished/i.test(status), status,
  };
}
const footballList = (data: unknown) => {
  // fixtures may nest matches under league groups
  const direct = arr(data).map(footballMatch).filter((m): m is FootballMatch => Boolean(m));
  if (direct.length) return direct;
  const nested: FootballMatch[] = [];
  for (const group of arr(data)) {
    for (const m of arr(group.matches || group.fixtures)) {
      const parsed = footballMatch({ ...m, league: m.league || group.league || group.name, country: m.country || group.country });
      if (parsed) nested.push(parsed);
    }
  }
  return nested;
};

export async function footballToday(date: string): Promise<FootballMatch[]> {
  const data = await beraGet(`/api/sports/fixtures?date=${encodeURIComponent(date)}`);
  return footballList(data).sort((a, b) => a.startTime - b.startTime);
}
export async function footballLive(): Promise<FootballMatch[]> {
  try { return footballList(await beraGet("/api/sports/live")); } catch { return []; }
}
export async function footballStreams(id: string, home: string, away: string): Promise<{ name: string; url: string }[]> {
  const params = new URLSearchParams();
  if (home) params.set("home", home);
  if (away) params.set("away", away);
  const data = await beraGet(`/api/sports/match/${encodeURIComponent(id)}/streams?${params.toString()}`);
  return arr(data.streams || data.channels || data)
    .map((c) => ({ name: s(c.name || c.title) || "Stream", url: s(c.url || c.streamUrl || c.hls) }))
    .filter((c) => c.url.includes(".m3u8"));
}
