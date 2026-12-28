import type {
  ActorPage as ActorPageType,
  ActorProfile as ActorProfileType,
  HomeSection,
  MovieDetail,
  MovieHome,
  MoviePlayback,
  MovieStream,
  MovieSubtitle,
  MovieTitle,
} from "../shared/moviebox";

const API_BASE = "https://h5.aoneroom.com";
const BFF_BASE = "https://h5-api.aoneroom.com";
const SITE = "https://moviebox.ph";
const PLAYBACK_HOSTS = [
  "https://123movienow.cc",
  SITE,
  "https://movie-box.co",
  "https://moviebox.net",
  "https://filmboom.top",
];
const PLAYBACK_PATHS = ["/wefeed-h5api-bff/subject/play", "/wefeed-h5api-bff/subject/download"];
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const REQUEST_TIMEOUT_MS = 30_000;

let cookies = new Map<string, string>();
let sessionReadyAt = 0;
let requestCount = 0;
let bffToken = "";
let bffTokenExpiresAt = 0;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function imageUrl(value: Record<string, unknown> | undefined, ...keys: string[]): string {
  if (!value) return "";
  for (const key of keys) {
    const raw = value[key];
    const candidate = raw && typeof raw === "object" ? text((raw as Record<string, unknown>).url) : text(raw);
    if (candidate.startsWith("//")) return `https:${candidate}`;
    if (candidate.startsWith("http")) return candidate;
  }
  return "";
}

function cookieHeader(): string {
  return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

function mergeCookies(response: Response): void {
  const header = typeof (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === "function"
    ? (response.headers as Headers & { getSetCookie: () => string[] }).getSetCookie().join("; ")
    : response.headers.get("set-cookie") ?? "";
  for (const item of header.split(/,(?=[^;,]+=)/)) {
    const first = item.split(";", 1)[0];
    const index = first.indexOf("=");
    if (index > 0) cookies.set(first.slice(0, index).trim(), first.slice(index + 1).trim());
  }
}

function legacyHeaders(referer = `${API_BASE}/`): Record<string, string> {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "cache-control": "no-cache",
    pragma: "no-cache",
    "user-agent": USER_AGENT,
    referer,
    origin: API_BASE,
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    ...(cookieHeader() ? { cookie: cookieHeader() } : {}),
  };
}

function bffHeaders(): Record<string, string> {
  return {
    accept: "application/json",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    "x-request-lang": "en",
    referer: `${SITE}/`,
    origin: SITE,
    "user-agent": USER_AGENT,
  };
}

function bffPlayHeaders(referer: string, sameOrigin: boolean): Record<string, string> {
  return {
    accept: "application/json",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "cache-control": "no-cache",
    pragma: "no-cache",
    "sec-ch-ua": '"Chromium";v="139", "Not;A=Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Linux"',
    "sec-fetch-site": sameOrigin ? "same-origin" : "cross-site",
    "sec-fetch-mode": "cors",
    "sec-fetch-dest": "empty",
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    referer,
    "user-agent": USER_AGENT,
  };
}

function withQuery(base: string, path: string, params?: Record<string, string | number | undefined>): string {
  const url = new URL(path, base);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && String(value) !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function request(url: string, init: RequestInit = {}, attempts = 3, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (![408, 429, 500, 502, 503, 504].includes(response.status) || attempt === attempts) return response;
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 * 2 ** attempt)));
    } catch (error) {
      lastError = error;
      if (attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 * 2 ** attempt)));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Provider request failed");
}

