import type { MovieDetail, MovieHome, MovieTitle } from "@shared/moviebox";

export type DramaQueueItem = {
  key: string;
  series: MovieTitle;
  detail: MovieDetail;
  season: number;
  episode: number;
  episodeTitle: string;
};

export const DRAMA_SHARE_BASE = "https://berahost-gbyspbc3.manus.space/web/site-ca040c0e3d56e8";

export function extractDramaCatalogue(home?: MovieHome | null): MovieTitle[] {
  if (!home) return [];
  const seen = new Set<string>();
  const items: MovieTitle[] = [];
  for (const section of home.sections) {
    if (!/short\s*drama/i.test(section.title)) continue;
    for (const item of section.items) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

export function episodeTitleFor(detail: MovieDetail, season: number, episode: number): string {
  const found = (detail.episodes[String(season)] ?? []).find((entry) => entry.number === episode);
  return found?.title?.trim() || `Episode ${episode}`;
}

export function buildDramaQueue(
  catalogue: MovieTitle[],
  details: Record<string, MovieDetail | undefined>,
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
export function nextDramaIndex(queue: DramaQueueItem[], fromIndex: number): number {
  if (!queue.length) return -1;
  const currentSeries = queue[fromIndex]?.series.id;
  const next = queue.findIndex((item, index) => index > fromIndex && item.series.id !== currentSeries);
  if (next >= 0) return next;
  const wrapped = queue.findIndex((item) => item.series.id !== currentSeries);
  return wrapped >= 0 ? wrapped : 0;
}

export function dramaShareUrl(seriesId: string, episode: number, season = 1): string {
  const base = `${DRAMA_SHARE_BASE}/drama/${encodeURIComponent(seriesId)}/${episode}`;
  return season > 1 ? `${base}?season=${season}` : base;
}

export function dramaDeepLink(seriesId: string, episode: number, season = 1): string {
  const base = `cinemax://drama/${encodeURIComponent(seriesId)}/${episode}`;
  return season > 1 ? `${base}?season=${season}` : base;
}
