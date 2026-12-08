import { describe, expect, it } from "vitest";

import type { DramaSeries } from "../lib/drama-queue";
import {
  dramaMatchesQuery, mergeDramaSearchResults, normalizeDramaSearchText, searchDramas,
} from "../lib/drama-search";

function series(id: string, title: string, extra: Partial<DramaSeries> = {}): DramaSeries {
  return {
    id, title, cover: "", backdrop: "", year: "", rating: "", description: "",
    genre: "Short Drama", isSeries: true, hasResource: true, source: "phone", ...extra,
  };
}

const pool = [
  series("1", "The Mermaid's Tear", { source: "server", episodesTotal: 55 }),
  series("2", "The Dragon King's Forbidden Maid", { source: "server", episodesTotal: 63 }),
  series("3", "Face My 101 Mafia Daddies", { episodesTotal: 62 }),
  series("4", "Thirty Days with the Mafia Boss", { source: "server" }),
  series("5", "The Bride They Gave the Beast", { source: "server" }),
  series("6", "Forbidden Love of the Alpha"),
];

describe("drama search matching", () => {
  it("normalizes case, accents and punctuation", () => {
    expect(normalizeDramaSearchText("  The Dragon King's  Forbidden-Maid! ")).toBe("the dragon kings forbidden maid");
    expect(normalizeDramaSearchText("Café Señor")).toBe("cafe senor");
  });

  it("matches title fragments and multi-token queries in any order", () => {
    expect(searchDramas(pool, "mafia").map((item) => item.id)).toEqual(["3", "4"]);
    expect(searchDramas(pool, "maid dragon").map((item) => item.id)).toEqual(["2"]);
    expect(searchDramas(pool, "forbidden").map((item) => item.id)).toContain("2");
    expect(dramaMatchesQuery(pool[0], "mermaid tear")).toBe(true);
    expect(dramaMatchesQuery(pool[0], "mermaid dragon")).toBe(false);
  });

  it("ranks exact and prefix titles first", () => {
    const ranked = searchDramas(
      [series("a", "My Forbidden Love Story"), series("b", "Forbidden"), series("c", "Forbidden Love")],
      "forbidden",
    );
    expect(ranked.map((item) => item.id)).toEqual(["b", "c", "a"]);
  });

  it("returns nothing for empty or unmatched queries", () => {
    expect(searchDramas(pool, "")).toEqual([]);
    expect(searchDramas(pool, "   ")).toEqual([]);
    expect(searchDramas(pool, "spaceship")).toEqual([]);
  });

  it("de-duplicates by ID, preferring the richer copy", () => {
    const merged = mergeDramaSearchResults(
      [series("9", "Secret Bride")],
      [series("9", "Secret Bride", { cover: "https://cdn.example/p.jpg", episodesTotal: 48 })],
      "secret bride",
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].episodesTotal).toBe(48);
  });
});
