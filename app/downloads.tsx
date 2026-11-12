import { ScrollView } from "react-native";
import { AppHeader, EmptyState, ScreenShell } from "@/components/cinemax";

export default function DownloadsScreen() {
  return <ScreenShell><AppHeader title="Downloads" /><ScrollView contentContainerStyle={{ flexGrow: 1 }}><EmptyState icon="download" title="No downloads yet" detail="Save movies and series for offline viewing and they will appear here." /></ScrollView></ScreenShell>;
}
