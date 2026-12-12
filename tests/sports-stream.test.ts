import { createCipheriv } from "node:crypto";
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  hlsVariantUrl,
  liveStreamHeaders,
  MAX_FAILOVER_ATTEMPTS,
  nextUntriedServer,
  parseStreamHeaders,
  normalizeStreamHost,
  parseEventTime,
  parseSportChannel,
  parseSportEvent,
  remapStreamUrl,
  sortSportChannels,
} from "../shared/sports-stream";
import type { SportChannel } from "../shared/live";
import { aes128CbcDecrypt, decodeSportFeed, fetchPhoneSportChannels } from "../lib/sports-direct";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}));
vi.mock("../lib/update-check", () => ({
  fetchUpdateManifest: vi.fn(async () => null),
}));

describe("parseEventTime (DD/MM/YYYY GMT)", () => {
  it("parses days above 12, which Date.parse rejects", () => {
    expect(parseEventTime("13/12/2026", "19:45")).toBe(Date.UTC(2026, 11, 13, 19, 45));
    expect(parseEventTime("31/01/2027", "00:05")).toBe(Date.UTC(2027, 0, 31, 0, 5));
  });

  it("reads ambiguous dates as day-first, not month-first", () => {
    expect(parseEventTime("05/12/2026", "12:00")).toBe(Date.UTC(2026, 11, 5, 12, 0));
  });

  it("rejects impossible dates instead of rolling over", () => {
    expect(parseEventTime("31/02/2026", "12:00")).toBe(0);
    expect(parseEventTime("13/13/2026", "12:00")).toBe(0);
    expect(parseEventTime("", "12:00")).toBe(0);
    expect(parseEventTime("2026-12-13", "25:00")).toBe(0);
  });

  it("accepts YYYY-MM-DD and defaults a missing time to end of day GMT", () => {
    expect(parseEventTime("2026-12-13", "19:45")).toBe(Date.UTC(2026, 11, 13, 19, 45));
    expect(parseEventTime("13/12/2026", "")).toBe(Date.UTC(2026, 11, 13, 23, 59));
  });

  it("marks events live from the parsed GMT start", () => {
    const start = Date.UTC(2026, 11, 13, 19, 45);
    const event = parseSportEvent(
      { eventName: "A v B", date: "13/12/2026", time: "19:45", end_date: "13/12/2026", end_time: "22:45", links: "x.txt" },
      0,
      start + 60_000,
    );
    expect(event?.startMs).toBe(start);
    expect(event?.live).toBe(true);
    expect(event?.ended).toBe(false);
  });
});

describe("stream host remap + remote config", () => {
  it("remaps retired hosts to the current host, keeping path and query", () => {
    expect(remapStreamUrl("https://sohsjodhegsiejeh.shop/events/1.txt?a=2")).toBe("https://hsueuekaiwhhe.shop/events/1.txt?a=2");
    expect(remapStreamUrl("https://hshshebegge.store/x.txt", "https://new-host.example/")).toBe("https://new-host.example/x.txt");
  });

  it("leaves other URLs alone and resolves relative links against the host", () => {
    expect(remapStreamUrl("https://cdn.example.com/live.m3u8")).toBe("https://cdn.example.com/live.m3u8");
    expect(remapStreamUrl("/events/1.txt")).toBe("https://hsueuekaiwhhe.shop/events/1.txt");
    expect(remapStreamUrl("events/1.txt", "https://new-host.example")).toBe("https://new-host.example/events/1.txt");
  });

  it("only accepts https manifest hosts", () => {
    expect(normalizeStreamHost("https://new-host.example/path")).toBe("https://new-host.example/");
    expect(normalizeStreamHost("http://insecure.example/")).toBe("https://hsueuekaiwhhe.shop/");
    expect(normalizeStreamHost("")).toBe("https://hsueuekaiwhhe.shop/");
    expect(normalizeStreamHost(undefined)).toBe("https://hsueuekaiwhhe.shop/");
  });
});

function channel(name: string, overrides: Partial<SportChannel> = {}): SportChannel {
  return {
    name,
    url: `https://cdn.example.com/${name}.m3u8`,
    scheme: "",
    api: "",
    tokenApi: "",
    tag: "",
    colorHex: "",
    drm: false,
    alive: null,
    ...overrides,
  };
}

