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

Validation evidence: `pnpm check` and `pnpm lint` pass, and the Expo Metro bundle completes successfully on port 8081 while the starter API remains available on port 3000.