async function jsonResponse(response: Response, name: string): Promise<Record<string, unknown>> {
  const body = await response.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(body) as Record<string, unknown>;
  } catch {
    throw new Error(`${name} returned an invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(`${name} failed (HTTP ${response.status})`);
  return parsed;
}

function unwrap(payload: Record<string, unknown>, name: string): Record<string, unknown> {
  const code = Number(payload.code ?? -1);
  if (code === 0) return (payload.data as Record<string, unknown> | undefined) ?? {};
  const message = text(payload.message);
  throw new Error(message || `${name} returned code ${code}.`);
}

async function ensureLegacySession(force = false): Promise<void> {
  const now = Date.now();
  if (!force && sessionReadyAt > now - 1_500_000 && requestCount < 200) return;
  cookies.clear();
  const response = await request(withQuery(API_BASE, "/wefeed-h5-bff/app/get-latest-app-pkgs", { app_name: "moviebox" }), { headers: legacyHeaders() });
  mergeCookies(response);
  sessionReadyAt = Date.now();
  requestCount = 0;
}

async function legacyGet(path: string, params?: Record<string, string | number | undefined>, referer?: string, retrySession = true, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Record<string, unknown>> {
  await ensureLegacySession();
  requestCount += 1;
  const response = await request(withQuery(API_BASE, path, params), { headers: legacyHeaders(referer) }, 3, timeoutMs);
  mergeCookies(response);
  if ((response.status === 401 || response.status === 403) && retrySession) {
    await ensureLegacySession(true);
    return legacyGet(path, params, referer, false, timeoutMs);
  }
  return unwrap(await jsonResponse(response, "MovieBox"), "MovieBox");
}

function tokenFromResponse(response: Response): string {
  const xUser = response.headers.get("x-user");
  if (xUser) {
    try {
      const parsed = JSON.parse(xUser) as Record<string, unknown>;
      if (text(parsed.token)) return text(parsed.token);
    } catch {
      // Continue to cookie fallback.
    }
  }
  const cookie = response.headers.get("set-cookie") ?? "";
  const match = cookie.match(/(?:^|[,;]\s*)token=([^;,]+)/);
  return match?.[1] ?? "";
}

function jwtExpiry(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { exp?: number };
    if (payload.exp) return payload.exp * 1000;
  } catch {
    // Use a conservative one-hour fallback.
  }
  return Date.now() + 3_600_000;
}

async function ensureBffToken(force = false): Promise<string> {
  if (!force && bffToken && Date.now() < bffTokenExpiresAt - 300_000) return bffToken;
  const response = await request(withQuery(BFF_BASE, "/wefeed-h5api-bff/subject/search-suggest"), {
    method: "POST",
    headers: { ...bffHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ keyword: "", perPage: 0 }),
  });
  const token = tokenFromResponse(response);
  if (!token) throw new Error(`Couldn't get a search token from MovieBox (HTTP ${response.status}).`);
  bffToken = token;
  bffTokenExpiresAt = jwtExpiry(token);
  return token;
}

async function bffGet(path: string, params?: Record<string, string | number | undefined>): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await ensureBffToken(attempt > 0);
    const response = await request(withQuery(BFF_BASE, path, params), { headers: { ...bffHeaders(), authorization: `Bearer ${token}` } }, 1, 12_000);
    if ((response.status === 401 || response.status === 403) && attempt === 0) continue;
    return unwrap(await jsonResponse(response, "MovieBox"), "MovieBox");
  }
  throw new Error("MovieBox request failed. Please try again.");
}

export async function bffPost(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await ensureBffToken(attempt > 0);
    const response = await request(withQuery(BFF_BASE, path), {
      method: "POST",
      headers: { ...bffHeaders(), authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }, 1, 12_000);
    if ((response.status === 400 || response.status === 401 || response.status === 403) && attempt === 0) continue;
    return unwrap(await jsonResponse(response, "MovieBox"), "MovieBox");
  }
  throw new Error("MovieBox request failed. Please try again.");
}

function genreText(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(", ");
  return text(value);
}

function parseTitle(value: Record<string, unknown>): MovieTitle | null {
  const nested = value.subject && typeof value.subject === "object" ? value.subject as Record<string, unknown> : undefined;
  const id = text(value.subjectId) || text(nested?.subjectId);
  const title = text(value.title) || text(nested?.title);
  if (!id || !title) return null;
  const releaseDate = text(value.releaseDate) || text(nested?.releaseDate);
  const trailer = value.trailer && typeof value.trailer === "object" ? value.trailer as Record<string, unknown> : undefined;
  const videoAddress = trailer?.videoAddress && typeof trailer.videoAddress === "object" ? trailer.videoAddress as Record<string, unknown> : undefined;
  const subjectType = text(value.subjectType) || text(nested?.subjectType);
  return {
    id,
    title,
    cover: imageUrl(value, "cover", "poster", "thumbnail") || imageUrl(nested, "cover", "poster") || imageUrl(value, "image"),
    backdrop: imageUrl(value, "stills", "backdrop", "banner", "bannerImage", "image") || imageUrl(nested, "stills", "backdrop"),
    year: releaseDate.slice(0, 4),
    rating: text(value.imdbRatingValue) || text(nested?.imdbRatingValue),
    description: text(value.description) || text(value.subtitle) || text(nested?.description) || text(nested?.subtitle),
    genre: genreText(value.genre ?? nested?.genre),
    isSeries: subjectType === "2" || subjectType === "7",
    hasResource: value.hasResource == null ? nested?.hasResource !== false : value.hasResource !== false,
    ...(videoAddress ? { trailer: text(videoAddress.url) } : {}),
  } as MovieTitle;
}

