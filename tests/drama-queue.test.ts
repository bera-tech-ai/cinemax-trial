import { describe, expect, it } from "vitest";

import { buildDramaQueue, dramaDeepLink, dramaShareUrl, extractDramaCatalogue, findDramaIndex, mergeDramaCatalogues, nextDramaIndex } from "../lib/drama-queue";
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
    expect(dramaShareUrl("1497867462384180128", 1)).toBe("https://berahost-gbyspbc3.manus.space/web/site-ca040c0e3d56e8/drama/1497867462384180128/1");
    expect(dramaDeepLink("1497867462384180128", 3, 2)).toBe("cinemax://drama/1497867462384180128/3?season=2");
  });
});
