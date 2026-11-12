import type { LiveTvData } from "../shared/live";

const channels: LiveTvData["channels"] = [
  { id: "akili-kids", name: "Akili Kids!", url: "https://m6.livecdn.io/akilikids.co.ke/akilikids.smil/playlist.m3u8", kind: "hls" },
  { id: "capuchin-tv", name: "Capuchin TV", url: "https://goliveafrica.media:9998/live/64227f58b8413/index.m3u8", kind: "hls" },
  { id: "family-tv", name: "Family TV", url: "https://207639.global.ssl.fastly.net/652949a03567cd3c766a21f0/live_6c33b9a069cf11eebe6363d9db657015/index.m3u8", kind: "hls" },
  { id: "inooro-tv", name: "Inooro TV", url: "https://live-onesignal.royalmedia.co.ke/live/T-MxRsFebq6zx7k2QFMbLw.m3u8", kind: "hls" },
  { id: "k24", name: "K24", url: "https://livecdn.premiumfree.tv/afxpstr/K24Backup/index.m3u8", kind: "hls" },
  { id: "morning-cloud-tv", name: "Morning Cloud TV", url: "https://livecdn.live247stream.com/mc/tv/playlist.m3u8", kind: "hls" },
  { id: "citizen-tv", name: "Citizen TV Kenya · YouTube", url: "https://www.youtube-nocookie.com/embed/gyp8Onb4vmk", kind: "youtube" },
  { id: "k24-youtube", name: "K24TV · YouTube", url: "https://www.youtube-nocookie.com/embed/uQMZvd00U4Y", kind: "youtube" },
  { id: "ktn-news", name: "KTN News Kenya · YouTube", url: "https://www.youtube-nocookie.com/embed/E7SkI8eoZNU", kind: "youtube" },
  { id: "ntv-kenya", name: "NTV Kenya · YouTube", url: "https://www.youtube-nocookie.com/embed/n65C6I_OYmc", kind: "youtube" },
  { id: "ramogi-tv", name: "Ramogi TV · YouTube", url: "https://www.youtube-nocookie.com/embed/QCjeln75wtI", kind: "youtube" },
];

export function liveTv(): LiveTvData {
  return { channels };
}