describe("channel parsing and ordering", () => {
  it("flags DASH and DRM-scheme feeds, keeps header suffixes", () => {
    expect(parseSportChannel({ name: "FHD", link: "https://cdn.example.com/a.mpd", scheme: "widevine", api: "https://license.example/" })?.drm).toBe(true);
    expect(parseSportChannel({ name: "HLS", link: "https://cdn.example.com/a.m3u8|Referer=https://x.example/" })).toMatchObject({
      drm: false,
      url: "https://cdn.example.com/a.m3u8|Referer=https://x.example/",
    });
    expect(parseSportChannel({ name: "Locked HLS", link: "https://cdn.example.com/a.m3u8", scheme: "clearkey" })?.drm).toBe(true);
    // The live feed stamps scheme "0" on plain HLS too — not DRM.
    expect(parseSportChannel({ name: "Plain HLS", link: "https://cdn.example.com/a.m3u8", scheme: "0" })?.drm).toBe(false);
    expect(parseSportChannel({ name: "Dead", link: "no_link" })).toBeNull();
  });

  it("sorts alive HLS first and DRM last, keeping probe-failed channels offered", () => {
    const sorted = sortSportChannels([
      channel("drm", { drm: true, url: "https://cdn.example.com/d.mpd" }),
      channel("failed", { alive: false }),
      channel("unprobed"),
      channel("alive", { alive: true }),
    ]);
    expect(sorted.map((entry) => entry.name)).toEqual(["alive", "unprobed", "failed", "drm"]);
  });
});

describe("auto-failover selection", () => {
  const servers = [
    { name: "One", url: "https://cdn.example.com/1.m3u8" },
    { name: "Two", url: "https://cdn.example.com/2.m3u8" },
    { name: "Three", url: "https://cdn.example.com/3.m3u8" },
  ];

  it("walks untried servers in order and never repeats one", () => {
    const tried = new Set<string>([servers[0].url]);
    const second = nextUntriedServer(servers, tried, 0);
    expect(second?.name).toBe("Two");
    tried.add(second!.url);
    expect(nextUntriedServer(servers, tried, 1)?.name).toBe("Three");
    tried.add(servers[2].url);
    expect(nextUntriedServer(servers, tried, 2)).toBeNull();
  });

  it("stops at the attempt budget even with servers left", () => {
    expect(nextUntriedServer(servers, new Set(), MAX_FAILOVER_ATTEMPTS)).toBeNull();
    expect(nextUntriedServer(servers, [], 0, 0)).toBeNull();
  });
});

describe("phone-direct feed decoding", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("matches the NIST AES-128-CBC vector (first block)", () => {
    const key = [0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6, 0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f, 0x3c];
    const cipher = [0x76, 0x49, 0xab, 0xac, 0x81, 0x19, 0xb2, 0x46, 0xce, 0xe9, 0x8e, 0x9b, 0x12, 0xe9, 0x19, 0x7d];
    const plain = aes128CbcDecrypt(cipher, key, Array.from({ length: 16 }, (_, i) => i));
    expect(plain.slice(0, 16)).toEqual([
      0x6b, 0xc1, 0xbe, 0xe2, 0x2e, 0x40, 0x9f, 0x96, 0xe9, 0x3d, 0x7e, 0x11, 0x73, 0x93, 0x17, 0x2a,
    ]);
  });

  it("decodes an obfuscated payload encoded exactly like the server feed", () => {
    // Read the provider material from the server source so the test carries
    // no second copy of it, then encode like the feed does.
    const serverSource = readFileSync(new URL("../server/sports.ts", import.meta.url), "utf8");
    const key = serverSource.match(/AES_KEY = Buffer\.from\("([^"]+)"/)?.[1] ?? "";
    const iv = serverSource.match(/AES_IV = Buffer\.from\("([^"]+)"/)?.[1] ?? "";
    expect(key).toHaveLength(16);
    const payload = JSON.stringify([{ name: "Server 1", link: "https://cdn.example.com/a.m3u8" }]);
    const cipher = createCipheriv("aes-128-cbc", Buffer.from(key, "utf8"), Buffer.from(iv, "utf8"));
    const encoded = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]).toString("base64");
    const source = "aAbBcCdDeEfFgGhHiIjJkKlLmMnNoOpPqQrRsStTuUvVwWxXyYzZ";
    const target = "fFgGjJkKaApPbBmMoOzZeEnNcCdDrRqQtTvVuUxXhHiIwWyYlLsS";
    const obfuscated = [...encoded].map((char) => {
      const index = source.indexOf(char);
      return index >= 0 ? target[index] : char;
    }).join("");
    expect(decodeSportFeed(obfuscated)).toBe(payload);
    expect(decodeSportFeed(payload)).toBe(payload);
  });

  it("fetches a channel file from the phone, remapping retired hosts", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{ name: "Server 1", link: "https://cdn.example.com/a.m3u8" }]),
      url,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const channels = await fetchPhoneSportChannels("https://sohsjodhegsiejeh.shop/events/9.txt");
    expect(fetchMock.mock.calls[0][0]).toBe("https://hsueuekaiwhhe.shop/events/9.txt");
    expect(channels.map((entry) => entry.name)).toEqual(["Server 1"]);
  });
});


