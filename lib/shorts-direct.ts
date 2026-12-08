/**
 * Phone-direct short-drama catalogue client.
 *
 * The provider region-gates the mobile BFF by caller IP: our servers get
 * HTTP 403 ("Service not available in current region"), while Bera's phone
 * in Kenya gets the full catalogue (proven by the ui-v16 probe, 2026-12-08).
 * So the Drama tab fetches new releases / most trending / category shorts
 * directly from the phone with the same signed requests the official mobile
 * clients make, merges them (English-filtered, de-duplicated) with the
 * server "Trending Short Drama" row, and falls back to that server row
 * whenever the phone-direct path fails — never an empty tab.
 *
 * Episode playback for phone-discovered series resolves phone-direct first
 * (shorts/get-info + shorts/mini-list, which can carry direct video URLs),
 * then through the existing Cinemax detail/playback path. Unplayable series
 * are skipped by the feed instead of hanging it.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

import type { DramaDetail, DramaSeries } from "./drama-queue";
import { dramaMatchesQuery } from "./drama-search";
import { fetchMovieDetail } from "./moviebox-client";

const MOBILE_BASE = "https://api3.aoneroom.com";
const SITE = "https://moviebox.ph";
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

// Provider gateway signing material, same as server/shorts.ts. The phone
// signs locally; it is provider client material, not a user credential.
const GATEWAY_SECRET = "76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O";


const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000),
);

export function utf8Bytes(value: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    let code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

function leftRotate(value: number, shift: number): number {
  return (value << shift) | (value >>> (32 - shift));
}

export function md5Bytes(input: number[]): number[] {
  const bytes = [...input];
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  // JavaScript numbers are exact for the message lengths used here.
  let length = bitLength;
  for (let i = 0; i < 8; i += 1) {
    bytes.push(length % 256);
    length = Math.floor(length / 256);
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const words: number[] = [];
    for (let i = 0; i < 16; i += 1) {
      const j = chunk + i * 4;
      words.push(bytes[j] | (bytes[j + 1] << 8) | (bytes[j + 2] << 16) | (bytes[j + 3] << 24));
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i += 1) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const temp = d;
      d = c;
      c = b;
      const sum = (a + f + MD5_K[i] + words[g]) | 0;
      b = (b + leftRotate(sum, MD5_S[i])) | 0;
      a = temp;
    }

    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  const output: number[] = [];
  for (const word of [a0, b0, c0, d0]) {
    output.push(word & 0xff, (word >>> 8) & 0xff, (word >>> 16) & 0xff, (word >>> 24) & 0xff);
  }
  return output;
}

function bytesToHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function md5Hex(value: string): string {
  return bytesToHex(md5Bytes(utf8Bytes(value)));
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64Decode(value: string): number[] {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const output: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = BASE64.indexOf(clean[i]);
    const b = BASE64.indexOf(clean[i + 1] ?? "A");
    const c = clean[i + 2] === "=" || clean[i + 2] === undefined ? -1 : BASE64.indexOf(clean[i + 2]);
    const d = clean[i + 3] === "=" || clean[i + 3] === undefined ? -1 : BASE64.indexOf(clean[i + 3]);
    output.push(((a << 2) | (b >> 4)) & 0xff);
    if (c >= 0) output.push((((b & 0x0f) << 4) | (c >> 2)) & 0xff);
    if (d >= 0) output.push((((c & 0x03) << 6) | d) & 0xff);
  }
  return output;
}

export function base64Encode(bytes: number[]): string {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    output += BASE64[a >> 2];
    output += BASE64[((a & 0x03) << 4) | ((b ?? 0) >> 4)];
    output += b === undefined ? "=" : BASE64[((b & 0x0f) << 2) | ((c ?? 0) >> 6)];
    output += c === undefined ? "=" : BASE64[c & 0x3f];
  }
  return output;
}

export function hmacMd5Base64(key: number[], message: string): string {
  const blockSize = 64;
  const normalizedKey = key.length > blockSize ? md5Bytes(key) : [...key];
  while (normalizedKey.length < blockSize) normalizedKey.push(0);
  const inner = normalizedKey.map((byte) => byte ^ 0x36);
  const outer = normalizedKey.map((byte) => byte ^ 0x5c);
  return base64Encode(md5Bytes([...outer, ...md5Bytes([...inner, ...utf8Bytes(message)])]));
}

function canonicalPath(url: URL): string {
  const params = [...url.searchParams.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  return url.pathname + (params.length ? `?${params.map(([key, value]) => `${key}=${value}`).join("&")}` : "");
}

function gatewaySignature(method: string, url: URL, body: string | null): string {
  const timestamp = Date.now();
  const lines = [
    method.toUpperCase(),
    "application/json",
    body ? "application/json; charset=utf-8" : "",
    body ? String(utf8Bytes(body).length) : "",
    String(timestamp),
    body ? md5Hex(body) : "",
    canonicalPath(url),
  ];
  const mac = hmacMd5Base64(base64Decode(GATEWAY_SECRET), lines.join("\n"));
  return `${timestamp}|2|${mac}`;
}

function randomUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}


/* ------------------------------------------------------------------ */
/* Payload parsing                                                     */
/* ------------------------------------------------------------------ */

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function imageUrl(value: Record<string, unknown> | null, ...keys: string[]): string {
  if (!value) return "";
  for (const key of keys) {
    const raw = value[key];
    const candidate = record(raw) ? text(record(raw)?.url) : text(raw);
    if (candidate.startsWith("//")) return `https:${candidate}`;
    if (candidate.startsWith("http")) return candidate;
  }
  return "";
}

