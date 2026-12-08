/**
 * Phone-direct short-drama catalogue probe.
 *
 * The server-side mobile-BFF calls return HTTP 403
 * ("Service not available in current region") from datacenter egress.
 * This module repeats the same signed requests from the phone itself so
 * Bera can prove whether a residential/mobile IP is allowed through.
 * It is diagnostic only and does not feed the Drama tab.
 */

const MOBILE_BASE = "https://api3.aoneroom.com";
const SITE = "https://moviebox.ph";
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

// Provider gateway signing material already used by server/shorts.ts.
// The phone must sign locally for this test; it is not a user credential.
const GATEWAY_SECRET = "76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O";

export type ShortsProbeResult = {
  label: string;
  method: "GET" | "POST";
  path: string;
  status: number | null;
  code: number | null;
  message: string;
  itemCount: number;
  titles: string[];
  detail: string;
  elapsedMs: number;
};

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

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function collectTitles(data: unknown): string[] {
  const titles: string[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    const subject =
      record.subject && typeof record.subject === "object"
        ? (record.subject as Record<string, unknown>)
        : record;
    const id = text(subject.subjectId) || text(record.subjectId) || text(subject.id) || text(record.id);
    const title = text(subject.title) || text(record.title) || text(subject.name) || text(record.name);
    if (id && title && !seen.has(id)) {
      seen.add(id);
      titles.push(title);
      return;
    }
    Object.values(record).forEach(visit);
  };
  visit(data);
  return titles;
}

function findChannelId(data: unknown): number {
  let channelId = 0;
  const visit = (value: unknown) => {
    if (channelId || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const record = value as Record<string, unknown>;
    const candidate = Number(record.channelId);
    if (Number.isFinite(candidate) && candidate > 0) {
      channelId = candidate;
      return;
    }
    Object.values(record).forEach(visit);
  };
  visit(data);
  return channelId;
}

type ProbeCall = {
  label: string;
  method: "GET" | "POST";
  path: string;
  params?: Record<string, string | number>;
  body?: Record<string, unknown>;
};

async function runCall(call: ProbeCall): Promise<{ result: ShortsProbeResult; data: unknown }> {
  const started = Date.now();
  const url = new URL(call.path, MOBILE_BASE);
  url.searchParams.set("host", "moviebox.ph");
  for (const [key, value] of Object.entries(call.params ?? {})) {
    url.searchParams.set(key, String(value));
  }
  const body = call.body ? JSON.stringify(call.body) : null;
  const timestamp = String(Date.now());
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
    "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }),
    "x-request-lang": "en",
    "x-no-high-risk-restrict": "0",
    "x-vip-restrict": "1",
    "x-u-aid": randomUuid(),
    referer: `${SITE}/`,
    origin: SITE,
    "user-agent": USER_AGENT,
    "x-client-token": `${timestamp},${md5Hex([...timestamp].reverse().join(""))}`,
    "x-tr-signature": gatewaySignature(call.method, url, body),
    ...(body ? { "content-type": "application/json; charset=utf-8" } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url.toString(), {
      method: call.method,
      headers,
      body: body ?? undefined,
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Keep the raw snippet below; a non-JSON body is itself diagnostic.
    }
    const data = payload?.data;
    const titles = collectTitles(data);
    const code = payload && payload.code !== undefined ? Number(payload.code) : null;
    const message = text(payload?.message) || text(payload?.msg);
    return {
      data,
      result: {
        label: call.label,
        method: call.method,
        path: call.path,
        status: response.status,
        code: Number.isFinite(code) ? code : null,
        message,
        itemCount: titles.length,
        titles: titles.slice(0, 8),
        detail: payload
          ? `data: ${Array.isArray(data) ? `array(${data.length})` : data && typeof data === "object" ? `object keys ${Object.keys(data).slice(0, 8).join(", ")}` : String(data)}`
          : raw.slice(0, 240),
        elapsedMs: Date.now() - started,
      },
    };
  } catch (error) {
    return {
      data: null,
      result: {
        label: call.label,
        method: call.method,
        path: call.path,
        status: null,
        code: null,
        message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        itemCount: 0,
        titles: [],
        detail: "Request did not complete from the phone.",
        elapsedMs: Date.now() - started,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runShortsProbe(): Promise<ShortsProbeResult[]> {
  const results: ShortsProbeResult[] = [];
  const calls: ProbeCall[] = [
    {
      label: "New releases",
      method: "GET",
      path: "/wefeed-mobile-bff/shorts/new-release",
      params: { page: 1, perPage: 20 },
    },
    {
      label: "Most trending",
      method: "POST",
      path: "/wefeed-mobile-bff/shorts/most-trending",
      body: { page: "1", perPage: 20, sessionId: "", deepLink: "", latest_events: [] },
    },
    {
      label: "Category filters",
      method: "GET",
      path: "/wefeed-mobile-bff/subject-api/filter-items",
      params: { tabId: 0 },
    },
  ];

  let filterData: unknown = null;
  for (const call of calls) {
    const { result, data } = await runCall(call);
    results.push(result);
    if (call.path.endsWith("/filter-items")) filterData = data;
  }

  const channelId = findChannelId(filterData);
  if (channelId) {
    const { result } = await runCall({
      label: "Category list",
      method: "POST",
      path: "/wefeed-mobile-bff/subject-api/list",
      body: { page: 1, perPage: 20, channelId: String(channelId) },
    });
    results.push(result);
  }

  return results;
}
