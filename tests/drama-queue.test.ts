import { describe, expect, it } from "vitest";

import { buildDramaQueue, dramaDeepLink, dramaShareUrl, extractDramaCatalogue, findDramaIndex, nextDramaIndex } from "../lib/drama-queue";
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

  it("builds share and deep links", () => {
    expect(dramaShareUrl("1497867462384180128", 1)).toBe("https://berahost-gbyspbc3.manus.space/web/site-ca040c0e3d56e8/drama/1497867462384180128/1");
    expect(dramaDeepLink("1497867462384180128", 3, 2)).toBe("cinemax://drama/1497867462384180128/3?season=2");
  });
});
