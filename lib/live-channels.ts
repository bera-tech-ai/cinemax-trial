import type { LiveTvChannel } from "@shared/live";

export type ChannelCategory = "Kenya" | "Africa" | "News" | "Sports" | "Movies" | "Music" | "Kids" | "Documentary" | "Gospel" | "Entertainment" | "Family" | "General";

export const CATEGORY_ORDER: ChannelCategory[] = ["Kenya", "Africa", "News", "Sports", "Movies", "Music", "Kids", "Documentary", "Gospel", "Entertainment", "Family", "General"];

export type PlayableChannel = LiveTvChannel & { category: ChannelCategory };

const CATEGORY_BY_ID: Record<string, ChannelCategory> = {
  "capuchin-tv": "Family",
};

/** Only direct HLS playlists play in Cinemax. Embedded/web-player channels
 *  (anything that is not an .m3u8 stream) are dropped here so they can never
 *  reach a list or the player, even if an older server still sends them. */
export function isPlayableChannel(channel: { url?: string; kind?: string }): boolean {
  const url = (channel.url ?? "").trim().toLowerCase();
  if (!url.startsWith("https://")) return false;
  if (channel.kind && channel.kind !== "hls") return false;
  const path = url.split(/[?#]/)[0];
  if (path.endsWith(".m3u8")) return true;
  // Deluxe Lounge: short link that redirects to a session HLS playlist
  // (probed 2026-12-13). The player follows the redirect in-app.
  return url.startsWith("https://jmp2.uk/");
}

export function channelCategory(channel: { id: string; name: string; category?: string }): ChannelCategory {
  if (channel.category && (CATEGORY_ORDER as string[]).includes(channel.category)) return channel.category as ChannelCategory;
  const known = CATEGORY_BY_ID[channel.id];
  if (known) return known;
  const name = channel.name.toLowerCase();
  if (/(kids|children|cartoon)/.test(name)) return "Kids";
  if (/(news|k24|ktn|ntv|citizen)/.test(name)) return "News";
  if (/(family|faith|gospel|church)/.test(name)) return "Family";
  return "General";
}

export function playableChannels(channels: readonly LiveTvChannel[] | undefined): PlayableChannel[] {
  const seen = new Set<string>();
  const result: PlayableChannel[] = [];
  for (const channel of channels ?? []) {
    if (!channel?.id || !channel.name || !isPlayableChannel(channel)) continue;
    const key = channel.url.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ ...channel, kind: "hls", category: channelCategory(channel) });
  }
  return result;
}

/** Probe a playlist so dead channels are hidden instead of shown broken.
 *  Returns true only when the playlist itself answers. */
export async function probeChannel(url: string, timeoutMs = 6000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/vnd.apple.mpegurl, application/x-mpegURL, */*" } });
    if (!response.ok) return false;
    const body = await response.text();
    return body.includes("#EXTM3U");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Probe with limited concurrency, reporting confirmed channels in
 *  catalogue order as batches land so Kenya shows first instead of
 *  waiting for all ~100 playlists. */
export async function liveChannels(
  channels: readonly LiveTvChannel[] | undefined,
  onProgress?: (confirmed: PlayableChannel[]) => void,
): Promise<PlayableChannel[]> {
  const playable = playableChannels(channels);
  const alive = new Array<boolean>(playable.length).fill(false);
  const batch = 12;
  for (let start = 0; start < playable.length; start += batch) {
    await Promise.all(playable.slice(start, start + batch).map(async (channel, offset) => {
      alive[start + offset] = await probeChannel(channel.url);
    }));
    onProgress?.(playable.filter((_, index) => alive[index]));
  }
  return playable.filter((_, index) => alive[index]);
}
