

## Offline playback and Quick Download UX — complete

- [x] Persist Android DownloadManager's playable content URI for completed files and omit network headers for `file://` and `content://` offline sources.
- [x] Add a visible Quick Download rail near the title controls so users do not need to scroll to the end of a long details page to start a download.
- [x] Add per-episode selection with Select all/Clear all controls for the active season.
- [x] Add bulk episode downloading with three-at-a-time playback resolution and enqueueing, plus parallel subtitle task creation.

Validation: TypeScript, Expo lint, API build, git whitespace checks, Android Expo prebuild, and native module autolinking pass. Download speed remains dependent on the provider CDN and Android system DownloadManager; the app now starts bulk work concurrently without sacrificing background reliability.