function collectTitles(value: unknown, output: MovieTitle[] = [], seen = new Set<string>()): MovieTitle[] {
  if (Array.isArray(value)) {
    for (const child of value) collectTitles(child, output, seen);
  } else if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const title = parseTitle(record);
    if (title && !seen.has(title.id)) {
      seen.add(title.id);
      output.push(title);
    } else {
      for (const child of Object.values(record)) collectTitles(child, output, seen);
    }
  }
  return output;
}

function directTitles(value: unknown): MovieTitle[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.map((item) => item && typeof item === "object" ? parseTitle(item as Record<string, unknown>) : null).filter((item): item is MovieTitle => Boolean(item && !seen.has(item.id) && seen.add(item.id)));
}

export function parseHome(data: Record<string, unknown>): MovieHome {
  const hero: MovieTitle[] = [];
  const sections: HomeSection[] = [];
  const operatingList = Array.isArray(data.operatingList) ? data.operatingList : [];
  for (const item of operatingList) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const type = text(record.type).toUpperCase();
    if (type === "BANNER") {
      const banner = record.banner && typeof record.banner === "object" ? record.banner as Record<string, unknown> : undefined;
      hero.push(...directTitles(banner?.items).filter((title) => !/premium|download|vip/i.test(title.title)));
      continue;
    }
    if (type === "SPORT_LIVE" || type === "FILTER") continue;
    const subjects = directTitles(record.subjects);
    if (subjects.length >= (type === "APPOINTMENT_LIST" ? 1 : 2)) {
      sections.push({ title: text(record.title) || text(record.name) || "More to watch", comingSoon: type === "APPOINTMENT_LIST", items: subjects });
    }
  }
  if (!hero.length && !sections.length) {
    const all = collectTitles(data);
    sections.push({ title: "Popular", comingSoon: false, items: all });
  }
  return { hero: [...new Map(hero.map((item) => [item.id, item])).values()], sections };
}

function parseStream(value: Record<string, unknown>, fallbackFormat = ""): MovieStream | null {
  const url = text(value.url);
  if (!url) return null;
  // MovieBox anti-scraper placeholder ("App Upgrade Notice" MP4 on
  // macdn.../other/...) is not a stream — never offer it for play/download.
  if (/macdn\.aoneroom\.com\/other\//i.test(url)) return null;
  const quality = text(value.resolutions) || text(value.resolution) || text(value.quality);
  const resolution = Number((quality.match(/\d{3,4}/) ?? ["0"])[0]);
  const format = text(value.format) || fallbackFormat.toUpperCase();
  return { id: text(value.id) || url, url, label: resolution > 0 ? `${resolution}p` : format || "Auto", format, resolution, size: Number(value.size ?? 0) };
}

function parseStreams(data: Record<string, unknown>): MovieStream[] {
  const streams: MovieStream[] = [];
  const seen = new Set<string>();
  for (const key of ["streams", "downloads", "hls", "dash"]) {
    const values = Array.isArray(data[key]) ? data[key] : [];
    for (const value of values) {
      if (!value || typeof value !== "object") continue;
      const stream = parseStream(value as Record<string, unknown>, key);
      if (stream && !seen.has(stream.url)) { seen.add(stream.url); streams.push(stream); }
    }
  }
  return streams.sort((a, b) => a.resolution - b.resolution);
}

function parseSubtitles(data: Record<string, unknown>): MovieSubtitle[] {
  const captions = Array.isArray(data.captions) ? data.captions : [];
  return captions.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const record = value as Record<string, unknown>;
    const url = text(record.url);
    if (!url) return [];
    const code = text(record.lan);
    return [{ url, code, language: text(record.lanName) || code || "Subtitles" }];
  });
}

export async function home(): Promise<MovieHome> {
  let data: Record<string, unknown>;
  try {
    data = await bffGet("/wefeed-h5api-bff/home", { host: "moviebox.ph" });
  } catch {
    data = await legacyGet("/wefeed-h5-bff/web/home");
  }
  return parseHome(data);
}

