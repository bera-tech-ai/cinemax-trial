export type MovieTitle = {
  id: string;
  title: string;
  cover: string;
  backdrop: string;
  year: string;
  rating: string;
  description: string;
  genre: string;
  isSeries: boolean;
  hasResource: boolean;
};

export type HomeSection = {
  title: string;
  comingSoon: boolean;
  items: MovieTitle[];
};

export type MovieHome = {
  hero: MovieTitle[];
  sections: HomeSection[];
};

export type MovieDetail = MovieTitle & {
  detailPath: string;
  duration: string;
  contentRating: string;
  country: string;
  trailerUrl: string;
  genres: string[];
  seasons: { season: number; maxEpisode: number }[];
  episodes: Record<string, { number: number; title: string; image: string; overview: string; minutes: number; rating: string }[]>;
  related: MovieTitle[];
};

export type MovieStream = {
  id: string;
  url: string;
  label: string;
  format: string;
  resolution: number;
  size: number;
};

export type MovieSubtitle = {
  language: string;
  code: string;
  url: string;
};

export type MoviePlayback = {
  streams: MovieStream[];
  subtitles: MovieSubtitle[];
};
