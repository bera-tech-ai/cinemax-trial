import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import {
  FESTIVE_CONFIG_URL,
  FESTIVE_OFF,
  parseCachedFestive,
  parseFestiveConfig,
  type FestiveTheme,
} from "./festive-config";
import { dataSaverActive, subscribePrefs } from "./prefs";

export type { FestiveIntensity, FestiveTheme } from "./festive-config";
export { SNOWFLAKE_COUNT } from "./festive-config";

/**
 * Festive theme store. Decoration only — every path fails safe to OFF and
 * nothing here may block or break the app.
 *
 * Lifecycle: cached value applies instantly on launch (no flash), then the
 * admin config is fetched and wins. Unreachable/invalid config turns the
 * theme OFF and clears the cache. Refetches when the app returns to the
 * foreground after 30+ minutes. Data saver on => no fetch, no snowfall
 * (static accents from cache may still show; they cost nothing).
 */

const CACHE_KEY = "cinemax:festive-theme";
const REFRESH_AFTER_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;

export type FestiveState = FestiveTheme & {
  /** Effective data-saver state; snowfall is suppressed while true. */
  dataSaver: boolean;
};

let state: FestiveState = { ...FESTIVE_OFF, dataSaver: false };
let started = false;
let lastFetchAt = 0;
let fetching = false;
const listeners = new Set<(state: FestiveState) => void>();

function setState(patch: Partial<FestiveState>) {
  const next = { ...state, ...patch };
  if (next.enabled === state.enabled && next.intensity === state.intensity && next.dataSaver === state.dataSaver) return;
  state = next;
  listeners.forEach((fn) => fn(state));
}

export function peekFestive(): FestiveState {
  return state;
}

export function subscribeFestive(fn: (state: FestiveState) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useFestive(): FestiveState {
  const [value, setValue] = useState(state);
  useEffect(() => {
    setValue(state);
    return subscribeFestive(setValue);
  }, []);
  return value;
}

async function applyTheme(theme: FestiveTheme, cache: boolean) {
  setState(theme);
  try {
    if (cache) await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(theme));
    else await AsyncStorage.removeItem(CACHE_KEY);
  } catch {
    // Cache is best-effort only.
  }
}

async function refreshFestiveConfig(): Promise<void> {
  if (fetching) return;
  fetching = true;
  try {
    if (await dataSaverActive().catch(() => false)) {
      setState({ dataSaver: true });
      return; // Skip the fetch entirely; cached static accents may remain.
    }
    setState({ dataSaver: false });
    lastFetchAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let payload: unknown;
    try {
      const response = await fetch(FESTIVE_CONFIG_URL, { signal: controller.signal });
      if (!response.ok) throw new Error(`config ${response.status}`);
      payload = await response.json();
    } finally {
      clearTimeout(timer);
    }
    const theme = parseFestiveConfig(payload);
    await applyTheme(theme, theme.enabled);
  } catch {
    // Unreachable or invalid: festive OFF, normal design.
    await applyTheme(FESTIVE_OFF, false);
  } finally {
    fetching = false;
  }
}

/** Call once from the root layout. Safe to call more than once. */
export function initFestiveTheme(): void {
  if (started) return;
  started = true;
  void (async () => {
    const cached = parseCachedFestive(await AsyncStorage.getItem(CACHE_KEY).catch(() => null));
    if (cached.enabled) setState(cached);
    await refreshFestiveConfig();
  })().catch(() => undefined);

  AppState.addEventListener("change", (next) => {
    if (next !== "active") return;
    if (Date.now() - lastFetchAt >= REFRESH_AFTER_MS) void refreshFestiveConfig();
    else void dataSaverActive().then((saver) => setState({ dataSaver: saver })).catch(() => undefined);
  });

  // Turning data saver on/off in Settings takes effect immediately.
  subscribePrefs(() => {
    void dataSaverActive()
      .then((saver) => {
        setState({ dataSaver: saver });
        if (!saver && Date.now() - lastFetchAt >= REFRESH_AFTER_MS) void refreshFestiveConfig();
      })
      .catch(() => undefined);
  });
}