export async function trending(page = 1, perPage = 30): Promise<MovieTitle[]> {
  try {
    return collectTitles(await legacyGet("/wefeed-h5-bff/web/subject/trending", { page, perPage }));
  } catch {
    const data = await home();
    return data.sections.flatMap((section) => section.items);
  }
}

export async function search(keyword: string, page = 1, perPage = 30): Promise<MovieTitle[]> {
  const data = await bffPost("/wefeed-h5api-bff/subject/search", { keyword: keyword.trim(), page: Math.max(1, page), perPage: Math.min(50, Math.max(perPage, 20)), subjectType: 0 });
  return collectTitles(data);
}

function parseStaff(value: unknown): MovieDetail["cast"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const staffId = text(record.staffId);
    const name = text(record.name);
    if (!staffId || !name) return [];
    return [{
      staffId,
      name,
      character: text(record.character),
      avatar: imageUrl(record, "avatarUrl", "avatar"),
      detailPath: text(record.detailPath),
      staffType: Number(record.staffType ?? 0),
    }];
  });
}

function detailFrom(subjectId: string, primary?: Record<string, unknown>, secondary?: Record<string, unknown>): MovieDetail {
  const values = [secondary, primary].filter(Boolean) as Record<string, unknown>[];
  const first = values[0] ?? {};
  const base = parseTitle({ subjectId, ...first, ...(primary ?? {}) }) ?? {
    id: subjectId, title: "", cover: "", backdrop: "", year: "", rating: "", description: "", genre: "", isSeries: false, hasResource: true,
  };
  const seasons: MovieDetail["seasons"] = [];
  const episodes: MovieDetail["episodes"] = {};
  const resource = (secondary?.resource ?? primary?.resource) as Record<string, unknown> | undefined;
  const seasonValues = Array.isArray(resource?.seasons) ? resource.seasons : [];
  seasonValues.forEach((value, index) => {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    const season = Number(record.se ?? index + 1);
    const rawEpisodes = (record.episodes ?? record.epList ?? record.episodeList ?? record.list) as unknown;
    const parsedEpisodes = Array.isArray(rawEpisodes) ? rawEpisodes.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const ep = item as Record<string, unknown>;
      return [{ number: Number(ep.ep ?? ep.episode ?? ep.episodeNumber ?? ep.number ?? 0), title: text(ep.title) || text(ep.name) || text(ep.epName), image: imageUrl(ep, "still", "stills", "cover", "image", "thumbnail"), overview: text(ep.overview) || text(ep.description), minutes: Number(ep.minutes ?? ep.duration ?? ep.runtime ?? 0), rating: text(ep.imdbRatingValue) || text(ep.rating) || text(ep.voteAverage) }];
    }).filter((episode) => episode.number > 0) : [];
    const listedEpisodes = text(record.allEp).split(",").map(Number).filter((number) => number > 0);
    const availableEpisodes = parsedEpisodes.length ? parsedEpisodes : listedEpisodes.map((number) => ({ number, title: `Episode ${number}`, image: "", overview: "", minutes: 0, rating: "" }));
    const maxEpisode = Math.max(1, Number(record.maxEp ?? 0), ...availableEpisodes.map((episode) => episode.number));
    seasons.push({ season, maxEpisode });
    if (availableEpisodes.length) episodes[String(season)] = availableEpisodes;
  });
  if (base.isSeries && !seasons.length) seasons.push({ season: 1, maxEpisode: 1 });
  const related = values.flatMap((value) => collectTitles(value)).filter((title) => title.id !== subjectId).slice(0, 24);
  const genres = values.flatMap((value) => genreText(value.genre).split(/[|,]/).map((item) => item.trim()).filter(Boolean));
  const cast = values.flatMap((value) => parseStaff(value.stars));
  return { ...base, detailPath: values.map((value) => text(value.detailPath)).find(Boolean) ?? "", duration: values.map((value) => text(value.duration)).find(Boolean) ?? "", contentRating: values.map((value) => text(value.contentRating)).find(Boolean) ?? "", country: values.map((value) => text(value.countryName)).find(Boolean) ?? "", trailerUrl: values.map((value) => text(((value.trailer as Record<string, unknown> | undefined)?.videoAddress as Record<string, unknown> | undefined)?.url)).find(Boolean) ?? "", genres: [...new Set(genres)], cast, seasons, episodes, related };
}

