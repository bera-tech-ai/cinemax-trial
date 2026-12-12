import type { SportChannel, SportEvent } from "./live";

/** Current stream-feed host. Rotations are handled by the remote manifest
 *  (cinemax-update.json `sportsStreamHost`) plus the old-host remap below,
 *  so a host change does not need an app release. */
export const DEFAULT_STREAM_HOST = "https://hsueuekaiwhhe.shop/";
export const OLD_STREAM_HOSTS = ["sohsjodhegsiejeh.shop", "hshshebegge.store"];

export function normalizeStreamHost(value: string | undefined | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return DEFAULT_STREAM_HOST;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (url.protocol !== "https:") return DEFAULT_STREAM_HOST;
    return `${url.origin}/`;
  } catch {
    return DEFAULT_STREAM_HOST;
  }
}

/** Rewrite links that still point at a retired stream host to the current
 *  one, preserving path and query. Non-stream URLs pass through untouched. */
export function remapStreamUrl(value: string, host: string = DEFAULT_STREAM_HOST): string {
  const raw = String(value ?? "").trim();
  if (!raw) return raw;
  const current = normalizeStreamHost(host);
  if (!raw.startsWith("http")) return `${current}${raw.replace(/^\//, "")}`;
  try {
    const url = new URL(raw);
    if (OLD_STREAM_HOSTS.includes(url.hostname.toLowerCase())) {
      const target = new URL(current);
      url.protocol = target.protocol;
      url.hostname = target.hostname;
      url.port = target.port;
      return url.toString();
    }
    return raw;
  } catch {
    return raw;
  }
}

/**
 * Parse a stream-feed date/time explicitly as DD/MM/YYYY in GMT.
 * Date.parse reads "13/12/2026" as invalid (day > 12) and "05/12/2026" as
 * May 12 — both wrong. Also accepts YYYY-MM-DD for safety.
 */
export function parseEventTime(date: string, time: string): number {
  const dateRaw = String(date ?? "").trim();
  if (!dateRaw) return 0;
  const timeMatch = String(time ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const hour = timeMatch ? Number(timeMatch[1]) : 23;
  const minute = timeMatch ? Number(timeMatch[2]) : 59;
  const second = timeMatch?.[3] ? Number(timeMatch[3]) : 0;
  if (hour > 23 || minute > 59 || second > 59) return 0;

  let day = 0;
  let month = 0;
  let year = 0;
  const dmy = dateRaw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const ymd = dateRaw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    return 0;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return 0;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(ms);
  // Reject overflow dates such as 31/02 instead of rolling into March.
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1 || check.getUTCFullYear() !== year) return 0;
  return ms;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

export function parseSportChannel(value: unknown): SportChannel | null {
  const item = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  // Two item shapes exist in the wild: aggregate matches use {title, path},
  // stream-list files use {name, link, scheme, api, linkTag, colorHex} where
  // link may carry "|Header=Value" suffixes the player understands.
  const raw = text(item.path) || text(item.link);
  if (!raw || raw.includes("no_link")) return null;
  let url = raw.split("|", 1)[0].trim();
  let playable = false;
  try {
    const parsed = new URL(url);
    const nested = parsed.searchParams.get("url") || parsed.searchParams.get("playUrl") || parsed.searchParams.get("videoUrl") || parsed.searchParams.get("src");
    if (nested?.includes(".m3u8")) {
      url = nested.split("|", 1)[0].trim();
      playable = true;
    } else {
      playable = parsed.pathname.endsWith(".m3u8") || parsed.pathname.endsWith(".mpd");
    }
  } catch {
    playable = false;
  }
  if (!playable) return null;
  const scheme = text(item.scheme);
  const api = text(item.api);
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.toLowerCase();
  }
  return {
    name: text(item.title) || text(item.name) || "Live stream",
    url: raw,
    scheme,
    api,
    tokenApi: text(item.tokenApi),
    tag: text(item.linkTag) || text(item.tag),
    colorHex: text(item.colorHex),
    // DASH manifest or a DRM licence field. The feed stamps scheme "0" on
    // every channel, so only a named scheme counts. DRM feeds play through
    // the native Media3 player, not expo-video.
    drm: pathname.endsWith(".mpd") || Boolean(api) || (scheme !== "" && scheme !== "0"),
    alive: null,
  };
}

