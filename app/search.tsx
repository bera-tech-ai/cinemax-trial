import { ScrollView, Text, View } from "react-native";
import { AppHeader, CINEMAX, EmptyState, ScreenShell } from "@/components/cinemax";

export default function SearchScreen() {
  return <ScreenShell><AppHeader title="Search" showBack action="search" /><ScrollView contentContainerStyle={{ flexGrow: 1 }}><View style={{ margin: 16, padding: 16, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 18 }}><Text style={{ color: CINEMAX.muted, fontSize: 14 }}>Search movies and series</Text></View><EmptyState icon="search" title="Start exploring" detail="Search integration will connect to the existing movie provider in the next stage." /></ScrollView></ScreenShell>;
}