export async function detail(subjectId: string): Promise<MovieDetail> {
  let legacy: Record<string, unknown> | undefined;
  try { legacy = await legacyGet("/wefeed-h5-bff/web/subject/detail", { subjectId }); } catch { /* BFF detail can still succeed. */ }
  const subject = legacy?.subject && typeof legacy.subject === "object" ? legacy.subject as Record<string, unknown> : undefined;
  let bff: Record<string, unknown> | undefined;
  const detailPath = text(subject?.detailPath);
  if (detailPath) {
    try { bff = await bffGet("/wefeed-h5api-bff/detail", { detailPath }); } catch { /* Keep legacy fields. */ }
  }
  if (!subject && !bff) throw new Error("Title not found.");
  const bffSubject = bff?.subject && typeof bff.subject === "object" ? bff.subject as Record<string, unknown> : undefined;
  const bffDetail = bffSubject ? { ...bffSubject, resource: bff?.resource ?? bffSubject.resource, stars: bff?.stars } : bff;
  const legacySubject = subject ? { ...subject, stars: legacy?.stars } : undefined;
  return detailFrom(subjectId, legacySubject, bffDetail);
}

function parseActorProfile(value: Record<string, unknown>): ActorProfileType {
  const rawTypes = value.staffType;
  const types = Array.isArray(rawTypes) ? rawTypes.map(text).filter(Boolean) : text(rawTypes) ? [text(rawTypes)] : [];
  return {
    staffId: text(value.staffId),
    name: text(value.name),
    avatar: imageUrl(value, "avatarUrl", "avatar"),
    description: text(value.description),
    types,
    birthDate: "",
    detailPath: text(value.detailPath),
  };
}

function findPerson(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const child of value) { const found = findPerson(child); if (found) return found; }
    return null;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record["@type"] === "Person") return record;
    for (const child of Object.values(record)) { const found = findPerson(child); if (found) return found; }
  }
  return null;
}

async function actorProfileFromPage(staffId: string, detailPath: string, fallbackName: string, fallbackAvatar: string): Promise<ActorProfileType | null> {
  if (!detailPath) return null;
  try {
    const response = await request(`${SITE}/actor/${detailPath}?id=${encodeURIComponent(staffId)}&page_from=starring_detail&type=${encodeURIComponent("/actor/detail")}`, {
      headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "accept-language": "en-GB,en-US;q=0.9,en;q=0.8", "user-agent": USER_AGENT, referer: `${SITE}/` },
    });
    if (!response.ok) return null;
    const html = await response.text();
    for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try {
        const person = findPerson(JSON.parse(block[1].trim()) as unknown);
        if (!person) continue;
        const image = person.image && typeof person.image === "object" ? text((person.image as Record<string, unknown>).url) : text(person.image);
        return {
          staffId,
          name: text(person.name) || fallbackName,
          avatar: image || fallbackAvatar,
          description: text(person.description),
          types: [],
          birthDate: text(person.birthDate),
          detailPath,
        };
      } catch { /* Try the next block. */ }
    }
  } catch { /* Profile page is optional; titles still load. */ }
  return null;
}

export async function actor(staffId: string, name = "", page = 1, perPage = 30, detailPath = "", avatar = ""): Promise<ActorPageType> {
  const [listData, relatedData, profile] = await Promise.all([
    bffGet("/wefeed-h5api-bff/staff/subject-list", { staffId, page, perPage }),
    page === 1 ? bffGet("/wefeed-h5api-bff/staff/staff-related", { staffId }).catch(() => ({} as Record<string, unknown>)) : Promise.resolve({} as Record<string, unknown>),
    page === 1 ? actorProfileFromPage(staffId, detailPath, name, avatar) : Promise.resolve(null),
  ]);
  const pager = listData.pager && typeof listData.pager === "object" ? listData.pager as Record<string, unknown> : {};
  const titles = directTitles(Array.isArray(listData.items) ? listData.items : []);
  const relatedItems = Array.isArray(relatedData.items) ? relatedData.items : [];
  const related = relatedItems.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const parsed = parseActorProfile(item as Record<string, unknown>);
    return parsed.staffId && parsed.name ? [parsed] : [];
  });
  return {
    profile: profile ?? (name ? { staffId, name, avatar, description: "", types: [], birthDate: "", detailPath } : null),
    titles,
    titlesTotal: Number(pager.totalCount ?? titles.length),
    hasMoreTitles: pager.hasMore === true,
    related: related.filter((item) => item.staffId !== staffId),
  };
}

let lastGoodPlaybackHost = "";

