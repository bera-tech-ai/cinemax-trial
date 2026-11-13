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
- [x] Port real MovieBox playback resolution, including the Android client's ordered playback hosts and paths, stream quality/format parsing, legacy fallback endpoints, and optional subtitle/caption loading.
- [x] Connect Home, Movies, TV Shows, Search, Movie Details, and Player screens to the typed tRPC provider procedures instead of static placeholder catalog content.

## Real Live TV and Sports provider integration — complete

- [x] Port the original Android Live TV source list into a typed Expo API procedure, preserving the six Kenyan HLS streams and five Kenyan YouTube live sources.
- [x] Port the GoalNivo/Aoneroom football service, including the GoalNivo token bootstrap, authenticated sports API headers, football aggregate data, highlights, replays, and event/match normalization.
- [x] Port the encrypted sports event feed, including the original alphabet restoration and AES-128-CBC decoding rules, event parsing, relative-link resolution, and per-event channel parsing.
- [x] Connect Live TV, Football & Sports, Sports Event, and the shared Player route to real HLS/YouTube/event-channel data.

Validation evidence: `pnpm check` and `pnpm lint` pass; the Live TV procedure returned 11 original channels; the Sports procedure returned 6 matches, 67 stream events, 10 highlights, and 10 replays; the MovieBox API returned 24 home sections and 384 titles; search returned 10 matches; detail returned a valid provider path; and a series playback request returned a 480p stream plus 12 subtitle tracks. Expo Metro remains reachable on port 8081 and the API on port 3000.

## Season, episode, and download flow — complete

- [x] Add a season selector for series titles, preserving the original Android behavior of resetting to Episode 1 when the season changes.
- [x] Add an episode browser with episode number, title, still image, overview, runtime, rating, Watch, Download, and Show More actions.
- [x] Pass the selected season and episode into the real MovieBox playback resolver instead of always defaulting to Season 1 Episode 1.
- [x] Add Movie Room-style download quality selection and download options for video-only or video plus available subtitles; audio dubs are included when the provider supplies an audio track.
- [x] Add native Expo local downloads with progress, persistent metadata, duplicate detection, subtitle sidecars, completed/offline playback, and deletion from the Downloads screen.

Validation evidence: `pnpm check` and `pnpm lint` pass; a live series detail now exposes a fallback Season 1 when the provider omits season metadata, and Season 1 Episode 1 returned one real stream plus 12 subtitle tracks.

## Full parity pass — implemented in this stage

- [x] Add live MusicApi-compatible search with genre filters and playback entry points.
- [x] Add live NovelHub search, novel detail route, chapter list, chapter content reader, and previous/next chapter navigation.
- [x] Add live GoalNivo news article loading with article cards and external article opening.
- [x] Persist Favorites, watch history, watch progress, appearance preferences, and notification toggles locally.
- [x] Add resume-point tracking to the video player and expose provider subtitle choices.
- [x] Connect App Update to the original Movie Room GitHub release manifest.

The Expo implementation now covers the functional provider and library features that can run inside the managed Expo app. Android-specific capabilities such as a process-independent foreground download service, system download notifications, and public-folder media export still require a native development build or custom Expo module; they cannot be reproduced reliably in the web/managed preview alone.

## Episode playback/download reliability fix — complete

The episode flow now uses the original Android CDN headers (`Referer`, `Origin`, user-agent, and browser fetch headers), refreshes playback queries on player open, cache-busts provider playback requests, assigns stable stream IDs, and automatically falls back to the first returned quality when the download panel opens. The live smoke test returns one 480p stream and 12 subtitles for a real series episode; `pnpm check` and `pnpm lint` pass.

## APK parity hardening — complete

- [x] Persist resumable download state with pause, resume, retry, duplicate detection, partial-file cleanup, MP4-only offline filtering, subtitle sidecars, and completion metadata; expose the state transitions in Downloads.
- [x] Add native Android notification-channel initialization, permission-aware notification settings, and completion notifications for finished downloads.
- [x] Add player quality switching with a default near-720p selection, adaptive HLS/DASH content-type detection, offline-file playback, Android CDN headers, and provider stream metadata.
- [x] Match Movie Room resume behavior by ignoring very short points, marking playback complete at the 95% threshold, saving on time updates and exit, and restoring the last valid episode position.
- [x] Render selected provider SRT/WebVTT subtitles through the browser media proxy and a Cinemax caption overlay when the provider does not expose an embedded Expo Video track.
- [x] Add Expo native configuration for notifications, foreground playback/data-sync permissions, picture-in-picture, and background media playback, then validate a clean Android prebuild.
- [x] Add an EAS `preview` profile with Android `buildType: apk` for the installable Cinemax artifact; keep production configured for an Android App Bundle.