function genreList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return text(value).split(/[|,]/).map((item) => item.trim()).filter(Boolean);
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const candidate = text(value);
    if (candidate) return candidate;
  }
  return "";
}

export function parseShortSeries(value: Record<string, unknown>): DramaSeries | null {
  const subject = record(value.subject) ?? value;
  const id = firstText(subject.subjectId, value.subjectId, subject.id, value.id);
  const title = firstText(subject.title, value.title, subject.name, value.name);
  if (!id || !title) return null;
  const tags = genreList(subject.tags ?? subject.genre ?? subject.categories ?? value.tags ?? value.genre);
  const episodesTotal = num(
    subject.episodeCount ?? subject.totalEpisode ?? subject.totalEpisodes ?? subject.episodeTotal ??
    subject.epCount ?? subject.maxEp ?? subject.totalEp ?? value.episodeCount ?? value.totalEpisodes,
  );
  const language = firstText(
    subject.language, subject.lang, subject.originalLanguage, subject.audioLanguage,
    subject.subtitleLanguage, value.language, value.lang, value.originalLanguage,
  );
  return {
    id,
    title,
    cover: imageUrl(subject, "cover", "poster", "thumbnail", "verticalCover", "coverUrl", "posterUrl", "image") ||
      imageUrl(value, "cover", "poster", "thumbnail", "image"),
    backdrop: imageUrl(subject, "stills", "backdrop", "banner", "background", "cover") ||
      imageUrl(value, "stills", "backdrop", "banner", "cover"),
    year: firstText(subject.releaseDate, subject.year, subject.releaseYear, value.releaseDate).slice(0, 4),
    rating: firstText(subject.imdbRatingValue, subject.score, subject.rating, value.imdbRatingValue, value.score),
    description: firstText(subject.description, subject.subtitle, subject.intro, subject.summary, value.description, value.subtitle),
    genre: tags.join(", ") || "Short Drama",
    isSeries: true,
    hasResource: subject.hasResource !== false && value.hasResource !== false,
    episodesTotal: episodesTotal > 0 ? episodesTotal : undefined,
    language: language || undefined,
    detailPath: firstText(subject.detailPath, value.detailPath) || undefined,
    source: "phone",
  };
}

