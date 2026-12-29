import AsyncStorage from "@react-native-async-storage/async-storage";

import { isDownloadableStream, startEpisodeDownload } from "@/lib/downloads";
import { fetchDownloadPlayback } from "@/lib/moviebox-client";
import { setPreparingDownloads } from "@/modules/cinemax-background-download";

// Persistent Quick Download queue. Selecting episodes only enqueues a job
// here (saved to AsyncStorage first), so leaving the Details page, switching
// tabs, backgrounding or even restarting the app never cancels it: the
// processor below is a module singleton, resumed from the root layout on
// launch. Episodes prepare in parallel (4 at a time) and each download
// starts the moment its stream resolves — no waiting for the whole queue.

const STORAGE_KEY = "cinemax.quick-download-queue.v1";
const PREPARE_CONCURRENCY = 6;
const MAX_ATTEMPTS = 3;

export type QuickDownloadEpisode = {
  number: number;
  title: string;
  image: string;
  attempts: number;
};

export type QuickDownloadJob = {
  id: string;
  subjectId: string;
  detailPath: string;
  title: string;
  cover: string;
  season: number;
  episodes: QuickDownloadEpisode[];
  createdAt: number;
};

let jobsCache: QuickDownloadJob[] | null = null;
let writeChain: Promise<void> = Promise.resolve();
let processing: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeQuickDownloadQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function loadJobs(): Promise<QuickDownloadJob[]> {
  if (jobsCache) return jobsCache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    jobsCache = raw ? (JSON.parse(raw) as QuickDownloadJob[]) : [];
  } catch {
    jobsCache = [];
  }
  return jobsCache;
}

async function persistJobs(): Promise<void> {
  const snapshot = JSON.stringify(jobsCache ?? []);
  const run = writeChain.then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot));
  writeChain = run.catch(() => undefined);
  await run;
  notify();
}

/** Episodes still preparing (not yet handed to the download engine). */
export async function listPendingQuickDownloads(): Promise<
  { jobId: string; title: string; cover: string; season: number; episode: QuickDownloadEpisode }[]
> {
  const jobs = await loadJobs();
  return jobs.flatMap((job) =>
    job.episodes.map((episode) => ({
      jobId: job.id,
      title: job.title,
      cover: episode.image || job.cover,
      season: job.season,
      episode,
    })),
  );
}

/** Remove preparing episodes from the queue (long-press multi-select delete).
 *  Episodes already being resolved are cancelled: the processor re-checks
 *  queue membership before starting each download, so a removed episode
 *  never starts downloading after deletion. */
export async function removePendingQuickDownloads(
  entries: { jobId: string; episodeNumber: number }[],
): Promise<number> {
  if (!entries.length) return 0;
  const jobs = await loadJobs();
  const drop = new Set(entries.map((e) => `${e.jobId}:${e.episodeNumber}`));
  let removed = 0;
  for (const job of jobs) {
    const before = job.episodes.length;
    job.episodes = job.episodes.filter((ep) => !drop.has(`${job.id}:${ep.number}`));
    removed += before - job.episodes.length;
  }
  jobsCache = jobs.filter((job) => job.episodes.length > 0);
  await persistJobs();
  return removed;
}

function isStillQueued(jobId: string, episodeNumber: number): boolean {
  return (jobsCache ?? []).some(
    (job) => job.id === jobId && job.episodes.some((ep) => ep.number === episodeNumber),
  );
}

export async function pendingQuickDownloadCount(): Promise<number> {
  const jobs = await loadJobs();
  return jobs.reduce((total, job) => total + job.episodes.length, 0);
}

export async function enqueueQuickDownload(input: {
  subjectId: string;
  detailPath: string;
  title: string;
  cover: string;
  season: number;
  episodes: { number: number; title: string; image: string }[];
}): Promise<void> {
  const jobs = await loadJobs();
  const existing = jobs.find(
    (job) => job.subjectId === input.subjectId && job.season === input.season,
  );
  const fresh = input.episodes
    .filter((episode) => !existing?.episodes.some((item) => item.number === episode.number))
    .map((episode) => ({ ...episode, attempts: 0 }));
  if (existing) {
    existing.episodes.push(...fresh);
    existing.episodes.sort((a, b) => a.number - b.number);
  } else if (fresh.length) {
    jobs.push({
      id: `${input.subjectId}-${input.season}-${Date.now()}`,
      subjectId: input.subjectId,
      detailPath: input.detailPath,
      title: input.title,
      cover: input.cover,
      season: input.season,
      episodes: fresh.sort((a, b) => a.number - b.number),
      createdAt: Date.now(),
    });
  }
  await persistJobs();
  void processQuickDownloadQueue();
}

/** Safe to call repeatedly (root layout on launch, after enqueue). */
export function processQuickDownloadQueue(): Promise<void> {
  if (processing) return processing;
  processing = (async () => {
    // Keep the native foreground service (and thus this JS process) alive
    // while episodes prepare, so backgrounding/closing the UI does not
    // stall the queue in "Preparing download...".
    await setPreparingDownloads(true).catch(() => undefined);
    const jobs = await loadJobs();
    // Flatten pending episodes in job/episode order; workers pull from the
    // front so the first selected episode prepares first.
    const pending: { job: QuickDownloadJob; episode: QuickDownloadEpisode }[] = [];
    for (const job of jobs) {
      for (const episode of job.episodes) pending.push({ job, episode });
    }
    let nextIndex = 0;
    const worker = async () => {
      while (nextIndex < pending.length) {
        const { job, episode } = pending[nextIndex];
        nextIndex += 1;
        if (!isStillQueued(job.id, episode.number)) continue; // deleted while queued
        let done = false;
        try {
          const playback = await fetchDownloadPlayback({
            subjectId: job.subjectId,
            detailPath: job.detailPath,
            season: job.season,
            episode: episode.number,
          });
          const stream = playback.streams.find((item) => isDownloadableStream(item));
          if (!isStillQueued(job.id, episode.number)) {
            done = true; // deleted while preparing: never start the download
          } else if (stream) {
            await startEpisodeDownload({
              subjectId: job.subjectId,
              detailPath: job.detailPath,
              title: job.title,
              seriesTitle: job.title,
              episodeTitle: episode.title || `Episode ${episode.number}`,
              cover: episode.image || job.cover,
              quality: stream.label,
              season: job.season,
              episode: episode.number,
              url: stream.url,
              subtitles: playback.subtitles,
              includeExtras: true,
            });
            done = true;
          } else {
            episode.attempts = MAX_ATTEMPTS; // no MP4 exists; retrying won't help
            done = true;
          }
        } catch {
          episode.attempts += 1;
          done = episode.attempts >= MAX_ATTEMPTS;
        }
        if (done) {
          job.episodes = job.episodes.filter((item) => item.number !== episode.number);
        }
        // Persist after every episode so a kill/background loses nothing:
        // started episodes are already in the native download engine, and
        // unstarted ones resume from this queue on next launch.
        jobsCache = (jobsCache ?? []).filter((item) => item.episodes.length > 0);
        await persistJobs();
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PREPARE_CONCURRENCY, pending.length) }, () => worker()),
    );
  })()
    .catch(() => undefined)
    .finally(() => {
      processing = null;
      void setPreparingDownloads(false).catch(() => undefined);
    });
  return processing;
}
