# Cinemax Expo TODO

## Cinemax visual system and reusable primitives — complete

- [x] Apply the supplied Cinemax reference direction throughout the first-stage app: black cinematic backgrounds, vivid red accents, white typography, rounded media cards, and branded headers.
- [x] Add reusable components for the app header, section headings, media cards, hero content, category chips, and bottom navigation states.

## Primary navigation shell — complete

- [x] Create persistent bottom navigation for Home, Explore, Live, Library, and More, with clear active and inactive states.
- [x] Ensure safe-area handling, portrait mobile behavior, route transitions, and back navigation are coherent.

## Top-level screen shells — complete

- [x] Build Home, Explore, Live, Library, and More screen shells using the reusable Cinemax layout and media-card components.
- [x] Use local placeholder content only for the visual prototype; keep movie providers and service boundaries unchanged.

## Placeholder route coverage — complete

- [x] Add navigable placeholder routes for Movies, TV Shows, and Movie Details.
- [x] Add navigable placeholder routes for Downloads and Live TV.
- [x] Add navigable placeholder routes for Football & Sports, Music, Novels, and News.
- [x] Add navigable placeholder routes for Settings, Appearance Mode, App Update, and Notifications.
- [x] Add a player placeholder so the Movie Details Watch Now action has a valid destination without changing playback behavior.

## Later integration boundary — preserved

- [x] Keep the existing app's movie providers, backend services, data behavior, playback, downloads, and other service contracts unchanged for the later implementation stage.

## Real MovieBox provider integration — complete

- [x] Port the original Android MovieBox home/catalog flow into the Expo API server, including the legacy/BFF hosts, session-cookie bootstrap, short-lived BFF token acquisition and refresh, retry behavior, home-section parsing, title normalization, and image URL handling.
- [x] Port real MovieBox search and detail calls, including detail-path resolution, metadata merging, genre/year/rating fields, series detection, season/episode parsing, and related-title extraction.
- [x] Port real playback resolution, including the Android client's ordered playback hosts and paths, stream quality/format parsing, legacy fallback endpoints, and optional subtitle/caption loading.
- [x] Connect Home, Movies, TV Shows, Search, Movie Details, and Player screens to the typed tRPC provider procedures instead of static placeholder catalog content.

Validation evidence: `pnpm check` and `pnpm lint` pass; the live API returned 24 home sections and 384 titles, search returned 10 matches, detail returned a valid provider path, and a series playback request returned a 480p stream plus 12 subtitle tracks. Expo Metro is reachable on port 8081 and the API on port 3000.