describe("channel header suffix parsing", () => {
  it("parses &-joined suffixes after one pipe (the football 403 bug)", () => {
    const raw = "https://cdn.example.com/live.m3u8|User-Agent=Mozilla/5.0 Chrome/139&Referer=https://ref.example/&Origin=https://ref.example";
    const parsed = parseStreamHeaders(raw);
    expect(parsed.url).toBe("https://cdn.example.com/live.m3u8");
    // The old parser glued "&Referer=…" onto the User-Agent value.
    expect(parsed.headers["User-Agent"]).toBe("Mozilla/5.0 Chrome/139");
    expect(parsed.headers.Referer).toBe("https://ref.example/");
    expect(parsed.headers.Origin).toBe("https://ref.example");
  });

  it("keeps = inside values and passes every header through, case-insensitively", () => {
    const raw = "https://cdn.example.com/a.mpd|cookie=session=abc=def&x-playback-session-id=tok==&USER-AGENT=Custom/1.0&user-agent=Later/2.0";
    const { requestHeaders } = liveStreamHeaders(raw);
    expect(requestHeaders.cookie).toBe("session=abc=def");
    expect(requestHeaders["x-playback-session-id"]).toBe("tok==");
    expect(requestHeaders["User-Agent"]).toBe("Later/2.0");
  });

  it("defaults live Referer/Origin to the stream host with desktop UA", () => {
    const { url, requestHeaders } = liveStreamHeaders("https://cdn.example.com/a.m3u8");
    expect(url).toBe("https://cdn.example.com/a.m3u8");
    expect(requestHeaders.Referer).toBe("https://hsueuekaiwhhe.shop/");
    expect(requestHeaders.Origin).toBe("https://hsueuekaiwhhe.shop");
    expect(requestHeaders["User-Agent"]).toContain("Chrome/139");
  });

  it("aisports match-centre playlists default to the goalnivo Referer (403 otherwise)", () => {
    const { requestHeaders } = liveStreamHeaders("https://live-en.aisports.cc/moviebox/1/playlist.m3u8?sign=x&t=1");
    expect(requestHeaders.Referer).toBe("https://goalnivo.com/");
    expect(requestHeaders.Origin).toBe("https://goalnivo.com");
    const suffix = liveStreamHeaders("https://live-en.aisports.cc/a.m3u8|Referer=https://other.example/");
    expect(suffix.requestHeaders.Referer).toBe("https://other.example/");
  });

  it("channel referer overrides Referer and re-derives Origin; explicit origin wins", () => {
    const derived = liveStreamHeaders("https://cdn.example.com/a.m3u8|referer=https://sony.example/watch/");
    expect(derived.requestHeaders.Referer).toBe("https://sony.example/watch/");
    expect(derived.requestHeaders.Origin).toBe("https://sony.example/watch");
    const explicit = liveStreamHeaders("https://cdn.example.com/a.m3u8|Referer=https://a.example/&Origin=https://b.example");
    expect(explicit.requestHeaders.Origin).toBe("https://b.example");
  });

  it("still accepts repeated-pipe suffixes and bare URLs", () => {
    expect(parseStreamHeaders("https://cdn.example.com/a.m3u8|Referer=https://a.example/|Cookie=x=1").headers)
      .toEqual({ Referer: "https://a.example/", Cookie: "x=1" });
    expect(parseStreamHeaders("https://cdn.example.com/a.m3u8")).toEqual({
      url: "https://cdn.example.com/a.m3u8",
      headers: {},
    });
  });

  it("caps live-forever events with no end time at 6 hours", () => {
    const start = Date.UTC(2026, 11, 13, 19, 45);
    const event = { eventName: "A v B", date: "13/12/2026", time: "19:45", links: "x.txt" };
    expect(parseSportEvent(event, 0, start + 60_000)?.live).toBe(true);
    const stale = parseSportEvent(event, 0, start + 7 * 60 * 60 * 1000);
    expect(stale?.live).toBe(false);
    expect(stale?.ended).toBe(true);
  });

  it("finds the first HLS variant for probing, resolved against the master", () => {
    const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nhi.m3u8\n";
    expect(hlsVariantUrl(master, "https://cdn.example.com/live/master.m3u8"))
      .toBe("https://cdn.example.com/live/low/index.m3u8");
    expect(hlsVariantUrl("#EXTM3U\n#EXTINF:6,\nseg1.ts\n", "https://cdn.example.com/a.m3u8")).toBe("");
  });
});
