import { bffPost } from "./moviebox";
import type { MusicTrack } from "../shared/content";

function text(value: unknown): string { return value == null ? "" : String(value).trim(); }
function image(value: Record<string, unknown>): string { const raw = value.cover ?? value.image ?? value.thumbnail; if (raw && typeof raw === "object") return text((raw as Record<string, unknown>).url); return text(raw); }
function collect(value: unknown, output: MusicTrack[] = [], seen = new Set<string>()): MusicTrack[] {
  if (Array.isArray(value)) { for (const item of value) collect(item, output, seen); return output; }
  if (!value || typeof value !== "object") return output;
  const item = value as Record<string, unknown>;
  const id = text(item.subjectId ?? item.id);
  const title = text(item.title ?? item.name);
  if (id && title && !seen.has(id)) { seen.add(id); output.push({ id, title, cover: image(item), detailPath: text(item.detailPath), artist: text(item.artist ?? item.author ?? item.singer), genre: Array.isArray(item.genre) ? item.genre.map(text).join(", ") : text(item.genre), country: text(item.countryName ?? item.country), rating: text(item.imdbRatingValue ?? item.rating ?? item.score), releaseDate: text(item.releaseDate) }); return output; }
  for (const child of Object.values(item)) collect(child, output, seen);
  return output;
}

export async function search(keyword = "Afrobeats", page = 1, perPage = 24): Promise<MusicTrack[]> {
  const data = await bffPost("/wefeed-h5api-bff/subject/search", { keyword: keyword.trim() || "Afrobeats", page, perPage, subjectType: 6 });
  return collect(data);
}
