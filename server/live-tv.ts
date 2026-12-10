import type { LiveTvData } from "../shared/live";

// Direct HLS channels only. Embedded web-player channels were removed
// (2026-12-10): they did not play in the app. Capuchin TV was dropped the
// same day after its playlist returned 404.

const channels: LiveTvData["channels"] = [
  { id: "akili-kids", name: "Akili Kids!", url: "https://m6.livecdn.io/akilikids.co.ke/akilikids.smil/playlist.m3u8", kind: "hls" },
  { id: "family-tv", name: "Family TV", url: "https://207639.global.ssl.fastly.net/652949a03567cd3c766a21f0/live_6c33b9a069cf11eebe6363d9db657015/index.m3u8", kind: "hls" },
  { id: "inooro-tv", name: "Inooro TV", url: "https://live-onesignal.royalmedia.co.ke/live/T-MxRsFebq6zx7k2QFMbLw.m3u8", kind: "hls" },
  { id: "k24", name: "K24", url: "https://livecdn.premiumfree.tv/afxpstr/K24Backup/index.m3u8", kind: "hls" },
  { id: "morning-cloud-tv", name: "Morning Cloud TV", url: "https://livecdn.live247stream.com/mc/tv/playlist.m3u8", kind: "hls" },
];

export function liveTv(): LiveTvData {
  return { channels };
}
