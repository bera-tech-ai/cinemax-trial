import { createHash, createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  base64Decode, base64Encode, buildPhoneDetail, collectShortSeries, fetchPhoneDramaBatch,
  hmacMd5Base64, isEnglishDrama, md5Hex, parseMiniEpisodes, parsePager, parseShortSeries, searchPhoneDramas,
  utf8Bytes, type PhoneSourceState,
} from "../lib/shorts-direct";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}));
vi.mock("../lib/moviebox-client", () => ({
  fetchMovieDetail: vi.fn(async () => { throw new Error("not found"); }),
}));


describe("shorts-direct signing primitives", () => {
  it("matches Node MD5 for ASCII and UTF-8", () => {
    for (const value of ["", "abc", "message digest", "Cinemax ✓ drama"]) {
      expect(md5Hex(value)).toBe(createHash("md5").update(value, "utf8").digest("hex"));
      expect(utf8Bytes(value)).toEqual([...Buffer.from(value, "utf8")]);
    }
  });

  it("round-trips base64 and matches Node HMAC-MD5", () => {
    const key = base64Decode(Buffer.from("probe-key").toString("base64"));
    expect(base64Encode(key)).toBe(Buffer.from("probe-key").toString("base64"));
    expect(hmacMd5Base64(key, "GET\napplication/json\n\n\n123\n\n/path?host=moviebox.ph")).toBe(
      createHmac("md5", Buffer.from("probe-key"))
        .update("GET\napplication/json\n\n\n123\n\n/path?host=moviebox.ph", "utf8")
        .digest("base64"),
    );
  });
});

describe("shorts-direct catalogue parsing", () => {
  it("parses nested subjects with language and episode totals", () => {
    const parsed = parseShortSeries({
      subject: {
        subjectId: "123", title: "Face My 101 Mafia Daddies",
        cover: { url: "//pbcdnw.aoneroom.com/cover.jpg" },
        episodeCount: 62, language: "en", genre: "Modern Drama|Romance", imdbRatingValue: "8.1",
      },
    });
    expect(parsed).toMatchObject({
      id: "123", title: "Face My 101 Mafia Daddies",
      cover: "https://pbcdnw.aoneroom.com/cover.jpg",
      episodesTotal: 62, language: "en", genre: "Modern Drama, Romance", source: "phone",
    });
  });

  it("collects and de-duplicates series from a paged payload", () => {
    const items = collectShortSeries({
      pager: { hasMore: true, totalCount: 30, page: 1 },
      items: [
        { subjectId: "1", title: "The Forbidden Bride" },
        { subject: { subjectId: "2", title: "Dragon King Returns" } },
        { subjectId: "1", title: "The Forbidden Bride" },
      ],
    });
    expect(items.map((item) => item.id)).toEqual(["1", "2"]);
    expect(parsePager({ pager: { hasMore: true, totalCount: 30 } }, 1, 10)).toEqual({ hasMore: true, totalCount: 30, page: 1 });
    expect(parsePager({ pager: { totalCount: 20 } }, 2, 10).hasMore).toBe(false);
    expect(parsePager({}, 1, 0).hasMore).toBe(false);
  });
});

describe("English filtering", () => {
  it("trusts a real language field", () => {
    expect(isEnglishDrama({ title: "Apa Pun", language: "en" })).toBe(true);
    expect(isEnglishDrama({ title: "The Secret Bride", language: "id" })).toBe(false);
    expect(isEnglishDrama({ title: "The Secret Bride", language: "English" })).toBe(true);
  });

  it("rejects non-Latin and clearly non-English Latin titles", () => {
    expect(isEnglishDrama({ title: "Семья заставляла меня" })).toBe(false);
    expect(isEnglishDrama({ title: "Sudah Terlambat, Dr. Hall" })).toBe(false);
    expect(isEnglishDrama({ title: "Yanlış Varis, Doğru Kadın" })).toBe(false);
    expect(isEnglishDrama({ title: "Tatlı Güllüğü" })).toBe(false);
    expect(isEnglishDrama({ title: "La esposa secreta del rey" })).toBe(false);
  });

  it("keeps English and ambiguous Latin titles", () => {
    expect(isEnglishDrama({ title: "Face My 101 Mafia Daddies" })).toBe(true);
    expect(isEnglishDrama({ title: "The Dragon King's Forbidden Maid" })).toBe(true);
    expect(isEnglishDrama({ title: "Omega Rising" })).toBe(true);
  });
});

