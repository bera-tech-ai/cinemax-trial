import AsyncStorage from "@react-native-async-storage/async-storage";

import { isDownloadableStream, startEpisodeDownload } from "@/lib/downloads";
import { fetchDownloadPlayback } from "@/lib/moviebox-client";
import { setPreparingDownloads } from "@/modules/cinemax-background-download";

// Persistent Quick Download queue. Selecting episodes only enqueues a job
// here (saved to AsyncStorage first), so leaving the Details page, switching
// tabs, backgrounding or even restarting the app never cancels it: the
// processor below is a module singleton, resumed from the root layout on
// launch and re-triggered on every enqueue. It drains the queue in episode
// order, re-scanning until empty, so downloads start from any screen.

const STORAGE_KEY = "cinemax.quick-download-queue.v1";
const RETRY_DELAY_MS = 3000;
const MAX_ATTEMPTS = 10;
const START_TIMEOUT_MS = 45_000;
const OFFLINE_POLL_MS = 5_000;

export type QuickDownloadEpisode = {
  number: number;
  title: string;
  image: string;
  attempts: number;
  lastError?: string;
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

async function isOnline(): Promise<boolean> {
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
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

/** Safe to call repeatedly (root layout on launch, after enqueue).
 *
 *  The processor is a drain loop, not a one-shot snapshot: it re-scans the
 *  persisted queue after every pass, so episodes enqueued WHILE a pass is
 *  already running (the old bug: enqueue returned the in-flight promise and
 *  the new episodes sat in "Preparing" until the Downloads tab was opened
 *  and re-triggered processing) are picked up immediately, from any screen.
 *
 *  Episodes prepare one at a time, strictly in job/episode order, and each
 *  is handed to the native engine before the next prepares. That keeps the
 *  native queue in episode order (auto-next is systematic: E1, then E2...)
 *  instead of the old 6-parallel prepare, which enqueued episodes in
 *  stream-resolution order and split a slow connection six ways.
 *  A failed prepare does not block the rest: it is retried on the next
 *  pass (up to MAX_ATTEMPTS) after the remaining episodes have had a turn.
 */
export function processQuickDownloadQueue(): Promise<void> {
  if (processing) return processing;
  processing = (async () => {
    await setPreparingDownloads(true).catch(() => undefined);
    for (;;) {
      const jobs = await loadJobs();
      const pending: { job: QuickDownloadJob; episode: QuickDownloadEpisode }[] = [];
      for (const job of jobs) {
        const episodes = [...job.episodes].sort((a, b) => a.number - b.number);
        for (const episode of episodes) pending.push({ job, episode });
      }
      if (!pending.length) break;
      let progressed = false;
      let failedThisPass = false;
      for (const { job, episode } of pending) {
        if (!isStillQueued(job.id, episode.number)) continue;
        // Data finished / no internet: PAUSE preparing here instead of
        // burning attempts and silently dropping episodes (Tokyo Ghoul
        // stuck at Preparing after Safaricom data ended). Poll until the
        // connection returns, then continue automatically in order.
        while (!(await isOnline())) {
          if (!isStillQueued(job.id, episode.number)) break;
          episode.lastError = "Waiting for internet — will continue automatically";
          await persistJobs();
          await new Promise((resolve) => setTimeout(resolve, OFFLINE_POLL_MS));
        }
        if (!isStillQueued(job.id, episode.number)) continue;
        let done = false;
        try {
          const playback = await fetchDownloadPlayback({
            subjectId: job.subjectId,
            detailPath: job.detailPath,
            season: job.season,
            episode: episode.number,
          }, { fast: true });
          const stream = playback.streams.find((item) => isDownloadableStream(item));
          if (!isStillQueued(job.id, episode.number)) {
            done = true;
          } else if (stream) {
            await withTimeout(startEpisodeDownload({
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
            }), START_TIMEOUT_MS, "Starting the download took too long — retrying");
            done = true;
          } else {
            episode.attempts = MAX_ATTEMPTS;
            done = true;
          }
        } catch (error) {
          failedThisPass = true;
          episode.lastError = error instanceof Error ? error.message : "Preparing failed — retrying";
          // Offline failures never count toward the cap: the episode
          // stays queued and resumes when internet returns.
          if (await isOnline()) episode.attempts += 1;
          done = episode.attempts >= MAX_ATTEMPTS;
        }
        if (done) {
          job.episodes = job.episodes.filter((item) => item.number !== episode.number);
          progressed = true;
        }
        jobsCache = (jobsCache ?? []).filter((item) => item.episodes.length > 0);
        await persistJobs();
      }
      // Episodes that failed but still have attempts left get another pass
      // after a short backoff; episodes enqueued during this pass are in
      // the re-scan at the top of the loop either way.
      const remaining = (jobsCache ?? []).some((job) => job.episodes.length > 0);
      if (!remaining) break;
      if (failedThisPass) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      processing = null;
      void setPreparingDownloads(false).catch(() => undefined);
      // An enqueue that landed in the tiny window between the final
      // re-scan and here must not wait for the Downloads tab.
      void loadJobs().then((jobs) => {
        if (jobs.some((job) => job.episodes.length > 0)) void processQuickDownloadQueue();
      }).catch(() => undefined);
    });
  return processing;
}
