import AsyncStorage from "@react-native-async-storage/async-storage";
import { profileKey } from "./profiles";
export type SavedTitle = { id: string; title: string; cover: string; backdrop?: string; detailPath?: string; isSeries?: boolean; year?: string; rating?: string; updatedAt: number };
export type SavedTrack = { id: string; title: string; cover: string; detailPath?: string; artist?: string; genre?: string; country?: string; updatedAt: number };
export type HistoryItem = SavedTitle & { season: number; episode: number; position: number; duration: number; percent: number };
const keys = { favorites: "cinemax:favorites", musicFavorites: "cinemax:music-favorites", history: "cinemax:history", progress: "cinemax:progress", settings: "cinemax:settings" } as const;
async function read<T>(key: string, fallback: T): Promise<T> { try { const raw = await AsyncStorage.getItem(key === keys.settings ? key : await profileKey(key)); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } }
async function write<T>(key: string, value: T): Promise<void> { await AsyncStorage.setItem(key === keys.settings ? key : await profileKey(key), JSON.stringify(value)); }
export async function clearHistory(): Promise<void> { await write(keys.history, []); await write(keys.progress, {}); }
export async function listFavorites(): Promise<SavedTitle[]> { return read(keys.favorites, []); }
export async function toggleFavorite(item: SavedTitle): Promise<boolean> { const list = await listFavorites(); const index = list.findIndex((entry) => entry.id === item.id); if (index >= 0) { list.splice(index, 1); await write(keys.favorites, list); return false; } list.unshift(item); await write(keys.favorites, list.slice(0, 200)); return true; }
export async function isFavorite(id: string): Promise<boolean> { return (await listFavorites()).some((item) => item.id === id); }
export async function listMusicFavorites(): Promise<SavedTrack[]> { return read(keys.musicFavorites, []); }
export async function toggleMusicFavorite(item: SavedTrack): Promise<boolean> { const list = await listMusicFavorites(); const index = list.findIndex((entry) => entry.id === item.id); if (index >= 0) { list.splice(index, 1); await write(keys.musicFavorites, list); return false; } list.unshift(item); await write(keys.musicFavorites, list.slice(0, 200)); return true; }
export async function listHistory(): Promise<HistoryItem[]> { return read(keys.history, []); }
export async function saveProgress(item: Omit<HistoryItem, "updatedAt">): Promise<void> { if (!item.id || item.duration <= 0 || item.position < 0) return; const position = Math.min(item.position, item.duration); const next = { ...item, position, percent: Math.max(0, Math.min(100, Math.round((position / item.duration) * 100))), updatedAt: Date.now() }; const list = await listHistory(); const index = list.findIndex((entry) => entry.id === item.id && entry.season === item.season && entry.episode === item.episode); if (index >= 0) list.splice(index, 1); list.unshift(next); const trimmed = list.slice(0, 200); await write(keys.history, trimmed); await write(keys.progress, Object.fromEntries(trimmed.map((entry) => [`${entry.id}|${entry.season}|${entry.episode}`, entry]))); }
export function progressKey(id: string, season: number, episode: number): string { return `${id}|${season}|${episode}`; }
export function resumePosition(item?: Pick<HistoryItem, "position" | "duration" | "percent">): number { if (!item || item.duration <= 0 || item.position < 10 || item.percent >= 95) return 0; return Math.max(0, Math.min(item.position, item.duration)); }
export function progressLabel(item?: Pick<HistoryItem, "percent">): string { if (!item || item.percent <= 0) return ""; return item.percent >= 98 ? "Watched" : `${item.percent}% watched`; }
export async function lastEpisode(id: string): Promise<{ season: number; episode: number } | null> { const item = (await listHistory()).find((entry) => entry.id === id && entry.season > 0); return item ? { season: item.season, episode: item.episode } : null; }
export async function removeHistory(id: string): Promise<void> { const list = (await listHistory()).filter((item) => item.id !== id); await write(keys.history, list); }
export type AppSettings = { appearance: "dark" | "system" | "light"; notifications: boolean; releases: boolean; news: boolean };
export async function getSettings(): Promise<AppSettings> { return read(keys.settings, { appearance: "dark", notifications: true, releases: true, news: true }); }
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> { const settings = { ...(await getSettings()), ...patch }; await write(keys.settings, settings); return settings; }
