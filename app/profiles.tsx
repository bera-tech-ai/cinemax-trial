import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { AppHeader, CINEMAX, Icon, ProfileAvatar, ScreenShell } from "@/components/cinemax";
import { addProfile, deleteProfile, getActiveProfile, listProfiles, renameProfile, setActiveProfile, type Profile } from "@/lib/profiles";

export default function ProfilesScreen() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState("guest");
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const load = useCallback(async () => {
    setProfiles(await listProfiles());
    setActiveId((await getActiveProfile()).id);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const pick = async (profile: Profile) => {
    await setActiveProfile(profile.id);
    setActiveId(profile.id);
    router.back();
  };
  const create = async () => {
    if (!newName.trim()) return;
    const profile = await addProfile(newName);
    setNewName("");
    await load();
    await pick(profile);
  };
  const confirmDelete = (profile: Profile) => {
    Alert.alert("Delete profile?", `${profile.name} and its lists, progress and history on this device will be removed.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void deleteProfile(profile.id).then(load) },
    ]);
  };

  return (
    <ScreenShell>
      <AppHeader title="Who's watching?" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginBottom: 18 }}>
          Profiles live on this device — no account needed. Each keeps its own My List, Continue Watching and history. Kids shows family-safe rows only.
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
          {profiles.map((profile) => (
            <View key={profile.id} style={{ width: 84, alignItems: "center" }}>
              <Pressable onPress={() => void pick(profile)} style={({ pressed }) => [{ alignItems: "center", opacity: pressed ? 0.7 : 1 }]}>
                <View style={{ borderWidth: activeId === profile.id ? 3 : 0, borderColor: "#FFFFFF", borderRadius: 26, padding: 2 }}>
                  <ProfileAvatar profile={profile} size={72} />
                </View>
                <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "800", marginTop: 8 }} numberOfLines={1}>{profile.name}</Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 10, marginTop: 2 }}>{profile.kids ? "Family-safe" : activeId === profile.id ? "Active" : "Tap to switch"}</Text>
              </Pressable>
              {!profile.builtin ? (
                <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                  <Pressable hitSlop={8} onPress={() => { setEditing(profile.id); setEditName(profile.name); }}><Icon name="edit" size={17} color={CINEMAX.muted} /></Pressable>
                  <Pressable hitSlop={8} onPress={() => confirmDelete(profile)}><Icon name="delete-outline" size={17} color={CINEMAX.muted} /></Pressable>
                </View>
              ) : null}
            </View>
          ))}
        </View>

        {editing ? (
          <View style={{ marginTop: 26, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface }}>
            <Text style={{ color: CINEMAX.white, fontWeight: "900", fontSize: 15 }}>Rename profile</Text>
            <TextInput value={editName} onChangeText={setEditName} maxLength={24} style={{ color: CINEMAX.white, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 12, padding: 13, marginTop: 12, fontSize: 15 }} />
            <Pressable onPress={() => void renameProfile(editing, editName).then(() => { setEditing(null); void load(); })} style={{ backgroundColor: "#FFFFFF", borderRadius: 22, paddingVertical: 13, alignItems: "center", marginTop: 12 }}>
              <Text style={{ color: "#000000", fontWeight: "900" }}>Save</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ marginTop: 26, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface }}>
            <Text style={{ color: CINEMAX.white, fontWeight: "900", fontSize: 15 }}>Add a profile</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 4 }}>For family on this phone. Sign-in and sync come later — optional, never a wall.</Text>
            <TextInput value={newName} onChangeText={setNewName} placeholder="Name" placeholderTextColor={CINEMAX.muted} maxLength={24} style={{ color: CINEMAX.white, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 12, padding: 13, marginTop: 12, fontSize: 15 }} />
            <Pressable onPress={() => void create()} style={{ backgroundColor: "#FFFFFF", borderRadius: 22, paddingVertical: 13, alignItems: "center", marginTop: 12, opacity: newName.trim() ? 1 : 0.45 }}>
              <Text style={{ color: "#000000", fontWeight: "900" }}>Add and switch</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
