import AsyncStorage from "@react-native-async-storage/async-storage";

import type { SportChannel, SportEvent } from "@shared/live";
import {
  DEFAULT_STREAM_HOST,
  extractFeedList,
  hlsVariantUrl,
  liveStreamHeaders,
  normalizeStreamHost,
  parseSportChannel,
  parseSportEvent,
  remapStreamUrl,
  sortSportChannels,
} from "@shared/sports-stream";
import { fetchUpdateManifest } from "./update-check";

/**
 * Phone-direct sports stream feed.
 *
 * Events and per-event channel files are fetched from the phone itself
 * (residential IP) instead of through the Cinemax server (datacenter IP),
 * because some feeds refuse datacenter egress but play fine on a phone.
 * The server stays as fallback when the phone fetch fails.
 *
 * The feed payload may be obfuscated-encoded; decoding it needs the same
 * provider client material the server uses, so that material ships in the
 * APK — the same trade Bera approved for the phone-direct drama catalogue.
 * It is provider client material, not a user credential.
 */
const FEED_KEY = "M8mkKlNL75K4nl15";
const FEED_IV = "kN7m5Kl1pN5nk4xK";
const HOST_CACHE_KEY = "cinemax:sports-stream-host";

// ---------------------------------------------------------------------------
// AES-128-CBC decrypt (pure JS; React Native has no node:crypto).
// ---------------------------------------------------------------------------
const SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
];
const INV_SBOX = new Array<number>(256);
SBOX.forEach((value, index) => {
  INV_SBOX[value] = index;
});
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function expandKey(key: number[]): number[][] {
  const words: number[][] = [];
  for (let i = 0; i < 4; i += 1) words.push(key.slice(i * 4, i * 4 + 4));
  for (let i = 4; i < 44; i += 1) {
    let temp = [...words[i - 1]];
    if (i % 4 === 0) {
      temp = [SBOX[temp[1]] ^ RCON[i / 4 - 1], SBOX[temp[2]], SBOX[temp[3]], SBOX[temp[0]]];
    }
    words.push(words[i - 4].map((byte, j) => byte ^ temp[j]));
  }
  return words;
}

function gfMul(a: number, b: number): number {
  let result = 0;
  let x = a;
  let y = b;
  while (y) {
    if (y & 1) result ^= x;
    x = x & 0x80 ? ((x << 1) ^ 0x1b) & 0xff : (x << 1) & 0xff;
    y >>= 1;
  }
  return result;
}

function decryptBlock(block: number[], words: number[][]): number[] {
  // State is column-major, matching the AES spec layout.
  const state = [...block];
  const addRoundKey = (round: number) => {
    for (let col = 0; col < 4; col += 1) {
      for (let row = 0; row < 4; row += 1) state[col * 4 + row] ^= words[round * 4 + col][row];
    }
  };
  addRoundKey(10);
  for (let round = 9; round >= 1; round -= 1) {
    // InvShiftRows + InvSubBytes
    const shifted = new Array<number>(16);
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        shifted[col * 4 + row] = INV_SBOX[state[(((col - row) % 4) + 4) % 4 * 4 + row]];
      }
    }
    for (let i = 0; i < 16; i += 1) state[i] = shifted[i];
    addRoundKey(round);
    // InvMixColumns
    for (let col = 0; col < 4; col += 1) {
      const s = state.slice(col * 4, col * 4 + 4);
      state[col * 4] = gfMul(s[0], 14) ^ gfMul(s[1], 11) ^ gfMul(s[2], 13) ^ gfMul(s[3], 9);
      state[col * 4 + 1] = gfMul(s[0], 9) ^ gfMul(s[1], 14) ^ gfMul(s[2], 11) ^ gfMul(s[3], 13);
      state[col * 4 + 2] = gfMul(s[0], 13) ^ gfMul(s[1], 9) ^ gfMul(s[2], 14) ^ gfMul(s[3], 11);
      state[col * 4 + 3] = gfMul(s[0], 11) ^ gfMul(s[1], 13) ^ gfMul(s[2], 9) ^ gfMul(s[3], 14);
    }
  }
  const shifted = new Array<number>(16);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      shifted[col * 4 + row] = INV_SBOX[state[(((col - row) % 4) + 4) % 4 * 4 + row]];
    }
  }
  for (let i = 0; i < 16; i += 1) state[i] = shifted[i];
  addRoundKey(0);
  return state;
}

