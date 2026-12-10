import type { MovieDetail, MovieHome, MovieTitle } from "@shared/moviebox";

/** A short-drama series from the server row or the phone-direct catalogue. */
export type DramaSeries = MovieTitle & {
  episodesTotal?: number;
  language?: string;
  detailPath?: string;
  source?: "server" | "phone" | "cache";
};

/** MovieDetail plus direct episode video URLs when the phone-direct
 *  mini-list provides them (keyed "season|episode"). */
export type DramaDetail = MovieDetail & {
  directEpisodeUrls?: Record<string, string>;
};

export type DramaQueueItem = {
  key: string;
  series: DramaSeries;
  detail: DramaDetail;
  season: number;
  episode: number;
  episodeTitle: string;
  directVideoUrl: string;
};

export const DRAMA_SHARE_BASE = "https://cinemax-save.vercel.app";

export function extractDramaCatalogue(home?: MovieHome | null): DramaSeries[] {
  if (!home) return [];
  const seen = new Set<string>();
  const items: DramaSeries[] = [];
  for (const section of home.sections) {
    if (!/short\s*drama/i.test(section.title)) continue;
    for (const item of section.items) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push({ ...item, source: "server" });
    }
  }
  return items;
}

export function episodeTitleFor(detail: MovieDetail, season: number, episode: number): string {
  const found = (detail.episodes[String(season)] ?? []).find((entry) => entry.number === episode);
  return found?.title?.trim() || `Episode ${episode}`;
}

export function buildDramaQueue(
  catalogue: DramaSeries[],
  details: Record<string, DramaDetail | undefined>,
): DramaQueueItem[] {
  const queue: DramaQueueItem[] = [];
  for (const series of catalogue) {
    const detail = details[series.id];
    if (!detail) continue;
    const seasons = [...detail.seasons].sort((a, b) => a.season - b.season);
    for (const season of seasons) {
      for (let episode = 1; episode <= season.maxEpisode; episode += 1) {
        queue.push({
          key: `${series.id}|${season.season}|${episode}`,
          series,
          detail,
          season: season.season,
          episode,
          episodeTitle: episodeTitleFor(detail, season.season, episode),
          directVideoUrl: detail.directEpisodeUrls?.[`${season.season}|${episode}`] ?? "",
        });
      }
    }
  }
  return queue;
}

export function findDramaIndex(queue: DramaQueueItem[], seriesId: string, season: number, episode: number): number {
  return queue.findIndex((item) => item.series.id === seriesId && item.season === season && item.episode === episode);
}

/** First episode of the next different series after `fromIndex`; wraps to the start. */
/** Previous different series in feed order, wrapping to the end. Symmetric
 *  with nextDramaIndex; lands on that series' first queued episode. */
export function prevDramaIndex(queue: DramaQueueItem[], fromIndex: number): number {
  if (!queue.length) return -1;
  const currentSeries = queue[fromIndex]?.series.id;
  for (let index = fromIndex - 1; index >= 0; index -= 1) {
    if (queue[index].series.id !== currentSeries) {
      const seriesId = queue[index].series.id;
      const first = queue.findIndex((item) => item.series.id === seriesId);
      return first >= 0 ? first : index;
    }
  }
  for (let index = queue.length - 1; index > fromIndex; index -= 1) {
    if (queue[index].series.id !== currentSeries) {
      const seriesId = queue[index].series.id;
      const first = queue.findIndex((item) => item.series.id === seriesId);
      return first >= 0 ? first : index;
    }
  }
  return fromIndex;
}

export function nextDramaIndex(queue: DramaQueueItem[], fromIndex: number): number {
  if (!queue.length) return -1;
  const currentSeries = queue[fromIndex]?.series.id;
  const next = queue.findIndex((item, index) => index > fromIndex && item.series.id !== currentSeries);
  if (next >= 0) return next;
  const wrapped = queue.findIndex((item) => item.series.id !== currentSeries);
  return wrapped >= 0 ? wrapped : 0;
}

/**
 * Transition guards for the paging feed. An episode-end event is only
 * honoured from the episode that is actually current (a pre-buffered or
 * just-left page finishing must not advance the feed), and programmatic
 * transitions (auto-advance, Next drama) cannot start back-to-back, so one
 * end event or double-tap can never rush past a drama.
 */
export const DRAMA_TRANSITION_GUARD_MS = 650;

export function isCurrentDramaEnd(endedKey: string, currentKey: string): boolean {
  return Boolean(endedKey) && endedKey === currentKey;
}

export function canStartDramaTransition(
  lastStartedAt: number,
  now: number,
  guardMs: number = DRAMA_TRANSITION_GUARD_MS,
): boolean {
  return now - lastStartedAt >= guardMs;
}

/**
 * Only adjacent pages animate. Next-drama and wrap-around targets can be
 * dozens of episodes away; animating that scroll flies through every
 * intermediate episode (the flicker/rush Bera reported), so long jumps
 * land instantly instead.
 */
export function shouldAnimateDramaJump(fromIndex: number, toIndex: number): boolean {
  return Math.abs(toIndex - fromIndex) === 1;
}

export function dramaShareUrl(seriesId: string, episode: number, season = 1): string {
  const base = `${DRAMA_SHARE_BASE}/drama/${encodeURIComponent(seriesId)}/${episode}`;
  return season > 1 ? `${base}?season=${season}` : base;
}

export function dramaDeepLink(seriesId: string, episode: number, season = 1): string {
  const base = `cinemax://drama/${encodeURIComponent(seriesId)}/${episode}`;
  return season > 1 ? `${base}?season=${season}` : base;
}

/**
 * Merge the proven server row with phone-direct discoveries: de-duplicated by
 * series ID (server copy wins), first two server series lead, then phone
 * discoveries with the remaining server series interspersed. This is the
 * stable catalogue order (Following list, deep-link lookup); the For You feed
 * shuffles it per session via orderDramaCatalogueForSession.
 */
export function mergeDramaCatalogues(server: DramaSeries[], phone: DramaSeries[]): DramaSeries[] {
  const seen = new Set<string>();
  const unique = (items: DramaSeries[]) => items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  const serverItems = unique(server);
  const phoneItems = unique(phone);
  if (!phoneItems.length) return serverItems;
  if (!serverItems.length) return phoneItems;
  const merged: DramaSeries[] = [...serverItems.slice(0, 2)];
  const rest = serverItems.slice(2);
  phoneItems.forEach((item, index) => {
    merged.push(item);
    if ((index + 1) % 6 === 0 && rest.length) merged.push(rest.shift() as DramaSeries);
  });
  merged.push(...rest);
  return merged;
}

/** Stable pseudo-random rank in [0, 1) for a series within one session. */
function dramaSessionRank(seed: string, seriesId: string): number {
  const value = `${seed}|${seriesId}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  // Murmur3-style finalizer so similar series IDs spread across the range.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

/**
 * TikTok-style For You order for one app session: every series gets a random
 * rank from the session seed, so the feed opens on a different drama each
 * launch instead of always the first server-row title. Because ranks depend
 * only on (seed, series ID), the relative order of series already in the
 * feed never changes mid-session — growth batches slot in at random
 * positions rather than provider order, and the playing episode is never
 * yanked by a reshuffle.
 */
export function orderDramaCatalogueForSession(items: DramaSeries[], seed: string): DramaSeries[] {
  const ranks = new Map(items.map((item) => [item.id, dramaSessionRank(seed, item.id)]));
  return [...items].sort((a, b) => {
    const byRank = (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0);
    return byRank !== 0 ? byRank : a.id.localeCompare(b.id);
  });
}
