# Expo discovers this module by class-name string (expo-module.config.json ->
# generated ExpoModulesPackageList), so R8 sees no direct reference and
# strips CinemaxLivePlayerModule from the release dex. That silently broke
# the native live player in v1.3.19 AND v1.3.20 (the View survived, the
# Module did not; JS fell back to expo-video, which cannot play DRM).
# Keep the whole package, belt and braces alongside @Keep on the classes.
-keep class com.cinemax.liveplayer.** { *; }
