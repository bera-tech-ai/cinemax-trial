import type { HomeSection, MovieTitle } from "@shared/moviebox";
import { kidsSafeSection } from "./profiles";

/** The genre chips shown on every catalog screen. One list, so Movies,
 *  TV Shows and Explore can never drift apart again. */
export const GENRE_OPTIONS = [
  "Action",
  "Comedy",
  "Drama",
  "Horror",
  "Sci-Fi",
  "Thriller",
  "Anime",
  "Animation",
  "Mystery",
  "Romance",
  "Crime",
  "Adventure",
  "Fantasy",
] as const;

export const CATALOG_PAGE_SIZE = 30;

function normalizeGenre(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** "Action, Comedy" matches Comedy; "Sci-Fi" matches "SciFi" / "Sci Fi". */
export function matchesGenre(title: MovieTitle, genre: string): boolean {
  return normalizeGenre(title.genre).includes(normalizeGenre(genre));
}

/**
 * The full catalog for a Movies / TV Shows screen, from the home feed.
 * Dedupes across sections, applies the Kids whitelist at section level
 * (only clearly family-safe rows), then the genre filter. Pure data —
 * no invented titles, counts are the real filtered totals.
 */
export function catalogTitles(
  sections: HomeSection[],
  options: { genre?: string; kids?: boolean } = {},
): MovieTitle[] {
  const { genre, kids } = options;
  const seen = new Set<string>();
  const titles: MovieTitle[] = [];
  for (const section of sections) {
    if (kids && !kidsSafeSection(section.title)) continue;
    for (const title of section.items) {
      const key = title.id || title.title.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (genre && !matchesGenre(title, genre)) continue;
      titles.push(title);
    }
  }
  return titles;
}

/** Client-side paging over the (finite) home-feed catalog: show the first
 *  `visibleCount` titles, report whether more remain. */
export function paginateCatalog<T>(items: T[], visibleCount: number): { visible: T[]; hasMore: boolean; total: number } {
  return { visible: items.slice(0, visibleCount), hasMore: items.length > visibleCount, total: items.length };
}
