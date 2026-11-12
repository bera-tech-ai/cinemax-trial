export type MusicTrack = { id: string; title: string; cover: string; detailPath: string; artist: string; genre: string; country: string; rating: string; releaseDate: string };
export type Novel = { id: string; title: string; cover: string; author: string; description: string; score: string; totalChapters: number; genres: string[]; detailPath: string };
export type NovelChapter = { id: string; number: number; title: string; fileUrl: string };
export type NewsArticle = { id: string; title: string; summary: string; image: string; href: string; reads: string; age: string };
