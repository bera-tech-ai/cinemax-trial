import type { Novel, NovelChapter } from "../shared/content";
import { beraGet } from "./bera-api";

// Novels go through Bera API (/api/novels/*) with the unlimited key held
// server-side (Admin Settings / BERA_API_KEY env) — never in the APK.
// Direct NovelHub is only a fallback so reading never breaks if the API
// deploy lags behind the app.
const BASE = "https://novelhubapp.com";
const headers = { accept: "application/json", "x-client-info": JSON.stringify({ timezone: "Africa/Nairobi" }), referer: `${BASE}/`, "user-agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36" };
async function get(path: string): Promise<unknown> { const response = await fetch(`${BASE}${path}`, { headers }); if (!response.ok) throw new Error(`NovelHub failed (HTTP ${response.status})`); return response.json(); }
function text(value: unknown): string { return value == null ? "" : String(value).trim(); }
function cover(value: unknown): string { if (value && typeof value === "object") return text((value as Record<string, unknown>).url); return text(value); }
function toNovel(row: Record<string, unknown>): Novel { return { id: text(row.id ?? row.novelId), title: text(row.title), cover: cover(row.cover), author: text(row.author), description: text(row.description ?? row.summary), score: text(row.score), totalChapters: Number(row.totalChapters ?? 0), genres: Array.isArray(row.genres) ? row.genres.map(text).filter(Boolean) : [], detailPath: text(row.detailPath) }; }
function rows(value: unknown): Record<string, unknown>[] { return Array.isArray(value) ? value.filter((v) => v && typeof v === "object") as Record<string, unknown>[] : []; }

async function searchDirect(keyword: string): Promise<Novel[]> { const payload = await get(`/wefeed-h5novel-bff/web/novel/search?page=1&perPage=40&keyword=${encodeURIComponent(keyword)}&lang=en`) as Record<string, unknown>; const data = payload.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : {}; return rows(data.list).map(toNovel).filter((n) => n.id && n.title); }
export async function search(keyword = "werewolf"): Promise<Novel[]> {
  const q = keyword.trim() || "werewolf";
  try { const data = await beraGet(`/api/novels/search?q=${encodeURIComponent(q)}&limit=40`); const list = rows(data.results).map(toNovel).filter((n) => n.id && n.title); if (list.length) return list; } catch { /* fallback below */ }
  return searchDirect(q);
}

async function chaptersDirect(novelId: string): Promise<NovelChapter[]> { const payload = await get(`/wefeed-h5novel-bff/web/novel/chapter-list?novelId=${encodeURIComponent(novelId)}&order=ASC&lang=en`) as Record<string, unknown>; const data = payload.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : {}; return rows(data.chapterList).map((row, index) => ({ id: text(row.chapterId ?? row.id), number: Number(row.seq ?? index + 1), title: text(row.chapterName ?? row.title) || `Chapter ${index + 1}`, fileUrl: text(row.fileUrl) })); }
export async function chapters(novelId: string): Promise<NovelChapter[]> {
  try { const data = await beraGet(`/api/novels/${encodeURIComponent(novelId)}/chapters`); const list = rows(data.chapters).map((row, index) => ({ id: text(row.id), number: Number(row.number ?? index + 1), title: text(row.title) || `Chapter ${index + 1}`, fileUrl: text(row.fileUrl) })).filter((c) => c.id); if (list.length) return list; } catch { /* fallback below */ }
  return chaptersDirect(novelId);
}

export async function chapterContent(fileUrl: string): Promise<string> {
  // Only NovelHub chapter files — never fetch arbitrary URLs from clients.
  const host = new URL(fileUrl).hostname;
  if (!/(^|\.)novelhubapp\.com$/.test(host)) throw new Error("Chapter host not allowed");
  const response = await fetch(fileUrl, { headers: { ...headers, accept: "text/plain,text/html,*/*" } });
  if (!response.ok) throw new Error(`Chapter failed (HTTP ${response.status})`);
  return (await response.text()).replace(/\r/g, "").trim();
}

export async function chapterText(novelId: string, chapterId: string): Promise<string> {
  try { const data = await beraGet(`/api/novels/${encodeURIComponent(novelId)}/chapters/${encodeURIComponent(chapterId)}`); const t = text(data.text); if (t) return t; } catch { /* fallback below */ }
  const list = await chaptersDirect(novelId);
  const chapter = list.find((c) => c.id === chapterId) ?? list[0];
  if (!chapter?.fileUrl) throw new Error("Chapter not found");
  return chapterContent(chapter.fileUrl);
}

export async function recommendations(novelId: string): Promise<Novel[]> {
  try { const data = await beraGet(`/api/novels/${encodeURIComponent(novelId)}/recommendations`); const list = rows(data.results).map(toNovel).filter((n) => n.id && n.title && n.id !== novelId); if (list.length) return list.slice(0, 12); } catch { /* fallback below */ }
  const payload = await get(`/wefeed-h5novel-bff/recommend/content-list?recFrom=2&novelId=${encodeURIComponent(novelId)}&page=1&perPage=12&lang=en`) as Record<string, unknown>; const seen = new Set<string>(); const output: Novel[] = []; const visit = (value: unknown) => { if (Array.isArray(value)) { for (const child of value) visit(child); return; } if (value && typeof value === "object") { const novel = toNovel(value as Record<string, unknown>); if (novel.id && novel.title && novel.id !== novelId && !seen.has(novel.id)) { seen.add(novel.id); output.push(novel); return; } for (const child of Object.values(value)) visit(child); } }; visit(payload.data ?? payload); return output.slice(0, 12);
}