async function probePlaybackHost(host: string, subjectId: string, resolvedPath: string, season: number, episode: number): Promise<MovieStream[]> {
  const pageUrl = withQuery(host, `/spa/videoPlayPage/movies/${resolvedPath}`, { id: subjectId, detailSe: season || undefined, detailEp: episode || undefined, lang: "en" });
  const probePath = async (path: string): Promise<MovieStream[]> => {
    try {
      const response = await request(withQuery(host, path, { subjectId, se: season, ep: episode, detailPath: resolvedPath, _: Date.now() }), { headers: { ...bffPlayHeaders(pageUrl, true), cookie: `uuid=${crypto.randomUUID()}` } }, 0, 6_000);
      if (!response.ok) return [];
      const data = unwrap(await jsonResponse(response, "Playback"), "Playback");
      return parseStreams(data);
    } catch { return []; }
  };
  const results = await Promise.all(PLAYBACK_PATHS.map(probePath));
  return results.find((list) => list.length > 0) ?? [];
}

async function probeAllHosts(subjectId: string, resolvedPath: string, season: number, episode: number): Promise<MovieStream[]> {
  const orderedHosts = lastGoodPlaybackHost && PLAYBACK_HOSTS.includes(lastGoodPlaybackHost)
    ? [lastGoodPlaybackHost, ...PLAYBACK_HOSTS.filter((host) => host !== lastGoodPlaybackHost)]
    : PLAYBACK_HOSTS;
  let streams: MovieStream[] = await probePlaybackHost(orderedHosts[0], subjectId, resolvedPath, season, episode);
  if (streams.length) {
    lastGoodPlaybackHost = orderedHosts[0];
    return streams;
  }
  if (orderedHosts.length > 1) {
    const probed = await Promise.all(orderedHosts.slice(1).map((host) => probePlaybackHost(host, subjectId, resolvedPath, season, episode)));
    const hit = probed.findIndex((list) => list.length > 0);
    if (hit >= 0) {
      lastGoodPlaybackHost = orderedHosts[hit + 1];
      return probed[hit];
    }
  }
  return [];
}

export async function playback(subjectId: string, detailPath: string, season = 0, episode = 0): Promise<MoviePlayback> {
  let resolvedPath = detailPath;
  if (!resolvedPath) {
    const legacy = await legacyGet("/wefeed-h5-bff/web/subject/detail", { subjectId });
    const subject = legacy.subject && typeof legacy.subject === "object" ? legacy.subject as Record<string, unknown> : undefined;
    resolvedPath = text(subject?.detailPath);
  }
  // Fast probing: the last host that worked goes first (6s, no retries);
  // if it fails, the remaining hosts are probed in parallel so the whole
  // lookup is capped at seconds instead of minutes of serial timeouts.
  // "Season 0" titles are usually movies whose resource lives at se=0/ep=0
  // even when the catalogue dresses them up with an episode number, so
  // that combination is probed first for them.
  let streams: MovieStream[] = [];
  if (season === 0 && episode > 0) {
    streams = await probeAllHosts(subjectId, resolvedPath, 0, 0);
    if (!streams.length) streams = await probeAllHosts(subjectId, resolvedPath, season, episode);
  } else {
    streams = await probeAllHosts(subjectId, resolvedPath, season, episode);
    if (!streams.length && (season > 0 || episode > 0)) {
      // Some titles keep their resource at se=0/ep=0 regardless of the
      // requested episode — retry there before giving up, exactly like
      // the provider's own clients do.
      streams = await probeAllHosts(subjectId, resolvedPath, 0, 0);
    }
  }
  if (!streams.length) {
    for (const path of ["/wefeed-h5-bff/web/subject/play", "/wefeed-h5-bff/web/subject/download"]) {
      try { streams = parseStreams(await legacyGet(path, { subjectId, se: season, ep: episode, _: Date.now() }, `${API_BASE}/movies/${resolvedPath}`, true, 12_000)); if (streams.length) break; } catch { /* Try fallback. */ }
    }
  }
  if (!streams.length) throw new Error("No video is available for this title.");
  const firstId = streams.find((stream) => stream.id)?.id;
  let subtitles: MovieSubtitle[] = [];
  if (firstId) {
    try { subtitles = parseSubtitles(await bffGet("/wefeed-h5api-bff/subject/caption", { format: "MP4", id: firstId, subjectId, detailPath: resolvedPath })); } catch { /* Captions are optional. */ }
  }
  return { streams, subtitles };
}
