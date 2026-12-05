import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";
import type { ReactNode } from "react";
import { useRouter } from "expo-router";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { CURRENT_APP_VERSION } from "@/lib/app-version";

const technologies = ["JavaScript", "Node.js", "Express.js", "MongoDB", "HTML5", "CSS3", "Socket.IO", "Java", "REST APIs", "Git", "GitHub", "Progressive Web Apps (PWA)", "AI and automation technologies"];
const projects = [
  "B-MESSENGER — Real-time messaging platform.",
  "BERAHOST — Hosting and developer platform.",
  "BERAFORGE — AI-assisted application development platform.",
  "BERA MUSIC — Music discovery and downloading project.",
  "BERAFLIX — Movie streaming and entertainment platform.",
  "BERA AI — AI assistant and automation project.",
  "BERA BAILEYS — WhatsApp Web API development project.",
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ marginTop: 24 }}><Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "900", letterSpacing: 1.3, marginBottom: 10 }}>{title}</Text>{children}</View>;
}

function Body({ children }: { children: ReactNode }) {
  return <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 21 }}>{children}</Text>;
}

function Contact({ label, value, url }: { label: string; value: string; url?: string }) {
  return <Pressable disabled={!url} onPress={() => url && void Linking.openURL(url)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: CINEMAX.border }}><Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{label}</Text><Text style={{ color: url ? CINEMAX.red : CINEMAX.white, fontWeight: "800", marginTop: 3 }}>{value}</Text></Pressable>;
}

export default function AboutScreen() {
  const router = useRouter();
  return <ScreenShell><AppHeader title="About Developer" showBack /><ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}><View style={{ alignItems: "center", paddingVertical: 12 }}><View style={{ width: 78, height: 78, borderRadius: 26, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Text style={{ color: CINEMAX.white, fontSize: 34, fontStyle: "italic", fontWeight: "900" }}>C</Text></View><Text style={{ color: CINEMAX.white, fontSize: 26, fontStyle: "italic", fontWeight: "900", marginTop: 14 }}>CINEMAX</Text><Text style={{ color: CINEMAX.red, fontSize: 12, fontWeight: "900", letterSpacing: 1.5, marginTop: 5 }}>YOUR WORLD. YOUR ENTERTAINMENT.</Text></View><Section title="ABOUT CINEMAX"><Body>CINEMAX is an all-in-one entertainment application designed to bring movies, TV series and digital entertainment together in one place.{"\n\n"}Discover entertainment, explore content, stream your favourites and manage your personal library through a modern, user-friendly experience.</Body></Section><Section title="APP INFORMATION"><Body>Application Name: CINEMAX{"\n"}Category: Entertainment{"\n"}Platform: Android{"\n"}Original Project: Movie Room Android{"\n"}Developer: Bera Tech{"\n"}Lead Developer: Bruce Bera{"\n"}Version: {CURRENT_APP_VERSION}</Body></Section><Section title="ABOUT THE DEVELOPER"><Image source={require("../assets/images/developer.jpg")} style={{ width: 92, height: 92, borderRadius: 46, marginBottom: 12, borderWidth: 2, borderColor: CINEMAX.red, backgroundColor: CINEMAX.surface }} /><Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900" }}>Bruce Bera</Text><Text style={{ color: CINEMAX.red, fontSize: 12, fontWeight: "800", marginTop: 4 }}>Founder & Lead Developer — Bera Tech</Text><Body>{"\n"}Bruce Bera is a software developer and technology enthusiast focused on building modern digital products, web applications, mobile applications, APIs, automation systems and AI-powered solutions.{"\n\n"}His development interests include:{"\n"}• Android application development.{"\n"}• Web application development.{"\n"}• Backend engineering and API development.{"\n"}• Real-time communication systems.{"\n"}• AI and intelligent automation.{"\n"}• WhatsApp bot development.{"\n"}• Database architecture and integration.{"\n"}• Progressive Web Applications (PWA).{"\n"}• Software design and user experience.{"\n"}• Open-source development.</Body></Section><Section title="TECHNOLOGIES & TOOLS"><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{technologies.map((technology) => <View key={technology} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 15, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "700" }}>{technology}</Text></View>)}</View></Section><Section title="OTHER PROJECTS"><Body>{projects.join("\n")}</Body></Section><Section title="DEVELOPER CONTACTS"><Contact label="Developer" value="Bruce Bera" /><Contact label="Brand" value="Bera Tech" /><Contact label="GitHub" value="github.com/bera-tech-ai" url="https://github.com/bera-tech-ai" /><Contact label="WhatsApp" value="wa.me/254116763755" url="https://wa.me/254116763755" /></Section><Section title="DEVELOPER BRAND"><Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900" }}>BERA TECH</Text><Body>Building technology. Creating possibilities. Engineering the future.</Body></Section><Section title="LEGAL & SUPPORT"><Body>Privacy Policy{"\n"}Terms and Conditions{"\n"}Open-source Licences{"\n"}Contact & Support</Body></Section><View style={{ marginTop: 32, paddingTop: 18, borderTopWidth: 1, borderTopColor: CINEMAX.border, alignItems: "center" }}><Text style={{ color: CINEMAX.white, fontWeight: "900" }}>CINEMAX</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>Developed by Bera Tech</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 3 }}>Lead Developer: Bruce Bera</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 12 }}>© 2026 Bera Tech. All rights reserved.</Text></View><Pressable onPress={() => router.back()} style={{ marginTop: 26, paddingVertical: 14, borderRadius: 22, backgroundColor: CINEMAX.red, alignItems: "center" }}><Text style={{ color: CINEMAX.onAccent, fontWeight: "900" }}>Back</Text></Pressable></ScrollView></ScreenShell>;
}
