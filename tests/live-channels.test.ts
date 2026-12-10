import { describe, expect, it } from "vitest";

import { channelCategory, isPlayableChannel, playableChannels } from "../lib/live-channels";
import type { LiveTvChannel } from "../shared/live";

const hls = (id: string, name: string): LiveTvChannel => ({ id, name, url: `https://example.com/${id}/index.m3u8`, kind: "hls" });

describe("isPlayableChannel", () => {
  it("accepts direct HLS playlists only", () => {
    expect(isPlayableChannel(hls("k24", "K24"))).toBe(true);
    expect(isPlayableChannel({ url: "https://example.com/live/playlist.m3u8?token=1", kind: "hls" })).toBe(true);
    expect(isPlayableChannel({ url: "https://www.youtube-nocookie.com/embed/abc", kind: "youtube" })).toBe(false);
    expect(isPlayableChannel({ url: "https://www.youtube.com/watch?v=abc", kind: "hls" })).toBe(false);
    expect(isPlayableChannel({ url: "https://example.com/embed/player", kind: "hls" })).toBe(false);
    expect(isPlayableChannel({ url: "http://example.com/index.m3u8", kind: "hls" })).toBe(false);
  });
});

describe("playableChannels", () => {
  it("drops embedded channels an older server may still send, and dedupes", () => {
    const channels = [
      hls("akili-kids", "Akili Kids!"),
      { id: "citizen-tv", name: "Citizen TV Kenya", url: "https://www.youtube-nocookie.com/embed/gyp8Onb4vmk", kind: "youtube" },
      hls("k24", "K24"),
      hls("k24-copy", "K24 copy"),
    ] as LiveTvChannel[];
    channels[3] = { ...channels[3], url: channels[2].url };
    const result = playableChannels(channels);
    expect(result.map((c) => c.id)).toEqual(["akili-kids", "k24"]);
    expect(result[0].category).toBe("Kids");
    expect(result[1].category).toBe("News");
  });
});

describe("channelCategory", () => {
  it("categorises known and unknown channels", () => {
    expect(channelCategory({ id: "inooro-tv", name: "Inooro TV" })).toBe("General");
    expect(channelCategory({ id: "x", name: "Kids World" })).toBe("Kids");
    expect(channelCategory({ id: "y", name: "Family Faith" })).toBe("Family");
  });
});