export function parseSportEvent(value: unknown, index: number, now: number = Date.now()): SportEvent | null {
  const wrapper = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  if (wrapper.visible === false) return null;
  let item: Record<string, unknown> = wrapper;
  const rawEvent = text(wrapper.event);
  if (rawEvent.startsWith("{|")) {
    try {
      item = JSON.parse(`{${rawEvent.slice(2)}`) as Record<string, unknown>;
    } catch {
      /* Try wrapper fields. */
    }
  } else if (rawEvent.startsWith("{")) {
    try {
      item = JSON.parse(rawEvent) as Record<string, unknown>;
    } catch {
      /* Try wrapper fields. */
    }
  }
  const startMs = parseEventTime(text(item.date), text(item.time));
  const endMs = text(item.end_date) && text(item.end_time) ? parseEventTime(text(item.end_date), text(item.end_time)) : 0;
  // Events with no end time used to stay "live" forever. Cap the live
  // window at 6 hours after kickoff (longer than any football match,
  // generous for other sports) and treat them as ended after that.
  const effectiveEndMs = endMs || (startMs ? startMs + MAX_LIVE_WINDOW_MS : 0);
  const ended = effectiveEndMs > 0 && now >= effectiveEndMs;
  return {
    id: text(item.id) || text(item.eventId) || String(index),
    category: text(item.category) || "Other",
    name: text(item.eventName),
    teamA: text(item.teamAName),
    teamB: text(item.teamBName),
    teamAFlag: text(item.teamAFlag),
    teamBFlag: text(item.teamBFlag),
    logo: text(item.eventLogo),
    date: text(item.date),
    time: text(item.time),
    endDate: text(item.end_date),
    endTime: text(item.end_time),
    links: text(item.links),
    linkNames: Array.isArray(item.link_names) ? item.link_names.map(text) : [],
    streamCount: 0,
    startMs,
    endMs,
    live: !ended && startMs > 0 && now >= startMs && now < effectiveEndMs,
    ended,
  };
}

/** Live-window cap for events the feed gives no end time for. */
export const MAX_LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;

export function extractFeedList(body: unknown, keys: string[]): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as unknown[];
    }
  }
  return [];
}

/** Playable order: confirmed-alive HLS first, unprobed HLS next,
 *  probe-failed HLS after that (still offered — a datacenter probe can
 *  403 while the phone plays it), DRM-locked always last. Stable within
 *  each group so the provider's own ordering survives. */
export function sortSportChannels(channels: SportChannel[]): SportChannel[] {
  const rank = (channel: SportChannel) => (channel.drm ? 3 : channel.alive === true ? 0 : channel.alive === null ? 1 : 2);
  return channels
    .map((channel, index) => ({ channel, index }))
    .sort((a, b) => rank(a.channel) - rank(b.channel) || a.index - b.index)
    .map((entry) => entry.channel);
}

export type FailoverServer = { name: string; url: string; tag?: string };

/** Hard cap on automatic server attempts per playback session. */
export const MAX_FAILOVER_ATTEMPTS = 10;

/**
 * Pick the next server to try after a playback error: the first listed
 * server whose URL has not been tried yet, or null when every server has
 * been tried or the attempt budget is spent. Never returns a tried URL,
 * so failover cannot loop.
 */
export function nextUntriedServer(
  servers: FailoverServer[],
  triedUrls: ReadonlySet<string> | readonly string[],
  attempts: number,
  maxAttempts: number = MAX_FAILOVER_ATTEMPTS,
): FailoverServer | null {
  if (attempts >= maxAttempts) return null;
  const tried = triedUrls instanceof Set ? triedUrls : new Set(triedUrls);
  return servers.find((server) => server.url && !tried.has(server.url)) ?? null;
}


// ---------------------------------------------------------------------------
// Channel header suffixes: "https://cdn/x.m3u8|User-Agent=…&Referer=…&Origin=…"
// The suffix after the first "|" is &-joined key=value pairs (older links
// repeat "|" per header — both separators are accepted). Values may contain
// "=" (cookies, tokens), so only the first "=" splits. Every header passes
// through — no whitelist — and keys match case-insensitively, later wins.
// Splitting only on "|" (the old parsers) glued "&Referer=…" onto the
// User-Agent value, which CDNs answered with 403: no football stream played.
// ---------------------------------------------------------------------------

