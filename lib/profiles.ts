import AsyncStorage from "@react-native-async-storage/async-storage";

export type Profile = { id: string; name: string; color: string; kids: boolean; builtin?: boolean };
export const GUEST_PROFILE: Profile = { id: "guest", name: "Guest", color: "#3A3A3A", kids: false, builtin: true };
export const KIDS_PROFILE: Profile = { id: "kids", name: "Kids", color: "#1677FF", kids: true, builtin: true };
const PROFILES_KEY = "cinemax:profiles";
const ACTIVE_KEY = "cinemax:active-profile";
export const PROFILE_COLORS = ["#FF151B", "#1677FF", "#00A884", "#8F3DFF", "#FF6B35", "#E91E63", "#607D8B", "#4CAF50"];

let cachedActive: Profile | null = null;
const listeners = new Set<(profile: Profile) => void>();

async function readProfiles(): Promise<Profile[]> {
  try {
    const raw = await AsyncStorage.getItem(PROFILES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const custom = Array.isArray(parsed) ? parsed.filter((p): p is Profile => !!p && typeof p.id === "string" && typeof p.name === "string") : [];
    return [GUEST_PROFILE, KIDS_PROFILE, ...custom.filter((p) => p.id !== "guest" && p.id !== "kids")];
  } catch { return [GUEST_PROFILE, KIDS_PROFILE]; }
}
async function writeCustom(profiles: Profile[]): Promise<void> {
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles.filter((p) => !p.builtin)));
}
export async function listProfiles(): Promise<Profile[]> { return readProfiles(); }
export async function getActiveProfile(): Promise<Profile> {
  if (cachedActive) return cachedActive;
  const profiles = await readProfiles();
  let id = "guest";
  try { id = (await AsyncStorage.getItem(ACTIVE_KEY)) || "guest"; } catch { /* guest */ }
  cachedActive = profiles.find((p) => p.id === id) ?? GUEST_PROFILE;
  return cachedActive;
}
export function peekActiveProfile(): Profile { return cachedActive ?? GUEST_PROFILE; }
export async function setActiveProfile(id: string): Promise<Profile> {
  const profiles = await readProfiles();
  cachedActive = profiles.find((p) => p.id === id) ?? GUEST_PROFILE;
  await AsyncStorage.setItem(ACTIVE_KEY, cachedActive.id).catch(() => undefined);
  listeners.forEach((fn) => fn(cachedActive as Profile));
  return cachedActive;
}
export function subscribeProfile(fn: (profile: Profile) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export async function addProfile(name: string): Promise<Profile> {
  const profiles = await readProfiles();
  const profile: Profile = {
    id: `p${Date.now().toString(36)}`,
    name: name.trim().slice(0, 24) || "Profile",
    color: PROFILE_COLORS[profiles.length % PROFILE_COLORS.length],
    kids: false,
  };
  await writeCustom([...profiles, profile]);
  return profile;
}
export async function renameProfile(id: string, name: string): Promise<void> {
  const profiles = await readProfiles();
  await writeCustom(profiles.map((p) => (p.id === id && !p.builtin ? { ...p, name: name.trim().slice(0, 24) || p.name } : p)));
  if (cachedActive?.id === id) cachedActive = { ...cachedActive, name: name.trim().slice(0, 24) || cachedActive.name };
}
export async function deleteProfile(id: string): Promise<void> {
  if (id === "guest" || id === "kids") return;
  const profiles = await readProfiles();
  await writeCustom(profiles.filter((p) => p.id !== id));
  const suffixes = ["favorites", "music-favorites", "history", "progress", "drama-likes", "drama-saved-series", "recent-searches"];
  await AsyncStorage.multiRemove(suffixes.map((s) => `cinemax:${s}:${id}`)).catch(() => undefined);
  if (cachedActive?.id === id) await setActiveProfile("guest");
}
/** Storage key scoped to the active profile. Guest keeps the legacy
 *  unscoped keys so existing data migrates with no loss. */
export async function profileKey(base: string): Promise<string> {
  const profile = await getActiveProfile();
  return profile.id === "guest" ? base : `${base}:${profile.id}`;
}
export function isKidsProfile(profile: Profile): boolean { return profile.kids; }
/** Kids whitelist: only clearly family-safe catalogue rows. */
export function kidsSafeSection(title: string): boolean {
  return /anim|kids|family|cartoon|children|disney|pixar/i.test(title);
}
