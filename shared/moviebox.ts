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

export type MovieStaff = {
  staffId: string;
  name: string;
  character: string;
  avatar: string;
  detailPath: string;
  staffType: number;
};

export type MovieDetail = MovieTitle & {
  detailPath: string;
  duration: string;
  contentRating: string;
  country: string;
  trailerUrl: string;
  genres: string[];
  cast: MovieStaff[];
  seasons: { season: number; maxEpisode: number }[];
  episodes: Record<string, { number: number; title: string; image: string; overview: string; minutes: number; rating: string }[]>;
  related: MovieTitle[];
};

export type ActorProfile = {
  staffId: string;
  name: string;
  avatar: string;
  description: string;
  types: string[];
  birthDate: string;
  detailPath: string;
};

export type ActorPage = {
  profile: ActorProfile | null;
  titles: MovieTitle[];
  titlesTotal: number;
  hasMoreTitles: boolean;
  related: ActorProfile[];
};

export type ShortItem = {
  id: string;
  title: string;
  cover: string;
  description: string;
  episodesTotal: number;
  score: string;
  tags: string[];
};

export type ShortEpisode = {
  id: string;
  subjectId: string;
  season: number;
  number: number;
  title: string;
  cover: string;
  videoUrl: string;
};

export type CategoryItem = {
  id: number;
  name: string;
};

export type CategoryPage = {
  items: MovieTitle[];
  hasMore: boolean;
  page: number;
  totalCount: number;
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
