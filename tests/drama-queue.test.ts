import { describe, expect, it } from "vitest";

import { buildDramaQueue, canStartDramaTransition, DRAMA_TRANSITION_GUARD_MS, dramaDeepLink, dramaShareUrl, extractDramaCatalogue, findDramaIndex, isCurrentDramaEnd, mergeDramaCatalogues, nextDramaIndex, orderDramaCatalogueForSession, prevDramaIndex, shouldAnimateDramaJump } from "../lib/drama-queue";
import type { MovieDetail, MovieHome, MovieTitle } from "../shared/moviebox";

function title(id: string, name: string): MovieTitle {
  return { id, title: name, cover: "", backdrop: "", year: "2026", rating: "7.7", description: "", genre: "Modern Drama", isSeries: true, hasResource: true };
}
function detail(item: MovieTitle, seasons: { season: number; maxEpisode: number }[]): MovieDetail {
  return { ...item, detailPath: item.id, duration: "", contentRating: "", country: "", trailerUrl: "", genres: [], cast: [], seasons, episodes: {}, related: [] };
}

const a = title("a", "Alpha");
const b = title("b", "Beta");

describe("drama queue", () => {
  it("extracts only short-drama sections, de-duplicated", () => {
    const home: MovieHome = { hero: [], sections: [
      { title: "Trending Short Drama", comingSoon: false, items: [a, b, a] },
      { title: "Popular Movie", comingSoon: false, items: [title("c", "Movie")] },
    ] };
    expect(extractDramaCatalogue(home).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("walks series by series, episode by episode, across seasons", () => {
    const queue = buildDramaQueue([a, b], { a: detail(a, [{ season: 1, maxEpisode: 2 }, { season: 2, maxEpisode: 1 }]), b: detail(b, [{ season: 1, maxEpisode: 2 }]) });
    expect(queue.map((item) => item.key)).toEqual(["a|1|1", "a|1|2", "a|2|1", "b|1|1", "b|1|2"]);
    expect(findDramaIndex(queue, "b", 1, 2)).toBe(4);
  });

  it("skips to a different drama and wraps at the catalogue end", () => {
    const queue = buildDramaQueue([a, b], { a: detail(a, [{ season: 1, maxEpisode: 3 }]), b: detail(b, [{ season: 1, maxEpisode: 2 }]) });
    expect(nextDramaIndex(queue, 1)).toBe(3);
    expect(nextDramaIndex(queue, 4)).toBe(0);
    expect(prevDramaIndex(queue, 4)).toBe(0);
    expect(prevDramaIndex(queue, 3)).toBe(0);
    expect(prevDramaIndex(queue, 0)).toBe(3);
  });

  it("merges server and phone catalogues de-duplicated, server copy winning", () => {
    const server = [title("s1", "Server One"), title("s2", "Server Two"), title("s3", "Server Three")];
    const phone = [title("p1", "Phone One"), title("s2", "Phone Copy"), title("p2", "Phone Two")];
    expect(mergeDramaCatalogues(server, phone).map((item) => item.id)).toEqual(["s1", "s2", "p1", "p2", "s3"]);
    expect(mergeDramaCatalogues(server, []).map((item) => item.id)).toEqual(["s1", "s2", "s3"]);
    expect(mergeDramaCatalogues([], phone).map((item) => item.id)).toEqual(["p1", "s2", "p2"]);
  });

  it("carries direct episode URLs into the queue", () => {
    const detailWithUrls = { ...detail(a, [{ season: 1, maxEpisode: 2 }]), directEpisodeUrls: { "1|2": "https://cdn.example/2.mp4" } };
    const queue = buildDramaQueue([a], { a: detailWithUrls });
    expect(queue.map((item) => item.directVideoUrl)).toEqual(["", "https://cdn.example/2.mp4"]);
  });

  it("builds share and deep links", () => {
    expect(dramaShareUrl("1497867462384180128", 1)).toBe("https://cinemax-save.vercel.app/drama/1497867462384180128/1");
    expect(dramaDeepLink("1497867462384180128", 3, 2)).toBe("cinemax://drama/1497867462384180128/3?season=2");
  });

  it("shuffles the For You order per session without losing or duplicating series", () => {
    const catalogue = Array.from({ length: 10 }, (_, index) => title(`s${index + 1}`, `Series ${index + 1}`));
    const first = orderDramaCatalogueForSession(catalogue, "seed-a").map((item) => item.id);
    const second = orderDramaCatalogueForSession(catalogue, "seed-b").map((item) => item.id);
    // A permutation: every series exactly once, input untouched.
    expect([...first].sort()).toEqual(catalogue.map((item) => item.id).sort());
    expect(catalogue.map((item) => item.id)).toEqual(["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10"]);
    // Different session, different order and different starting drama.
    expect(first).not.toEqual(second);
    expect(first[0]).not.toBe(second[0]);
    expect(first[0]).not.toBe("s1");
    // Same session seed is deterministic.
    expect(orderDramaCatalogueForSession(catalogue, "seed-a").map((item) => item.id)).toEqual(first);
  });

  it("keeps existing order stable when a growth batch arrives shuffled", () => {
    const initial = Array.from({ length: 10 }, (_, index) => title(`s${index + 1}`, `Series ${index + 1}`));
    const growth = Array.from({ length: 10 }, (_, index) => title(`p${index + 1}`, `Phone ${index + 1}`));
    const before = orderDramaCatalogueForSession(initial, "seed-a").map((item) => item.id);
    const after = orderDramaCatalogueForSession([...initial, ...growth], "seed-a").map((item) => item.id);
    // No reshuffle mid-session: series already in the feed keep their
    // relative order; new arrivals slot in at random positions, not
    // appended in provider order.
    expect(after.filter((id) => id.startsWith("s"))).toEqual(before);
    expect(after.filter((id) => id.startsWith("p"))).not.toEqual(growth.map((item) => item.id));
    expect(after.slice(0, 10)).not.toEqual(before);
  });

  it("preserves the current episode when shuffled growth inserts series ahead of it", () => {
    const initial = [title("s1", "One"), title("s2", "Two"), title("s3", "Three")];
    const growth = [title("p1", "Phone One"), title("p2", "Phone Two")];
    const details = Object.fromEntries([...initial, ...growth].map((item) => [item.id, detail(item, [{ season: 1, maxEpisode: 2 }])]));
    const queueBefore = buildDramaQueue(orderDramaCatalogueForSession(initial, "seed-a"), details);
    const currentKey = queueBefore[2].key;
    const [seriesId, season, episode] = currentKey.split("|");
    const queueAfter = buildDramaQueue(orderDramaCatalogueForSession([...initial, ...growth], "seed-a"), details);
    const indexAfter = findDramaIndex(queueAfter, seriesId, Number(season), Number(episode));
    expect(indexAfter).toBeGreaterThanOrEqual(0);
    expect(queueAfter[indexAfter].key).toBe(currentKey);
  });
});

describe("drama transition guards", () => {
  it("only honours an end event from the current episode", () => {
    expect(isCurrentDramaEnd("a|1|2", "a|1|2")).toBe(true);
    // A pre-buffered or just-left page finishing must not advance the feed.
    expect(isCurrentDramaEnd("a|1|3", "a|1|2")).toBe(false);
    expect(isCurrentDramaEnd("", "a|1|2")).toBe(false);
  });

  it("blocks back-to-back programmatic transitions", () => {
    const startedAt = 10_000;
    expect(canStartDramaTransition(startedAt, startedAt)).toBe(false);
    expect(canStartDramaTransition(startedAt, startedAt + DRAMA_TRANSITION_GUARD_MS - 1)).toBe(false);
    expect(canStartDramaTransition(startedAt, startedAt + DRAMA_TRANSITION_GUARD_MS)).toBe(true);
    expect(canStartDramaTransition(0, startedAt)).toBe(true);
  });

  it("animates only adjacent jumps, never a rush through episodes", () => {
    expect(shouldAnimateDramaJump(4, 5)).toBe(true);
    expect(shouldAnimateDramaJump(5, 4)).toBe(true);
    // Next-drama targets sit a whole series away; wrap-around returns to 0.
    expect(shouldAnimateDramaJump(4, 55)).toBe(false);
    expect(shouldAnimateDramaJump(120, 0)).toBe(false);
    expect(shouldAnimateDramaJump(4, 4)).toBe(false);
  });
});