Validation evidence: `pnpm check`, `pnpm lint`, `pnpm build`, Metro on port 8081, API health on port 3000, real MovieBox home/detail/playback responses, a real English SRT range response through `/api/media-proxy`, and a clean `expo prebuild --platform android --no-install --clean` all pass. The local Gradle assemble reached native project configuration but could not continue because this sandbox has no Android SDK (`ANDROID_HOME`/`ANDROID_SDK_ROOT` unset); EAS supplies the Android build environment. The MP4 CDN smoke probe returned upstream `426 Forbidden` for the signed URL even with the exact APK headers; the proxy and subtitle CDN are healthy, so the remaining media failure is upstream CDN access/signature policy rather than Expo source formatting.

## Native foreground-service/export limitation — open

- [ ] Add a process-independent Android foreground download service, system download action notifications, and public-folder media export through a custom Expo module or a bare/native development build. The current managed Expo project intentionally keeps resumable downloads and notifications in JavaScript/native Expo APIs; these three capabilities cannot be made reliable in the web preview alone.

## User-requested polish and parity correction — complete

- [x] Add an explicit loading spinner and progress message while a MovieBox stream is resolving or the video element is buffering, including a retry-safe error state.
- [x] Preserve the MovieBox BFF `resource.seasons` object when merging detail responses, parse real season counts and available episode numbers, and pass the selected season and episode into watch/download playback requests.
- [x] Add the About Developer screen with the supplied CINEMAX, Bera Tech, Bruce Bera, technology, project, contact, brand, and legal/support information.
- [x] Replace the hard-coded third-party update manifest with an optional `CINEMAX_UPDATE_MANIFEST_URL`; until the Cinemax repository is connected, the app clearly reports that the update source is not connected instead of checking another project.

Validation evidence: live Witcher detail now shows Seasons 1–4 with 8 episodes each; the API reports the available Season 3 episode list; the About Developer route renders at mobile width; the player screenshot shows the new loading spinner and “This can take a few seconds” message; `pnpm check`, `pnpm lint`, and `pnpm build` pass.

## Private GitHub update channel — complete

- [x] Connect the update checker to `bera-tech-ai/cinemax-trial` through the authenticated GitHub Contents API without exposing repository credentials to the mobile bundle.
- [x] Add `cinemax-update.json` as the release metadata contract containing the current version, changelog, and release URL.
- [x] Store `CINEMAX_GITHUB_TOKEN` as a production-only server secret with read-only repository Contents access; the update button reports the configured manifest version and opens the configured release URL when a newer version is published.

## Functionality audit — complete

- [x] Ensure the App Notifications toggle suppresses download-completion notifications even when Android notification permission remains granted.
- [x] Label New Releases and News Updates as preferences only until their provider-event schedulers are implemented.

Audit evidence: MovieBox home/search/detail/playback, live TV, sports home/events/leagues, music search, novel search, news list, Witcher Season 1 Episode 1 playback resolution, notification configuration, and Downloads/Notifications screens were checked. Remaining limitations are Android-only notification delivery, occasional upstream MovieBox signed-MP4 `426 Forbidden`, browser HLS playback limitations, and release/news notifications without event schedulers.

## Android background downloads — implemented

- [x] Add a local Expo Android module backed by the system `DownloadManager`, with Cinemax CDN headers, visible completion notifications, app-specific storage, status queries, cancellation, and subtitle task support.
- [x] Route Android episode downloads through the system-managed downloader so transfers continue after Cinemax's JavaScript process and UI are closed; retain the resumable Expo FileSystem path for web and fallback platforms.
- [x] Reconcile pending, running, paused, completed, and failed native download records when Cinemax opens again, including local video and subtitle URIs.
- [x] Hide the JavaScript pause control for system-managed Android downloads because Android owns their network lifecycle.

Validation: TypeScript, Expo lint, API build, Expo Android prebuild, and Expo module autolinking passed. A native Gradle assemble remains an EAS/Dashboard step because this sandbox has no Android SDK.
