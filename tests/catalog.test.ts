import { describe, expect, it } from "vitest";

import { catalogTitles, GENRE_OPTIONS, matchesGenre, paginateCatalog } from "@/lib/catalog";
import type { HomeSection, MovieTitle } from "@shared/moviebox";

function title(overrides: Partial<MovieTitle> = {}): MovieTitle {
  return {
    id: "t1",
    title: "Test Title",
    cover: "",
    backdrop: "",
    year: "2024",
    rating: "7.5",
    description: "",
    genre: "Action, Comedy",
    isSeries: false,
    hasResource: true,
    ...overrides,
  };
}

function section(name: string, items: MovieTitle[]): HomeSection {
  return { title: name, comingSoon: false, items };
}

describe("matchesGenre", () => {
  it("matches a genre inside a comma list", () => {
    expect(matchesGenre(title(), "Comedy")).toBe(true);
    expect(matchesGenre(title(), "Horror")).toBe(false);
  });

  it("is case-insensitive and ignores punctuation", () => {
    expect(matchesGenre(title({ genre: "Sci-Fi" }), "scifi")).toBe(true);
    expect(matchesGenre(title({ genre: "SciFi" }), "Sci-Fi")).toBe(true);
    expect(matchesGenre(title({ genre: "Romantic Comedy" }), "comedy")).toBe(true);
  });
});

describe("catalogTitles", () => {
  it("dedupes titles that appear in several sections", () => {
    const result = catalogTitles([
      section("Trending", [title({ id: "a" }), title({ id: "b" })]),
      section("Popular", [title({ id: "b" }), title({ id: "c" })]),
    ]);
    expect(result.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("filters every genre in the shared list, not just Comedy", () => {
    const sections = [
      section("All", [
        title({ id: "1", genre: "Comedy" }),
        title({ id: "2", genre: "Horror" }),
        title({ id: "3", genre: "Action" }),
      ]),
    ];
    expect(catalogTitles(sections, { genre: "Comedy" }).map((item) => item.id)).toEqual(["1"]);
    expect(catalogTitles(sections, { genre: "Horror" }).map((item) => item.id)).toEqual(["2"]);
    expect(catalogTitles(sections).map((item) => item.id)).toEqual(["1", "2", "3"]);
  });

  it("keeps only kids-safe sections for a Kids profile", () => {
    const sections = [
      section("Trending Now", [title({ id: "1", genre: "Action" })]),
      section("Animation for Kids", [title({ id: "2", genre: "Animation" })]),
      section("Family Movies", [title({ id: "3", genre: "Comedy" })]),
    ];
    expect(catalogTitles(sections, { kids: true }).map((item) => item.id)).toEqual(["2", "3"]);
    expect(catalogTitles(sections, { kids: false }).map((item) => item.id)).toEqual(["1", "2", "3"]);
  });

  it("covers every genre chip the catalog screens offer", () => {
    expect(GENRE_OPTIONS).toContain("Comedy");
    expect(GENRE_OPTIONS.length).toBe(13);
  });
});

describe("paginateCatalog", () => {
  it("shows the first batch and reports more remain", () => {
    const items = Array.from({ length: 45 }, (_, i) => i);
    expect(paginateCatalog(items, 30)).toEqual({ visible: items.slice(0, 30), hasMore: true, total: 45 });
    expect(paginateCatalog(items, 60)).toEqual({ visible: items, hasMore: false, total: 45 });
  });
});