export function collectShortSeries(data: unknown): DramaSeries[] {
  const seen = new Set<string>();
  const output: DramaSeries[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const item = record(value);
    if (!item) return;
    const parsed = parseShortSeries(item);
    if (parsed && !seen.has(parsed.id)) {
      seen.add(parsed.id);
      output.push(parsed);
      return;
    }
    for (const child of Object.values(item)) visit(child);
  };
  const root = record(data);
  visit(root ? (root.items ?? root.list ?? root.subjects ?? root) : data);
  return output;
}

export type CataloguePager = { hasMore: boolean; totalCount: number; page: number };

export function parsePager(data: unknown, requestedPage: number, itemCount: number): CataloguePager {
  const root = record(data);
  const pager = record(root?.pager) ?? record(root?.pagination) ?? {};
  const totalCount = num(pager.totalCount ?? pager.total ?? root?.totalCount ?? root?.total);
  const page = num(pager.page ?? pager.currentPage) || requestedPage;
  let hasMore: boolean;
  if (typeof pager.hasMore === "boolean") hasMore = pager.hasMore;
  else if (typeof pager.hasNext === "boolean") hasMore = pager.hasNext;
  else if (totalCount > 0 && itemCount > 0) hasMore = page * itemCount < totalCount;
  else hasMore = itemCount >= 8;
  return { hasMore: hasMore && itemCount > 0, totalCount, page };
}

/* ------------------------------------------------------------------ */
/* English filtering                                                   */
/* ------------------------------------------------------------------ */

const ENGLISH_WORDS = new Set(
  ("the of and to in my me you he she her his him them they was is are be for with on at by from after before when who what not no never " +
    "love king queen prince princess bride groom wife husband heiress billionaire ceo mafia alpha dragon forbidden revenge marriage married " +
    "heart life night day world man woman girl boy lady lord mr mrs miss dr face secret return returns falling fall rise story true last first " +
    "new home baby mother father sister brother daughter son family rich poor contract pregnant divorce wedding enemy boss master servant maid " +
    "triplets twins curse cursed wolf vampire god goddess war battle power strong weak poorest richest").split(" "),
);

const FOREIGN_WORDS = new Set(
  // Indonesian / Malay
  ("sudah terlambat yang dan dengan untuk cinta istri suami anak raja ratu putri pangeran jangan aku kamu mereka adalah dari ini itu tidak bukan akan telah menjadi kembali rahasia terlarang pernikahan hidup mati dunia hati perempuan lelaki gadis pria wanita " +
    // Turkish
    "ve bir bu çok için gibi kadın adam aşk gelin damat evlilik yanlış doğru varis kral kraliçe prens prenses kalp hayat gece gündüz son ilk büyük küçük gizli yasak " +
    // Spanish / Portuguese
    "el la los las una uno con por para del amor esposa esposo rey reina princesa corazón vida noche secreto prohibido matrimonio heredera o os as um uma com do da marido rei rainha coração noite segredo proibido casamento herdeira " +
    // French / German / Italian
    "le les des une avec pour dans femme mari roi reine princesse cœur vie nuit interdit mariage héritière der die das und mit für von liebe frau mann könig königin prinzessin herz leben nacht geheimnis verboten heirat il lo gli una per amore moglie marito regina principessa cuore vita notte segreto vietato matrimonio " +
    // Tagalog
    "ang ng sa ay ako ikaw siya mahal buhay puso asawa hari reyna prinsesa lihim bawal kasal").split(" "),
);

