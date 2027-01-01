import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();
const started: number[] = [];
let playbackImpl: (episode: number) => Promise<unknown>;
let online = true;

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
  },
}));

vi.mock("@/lib/downloads", () => ({
  isDownloadableStream: () => true,
  startEpisodeDownload: async (input: { episode: number }) => { started.push(input.episode); },
}));

vi.mock("@/lib/moviebox-client", () => ({
  fetchDownloadPlayback: async (input: { episode: number }) => playbackImpl(input.episode),
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: async () => ({ isConnected: online, isInternetReachable: online }),
}));

vi.mock("@/modules/cinemax-background-download", () => ({
  setPreparingDownloads: async () => undefined,
}));

const okPlayback = async () => ({
  streams: [{ url: "https://seg.example/playlist.m3u8", label: "360p" }],
  subtitles: [],
});

async function freshQueue() {
  vi.resetModules();
  return import("@/lib/quick-download");
}

const job = (episodes: number[]) => ({
  subjectId: "show-1",
  detailPath: "show-1",
  title: "Show",
  cover: "",
  season: 1,
  episodes: episodes.map((number) => ({ number, title: `Episode ${number}`, image: "" })),
});

describe("quick download queue processor", () => {
  beforeEach(() => {
    storage.clear();
    started.length = 0;
    playbackImpl = okPlayback;
    online = true;
  });

  it("starts downloads on enqueue, in episode order (auto-next order)", async () => {
    const queue = await freshQueue();
    await queue.enqueueQuickDownload(job([3, 1, 2]));
    await queue.processQuickDownloadQueue();
    expect(started).toEqual([1, 2, 3]);
    expect(await queue.pendingQuickDownloadCount()).toBe(0);
  });

  it("picks up episodes enqueued while a pass is already running, without the Downloads tab", async () => {
    const queue = await freshQueue();
    let releaseFirst!: () => void;
    playbackImpl = async (episode: number) => {
      if (episode === 1) await new Promise<void>((resolve) => { releaseFirst = resolve; });
      return okPlayback();
    };
    // App launch starts the processor; episode 1 is still resolving when
    // the user enqueues episode 2 from the details page.
    await queue.enqueueQuickDownload(job([1]));
    const processing = queue.processQuickDownloadQueue();
    await vi.waitFor(() => expect(releaseFirst).toBeTypeOf("function"));
    await queue.enqueueQuickDownload(job([2]));
    releaseFirst();
    await processing;
    expect(started).toEqual([1, 2]);
    expect(await queue.pendingQuickDownloadCount()).toBe(0);
  });

  it("pauses preparing while offline and resumes on reconnect without dropping episodes", async () => {
    vi.useFakeTimers();
    try {
      const queue = await freshQueue();
      online = false;
      await queue.enqueueQuickDownload(job([1, 2, 3, 4]));
      const processing = queue.processQuickDownloadQueue();
      await vi.advanceTimersByTimeAsync(60_000);
      // Still queued, nothing started, nothing dropped while offline.
      expect(started).toEqual([]);
      expect(await queue.pendingQuickDownloadCount()).toBe(4);
      online = true;
      await vi.advanceTimersByTimeAsync(10_000);
      await processing;
      expect(started).toEqual([1, 2, 3, 4]);
      expect(await queue.pendingQuickDownloadCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a failed prepare on a later pass instead of stranding it", async () => {
    const queue = await freshQueue();
    let calls = 0;
    playbackImpl = async () => {
      calls += 1;
      if (calls === 1) throw new Error("provider slow");
      return okPlayback();
    };
    await queue.enqueueQuickDownload(job([1]));
    await queue.processQuickDownloadQueue();
    expect(started).toEqual([1]);
    expect(await queue.pendingQuickDownloadCount()).toBe(0);
  }, 15_000);
});
