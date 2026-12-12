import AsyncStorage from "@react-native-async-storage/async-storage";
import type { VideoFit } from "./video-fit";

export type AppPrefs = {
  defaultQuality: "auto" | "360" | "480" | "720" | "1080";
  subtitleLanguage: string;
  subtitleSize: "small" | "medium" | "large";
  subtitleBackground: boolean;
  autoplayTrailers: boolean;
  wifiOnlyDownloads: boolean;
  notifEpisodes: boolean;
  notifMatches: boolean;
  notifDrama: boolean;
  dataSaver: "auto" | "on" | "off";
  largerText: boolean;
  videoFit: VideoFit;
};
export const DEFAULT_PREFS: AppPrefs = {
  defaultQuality: "auto",
  subtitleLanguage: "en",
  subtitleSize: "medium",
  subtitleBackground: true,
  autoplayTrailers: true,
  wifiOnlyDownloads: false,
  notifEpisodes: true,
  notifMatches: true,
  notifDrama: true,
  dataSaver: "auto",
  largerText: false,
  videoFit: "fit",
};
const KEY = "cinemax:prefs";
let cached: AppPrefs | null = null;
const listeners = new Set<(prefs: AppPrefs) => void>();

export async function getPrefs(): Promise<AppPrefs> {
  if (cached) return cached;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cached = { ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) };
  } catch { cached = { ...DEFAULT_PREFS }; }
  return cached as AppPrefs;
}
export function peekPrefs(): AppPrefs { return cached ?? DEFAULT_PREFS; }
export async function savePrefs(patch: Partial<AppPrefs>): Promise<AppPrefs> {
  cached = { ...(await getPrefs()), ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(cached)).catch(() => undefined);
  listeners.forEach((fn) => fn(cached as AppPrefs));
  // Notification preferences ride OneSignal tags so sends can target them.
  if ("notifEpisodes" in patch || "notifMatches" in patch || "notifDrama" in patch) {
    try {
      const { OneSignal } = await import("react-native-onesignal");
      OneSignal.User.addTags({
        notif_episodes: cached.notifEpisodes ? "1" : "0",
        notif_matches: cached.notifMatches ? "1" : "0",
        notif_drama: cached.notifDrama ? "1" : "0",
      });
    } catch { /* push unavailable; local prefs still honoured */ }
  }
  return cached;
}
export function subscribePrefs(fn: (prefs: AppPrefs) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
/** Effective data-saver: explicit on/off wins; auto = cellular connection. */
let effectiveSaver = false;
export function peekDataSaver(): boolean { return effectiveSaver; }
export async function dataSaverActive(): Promise<boolean> {
  const prefs = await getPrefs();
  if (prefs.dataSaver === "on") { effectiveSaver = true; return true; }
  if (prefs.dataSaver === "off") { effectiveSaver = false; return false; }
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    effectiveSaver = state.type === Network.NetworkStateType.CELLULAR;
    return effectiveSaver;
  } catch { return effectiveSaver; }
}
export async function isWifi(): Promise<boolean> {
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    return state.type === Network.NetworkStateType.WIFI || state.type === Network.NetworkStateType.ETHERNET;
  } catch { return true; }
}