/** Desktop Chrome UA sent on live requests unless a channel overrides it. */
export const LIVE_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

export type ParsedStreamUrl = { url: string; headers: Record<string, string> };

export function parseStreamHeaders(raw: string): ParsedStreamUrl {
  const value = String(raw ?? "");
  const pipe = value.indexOf("|");
  if (pipe < 0) return { url: value.trim(), headers: {} };
  const url = value.slice(0, pipe).trim();
  const headers: Record<string, string> = {};
  for (const pair of value.slice(pipe + 1).split(/[&|]/)) {
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const key = pair.slice(0, separator).trim();
    const headerValue = pair.slice(separator + 1).trim();
    if (!key || !headerValue) continue;
    const existing = Object.keys(headers).find((name) => name.toLowerCase() === key.toLowerCase());
    if (existing && existing !== key) delete headers[existing];
    headers[key] = headerValue;
  }
  return { url, headers };
}

function headerValue(headers: Record<string, string>, name: string): string {
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === name);
  return key ? headers[key] : "";
}

/**
 * Headers for one stream request. Defaults: Referer = defaultReferer,
 * Origin derived from the effective Referer, desktop UA. A channel's own
 * suffix headers override: `referer=` replaces Referer and re-derives
 * Origin, `origin=` wins over the derived Origin, `user-agent=` replaces
 * the UA, and every other header (Cookie, x-playback-session-id, …) is
 * passed through untouched. For live sports / Live TV the default Referer
 * is the stream-feed host; movies keep their own default.
 */
export function resolveStreamHeaders(
  raw: string,
  defaults: { referer: string; userAgent?: string },
): ParsedStreamUrl & { requestHeaders: Record<string, string> } {
  const { url, headers } = parseStreamHeaders(raw);
  const referer = headerValue(headers, "referer") || defaults.referer;
  const origin = headerValue(headers, "origin") || referer.replace(/\/$/, "");
  const userAgent = headerValue(headers, "user-agent") || defaults.userAgent || LIVE_USER_AGENT;
  const requestHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === "referer" || lower === "origin" || lower === "user-agent") continue;
    requestHeaders[key] = value;
  }
  requestHeaders.Referer = referer;
  requestHeaders.Origin = origin;
  requestHeaders["User-Agent"] = userAgent;
  return { url, headers, requestHeaders };
}

/**
 * Default Referer for a live stream URL, by CDN host. The match-centre
 * signed playlists live on aisports.cc (provider BFF playPath) and that
 * CDN answers 403 unless the Referer is the provider's own site
 * (goalnivo.com) — verified live 2026-12-12 on Levante v Alaves: stream-
 * host Referer 403 on playlist AND segments, goalnivo Referer 200.
 * Stream-feed channels keep the stream-host Referer. A channel's own
 * suffix headers still override either default.
 */
export function liveDefaultReferer(raw: string, streamHost: string = DEFAULT_STREAM_HOST): string {
  const { url } = parseStreamHeaders(raw);
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "aisports.cc" || host.endsWith(".aisports.cc") || host === "aoneroom.com" || host.endsWith(".aoneroom.com")) {
      return "https://goalnivo.com/";
    }
  } catch { /* fall through to stream host */ }
  return normalizeStreamHost(streamHost);
}

/** Live sports / Live TV headers: host-appropriate Referer/Origin. */
export function liveStreamHeaders(raw: string, streamHost: string = DEFAULT_STREAM_HOST) {
  return resolveStreamHeaders(raw, { referer: liveDefaultReferer(raw, streamHost) });
}

/**
 * First variant playlist URL from an HLS master playlist, resolved against
 * the master URL. Returns "" for a media playlist (no variants). Probes
 * check the variant too: a master can answer 200 while every variant 403s
 * (exactly what the garbled-UA bug produced), so master-only probing
 * reported dead channels as alive.
 */
export function hlsVariantUrl(playlistText: string, masterUrl: string): string {
  const lines = String(playlistText ?? "").split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].startsWith("#EXT-X-STREAM-INF")) continue;
    for (let next = index + 1; next < lines.length; next += 1) {
      const candidate = lines[next].trim();
      if (!candidate) continue;
      if (candidate.startsWith("#")) break;
      try {
        return new URL(candidate, masterUrl).toString();
      } catch {
        return "";
      }
    }
  }
  return "";
}
