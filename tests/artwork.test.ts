import { describe, expect, it } from "vitest";

import { artworkChain, sizedArtwork } from "../lib/artwork";
import { titleToHero, titleToPoster } from "../lib/moviebox";
import type { MovieTitle } from "../shared/moviebox";

const COVER = "https://pbcdnw.aoneroom.com/image/2026/12/01/a90a4195b77bec48316724805d8e2c4b.jpg";
const BACKDROP = "https://pbcdnw.aoneroom.com/image/2026/12/08/c4690998fffff13aefb39e6910a72326.png";

function title(overrides: Partial<MovieTitle> = {}): MovieTitle {
  return {
    id: "1",
    title: "How to Rob a Bank",
    cover: COVER,
    backdrop: BACKDROP,
    year: "2026",
    rating: "6.5",
    description: "",
    genre: "Action,Comedy,Crime",
    isSeries: false,
    hasResource: true,
    ...overrides,
  };
}

describe("sizedArtwork", () => {
  it("asks the provider CDN for a resized JPEG instead of the multi-MB original", () => {
    expect(sizedArtwork(BACKDROP, 1080)).toBe(`${BACKDROP}?x-oss-process=image/resize,w_1080/format,jpg/quality,q_82`);
    expect(sizedArtwork(COVER, 360)).toBe(`${COVER}?x-oss-process=image/resize,w_360/format,jpg/quality,q_82`);
  });

  it("leaves non-provider and already-processed URLs alone", () => {
    expect(sizedArtwork("https://images.unsplash.com/photo-x?w=700", 360)).toBe("https://images.unsplash.com/photo-x?w=700");
    expect(sizedArtwork(`${COVER}?x-oss-process=image/resize,w_100`, 360)).toBe(`${COVER}?x-oss-process=image/resize,w_100`);
    expect(sizedArtwork("", 360)).toBe("");
    expect(sizedArtwork("not a url", 360)).toBe("not a url");
  });
});

describe("artworkChain", () => {
  it("orders candidates, drops empties and duplicates", () => {
    expect(artworkChain(360, "", COVER, COVER, BACKDROP)).toEqual([sizedArtwork(COVER, 360), sizedArtwork(BACKDROP, 360)]);
    expect(artworkChain(360, "", undefined, null)).toEqual([]);
  });
});

describe("title artwork mapping", () => {
  it("poster uses the sized cover with the backdrop as load fallback", () => {
    const poster = titleToPoster(title());
    expect(poster.image).toBe(sizedArtwork(COVER, 360));
    expect(poster.fallbackImage).toBe(sizedArtwork(BACKDROP, 360));
  });

  it("hero uses the sized backdrop with the cover as load fallback", () => {
    const hero = titleToHero(title());
    expect(hero.image).toBe(sizedArtwork(BACKDROP, 1080));
    expect(hero.fallbackImage).toBe(sizedArtwork(COVER, 1080));
  });

  it("a title with no backdrop still heroes on its cover, never a stock photo", () => {
    const hero = titleToHero(title({ backdrop: "" }));
    expect(hero.image).toBe(sizedArtwork(COVER, 1080));
    expect(hero.image).not.toContain("unsplash");
  });

  it("a title with no artwork yields empty images for the dark-panel fallback", () => {
    const hero = titleToHero(title({ cover: "", backdrop: "" }));
    expect(hero.image).toBe("");
    expect(titleToPoster(title({ cover: "", backdrop: "" })).image).toBe("");
  });
});
