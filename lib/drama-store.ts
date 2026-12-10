import AsyncStorage from "@react-native-async-storage/async-storage";
import { profileKey } from "./profiles";

const LIKES_KEY = "cinemax:drama-likes";
const SAVED_KEY = "cinemax:drama-saved-series";

async function readList(key: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(await profileKey(key));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

async function toggle(key: string, value: string): Promise<string[]> {
  const list = await readList(key);
  const next = list.includes(value) ? list.filter((item) => item !== value) : [value, ...list].slice(0, 500);
  await AsyncStorage.setItem(await profileKey(key), JSON.stringify(next));
  return next;
}

export function dramaEpisodeKey(seriesId: string, season: number, episode: number): string {
  return `${seriesId}|${season}|${episode}`;
}

export async function listDramaLikes(): Promise<string[]> {
  return readList(LIKES_KEY);
}

export async function toggleDramaLike(seriesId: string, season: number, episode: number): Promise<string[]> {
  return toggle(LIKES_KEY, dramaEpisodeKey(seriesId, season, episode));
}

export async function listSavedDramaSeries(): Promise<string[]> {
  return readList(SAVED_KEY);
}

export async function toggleSavedDramaSeries(seriesId: string): Promise<string[]> {
  return toggle(SAVED_KEY, seriesId);
}
