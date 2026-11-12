# Cinemax Expo Foundation Plan

## Scope

Build the first stage of the Cinemax Expo React Native app as a navigation-first prototype. The supplied Cinemax reference is the visual source of truth. This stage establishes the dark cinematic shell, reusable media UI, and navigation routes; movie providers, playback services, backend behavior, and data contracts remain unchanged and are intentionally deferred.

## Design

**Design movement:** cinematic streaming-app noir: an edge-to-edge black canvas, vivid red action moments, and image-led content rails that feel like a premium movie service.

**Core principles:** keep the poster or hero image dominant; reserve red for actions and current navigation state; use compact, high-contrast metadata; make every primary destination reachable with one thumb from the persistent bottom bar.

**Color philosophy:** near-black backgrounds (#050505) create theater-like immersion; elevated charcoal surfaces (#151515/#1B1B1B) separate content without visual noise; Cinemax red (#FF151B) signals play, selection, and urgency; white and cool gray text preserve legibility over dark surfaces.

**Layout paradigm:** stacked content rails with a wide hero treatment at the top, compact section headers, and horizontally scrolling poster cards. Screens use an anchored bottom navigation bar rather than a side drawer as the primary mobile navigation pattern.

**Signature elements:** an all-caps CINEMAX wordmark with a red accent; rounded poster cards with subtle red selection treatment; pill-shaped red CTAs and tab chips.

**Interaction philosophy:** taps should feel immediate and obvious: active destinations turn red, cards respond with opacity/scale feedback, and deeper content opens as a focused route with a clear back affordance.

**Animation:** use restrained fades and native navigation transitions; avoid busy motion. Press states should be quick and tactile, with no autoplay or parallax until real content is wired.

**Typography system:** system sans for reliable native rendering, with all-caps tracking for the wordmark and small section labels, bold white display titles, and muted gray metadata. Keep title hierarchy compact for portrait screens.

**Brand essence:** Cinemax is a focused place to watch, discover, and save movies and series in one cinematic app; personality: bold, polished, direct.

**Brand voice:** concise and confident. Example lines: “Find your next obsession.” and “Watch something worth staying up for.”

**Wordmark & logo:** a condensed all-caps CINEMAX wordmark paired with a simple play-triangle motif; native launcher assets remain the starter assets until a final custom icon is approved.

**Signature brand color:** Cinemax Red #FF151B.

## Project structure

- `app/` — Expo Router layouts and route screens, including the `(tabs)` shell and stack routes for destination placeholders.
- `components/` — reusable Cinemax chrome, cards, section headers, and screen primitives.
- `constants/` and `theme.config.js` — color tokens and app-wide visual constants.
- `lib/` and `hooks/` — existing starter infrastructure retained for later API/auth integration.
- `assets/images/` — existing native icon/splash assets retained; custom Cinemax assets can be swapped in later.

## Implementation decisions

- Keep the fixed Expo Router / React Native / TypeScript / NativeWind starter.
- Use React Native primitives and `expo-router`; keep `Pressable` styling in `style` objects where required by the starter adapter.
- Use placeholder catalog data only for visual scaffolding; do not add or change movie-service endpoints in this stage.
- Keep all routes mobile-first, safe-area aware, and usable on portrait screens.