const NON_LATIN = /[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;
const LATIN_EXTENDED = /[\u0100-\u024F\u1E00-\u1EFF]/;

/**
 * Conservative English check for the mixed-language catalogue. A real
 * language field wins when the payload carries one; otherwise non-Latin
 * scripts are rejected outright and Latin titles are scored on English vs
 * common non-English title words, so Indonesian/Turkish/Spanish titles do
 * not flood the feed while ambiguous Latin titles still get through.
 */
export function isEnglishDrama(item: { title: string; language?: string }): boolean {
  const language = text(item.language).toLowerCase();
  if (language) return /^(en|eng|english|en[-_].*)$/.test(language);
  const title = item.title;
  if (!title || NON_LATIN.test(title)) return false;
  const tokens = title.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  let english = 0;
  let foreign = 0;
  for (const token of tokens) {
    if (ENGLISH_WORDS.has(token)) english += 1;
    if (FOREIGN_WORDS.has(token)) foreign += 1;
  }
  if (foreign >= 2) return false;
  if (foreign === 1 && english === 0) return false;
  if (LATIN_EXTENDED.test(title) && english < 2) return false;
  const latin1Accents = (title.match(/[à-öø-ÿ]/gi) ?? []).length;
  if (latin1Accents >= 2 && english === 0) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/* Signed mobile-BFF client (phone-direct)                             */
/* ------------------------------------------------------------------ */

const REQUEST_TIMEOUT_MS = 15_000;
let appUid = "";

async function mobileCall(
  method: "GET" | "POST",
  path: string,
  params: Record<string, string | number | undefined> = {},
  body: Record<string, unknown> | null = null,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const url = new URL(path, MOBILE_BASE);
  url.searchParams.set("host", "moviebox.ph");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const bodyText = body ? JSON.stringify(body) : null;
  const timestamp = String(Date.now());
  if (!appUid) appUid = randomUuid();
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    "x-request-lang": "en",
    "x-no-high-risk-restrict": "0",
    "x-vip-restrict": "1",
    "x-u-aid": appUid,
    referer: `${SITE}/`,
    origin: SITE,
    "user-agent": USER_AGENT,
    "x-client-token": `${timestamp},${md5Hex([...timestamp].reverse().join(""))}`,
    "x-tr-signature": gatewaySignature(method, url, bodyText),
    ...(bodyText ? { "content-type": "application/json; charset=utf-8" } : {}),
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    const response = await fetch(url.toString(), {
      method,
      headers,
      body: bodyText ?? undefined,
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Non-JSON body: reported as a provider failure below.
    }
    const code = payload ? Number(payload.code ?? -1) : -1;
    if (!response.ok || code !== 0) {
      const message = firstText(payload?.message, payload?.msg) || `HTTP ${response.status}`;
      throw new Error(`Short-drama catalogue failed (${message}).`);
    }
    return record(payload?.data) ?? {};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}

/* ------------------------------------------------------------------ */
/* Catalogue sources + pagination                                      */
/* ------------------------------------------------------------------ */

export type PhoneCatalogueSource =
  | { kind: "new" }
  | { kind: "trending" }
  | { kind: "category"; channelId: string; label: string };

export type PhoneSourceState = { source: PhoneCatalogueSource; nextPage: number; exhausted: boolean };

export type PhoneCatalogueBatch = {
  items: DramaSeries[];
  state: PhoneSourceState[];
  rawCount: number;
  pagesFetched: number;
  hasMore: boolean;
};

const NEW_RELEASE_PER_PAGE = 10;
// The probe's most-trending call (perPage 20) was rejected with
// "exceed limit"; the server client defaults to 8. Discover the accepted
// shape once, then stick to it for later pages.
const TRENDING_PER_PAGE = 8;
let trendingShape: "post-string-page" | "get" | "post-number-page" | "post-small" | null = null;

async function fetchTrendingPage(page: number, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const attempts: { shape: NonNullable<typeof trendingShape>; run: () => Promise<Record<string, unknown>> }[] = [
    {
      shape: "post-string-page",
      run: () => mobileCall("POST", "/wefeed-mobile-bff/shorts/most-trending", {}, {
        page: String(page), perPage: TRENDING_PER_PAGE, sessionId: "", deepLink: "", latest_events: [],
      }, signal),
    },
    {
      shape: "get",
      run: () => mobileCall("GET", "/wefeed-mobile-bff/shorts/most-trending", { page, perPage: TRENDING_PER_PAGE }, null, signal),
    },
    {
      shape: "post-number-page",
      run: () => mobileCall("POST", "/wefeed-mobile-bff/shorts/most-trending", {}, {
        page, perPage: TRENDING_PER_PAGE, sessionId: "", deepLink: "", latest_events: [],
      }, signal),
    },
    {
      shape: "post-small",
      run: () => mobileCall("POST", "/wefeed-mobile-bff/shorts/most-trending", {}, {
        page: String(page), perPage: 5, sessionId: "", deepLink: "", latest_events: [],
      }, signal),
    },
  ];
  const ordered = trendingShape ? attempts.filter((attempt) => attempt.shape === trendingShape) : attempts;
  let lastError: unknown = null;
  for (const attempt of ordered) {
    try {
      const data = await attempt.run();
      trendingShape = attempt.shape;
      return data;
    } catch (error) {
      lastError = error;
      // Only a parameter rejection justifies trying another shape; a region
      // gate or network failure would fail every shape identically.
      if (!/exceed|limit|invalid|param/i.test(error instanceof Error ? error.message : "")) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Most trending unavailable.");
}

async function fetchCataloguePage(source: PhoneCatalogueSource, page: number, signal?: AbortSignal): Promise<{ items: DramaSeries[]; pager: CataloguePager }> {
  let data: Record<string, unknown>;
  if (source.kind === "new") {
    data = await mobileCall("GET", "/wefeed-mobile-bff/shorts/new-release", { page, perPage: NEW_RELEASE_PER_PAGE }, null, signal);
  } else if (source.kind === "trending") {
    data = await fetchTrendingPage(page, signal);
  } else {
    data = await mobileCall("POST", "/wefeed-mobile-bff/subject-api/list", {}, {
      page, perPage: 20, channelId: source.channelId,
    }, signal);
  }
  const items = collectShortSeries(data);
  return { items, pager: parsePager(data, page, items.length) };
}

/**
 * Category channels are only used when filter-items exposes a channel that
 * is plainly a shorts/drama channel — the general subject channels return
 * movies, which must not enter the Drama feed.
 */
async function fetchShortsChannels(signal?: AbortSignal): Promise<PhoneCatalogueSource[]> {
  try {
    const data = await mobileCall("GET", "/wefeed-mobile-bff/subject-api/filter-items", { tabId: 0 }, null, signal);
    const channels: PhoneCatalogueSource[] = [];
    const seen = new Set<string>();
    const visit = (value: unknown) => {
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      const item = record(value);
      if (!item) return;
      const channelId = firstText(item.channelId, item.channel_id);
      const label = firstText(item.name, item.title, item.label);
      if (channelId && label && /short|drama|mini|vertical/i.test(label) && !seen.has(channelId)) {
        seen.add(channelId);
        channels.push({ kind: "category", channelId, label });
      }
      Object.values(item).forEach(visit);
    };
    visit(data.typeList ?? data);
    return channels.slice(0, 3);
  } catch {
    return [];
  }
}

export async function initialPhoneCatalogueState(signal?: AbortSignal): Promise<PhoneSourceState[]> {
  const channels = await fetchShortsChannels(signal);
  return [
    { source: { kind: "new" }, nextPage: 1, exhausted: false },
    { source: { kind: "trending" }, nextPage: 1, exhausted: false },
    ...channels.map((source) => ({ source, nextPage: 1, exhausted: false })),
  ];
}

/**
 * Fetch catalogue pages (all sources in parallel per round) until the
 * English target is met, sources run out, or the page budget is spent.
 * `onItems` receives the cumulative English items after each round so the
 * feed can grow progressively instead of waiting for the full batch.
 */
export async function fetchPhoneDramaBatch(options: {
  state: PhoneSourceState[];
  seenIds: Set<string>;
  targetEnglish?: number;
  maxPagesPerSource?: number;
  onItems?: (items: DramaSeries[]) => void;
}): Promise<PhoneCatalogueBatch> {
  const target = options.targetEnglish ?? 48;
  const maxPages = options.maxPagesPerSource ?? 12;
  const state = options.state.map((entry) => ({ ...entry }));
  const seen = new Set(options.seenIds);
  const items: DramaSeries[] = [];
  let rawCount = 0;
  let pagesFetched = 0;
  const startPages = new Map(state.map((entry) => [entry, entry.nextPage]));

  while (items.length < target) {
    const active = state.filter(
      (entry) => !entry.exhausted && entry.nextPage - (startPages.get(entry) ?? 1) < maxPages,
    );
    if (!active.length) break;
    const results = await Promise.allSettled(active.map((entry) => fetchCataloguePage(entry.source, entry.nextPage)));
    let progressed = false;
    results.forEach((result, index) => {
      const entry = active[index];
      pagesFetched += 1;
      entry.nextPage += 1;
      if (result.status === "rejected") {
        entry.exhausted = true;
        return;
      }
      const pageItems = result.value.items;
      rawCount += pageItems.length;
      const fresh = pageItems.filter((item) => !seen.has(item.id));
      fresh.forEach((item) => seen.add(item.id));
      // A page with nothing new (empty, or the provider repeating itself)
      // ends that source instead of looping on it.
      if (!fresh.length || !result.value.pager.hasMore) entry.exhausted = true;
      if (fresh.length) progressed = true;
      items.push(...fresh.filter(isEnglishDrama));
    });
    if (items.length) options.onItems?.([...items]);
    if (!progressed) break;
  }

  return {
    items,
    state,
    rawCount,
    pagesFetched,
    hasMore: state.some((entry) => !entry.exhausted),
  };
}

export type PhoneDramaSearchResult = {
  matches: DramaSeries[];
  /** Every English series seen while scanning (for the on-device cache). */
  discovered: DramaSeries[];
  pagesFetched: number;
  aborted: boolean;
};

/**
 * Phone-direct drama search for depth. The provider exposes no shorts
 * search endpoint (KeithFlix endpoint map, 2026-12-05) and its normal
 * subject search does not index short dramas, so this pages the same
 * catalogue sources the feed uses — new releases, most trending, and any
 * shorts category channel — title-matching as pages land. Matches are
 * reported progressively via `onMatches`; the scan stops at the match
 * target, the page budget, exhausted/repeating sources, or abort.
 * Throws only when every source fails before yielding anything, so the UI
 * can show an honest error beside whatever local results it already has.
 */
export async function searchPhoneDramas(
  query: string,
  options: {
    signal?: AbortSignal;
    maxPagesPerSource?: number;
    targetMatches?: number;
    onMatches?: (matches: DramaSeries[]) => void;
  } = {},
): Promise<PhoneDramaSearchResult> {
  const maxPages = options.maxPagesPerSource ?? 36;
  const target = options.targetMatches ?? 30;
  const state = await initialPhoneCatalogueState(options.signal);
  const seen = new Set<string>();
  const matchById = new Map<string, DramaSeries>();
  const discoveredById = new Map<string, DramaSeries>();
  let pagesFetched = 0;
  let failures = 0;
  let firstError: unknown = null;

  const report = () => options.onMatches?.([...matchById.values()]);

  while (matchById.size < target) {
    if (options.signal?.aborted) break;
    const active = state.filter((entry) => !entry.exhausted && entry.nextPage <= maxPages);
    if (!active.length) break;
    const results = await Promise.allSettled(
      active.map((entry) => fetchCataloguePage(entry.source, entry.nextPage, options.signal)),
    );
    let progressed = false;
    results.forEach((result, index) => {
      const entry = active[index];
      pagesFetched += 1;
      entry.nextPage += 1;
      if (result.status === "rejected") {
        entry.exhausted = true;
        failures += 1;
        firstError ??= result.reason;
        return;
      }
      const fresh = result.value.items.filter((item) => !seen.has(item.id));
      fresh.forEach((item) => seen.add(item.id));
      if (!fresh.length || !result.value.pager.hasMore) entry.exhausted = true;
      if (fresh.length) progressed = true;
      for (const item of fresh) {
        if (!isEnglishDrama(item)) continue;
        if (!discoveredById.has(item.id)) discoveredById.set(item.id, item);
        if (dramaMatchesQuery(item, query) && !matchById.has(item.id)) matchById.set(item.id, item);
      }
    });
    if (matchById.size) report();
    if (options.signal?.aborted) break;
    if (!progressed && state.every((entry) => entry.exhausted)) break;
  }

  const aborted = Boolean(options.signal?.aborted);
  if (!aborted && failures > 0 && !discoveredById.size && pagesFetched === failures) {
    throw firstError instanceof Error ? firstError : new Error("Drama search unavailable.");
  }
  return {
    matches: [...matchById.values()],
    discovered: [...discoveredById.values()],
    pagesFetched,
    aborted,
  };
}

/* ------------------------------------------------------------------ */
/* Cached catalogue (instant depth + offline/fallback resilience)      */
/* ------------------------------------------------------------------ */

const CACHE_KEY = "cinemax:drama-phone-catalogue";
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export async function loadCachedPhoneCatalogue(): Promise<DramaSeries[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { savedAt?: number; items?: unknown };
    if (!parsed.savedAt || Date.now() - parsed.savedAt > CACHE_TTL_MS || !Array.isArray(parsed.items)) return [];
    return parsed.items
      .map((item) => record(item))
      .filter((item): item is Record<string, unknown> => Boolean(item && text(item.id) && text(item.title)))
      .map((item) => ({ ...(item as unknown as DramaSeries), source: "cache" as const }));
  } catch {
    return [];
  }
}

export async function saveCachedPhoneCatalogue(items: DramaSeries[]): Promise<void> {
  try {
    const seen = new Set<string>();
    const english = items.filter((item) => isEnglishDrama(item) && !seen.has(item.id) && seen.add(item.id)).slice(0, 240);
    if (!english.length) return;
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items: english }));
  } catch {
    // Cache is an optimisation; the live fetch and server row still work.
  }
}

/* ------------------------------------------------------------------ */
/* Series detail + episode playback resolution                         */
/* ------------------------------------------------------------------ */

export type PhoneEpisode = {
  season: number;
  number: number;
  title: string;
  cover: string;
  videoUrl: string;
};

export function parseMiniEpisodes(data: unknown, subjectId: string): PhoneEpisode[] {
  const output: PhoneEpisode[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const item = record(value);
    if (!item) return;
    const number = num(item.ep ?? item.episode ?? item.episodeNumber ?? item.number);
    const season = num(item.se ?? item.season) || 1;
    const videoUrl = firstText(
      item.videoUrl,
      record(item.videoAddress)?.url,
      record(item.playUrl)?.url,
      typeof item.url === "string" && /\.(mp4|m3u8|mpd)(\?|$)/i.test(item.url) ? item.url : "",
    );
    const miniId = firstText(item.miniId, item.videoId);
    if (number > 0 && (miniId || videoUrl || firstText(item.title))) {
      const key = `${season}|${number}`;
      if (!seen.has(key)) {
        seen.add(key);
        output.push({
          season,
          number,
          title: firstText(item.title, item.name) || `Episode ${number}`,
          cover: imageUrl(item, "thumbnail", "cover", "image", "firstFrame", "still"),
          videoUrl: videoUrl.startsWith("//") ? `https:${videoUrl}` : videoUrl,
        });
      }
      return;
    }
    Object.values(item).forEach(visit);
  };
  visit(data);
  void subjectId;
  return output.sort((a, b) => a.season - b.season || a.number - b.number);
}

export function buildPhoneDetail(series: DramaSeries, info: DramaSeries | null, episodes: PhoneEpisode[]): DramaDetail {
  const base: DramaSeries = { ...series };
  if (info) {
    for (const [key, value] of Object.entries(info)) {
      if (value !== "" && value !== undefined && value !== null) {
        (base as Record<string, unknown>)[key] = value;
      }
    }
    base.id = series.id;
    base.source = series.source;
  }
  const bySeason = new Map<number, PhoneEpisode[]>();
  for (const episode of episodes) {
    const list = bySeason.get(episode.season) ?? [];
    list.push(episode);
    bySeason.set(episode.season, list);
  }
  const seasons = [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, list]) => ({ season, maxEpisode: Math.max(...list.map((episode) => episode.number)) }));
  const total = base.episodesTotal ?? 0;
  if (!seasons.length && total > 0) seasons.push({ season: 1, maxEpisode: total });
  else if (seasons.length === 1 && total > seasons[0].maxEpisode) seasons[0].maxEpisode = total;

  const episodeMeta: DramaDetail["episodes"] = {};
  const directEpisodeUrls: Record<string, string> = {};
  for (const [season, list] of bySeason.entries()) {
    episodeMeta[String(season)] = list.map((episode) => ({
      number: episode.number,
      title: episode.title,
      image: episode.cover,
      overview: "",
      minutes: 0,
      rating: "",
    }));
    for (const episode of list) {
      if (episode.videoUrl) directEpisodeUrls[`${season}|${episode.number}`] = episode.videoUrl;
    }
  }

  return {
    ...base,
    detailPath: base.detailPath ?? "",
    duration: "",
    contentRating: "",
    country: "",
    trailerUrl: "",
    genres: genreList(base.genre),
    cast: [],
    seasons,
    episodes: episodeMeta,
    related: [],
    directEpisodeUrls,
  };
}

