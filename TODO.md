

## Expanded genre coverage — complete

Added Anime, Animation, Mystery, Romance, Crime, Adventure, and Fantasy to the Home horizontal genre rail, Explore genre grid, and Movies filter chips. Each option uses the same live MovieBox catalog filtering as Action, Comedy, Drama, Horror, Sci-Fi, and Thriller.

Live preview evidence: Home shows all additional genre buttons; clicking Anime opened `/movies?genre=Anime` with real anime titles including Dragon Ball Super: Beerus, JoJo's Bizarre Adventure, Bleach, Tokyo Revengers, and others. Provider counts confirmed titles for every new genre.

## Android APK remote preparation fix — complete

The APK build failure reported as `remote preparation failed input and archive validation` was investigated with EAS CLI 27.8.0. The local EAS archive stage completed successfully with an approximately 1 MB source archive, and a clean Expo Android prebuild completed successfully. The local Android background-download Expo module was visible to autolinking but was not declared in the root dependency graph, which could make remote dependency installation inconsistent.

Fixed by declaring `cinemax-background-download` as an explicit `file:modules/cinemax-background-download` dependency and updating `pnpm-lock.yaml`. Post-fix evidence: Expo autolinking resolves exactly one Cinemax background-download module, clean Android prebuild passes, `pnpm check`, `pnpm lint`, `pnpm build`, and `git diff --check` pass. No Android keystore was created or requested; the local EAS pre-build inspection stopped at the credential path prompt without changing credentials.


EAS build hardening: removed `cli.requireCommit` because the Mobile build service supplies a prepared remote archive rather than a local Git working tree. The archive was reinstalled with `pnpm install --frozen-lockfile` and completed a clean Android Expo prebuild successfully.
