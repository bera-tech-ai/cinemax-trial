import { Appearance } from "react-native";

import { CINEMAX } from "@/components/cinemax";
import { getSettings, saveSettings } from "@/lib/library";

/**
 * App-wide appearance. CINEMAX is the single palette object every screen
 * reads at render time; applying a theme rewrites its values and notifies
 * listeners so the root layout remounts the tree and every screen repaints
 * with the new colours. "system" follows the phone's own light/dark setting
 * and re-applies when the phone changes it.
 */

export type AppearanceMode = "dark" | "system" | "light";
export type ResolvedTheme = "dark" | "light";

const DARK_PALETTE = {
  bg: "#050505",
  surface: "#151515",
  surfaceRaised: "#1B1B1B",
  border: "#2A2A2A",
  white: "#FFFFFF",
  muted: "#A7A7A7",
};

const LIGHT_PALETTE = {
  bg: "#F5F5F7",
  surface: "#FFFFFF",
  surfaceRaised: "#E9E9EE",
  border: "#D8D8E0",
  white: "#131316",
  muted: "#5E5E68",
};

let mode: AppearanceMode = "dark";
let resolved: ResolvedTheme = "dark";
const listeners = new Set<() => void>();
let systemSubscription: { remove: () => void } | null = null;

function resolve(nextMode: AppearanceMode): ResolvedTheme {
  if (nextMode === "system") return Appearance.getColorScheme() === "light" ? "light" : "dark";
  return nextMode;
}

function paint() {
  const palette = resolved === "light" ? LIGHT_PALETTE : DARK_PALETTE;
  CINEMAX.bg = palette.bg;
  CINEMAX.surface = palette.surface;
  CINEMAX.surfaceRaised = palette.surfaceRaised;
  CINEMAX.border = palette.border;
  CINEMAX.white = palette.white;
  CINEMAX.muted = palette.muted;
}

function notify() {
  for (const listener of listeners) listener();
}

function applyMode(nextMode: AppearanceMode) {
  mode = nextMode;
  resolved = resolve(nextMode);
  paint();
  if (systemSubscription) {
    systemSubscription.remove();
    systemSubscription = null;
  }
  if (nextMode === "system") {
    systemSubscription = Appearance.addChangeListener(() => {
      const next = resolve("system");
      if (next !== resolved) {
        resolved = next;
        paint();
        notify();
      }
    });
  }
  notify();
}

export function getAppearanceMode(): AppearanceMode {
  return mode;
}

export function getResolvedTheme(): ResolvedTheme {
  return resolved;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Loads the saved appearance and applies it. Called once at app start. */
export async function initTheme(): Promise<void> {
  const settings = await getSettings();
  applyMode(settings.appearance);
}

/** Persists and applies a new appearance immediately. */
export async function setAppearanceMode(nextMode: AppearanceMode): Promise<void> {
  await saveSettings({ appearance: nextMode });
  applyMode(nextMode);
}
