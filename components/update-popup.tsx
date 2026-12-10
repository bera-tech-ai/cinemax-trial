import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CINEMAX } from "@/components/cinemax";
import { dismissUpdate, pendingUpdate, type UpdateManifest } from "@/lib/update-check";

/** Calm update popup, once per version. Copy approved by Bera (option B). */
export function UpdatePopup() {
  const router = useRouter();
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { void pendingUpdate().then(setManifest).catch(() => undefined); }, 2500);
    return () => clearTimeout(timer);
  }, []);
  if (!manifest) return null;
  const close = () => { void dismissUpdate(manifest.version); setManifest(null); };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", alignItems: "center", justifyContent: "center", padding: 28 }}>
        <View style={{ width: "100%", maxWidth: 380, backgroundColor: "#151515", borderRadius: 24, padding: 26, alignItems: "center", borderWidth: 1, borderColor: "#2A2A2A" }}>
          <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "900", letterSpacing: 0.4 }}><Text style={{ color: CINEMAX.red }}>C</Text>inemax</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 22, fontWeight: "900", marginTop: 16, textAlign: "center" }}>Update available</Text>
          <Text style={{ color: "#D8D8D8", fontSize: 14, lineHeight: 21, marginTop: 10, textAlign: "center" }}>
            Cinemax {manifest.version} improves clarity, subtitles, and downloads. It takes under a minute.
          </Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 22, width: "100%" }}>
            <Pressable onPress={() => { close(); router.push("/app-update" as never); }} style={({ pressed }) => [{ flex: 1, backgroundColor: "#FFFFFF", borderRadius: 16, paddingVertical: 14, alignItems: "center" }, pressed && { opacity: 0.8 }]}>
              <Text style={{ color: "#000000", fontWeight: "900", fontSize: 15 }}>Update</Text>
            </Pressable>
            <Pressable onPress={close} style={({ pressed }) => [{ flex: 1, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 16, paddingVertical: 14, alignItems: "center" }, pressed && { opacity: 0.8 }]}>
              <Text style={{ color: CINEMAX.muted, fontWeight: "800", fontSize: 15 }}>Not now</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
