/**
 * Provider artwork URLs point at full-size originals on the aoneroom CDN
 * (posters are commonly 1080x1440 and 100KB-3MB; hero backdrops are
 * multi-MB PNGs). Loading those into 116dp cards across ~25 home rails
 * left posters blank for ages on mobile data. The CDN is Alibaba OSS and
 * honours x-oss-process resizing, so ask for the size we actually render:
 * a 3MB hero backdrop becomes ~160KB at w_1080, a poster ~25KB at w_360.
 */
import { peekDataSaver } from "./prefs";
export function sizedArtwork(url: string, width: number): string {
  if (peekDataSaver()) width = Math.max(240, Math.round(width * 0.6));
  if (!url) return "";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!/(^|\.)aoneroom\.com$/i.test(parsed.hostname)) return url;
  if (parsed.searchParams.has("x-oss-process")) return url;
  const process = `image/resize,w_${Math.round(width)}/format,jpg/quality,q_88`;
  const separator = parsed.search ? "&" : "?";
  return `${url}${separator}x-oss-process=${process}`;
}

/** Ordered, de-duplicated artwork candidates at a render width. */
export function artworkChain(width: number, ...urls: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const chain: string[] = [];
  for (const url of urls) {
    const sized = sizedArtwork((url ?? "").trim(), width);
    if (sized && !seen.has(sized)) {
      seen.add(sized);
      chain.push(sized);
    }
  }
  return chain;
}
