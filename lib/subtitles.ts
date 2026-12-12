import type { MovieSubtitle } from "@shared/moviebox";

export type Cue = { start: number; end: number; text: string };

function subtitleSeconds(value: string): number {
  const parts = value.replace(",", ".").split(":").map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  const [hours, minutes, seconds] = parts;
  return hours * 3600 + minutes * 60 + seconds;
}

/** Parse SRT or WebVTT subtitle text into cues. */
export function parseSubtitles(raw: string): Cue[] {
  return raw.replace(/^\uFEFF/, "").split(/\r?\n\s*\r?\n/).flatMap((block) => {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const timing = lines.findIndex((line) => line.includes("-->"));
    if (timing < 0) return [];
    const [startRaw, endRaw] = lines[timing].split("-->").map((part) => part.trim().split(/\s+/)[0]);
    const start = subtitleSeconds(startRaw);
    const end = subtitleSeconds(endRaw);
    const text = lines.slice(timing + 1).join("\n").replace(/<[^>]+>/g, "");
    return Number.isFinite(start) && Number.isFinite(end) && text ? [{ start, end, text }] : [];
  });
}

export function isEnglishTrack(track: { code?: string; language?: string } | undefined | null): boolean {
  if (!track) return false;
  return /^(en|eng)([-_].*)?$/i.test((track.code ?? "").trim()) || /english/i.test(track.language ?? "");
}

/**
 * English first, provider order otherwise — matches the player's
 * default-English behaviour so a downloaded copy's first subtitle file is
 * the one the viewer would have seen streaming.
 */
export function orderSubtitlesEnglishFirst(subtitles: MovieSubtitle[]): MovieSubtitle[] {
  return [...subtitles].sort((a, b) => Number(isEnglishTrack(b)) - Number(isEnglishTrack(a)));
}

export type SubtitleTrackMeta = { code: string; language: string };

function filenameOf(uri: string): string {
  return decodeURIComponent(uri.split(/[?#]/, 1)[0].split("/").pop() ?? "");
}

/** Language token embedded in a downloaded subtitle filename, if any. */
function filenameLooksEnglish(uri: string): boolean {
  const name = filenameOf(uri).toLowerCase();
  return /(^|[._-])(en|eng|english)([._-]|$)/.test(name.replace(/\.(srt|vtt|ass|ssa)$/, ""));
}

/** Leading download index embedded in native subtitle filenames (`name.2-en.srt`). */
function filenameIndex(uri: string): number | null {
  const match = filenameOf(uri).match(/\.(\d+)(?:[-_.]|$)/);
  return match ? Number(match[1]) : null;
}

/**
 * Order a download record's saved subtitle files best-first: the English
 * track (by stored track metadata, then by filename) ahead of the rest.
 * Records saved before track metadata existed fall back to download order,
 * which is English-first for anything downloaded after this fix.
 */
export function orderedOfflineSubtitleUris(
  subtitleUris: string[] | undefined,
  subtitleTracks?: SubtitleTrackMeta[],
): string[] {
  const uris = (subtitleUris ?? []).filter(Boolean);
  const englishIndex = subtitleTracks?.findIndex((track) => isEnglishTrack(track)) ?? -1;
  const score = (uri: string, position: number): number => {
    if (filenameLooksEnglish(uri)) return 0;
    if (englishIndex >= 0 && (filenameIndex(uri) === englishIndex || position === englishIndex)) return 0;
    return 1;
  };
  return uris
    .map((uri, position) => ({ uri, position, score: score(uri, position) }))
    .sort((a, b) => a.score - b.score || a.position - b.position)
    .map((entry) => entry.uri);
}

export type SubtitleRecordLike = {
  subjectId: string;
  season: number;
  episode: number;
  title?: string;
  seriesTitle?: string;
  localUri?: string;
  subtitleUris?: string[];
};

/**
 * Find the download record carrying subtitles for what is playing.
 * Primary match is subjectId+season+episode; fallbacks cover entry points
 * whose params drift from the record (matching local file, then
 * title+season+episode) so downloaded subtitles are not silently missed.
 */
export function findSubtitleDownloadRecord<T extends SubtitleRecordLike>(
  records: T[],
  target: { subjectId: string; season: number; episode: number; localUri?: string; title?: string },
): T | undefined {
  const withSubtitles = records.filter((record) => record.subtitleUris?.length);
  const exact = withSubtitles.find(
    (record) => record.subjectId === target.subjectId && record.season === target.season && record.episode === target.episode,
  );
  if (exact) return exact;
  if (target.localUri) {
    const byFile = withSubtitles.find((record) => record.localUri && record.localUri === target.localUri);
    if (byFile) return byFile;
  }
  const wantedTitle = (target.title ?? "").trim().toLowerCase();
  if (wantedTitle) {
    return withSubtitles.find(
      (record) =>
        record.season === target.season &&
        record.episode === target.episode &&
        [record.title, record.seriesTitle].some((name) => (name ?? "").trim().toLowerCase() === wantedTitle),
    );
  }
  return undefined;
}