describe("phone catalogue pagination", () => {
  afterEach(() => vi.unstubAllGlobals());

  function pagePayload(page: number, titles: string[], hasMore = true) {
    return {
      code: 0, message: "ok",
      data: {
        pager: { hasMore, totalCount: 100, page },
        items: titles.map((title, index) => ({ subjectId: `${page}-${index}-${title}`, title })),
      },
    };
  }

  it("pages both sources, filters English, dedupes against seen, and reports hasMore", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const page = Number(parsed.searchParams.get("page") ?? 1);
      const body = parsed.pathname.endsWith("new-release")
        ? pagePayload(page, [`The Secret Bride ${page}`, "Sudah Terlambat", `Dragon King ${page}`])
        : pagePayload(1, ["Forbidden Love", "Семья"], false);
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const state: PhoneSourceState[] = [
      { source: { kind: "new" }, nextPage: 1, exhausted: false },
      { source: { kind: "trending" }, nextPage: 1, exhausted: false },
    ];
    const progress: number[] = [];
    const batch = await fetchPhoneDramaBatch({
      state,
      seenIds: new Set(["1-0-The Secret Bride 1"]),
      targetEnglish: 5,
      maxPagesPerSource: 5,
      onItems: (items) => progress.push(items.length),
    });
    expect(batch.items.map((item) => item.title)).toEqual([
      "Dragon King 1", "Forbidden Love", "The Secret Bride 2", "Dragon King 2", "The Secret Bride 3", "Dragon King 3",
    ]);
    expect(batch.hasMore).toBe(true);
    expect(batch.state.find((entry) => entry.source.kind === "trending")?.exhausted).toBe(true);
    expect(progress.length).toBeGreaterThan(1);
  });

  it("stops a source that repeats itself instead of looping", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify(pagePayload(1, ["The Secret Bride"])),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const batch = await fetchPhoneDramaBatch({
      state: [{ source: { kind: "new" }, nextPage: 1, exhausted: false }],
      seenIds: new Set(),
      targetEnglish: 50,
      maxPagesPerSource: 10,
    });
    expect(batch.items).toHaveLength(1);
    expect(batch.hasMore).toBe(false);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe("phone detail construction", () => {
  const series = {
    id: "s1", title: "Secret Bride", cover: "", backdrop: "", year: "", rating: "",
    description: "", genre: "Drama", isSeries: true, hasResource: true, episodesTotal: 55, source: "phone" as const,
  };

  it("parses mini-list episodes with direct URLs and builds seasons", () => {
    const episodes = parseMiniEpisodes({
      list: [
        { miniId: "m1", ep: 1, se: 1, title: "Ep 1", videoUrl: "https://cdn.example/1.mp4", thumbnail: "https://cdn.example/1.jpg" },
        { miniId: "m2", ep: 2, se: 1, videoAddress: { url: "https://cdn.example/2.mp4" } },
        { miniId: "m2b", ep: 2, se: 1, videoUrl: "https://cdn.example/dup.mp4" },
      ],
    }, "s1");
    expect(episodes.map((episode) => episode.number)).toEqual([1, 2]);
    const detail = buildPhoneDetail(series, null, episodes);
    expect(detail.seasons).toEqual([{ season: 1, maxEpisode: 55 }]);
    expect(detail.directEpisodeUrls).toEqual({ "1|1": "https://cdn.example/1.mp4", "1|2": "https://cdn.example/2.mp4" });
  });

  it("falls back to the catalogue episode total when mini-list is empty", () => {
    const detail = buildPhoneDetail(series, null, []);
    expect(detail.seasons).toEqual([{ season: 1, maxEpisode: 55 }]);
    expect(detail.directEpisodeUrls).toEqual({});
  });
});


describe("phone-direct drama search (catalogue paging fallback)", () => {
  afterEach(() => vi.unstubAllGlobals());

  function payload(items: { subjectId: string; title: string }[], hasMore: boolean, page = 1) {
    return {
      code: 0, message: "ok",
      data: { pager: { hasMore, totalCount: 100, page }, items },
    };
  }

  it("pages catalogue sources, title-matches, English-filters and reports progressively", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const page = Number(parsed.searchParams.get("page") ?? 1);
      let body: unknown;
      if (parsed.pathname.endsWith("filter-items")) {
        body = { code: 0, message: "ok", data: { typeList: [] } };
      } else if (parsed.pathname.endsWith("new-release")) {
        body = page === 1
          ? payload([
              { subjectId: "n1", title: "The Secret Bride" },
              { subjectId: "n2", title: "Sudah Terlambat, Dr. Hall" },
              { subjectId: "n3", title: "Mafia King Returns" },
            ], true, 1)
          : payload([{ subjectId: "n4", title: "The Mafia Wife" }], false, 2);
      } else {
        body = payload([{ subjectId: "t1", title: "Dragon King Returns" }], false, 1);
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const progress: string[][] = [];
    const result = await searchPhoneDramas("mafia", {
      onMatches: (matches) => progress.push(matches.map((item) => item.id)),
    });
    expect(result.matches.map((item) => item.id).sort()).toEqual(["n3", "n4"]);
    expect(result.discovered.map((item) => item.id)).not.toContain("n2");
    expect(result.pagesFetched).toBe(3);
    expect(result.aborted).toBe(false);
    expect(progress.length).toBeGreaterThan(1);
  });

  it("honours abort before scanning", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify({ code: 0, message: "ok", data: { typeList: [] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();
    const result = await searchPhoneDramas("mafia", { signal: controller.signal });
    expect(result.aborted).toBe(true);
    expect(result.matches).toEqual([]);
    expect(result.pagesFetched).toBe(0);
  });

  it("throws when every source fails before yielding anything", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false, status: 403,
      text: async () => JSON.stringify({ code: 403, message: "Service not available in current region" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(searchPhoneDramas("mafia")).rejects.toThrow(/current region/);
  });
});
