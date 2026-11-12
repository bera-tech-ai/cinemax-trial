import AsyncStorage from "@react-native-async-storage/async-storage";
export type SavedTitle = { id: string; title: string; cover: string; backdrop?: string; detailPath?: string; isSeries?: boolean; year?: string; rating?: string; updatedAt: number };
export type HistoryItem = SavedTitle & { season: number; episode: number; position: number; duration: number; percent: number };
const keys = { favorites: "cinemax:favorites", history: "cinemax:history", progress: "cinemax:progress", settings: "cinemax:settings" } as const;
async function read<T>(key: string, fallback: T): Promise<T> { try { const raw = await AsyncStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } }
async function write<T>(key: string, value: T): Promise<void> { await AsyncStorage.setItem(key, JSON.stringify(value)); }
export async function listFavorites(): Promise<SavedTitle[]> { return read(keys.favorites, []); }
export async function toggleFavorite(item: SavedTitle): Promise<boolean> { const list = await listFavorites(); const index = list.findIndex((entry) => entry.id === item.id); if (index >= 0) { list.splice(index, 1); await write(keys.favorites, list); return false; } list.unshift(item); await write(keys.favorites, list.slice(0, 200)); return true; }
export async function isFavorite(id: string): Promise<boolean> { return (await listFavorites()).some((item) => item.id === id); }
export async function listHistory(): Promise<HistoryItem[]> { return read(keys.history, []); }
export async function saveProgress(item: Omit<HistoryItem, "updatedAt">): Promise<void> { const list = await listHistory(); const next = { ...item, updatedAt: Date.now() }; const index = list.findIndex((entry) => entry.id === item.id && entry.season === item.season && entry.episode === item.episode); if (index >= 0) list.splice(index, 1); list.unshift(next); await write(keys.history, list.slice(0, 200)); await write(keys.progress, Object.fromEntries(list.map((entry) => [`${entry.id}:${entry.season}:${entry.episode}`, entry]))); }
export async function removeHistory(id: string): Promise<void> { const list = (await listHistory()).filter((item) => item.id !== id); await write(keys.history, list); }
export type AppSettings = { appearance: "dark" | "system" | "light"; notifications: boolean; releases: boolean; news: boolean };
export async function getSettings(): Promise<AppSettings> { return read(keys.settings, { appearance: "dark", notifications: true, releases: true, news: true }); }
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> { const settings = { ...(await getSettings()), ...patch }; await write(keys.settings, settings); return settings; }
