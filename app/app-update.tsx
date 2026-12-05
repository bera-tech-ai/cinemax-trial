import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { CURRENT_APP_VERSION } from "@/lib/app-version";

/**
 * In-app updates: the app reads the update manifest published in the Cinemax
 * GitHub repository, compares it with the installed version, downloads the
 * new APK itself with progress, and opens the Android installer. The only
 * step Android reserves for the user is tapping "Install" on the system
 * prompt (and, the first time, allowing installs from Cinemax).
 */

const MANIFEST_URL = "https://raw.githubusercontent.com/bera-tech-ai/cinemax-trial/main/cinemax-update.json";

type UpdateManifest = { version: string; title?: string; notes?: string[]; url: string };

type Phase =
  | { kind: "checking" }
  | { kind: "current" }
  | { kind: "available"; manifest: UpdateManifest }
  | { kind: "downloading"; manifest: UpdateManifest; percent: number }
  | { kind: "error"; message: string };

function isNewer(candidate: string, installed: string): boolean {
  const parse = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const next = parse(candidate);
  const current = parse(installed);
  for (let index = 0; index < Math.max(next.length, current.length); index += 1) {
    const diff = (next[index] ?? 0) - (current[index] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export default function AppUpdateScreen() {
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const downloadRef = useRef<FileSystem.DownloadResumable | null>(null);

  const check = useCallback(async () => {
    setPhase({ kind: "checking" });
    try {
      const response = await fetch(`${MANIFEST_URL}?t=${Date.now()}`);
      if (!response.ok) throw new Error("Update information is temporarily unavailable.");
      const manifest = (await response.json()) as UpdateManifest;
      if (!manifest.version || !manifest.url) throw new Error("Update information is temporarily unavailable.");
      setPhase(isNewer(manifest.version, CURRENT_APP_VERSION) ? { kind: "available", manifest } : { kind: "current" });
    } catch (error) {
      setPhase({ kind: "error", message: error instanceof Error ? error.message : "Update information is temporarily unavailable." });
    }
  }, []);

  useEffect(() => { void check(); }, [check]);

  const startUpdate = useCallback(async (manifest: UpdateManifest) => {
    if (!FileSystem.cacheDirectory) {
      setPhase({ kind: "error", message: "Downloads are not available on this device." });
      return;
    }
    const target = `${FileSystem.cacheDirectory}cinemax-update-${manifest.version}.apk`;
    setPhase({ kind: "downloading", manifest, percent: 0 });
    try {
      await FileSystem.deleteAsync(target, { idempotent: true });
      const task = FileSystem.createDownloadResumable(manifest.url, target, {}, (progress) => {
        const total = progress.totalBytesExpectedToWrite;
        const percent = total > 0 ? Math.min(100, Math.round((progress.totalBytesWritten / total) * 100)) : 0;
        setPhase((current) => (current.kind === "downloading" ? { ...current, percent } : current));
      });
      downloadRef.current = task;
      const result = await task.downloadAsync();
      if (!result?.uri) throw new Error("The update download was cancelled.");
      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        type: "application/vnd.android.package-archive",
      });
      setPhase({ kind: "available", manifest });
    } catch (error) {
      setPhase({ kind: "error", message: error instanceof Error ? error.message : "The update could not be downloaded." });
    } finally {
      downloadRef.current = null;
    }
  }, []);

  return (
    <ScreenShell>
      <AppHeader title="App Update" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
        <View style={{ alignItems: "center", paddingVertical: 28 }}>
          <View style={{ width: 88, height: 88, borderRadius: 30, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: CINEMAX.onAccent, fontSize: 42, fontWeight: "900" }}>▶</Text>
          </View>
          <Text style={{ color: CINEMAX.white, fontSize: 25, fontStyle: "italic", fontWeight: "900", marginTop: 20 }}>CINEMAX</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>Installed version {CURRENT_APP_VERSION}</Text>

          {phase.kind === "checking" ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 24 }} /> : null}

          {phase.kind === "current" ? (
            <>
              <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800", marginTop: 24 }}>You are up to date.</Text>
              <Pressable onPress={() => void check()} style={{ marginTop: 18, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Check again</Text>
              </Pressable>
            </>
          ) : null}

          {phase.kind === "available" || phase.kind === "downloading" ? (
            <>
              <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800", marginTop: 24 }}>Version {phase.manifest.version} is available</Text>
              {phase.manifest.title ? <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 6, textAlign: "center" }}>{phase.manifest.title}</Text> : null}
              {(phase.manifest.notes ?? []).map((note) => (
                <Text key={note} style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, marginTop: 8 }}>• {note}</Text>
              ))}
              {phase.kind === "downloading" ? (
                <View style={{ width: "100%", marginTop: 22 }}>
                  <View style={{ height: 6, borderRadius: 4, backgroundColor: CINEMAX.border, overflow: "hidden" }}>
                    <View style={{ width: `${phase.percent}%`, height: 6, backgroundColor: CINEMAX.red }} />
                  </View>
                  <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 8, textAlign: "center" }}>Downloading update · {phase.percent}%</Text>
                </View>
              ) : (
                <Pressable onPress={() => void startUpdate(phase.manifest)} style={{ marginTop: 20, paddingHorizontal: 24, paddingVertical: 13, borderRadius: 22, backgroundColor: CINEMAX.red }}>
                  <Text style={{ color: CINEMAX.onAccent, fontWeight: "900" }}>Update now</Text>
                </Pressable>
              )}
              <Text style={{ color: CINEMAX.muted, fontSize: 11, lineHeight: 16, marginTop: 14, textAlign: "center" }}>
                The update downloads inside Cinemax, then Android asks you to tap Install. Your downloads and settings are kept.
              </Text>
            </>
          ) : null}

          {phase.kind === "error" ? (
            <>
              <Text style={{ color: "#FFB8BA", textAlign: "center", marginTop: 24, lineHeight: 19 }}>{phase.message}</Text>
              <Pressable onPress={() => void check()} style={{ marginTop: 18, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Try again</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
