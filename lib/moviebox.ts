import type { MovieTitle } from "@shared/moviebox";
import type { PosterItem } from "@/components/cinemax";
import { artworkChain } from "./artwork";

export function titleToPoster(title: MovieTitle): PosterItem {
  // Cards render ~116dp wide; w_360 covers 3x screens at a fraction of the
  // original file size. Backdrop is the fallback if the cover fails to load.
  const [image = "", fallbackImage] = artworkChain(360, title.cover, title.backdrop);
  return {
    id: title.id,
    title: title.title,
    meta: [title.year, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · "),
    image,
    fallbackImage,
  };
}

export function titleToHero(title: MovieTitle) {
  const [image = "", fallbackImage] = artworkChain(1080, title.backdrop, title.cover);
  return {
    title: title.title,
    subtitle: [title.year, title.genre, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · "),
    image,
    fallbackImage,
  };
}