export function aes128CbcDecrypt(data: number[], key: number[], iv: number[]): number[] {
  const words = expandKey(key);
  const out: number[] = [];
  let previous = iv.slice(0, 16);
  for (let offset = 0; offset + 16 <= data.length; offset += 16) {
    const block = data.slice(offset, offset + 16);
    const plain = decryptBlock(block, words);
    for (let i = 0; i < 16; i += 1) out.push(plain[i] ^ previous[i]);
    previous = block;
  }
  const padding = out[out.length - 1];
  if (padding >= 1 && padding <= 16 && out.slice(-padding).every((byte) => byte === padding)) {
    return out.slice(0, out.length - padding);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Feed decoding (same obfuscation the server undoes in server/sports.ts).
// ---------------------------------------------------------------------------
function restoreAlphabet(value: string): string {
  const source = "fFgGjJkKaApPbBmMoOzZeEnNcCdDrRqQtTvVuUxXhHiIwWyYlLsS";
  const target = "aAbBcCdDeEfFgGhHiIjJkKlLmMnNoOpPqQrRsStTuUvVwWxXyYzZ";
  return [...value].map((char) => {
    const index = source.indexOf(char);
    return index >= 0 && index < 52 ? target[index] : char;
  }).join("");
}

function base64ToBytes(value: string): number[] {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const chunk = clean.slice(i, i + 4);
    const values = [...chunk].map((char) => (char === "=" ? 0 : alphabet.indexOf(char)));
    if (values.some((entry) => entry < 0)) break;
    bytes.push(((values[0] << 2) | (values[1] >> 4)) & 0xff);
    if (chunk[2] && chunk[2] !== "=") bytes.push((((values[1] & 0xf) << 4) | (values[2] >> 2)) & 0xff);
    if (chunk[3] && chunk[3] !== "=") bytes.push((((values[2] & 0x3) << 6) | values[3]) & 0xff);
  }
  return bytes;
}

function utf8Decode(bytes: number[]): string {
  let result = "";
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i];
    if (first < 0x80) {
      result += String.fromCharCode(first);
      i += 1;
    } else if ((first & 0xe0) === 0xc0 && i + 1 < bytes.length) {
      result += String.fromCharCode(((first & 0x1f) << 6) | (bytes[i + 1] & 0x3f));
      i += 2;
    } else if ((first & 0xf0) === 0xe0 && i + 2 < bytes.length) {
      result += String.fromCharCode(((first & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3;
    } else if ((first & 0xf8) === 0xf0 && i + 3 < bytes.length) {
      const code = ((first & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      result += String.fromCodePoint(code);
      i += 4;
    } else {
      i += 1;
    }
  }
  return result;
}

function asciiBytes(value: string): number[] {
  return [...value].map((char) => char.charCodeAt(0) & 0xff);
}

export function decodeSportFeed(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;
  try {
    const plain = aes128CbcDecrypt(base64ToBytes(restoreAlphabet(trimmed)), asciiBytes(FEED_KEY), asciiBytes(FEED_IV));
    return utf8Decode(plain).trim();
  } catch {
    return trimmed;
  }
}

// ---------------------------------------------------------------------------
// Remote stream-host config: the update manifest on GitHub carries
// `sportsStreamHost`; the last good value is cached on-device, and retired
// hosts in old links are remapped to whatever host is current.
// ---------------------------------------------------------------------------
let resolvedHost: string | null = null;

export async function resolveStreamHost(): Promise<string> {
  if (resolvedHost) return resolvedHost;
  const manifest = await fetchUpdateManifest().catch(() => null);
  const fromManifest = manifest?.sportsStreamHost ? normalizeStreamHost(manifest.sportsStreamHost) : "";
  if (fromManifest && fromManifest !== DEFAULT_STREAM_HOST) {
    resolvedHost = fromManifest;
    void AsyncStorage.setItem(HOST_CACHE_KEY, fromManifest).catch(() => undefined);
    return resolvedHost;
  }
  if (fromManifest) {
    resolvedHost = fromManifest;
    return resolvedHost;
  }
  const cached = await AsyncStorage.getItem(HOST_CACHE_KEY).catch(() => null);
  resolvedHost = cached ? normalizeStreamHost(cached) : DEFAULT_STREAM_HOST;
  return resolvedHost;
}

async function fetchFeedText(url: string, timeoutMs = 12_000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json, text/plain, */*", "user-agent": "Movie Room Android" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Sports feed failed (HTTP ${response.status}).`);
    return decodeSportFeed(await response.text());
  } finally {
    clearTimeout(timer);
  }
}

/** Stream events straight from the phone. Throws on failure so callers can
 *  fall back to the server copy. */
export async function fetchPhoneSportEvents(): Promise<SportEvent[]> {
  const host = await resolveStreamHost();
  const body = JSON.parse(await fetchFeedText(`${host}events.txt`)) as unknown;
  const events = extractFeedList(body, ["events", "data", "items", "results"])
    .map((item, index) => parseSportEvent(item, index))
    .filter((item): item is SportEvent => Boolean(item));
  if (!events.length) throw new Error("Sports feed returned no events.");
  return events;
}

/** One event's channel file straight from the phone (old hosts remapped). */
export async function fetchPhoneSportChannels(link: string): Promise<SportChannel[]> {
  if (!link) return [];
  const host = await resolveStreamHost();
  const url = remapStreamUrl(link, host);
  const body = JSON.parse(await fetchFeedText(url)) as unknown;
  const channels = extractFeedList(body, ["links", "data", "items", "results"])
    .map(parseSportChannel)
    .filter((item): item is SportChannel => Boolean(item));
  if (!channels.length) throw new Error("Sports feed returned no channels.");
  return channels;
}

const probeCache = new Map<string, { alive: boolean; at: number }>();

/** On-device liveness probe: the phone asks the playlist itself, honouring
 *  the channel's own "|Header=Value" suffixes. A failed probe only orders
 *  the list — the channel is still offered, never disabled. */
export async function probeSportChannel(channel: SportChannel): Promise<boolean> {
  const cached = probeCache.get(channel.url);
  if (cached && Date.now() - cached.at < 180_000) return cached.alive;
  // Same headers the player will send: stream-host Referer/Origin and
  // desktop UA by default, the channel's own &-joined suffix headers on
  // top. Probing with anything else answers a different question.
  const { url, requestHeaders } = liveStreamHeaders(channel.url);
  let alive = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(url, { headers: requestHeaders, signal: controller.signal });
    if (response.ok) {
      const body = await response.text();
      if (body.includes("#EXTM3U")) {
        // A master playlist can answer while its variants refuse (403 on
        // a bad UA), so confirm one variant playlist answers too.
        const variant = hlsVariantUrl(body, url);
        if (!variant) alive = true;
        else {
          const variantResponse = await fetch(variant, { headers: requestHeaders, signal: controller.signal });
          alive = variantResponse.ok && (await variantResponse.text()).includes("#EXTM3U");
        }
      }
    }
  } catch {
    alive = false;
  } finally {
    clearTimeout(timer);
  }
  probeCache.set(channel.url, { alive, at: Date.now() });
  return alive;
}

/** Probe the playable channels on-device and return them in play order:
 *  alive HLS first, DRM last. */
export async function orderSportChannels(channels: SportChannel[]): Promise<SportChannel[]> {
  const probed = await Promise.all(
    channels.map(async (channel) => (channel.drm ? channel : { ...channel, alive: await probeSportChannel(channel) })),
  );
  return sortSportChannels(probed);
}
