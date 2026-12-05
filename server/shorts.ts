import crypto from "node:crypto";
import type { CategoryItem, CategoryPage, MovieTitle, ShortEpisode, ShortItem } from "../shared/moviebox";

// KeithFlix-parity client for the MovieBox mobile BFF (api3.aoneroom.com).
// Requests are signed with the provider gateway signature (HMAC-MD5) exactly
// like the official mobile clients. NOTE: the provider region-gates this API
// by the caller's IP ("Service not available in current region", HTTP 403) —
// when that happens the functions below return empty results so the app can
// hide the sections instead of showing errors or fake content.
const MOBILE_BASE = "https://api3.aoneroom.com";
const GATEWAY_SECRET = "76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O";
const SITE = "https://moviebox.ph";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const APP_UID = crypto.randomUUID();

function text(value: unknown): string { return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim(); }
function number(value: unknown): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function md5(value: string): string { return crypto.createHash("md5").update(value, "utf8").digest("hex"); }

function imageUrl(value: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const raw = value[key];
    const candidate = raw && typeof raw === "object" ? text((raw as Record<string, unknown>).url) : text(raw);
    if (candidate.startsWith("//")) return `https:${candidate}`;
    if (candidate.startsWith("http")) return candidate;
  }
  return "";
}

function canonicalPath(url: URL): string {
  const params = [...url.searchParams.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return url.pathname + (params.length ? `?${params.map(([key, value]) => `${key}=${value}`).join("&")}` : "");
}

function gatewaySignature(method: string, url: URL, body: string | null): string {
  const timestamp = Date.now();
  const lines = [
    method.toUpperCase(),
    "application/json",
    body ? "application/json; charset=utf-8" : "",
    body ? String(Buffer.byteLength(body)) : "",
    String(timestamp),
    body ? md5(body) : "",
    canonicalPath(url),
  ];
  const mac = crypto.createHmac("md5", Buffer.from(GATEWAY_SECRET, "base64")).update(lines.join("\n"), "utf8").digest("base64");
  return `${timestamp}|2|${mac}`;
}

function mobileHeaders(method: string, url: URL, body: string | null): Record<string, string> {
  const timestamp = String(Date.now());
  return {
    accept: "application/json",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    "x-request-lang": "en",
    "x-no-high-risk-restrict": "0",
    "x-vip-restrict": "1",
    "x-u-aid": APP_UID,
    referer: `${SITE}/`,
    origin: SITE,
    "user-agent": USER_AGENT,
    "x-client-token": `${timestamp},${md5([...timestamp].reverse().join(""))}`,
    "x-tr-signature": gatewaySignature(method, url, body),
    ...(body ? { "content-type": "application/json; charset=utf-8" } : {}),
  };
}

async function mobileCall(method: "GET" | "POST", path: string, params: Record<string, string | number | undefined> = {}, body: Record<string, unknown> | null = null): Promise<Record<string, unknown> | null> {
  const url = new URL(path, MOBILE_BASE);
  url.searchParams.set("host", "moviebox.ph");
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value));
  const bodyText = body ? JSON.stringify(body) : null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, { method, headers: mobileHeaders(method, url, bodyText), body: bodyText ?? undefined, signal: controller.signal });
    if (response.status === 403) return null; // Region gate: caller hides the section.
    if (!response.ok) throw new Error(`Mobile provider failed (HTTP ${response.status}).`);
    const payload = await response.json() as Record<string, unknown>;
    if (Number(payload.code ?? -1) !== 0) return null;
    return (payload.data as Record<string, unknown> | undefined) ?? {};
  } finally {
    clearTimeout(timer);
  }
}

function parseShort(value: Record<string, unknown>): ShortItem | null {
  const subject = value.subject && typeof value.subject === "object" ? value.subject as Record<string, unknown> : value;
  const id = text(subject.subjectId) || text(value.subjectId) || text(subject.id) || text(value.id);
  const title = text(subject.title) || text(value.title);
  if (!id || !title) return null;
  const tags = Array.isArray(subject.tags) ? subject.tags.map(text).filter(Boolean) : Array.isArray(subject.genre) ? genreList(subject.genre) : genreList(subject.genre);
  return {
    id,
    title,
    cover: imageUrl(subject, "cover", "poster", "thumbnail") || imageUrl(value, "cover", "poster"),
    description: text(subject.description) || text(value.description),
    episodesTotal: number(subject.episodeCount ?? subject.totalEpisode ?? subject.episodes ?? value.episodeCount),
    score: text(subject.imdbRatingValue ?? subject.score ?? value.imdbRatingValue),
    tags,
  };
}

function genreList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return text(value).split(/[|,]/).map((item) => item.trim()).filter(Boolean);
}

