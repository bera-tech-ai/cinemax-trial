import { Linking, Share } from "react-native";

export const SHARE_BASE = "https://cinemax-save.vercel.app";
export function titleShareUrl(id: string): string {
  return `${SHARE_BASE}/title/${encodeURIComponent(id)}`;
}
export function dramaShareUrl(seriesId: string, episode: number, season = 1): string {
  return `${SHARE_BASE}/drama/${encodeURIComponent(seriesId)}/${episode}${season > 1 ? `?season=${season}` : ""}`;
}
export async function shareTitle(title: string, id: string): Promise<void> {
  const url = titleShareUrl(id);
  try { await Share.share({ title, message: `Watch ${title} free on Cinemax\n${url}`, url }); } catch { /* dismissed */ }
}
export async function shareTitleWhatsApp(title: string, id: string): Promise<void> {
  const text = encodeURIComponent(`Watch ${title} free on Cinemax\n${titleShareUrl(id)}`);
  try { await Linking.openURL(`whatsapp://send?text=${text}`); }
  catch { await shareTitle(title, id); }
}
export async function shareDramaWhatsApp(title: string, seriesId: string, episode: number, season = 1): Promise<void> {
  const text = encodeURIComponent(`Watch ${title} Ep ${episode} free on Cinemax\n${dramaShareUrl(seriesId, episode, season)}`);
  try { await Linking.openURL(`whatsapp://send?text=${text}`); }
  catch { try { await Share.share({ message: decodeURIComponent(text) }); } catch { /* dismissed */ } }
}
