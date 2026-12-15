import AsyncStorage from "@react-native-async-storage/async-storage";
import { CURRENT_APP_VERSION } from "./app-version";

export const UPDATE_MANIFEST_URL = "https://raw.githubusercontent.com/bera-tech-ai/cinemax-trial/test/vercel-apk/cinemax-update-test-disabled.json";
export type UpdateManifest = { version: string; title?: string; notes?: string[]; url: string; sportsStreamHost?: string };
const SEEN_KEY = "cinemax:update-seen-version";

export function isNewerVersion(candidate: string, installed: string): boolean {
  const parse = (v: string) => v.split(".").map((p) => Number.parseInt(p, 10) || 0);
  const next = parse(candidate); const current = parse(installed);
  for (let i = 0; i < Math.max(next.length, current.length); i += 1) {
    const diff = (next[i] ?? 0) - (current[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}
export async function fetchUpdateManifest(): Promise<UpdateManifest | null> {
  try {
    const response = await fetch(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`);
    if (!response.ok) return null;
    const manifest = (await response.json()) as UpdateManifest;
    return manifest.version && manifest.url ? manifest : null;
  } catch { return null; }
}
/** Popup shows once per newer version; "Not now" silences that version. */
export async function pendingUpdate(): Promise<UpdateManifest | null> {
  const manifest = await fetchUpdateManifest();
  if (!manifest || !isNewerVersion(manifest.version, CURRENT_APP_VERSION)) return null;
  const seen = await AsyncStorage.getItem(SEEN_KEY).catch(() => null);
  return seen === manifest.version ? null : manifest;
}
export async function dismissUpdate(version: string): Promise<void> {
  await AsyncStorage.setItem(SEEN_KEY, version).catch(() => undefined);
}
