import type { DramaSeries } from "./drama-queue";

/**
 * Drama-only search matching.
 *
 * The provider's normal subject search does not index short dramas (verified
 * 2026-12-08: searching a known drama title returned zero), and the mobile
 * BFF exposes no shorts search endpoint. So Drama search title-matches over
 * (a) everything already known on-device and (b) pages of the phone-direct
 * catalogue sources. This module is the pure matching/ranking layer shared
 * by both.
 */

/** Lowercase, fold accents, and reduce punctuation to single spaces. */
export function normalizeDramaSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Rank a series against a query; -1 means no match. Every query token must
 * appear in the title (as a word prefix or substring). Exact and prefix
 * title matches rank first, then phrase matches, then token matches, with a
 * small bonus for known episode counts / artwork so richer copies of a
 * series win de-duplication.
 */
export function dramaSearchScore(series: DramaSeries, query: string): number {
  const needle = normalizeDramaSearchText(query);
  if (!needle) return -1;
  const title = normalizeDramaSearchText(series.title);
  if (!title) return -1;
  const tokens = needle.split(" ");
  const words = title.split(" ");

  let score: number;
  if (title === needle) score = 1000;
  else if (title.startsWith(`${needle} `) || title === needle) score = 900;
  else if (title.includes(needle)) score = 800;
  else {
    let tokenScore = 0;
    for (const token of tokens) {
      if (words.some((word) => word === token)) tokenScore += 60;
      else if (words.some((word) => word.startsWith(token))) tokenScore += 45;
      else if (title.includes(token)) tokenScore += 25;
      else return -1;
    }
    score = 400 + tokenScore;
  }

  // Shorter titles are usually the closer match for the same phrase.
  score -= Math.min(60, Math.max(0, title.length - needle.length));
  if (series.episodesTotal) score += 4;
  if (series.cover) score += 2;
  if (series.source === "server") score += 1;
  return score;
}

export function dramaMatchesQuery(series: DramaSeries, query: string): boolean {
  return dramaSearchScore(series, query) >= 0;
}

/**
 * Search a pool of known series: de-duplicated by ID (the richer copy wins),
 * best matches first, original pool order breaking ties.
 */
export function searchDramas(pool: DramaSeries[], query: string): DramaSeries[] {
  const needle = normalizeDramaSearchText(query);
  if (!needle) return [];
  const byId = new Map<string, { series: DramaSeries; score: number; index: number }>();
  pool.forEach((series, index) => {
    if (!series.id) return;
    const score = dramaSearchScore(series, needle);
    if (score < 0) return;
    const existing = byId.get(series.id);
    if (!existing || score > existing.score) byId.set(series.id, { series, score, index });
  });
  return [...byId.values()]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.series);
}

/** Merge local + phone-discovered matches into one ranked, de-duplicated list. */
export function mergeDramaSearchResults(
  local: DramaSeries[],
  remote: DramaSeries[],
  query: string,
): DramaSeries[] {
  return searchDramas([...local, ...remote], query);
}
