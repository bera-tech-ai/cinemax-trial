import type { MovieTitle } from "@shared/moviebox";
import type { PosterItem } from "@/components/cinemax";

export function titleToPoster(title: MovieTitle): PosterItem {
  return {
    id: title.id,
    title: title.title,
    meta: [title.year, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · "),
    image: title.cover || title.backdrop,
  };
}

export function titleToHero(title: MovieTitle) {
  return {
    title: title.title,
    subtitle: [title.year, title.genre, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · "),
    image: title.backdrop || title.cover,
  };
}