function collectShorts(data: Record<string, unknown> | null): ShortItem[] {
  if (!data) return [];
  const seen = new Set<string>();
  const output: ShortItem[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { for (const child of value) visit(child); return; }
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const parsed = parseShort(record);
      if (parsed && !seen.has(parsed.id)) { seen.add(parsed.id); output.push(parsed); return; }
      for (const child of Object.values(record)) visit(child);
    }
  };
  visit(data.items ?? data.list ?? data);
  return output;
}

export async function shortsFeed(kind: "latest" | "trending", page = 1, perPage = 8): Promise<ShortItem[]> {
  if (kind === "latest") {
    return collectShorts(await mobileCall("GET", "/wefeed-mobile-bff/shorts/new-release", { page, perPage }));
  }
  return collectShorts(await mobileCall("POST", "/wefeed-mobile-bff/shorts/most-trending", {}, { page: String(page), perPage, sessionId: "", deepLink: "", latest_events: [] }));
}

export async function shortInfo(subjectId: string): Promise<ShortItem | null> {
  const data = await mobileCall("GET", "/wefeed-mobile-bff/shorts/get-info", { subjectId });
  const [first] = collectShorts(data);
  return first ?? null;
}

export async function shortEpisodes(subjectId: string, start = 0, end = 100): Promise<ShortEpisode[]> {
  const data = await mobileCall("GET", "/wefeed-mobile-bff/shorts/mini-list", { subjectId, startPosition: start, endPosition: end, pagerMode: "1" });
  if (!data) return [];
  const output: ShortEpisode[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { for (const child of value) visit(child); return; }
    if (value && typeof value === "object") {
      const item = value as Record<string, unknown>;
      const number_ = number(item.ep ?? item.episode ?? item.number);
      const id = text(item.miniId) || text(item.id) || text(item.videoId);
      const videoUrl = text(item.videoUrl) || text(item.url);
      if (number_ > 0 && (id || videoUrl)) {
        const epSubjectId = text(item.subjectId) || text(item.subjectID) || subjectId;
        const key = `${epSubjectId}:${number(item.se ?? item.season) || 1}:${number_}:${id}`;
        if (!seen.has(key)) {
          seen.add(key);
          output.push({
            id: id || `${epSubjectId}-${number_}`,
            subjectId: epSubjectId,
            season: number(item.se ?? item.season) || 1,
            number: number_,
            title: text(item.title) || `Episode ${number_}`,
            cover: imageUrl(item, "thumbnail", "cover", "image", "firstFrame"),
            videoUrl,
          });
        }
        return;
      }
      for (const child of Object.values(item)) visit(child);
    }
  };
  visit(data);
  return output.sort((a, b) => a.season - b.season || a.number - b.number);
}

export async function categoryFilters(tabId = 0): Promise<{ channelId: number; items: CategoryItem[] }> {
  const data = await mobileCall("GET", "/wefeed-mobile-bff/subject-api/filter-items", { tabId });
  if (!data) return { channelId: 0, items: [] };
  const typeList = Array.isArray(data.typeList) ? data.typeList : [];
  const items: CategoryItem[] = [];
  let channelId = 0;
  for (const raw of typeList) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (!channelId) channelId = number(item.channelId);
    const name = text(item.name) || text(item.title);
    const id = number(item.id ?? item.channelId);
    if (name) items.push({ id, name });
  }
  return { channelId, items };
}

export async function categoryList(tabId = 0, page = 1, perPage = 12): Promise<CategoryPage> {
  const { channelId } = await categoryFilters(tabId);
  if (!channelId) return { items: [], hasMore: false, page, totalCount: 0 };
  const data = await mobileCall("POST", "/wefeed-mobile-bff/subject-api/list", {}, { page, perPage, channelId: String(channelId) });
  if (!data) return { items: [], hasMore: false, page, totalCount: 0 };
  const pager = data.pager && typeof data.pager === "object" ? data.pager as Record<string, unknown> : {};
  const items: MovieTitle[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { for (const child of value) visit(child); return; }
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const subject = record.subject && typeof record.subject === "object" ? record.subject as Record<string, unknown> : record;
      const id = text(subject.subjectId) || text(record.subjectId);
      const title = text(subject.title);
      if (id && title && !seen.has(id)) {
        seen.add(id);
        const subjectType = text(subject.subjectType);
        items.push({
          id,
          title,
          cover: imageUrl(subject, "cover", "poster", "thumbnail"),
          backdrop: imageUrl(subject, "stills", "backdrop"),
          year: text(subject.releaseDate).slice(0, 4),
          rating: text(subject.imdbRatingValue),
          description: text(subject.description),
          genre: genreList(subject.genre).join(", "),
          isSeries: subjectType === "2" || subjectType === "7",
          hasResource: subject.hasResource !== false,
        });
        return;
      }
      for (const child of Object.values(record)) visit(child);
    }
  };
  visit(data.items ?? data.list ?? data);
  return { items, hasMore: pager.hasMore === true, page: number(pager.page) || page, totalCount: number(pager.totalCount) };
}