async function fetchPhoneDetail(series: DramaSeries): Promise<DramaDetail> {
  const [infoResult, episodesResult] = await Promise.allSettled([
    mobileCall("GET", "/wefeed-mobile-bff/shorts/get-info", { subjectId: series.id }),
    mobileCall("GET", "/wefeed-mobile-bff/shorts/mini-list", {
      subjectId: series.id, startPosition: 0, endPosition: 200, pagerMode: "1",
    }),
  ]);
  if (infoResult.status === "rejected" && episodesResult.status === "rejected") {
    throw infoResult.reason instanceof Error ? infoResult.reason : new Error("Drama detail unavailable.");
  }
  const info = infoResult.status === "fulfilled" ? (collectShortSeries(infoResult.value)[0] ?? null) : null;
  const episodes = episodesResult.status === "fulfilled" ? parseMiniEpisodes(episodesResult.value, series.id) : [];
  return buildPhoneDetail(series, info, episodes);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

function detailHasEpisodes(detail: DramaDetail | null): detail is DramaDetail {
  return Boolean(detail && detail.seasons.some((season) => season.maxEpisode > 0));
}

/**
 * Resolve a drama series into playable detail.
 * - Server-row series keep the proven Cinemax detail path.
 * - Phone-discovered series resolve phone-direct first (get-info +
 *   mini-list; direct episode URLs when the provider supplies them). When
 *   no direct URL is available, the existing Cinemax detail/playback path
 *   is tried for the same subject ID, and whichever yields episodes wins.
 * Throws only when neither path can produce episodes, so the feed can skip
 * the series instead of hanging on it.
 */
export async function fetchDramaDetail(series: DramaSeries): Promise<DramaDetail> {
  if (series.source === "server") {
    return withTimeout(fetchMovieDetail(series.id), 25_000, "Drama detail took too long.");
  }
  let phoneDetail: DramaDetail | null = null;
  try {
    phoneDetail = await fetchPhoneDetail(series);
  } catch {
    phoneDetail = null;
  }
  if (detailHasEpisodes(phoneDetail) && phoneDetail.directEpisodeUrls?.["1|1"]) return phoneDetail;
  try {
    const existing = await withTimeout(fetchMovieDetail(series.id), 25_000, "Drama detail took too long.");
    if (detailHasEpisodes(existing)) {
      return { ...existing, directEpisodeUrls: phoneDetail?.directEpisodeUrls ?? {} };
    }
  } catch {
    // Fall through to the phone detail, if it has episodes.
  }
  if (detailHasEpisodes(phoneDetail)) return phoneDetail;
  throw new Error("This drama has no playable episodes right now.");
}
