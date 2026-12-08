import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { runShortsProbe, type ShortsProbeResult } from "@/lib/shorts-probe";

export default function ShortsProbeScreen() {
  const [running, setRunning] = useState(true);
  const [results, setResults] = useState<ShortsProbeResult[]>([]);

  const execute = useCallback(async () => {
    try {
      setResults(await runShortsProbe());
    } finally {
      setRunning(false);
    }
  }, []);

  const run = useCallback(() => {
    setRunning(true);
    setResults([]);
    void execute();
  }, [execute]);

  useEffect(() => {
    void execute();
  }, [execute]);

  return (
    <ScreenShell>
      <AppHeader title="Shorts probe (test)" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 36 }}>
        <View style={{ padding: 16, borderRadius: 18, backgroundColor: CINEMAX.surface, borderWidth: 1, borderColor: CINEMAX.border }}>
          <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900" }}>Phone-direct catalogue test</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8 }}>
            This asks the provider for short dramas directly from this phone, bypassing the Cinemax server. Screenshot the full result and send it back.
          </Text>
          <Pressable
            onPress={() => void run()}
            disabled={running}
            style={({ pressed }) => ({
              marginTop: 14,
              minHeight: 46,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: running ? CINEMAX.surfaceRaised : CINEMAX.red,
              opacity: pressed ? 0.82 : 1,
            })}
          >
            {running ? (
              <ActivityIndicator color={CINEMAX.white} />
            ) : (
              <Text style={{ color: CINEMAX.onAccent, fontWeight: "900" }}>Run probe again</Text>
            )}
          </Pressable>
        </View>

        {running && results.length === 0 ? (
          <Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 28 }}>Contacting provider from this phone…</Text>
        ) : null}

        {results.map((result) => {
          const passed = result.status === 200 && result.code === 0 && result.itemCount > 0;
          return (
            <View
              key={`${result.method}-${result.path}`}
              style={{
                marginTop: 14,
                padding: 16,
                borderRadius: 18,
                backgroundColor: CINEMAX.surface,
                borderWidth: 1,
                borderColor: passed ? CINEMAX.green : CINEMAX.border,
              }}
            >
              <Text style={{ color: passed ? CINEMAX.green : CINEMAX.white, fontSize: 16, fontWeight: "900" }}>
                {result.label}: {passed ? "WORKING" : "NO CATALOGUE"}
              </Text>
              <Text selectable style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 8 }}>
                {result.method} {result.path}
                {"\n"}HTTP: {result.status ?? "no response"} · Code: {result.code ?? "—"} · Items: {result.itemCount} · {result.elapsedMs}ms
                {result.message ? `\nMessage: ${result.message}` : ""}
                {result.detail ? `\n${result.detail}` : ""}
              </Text>
              {result.titles.length ? (
                <Text selectable style={{ color: CINEMAX.white, fontSize: 13, lineHeight: 20, marginTop: 10 }}>
                  {result.titles.map((title, index) => `${index + 1}. ${title}`).join("\n")}
                </Text>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </ScreenShell>
  );
}
