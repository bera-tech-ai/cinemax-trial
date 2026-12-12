import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Image as ExpoImage } from "expo-image";
import { Href, useRouter } from "expo-router";
import { PropsWithChildren, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, ImageSourcePropType, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { getActiveProfile, subscribeProfile, type Profile } from "@/lib/profiles";
import { FestiveFloatingHat, FestiveSectionIcon, SantaHat, type FestiveSectionIconKind } from "@/components/festive";

export const CINEMAX = {
  bg: "#050505",
  surface: "#151515",
  surfaceRaised: "#1B1B1B",
  border: "#2A2A2A",
  red: "#FF151B",
  redSoft: "#33151515",
  white: "#FFFFFF",
  muted: "#A7A7A7",
  green: "#27D962",
  // Foreground used on top of the red accent and other coloured surfaces.
  // Unlike `white` (the theme's main text colour, which flips in light
  // mode), this always stays white.
  onAccent: "#FFFFFF",
};

/** One design system for the whole app. Every screen uses these tokens:
 *  spacing 16 screen edge / 12 gaps, radius 10 poster / 16 card / 22 hero,
 *  white primary buttons, dark secondary, red only for live/progress/accent. */
export const DESIGN = {
  edge: 16,
  gap: 12,
  radiusPoster: 10,
  radiusCard: 16,
  radiusHero: 22,
  radiusPill: 999,
  title: 20,
  section: 18,
  body: 14,
  caption: 12,
  micro: 11,
} as const;

export type IconName = React.ComponentProps<typeof MaterialIcons>["name"];
export type PosterItem = { id?: string; title: string; meta?: string; image: string; fallbackImage?: string; progress?: number };

export function Icon({ name, size = 22, color = CINEMAX.white }: { name: IconName; size?: number; color?: string }) {
  return <MaterialIcons name={name} size={size} color={color} />;
}

/** Wordmark Crescent (logo option 4): red crescent C + white "inemax",
 *  the dot of the i replaced by a small red play triangle. */
export function Wordmark({ compact = false, size }: { compact?: boolean; size?: number }) {
  const fontSize = size ?? (compact ? 16 : 22);
  const crescent = fontSize * 1.18;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <SantaHat size={fontSize * 1.05} />
      <Svg width={crescent * 0.78} height={crescent} viewBox="0 0 78 100">
        <Path d="M74 8 A46 46 0 1 0 74 92 A37 37 0 1 1 74 8 Z" fill={CINEMAX.red} />
      </Svg>
      <View>
        <Svg width={fontSize * 0.34} height={fontSize * 0.34} viewBox="0 0 10 10" style={{ position: "absolute", top: -fontSize * 0.06, left: fontSize * 0.02 }}>
          <Path d="M1 1 L9 5 L1 9 Z" fill={CINEMAX.red} />
        </Svg>
        <Text style={{ color: CINEMAX.white, fontSize, fontWeight: "900", letterSpacing: -0.5, lineHeight: fontSize * 1.18 }}>inemax</Text>
      </View>
    </View>
  );
}

export function LogoMark({ size = 64 }: { size?: number }) {
  return <ExpoImage source={require("@/assets/images/logo-film-c.png")} style={{ width: size, height: size }} contentFit="contain" />;
}

export function ScreenShell({ children, edges = ["top"] }: PropsWithChildren<{ edges?: ("top" | "right" | "bottom" | "left")[] }>) {
  return (
    <View style={[styles.screen, { backgroundColor: CINEMAX.bg }]}>
      <SafeAreaView edges={edges} style={styles.safeArea}>
        {children}
      </SafeAreaView>
    </View>
  );
}

export function AppHeader({ title, showBack = false, action }: { title?: string; showBack?: boolean; action?: IconName }) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      {showBack ? (
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.iconButton}>
          <Icon name="arrow-back" size={24} />
        </Pressable>
      ) : (
        <Pressable onPress={() => router.push("/more" as Href)} hitSlop={12} style={styles.iconButton}>
          <Icon name="menu" size={24} />
        </Pressable>
      )}
      {title ? <Text style={[styles.headerTitle, { color: CINEMAX.white }]}>{title}</Text> : <Wordmark />}
      <View style={styles.headerSpacer} />
      <ProfileAvatarButton />
      {action ? (
        <Pressable onPress={action === "search" ? () => router.push("/search" as Href) : action === "more-vert" ? () => router.push("/more" as Href) : undefined} style={styles.iconButton} hitSlop={12}>
          <Icon name={action} size={22} />
        </Pressable>
      ) : (
        <Pressable onPress={() => router.push("/search" as Href)} style={styles.iconButton} hitSlop={12}>
          <Icon name="search" size={22} />
        </Pressable>
      )}
    </View>
  );
}

export function SectionHeader({ title, action = "See all", onPress, festive }: { title: string; action?: string; onPress?: () => void; festive?: FestiveSectionIconKind }) {
  return (
    <View style={styles.sectionHeader}>
      {festive ? <FestiveSectionIcon kind={festive} /> : null}
      <Text style={[styles.sectionTitle, { color: CINEMAX.white }]}>{title}</Text>
      {festive === "holly" ? <FestiveFloatingHat /> : null}
      {onPress ? (
        <Pressable onPress={onPress} hitSlop={10}>
          <Text style={[styles.sectionAction, { color: CINEMAX.white }]}>{action} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({ label, active = false, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, { backgroundColor: active ? CINEMAX.white : CINEMAX.surfaceRaised }, pressed && styles.pressed]}
    >
      <Text style={[styles.chipText, { color: active ? CINEMAX.bg : CINEMAX.muted }]}>{label}</Text>
    </Pressable>
  );
}

export function PosterCard({ title, meta, image, fallbackImage, width = 116, progress, onPress }: { title: string; meta?: string; image: ImageSourcePropType | string; fallbackImage?: string; width?: number; progress?: number; onPress?: () => void }) {
  const candidates = [typeof image === "string" ? image : "", fallbackImage ?? ""].filter(Boolean);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setAttempt(0); }, [image, fallbackImage]);
  const uri = candidates[attempt] ?? "";
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.posterCard, { width }, pressed && styles.pressed]}>
      <View style={[styles.posterImage, { width, height: width * 1.42, backgroundColor: CINEMAX.surface, alignItems: "center", justifyContent: "center", overflow: "hidden" }]}>
        {uri ? (
          <ExpoImage
            source={{ uri }}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={uri}
            onError={() => setAttempt((value) => value + 1)}
          />
        ) : (
          <Icon name="movie" size={30} color={CINEMAX.muted} />
        )}
        {progress && progress > 0 ? (
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: "rgba(255,255,255,0.28)" }}>
            <View style={{ width: `${Math.max(0, Math.min(100, progress))}%`, height: 3, backgroundColor: CINEMAX.red }} />
          </View>
        ) : null}
      </View>
      <Text style={[styles.posterTitle, { color: CINEMAX.white }]} numberOfLines={2}>{title}</Text>
      {meta ? <Text style={[styles.posterMeta, { color: CINEMAX.muted }]} numberOfLines={1}>{meta}</Text> : null}
    </Pressable>
  );
}

export function PosterRail({ items, onPress }: { items: PosterItem[]; onPress?: (item: PosterItem, index: number) => void }) {
  return (
    <FlatList
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.rail}
      data={items}
      keyExtractor={(item, index) => `${item.title}-${index}`}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      renderItem={({ item, index }) => (
        <PosterCard title={item.title} meta={item.meta} image={item.image} fallbackImage={item.fallbackImage} progress={item.progress} onPress={() => onPress?.(item, index)} />
      )}
    />
  );
}

/**
 * Vertical poster grid — the one layout for every catalog screen (genre,
 * Movies, TV Shows, Explore browse, Categories, actor filmography, search
 * results). 3 columns in portrait, titles + year + rating under each
 * poster, vertical scroll, "Load more" footer plus auto load on scroll.
 * Home / preview rails deliberately stay horizontal: they are teasers
 * with a "See all" that lands on one of these grids.
 */
export function PosterGrid({
  items,
  onPress,
  numColumns = 3,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  endLabel,
  ListHeaderComponent,
  ListFooterComponent,
  ListEmptyComponent,
}: {
  items: PosterItem[];
  onPress?: (item: PosterItem, index: number) => void;
  numColumns?: number;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  endLabel?: string;
  ListHeaderComponent?: React.ReactElement | null;
  ListFooterComponent?: React.ReactElement | null;
  ListEmptyComponent?: React.ReactElement | null;
}) {
  const { width } = useWindowDimensions();
  const gap = 8;
  const columnWidth = Math.floor((width - DESIGN.edge * 2 - gap * (numColumns - 1)) / numColumns);
  return (
    <FlatList
      data={items}
      keyExtractor={(item, index) => `${item.id ?? item.title}-${index}`}
      numColumns={numColumns}
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: DESIGN.edge, paddingTop: 12, paddingBottom: 30 }}
      columnWrapperStyle={{ gap, marginBottom: 14 }}
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      windowSize={7}
      onEndReached={() => { if (hasMore && !loadingMore) onLoadMore?.(); }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      ListFooterComponent={
        <>
          {loadingMore ? <ActivityIndicator color={CINEMAX.red} style={{ marginVertical: 16 }} /> : null}
          {!loadingMore && hasMore ? (
            <Pressable onPress={onLoadMore} style={({ pressed }) => [{ paddingVertical: 13, borderRadius: 20, alignItems: "center", backgroundColor: CINEMAX.surfaceRaised }, pressed && styles.pressed]}>
              <Text style={{ color: CINEMAX.white, fontWeight: "900" }}>Load more</Text>
            </Pressable>
          ) : null}
          {!loadingMore && !hasMore && items.length > 0 && endLabel ? (
            <Text style={{ color: CINEMAX.muted, fontSize: 11, textAlign: "center", marginTop: 6 }}>{endLabel}</Text>
          ) : null}
          {ListFooterComponent}
        </>
      }
      renderItem={({ item, index }) => (
        <PosterCard title={item.title} meta={item.meta} image={item.image} fallbackImage={item.fallbackImage} progress={item.progress} width={columnWidth} onPress={() => onPress?.(item, index)} />
      )}
    />
  );
}

export function SkeletonRail({ title = true }: { title?: boolean }) {
  return (
    <View>
      {title ? <View style={{ marginHorizontal: 16, marginTop: 24, marginBottom: 11, width: 150, height: 18, borderRadius: 6, backgroundColor: CINEMAX.surfaceRaised }} /> : null}
      <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, overflow: "hidden" }}>
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={{ width: 116, gap: 6 }}>
            <View style={{ width: 116, height: 165, borderRadius: 10, backgroundColor: CINEMAX.surface }} />
            <View style={{ width: 92, height: 12, borderRadius: 5, backgroundColor: CINEMAX.surfaceRaised }} />
            <View style={{ width: 58, height: 10, borderRadius: 5, backgroundColor: CINEMAX.surface }} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function Hero({ title, subtitle, image, fallbackImage, cta = "Watch now", onPress }: { title: string; subtitle: string; image: string; fallbackImage?: string; cta?: string; onPress?: () => void }) {
  const candidates = [image, fallbackImage ?? ""].filter(Boolean);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setAttempt(0); }, [image, fallbackImage]);
  const uri = candidates[attempt] ?? "";
  return (
    <View style={[styles.hero, { backgroundColor: CINEMAX.surface }]}>
      {uri ? <ExpoImage source={{ uri }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} contentFit="cover" cachePolicy="memory-disk" transition={200} priority="high" onError={() => setAttempt((value) => value + 1)} /> : null}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "62%", backgroundColor: "rgba(0,0,0,0.45)" }} />
      <View style={styles.heroContent}>
        <Text style={styles.heroKicker}>FEATURED TONIGHT</Text>
        <Text style={styles.heroTitle}>{title}</Text>
        <Text style={styles.heroSubtitle}>{subtitle}</Text>
        <Pressable onPress={onPress} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
          <Icon name="play-arrow" size={18} color="#000000" />
          <Text style={styles.primaryButtonText}>{cta}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function CategoryTile({ label, icon, onPress }: { label: string; icon: IconName; color?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.categoryTile, pressed && styles.pressed]}>
      <View style={[styles.categoryIcon, { backgroundColor: CINEMAX.surfaceRaised }]}><Icon name={icon} size={20} color={CINEMAX.white} /></View>
      <Text style={[styles.categoryLabel, { color: CINEMAX.white }]}>{label}</Text>
    </Pressable>
  );
}

export function ListRow({ title, subtitle, icon, onPress, danger = false }: { title: string; subtitle?: string; icon: IconName; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.listRow, { backgroundColor: CINEMAX.surface }, pressed && styles.pressed]}>
      <View style={[styles.listIcon, danger && { backgroundColor: CINEMAX.surfaceRaised }]}><Icon name={icon} size={21} color={danger ? CINEMAX.red : CINEMAX.white} /></View>
      <View style={styles.listCopy}>
        <Text style={[styles.listTitle, { color: CINEMAX.white }]}>{title}</Text>
        {subtitle ? <Text style={[styles.listSubtitle, { color: CINEMAX.muted }]}>{subtitle}</Text> : null}
      </View>
      <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
    </Pressable>
  );
}

export function EmptyState({ title, detail, icon = "movie" }: { title: string; detail: string; icon?: IconName }) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}><Icon name={icon} size={32} color={CINEMAX.white} /></View>
      <Text style={[styles.emptyTitle, { color: CINEMAX.white }]}>{title}</Text>
      <Text style={[styles.emptyDetail, { color: CINEMAX.muted }]}>{detail}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CINEMAX.bg },
  safeArea: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { color: CINEMAX.white, fontSize: 20, fontWeight: "800" },
  headerSpacer: { flex: 1 },
  iconButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  wordmarkRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  wordmarkPlay: { width: 22, height: 22, borderRadius: 7, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" },
  wordmark: { color: CINEMAX.white, fontSize: 22, fontWeight: "900", letterSpacing: -0.5 },
  wordmarkCompact: { fontSize: 16 },
  hero: { height: 360, marginHorizontal: 12, overflow: "hidden", borderRadius: 22, justifyContent: "flex-end" },
  heroImage: { borderRadius: 24 },
  heroContent: { padding: 20, paddingTop: 90 },
  heroKicker: { color: "#F2F2F2", fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginBottom: 6, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  heroTitle: { color: CINEMAX.white, fontSize: 32, fontWeight: "900", letterSpacing: -0.8, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  heroSubtitle: { color: "#F2F2F2", fontSize: 13, marginTop: 5, marginBottom: 16, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  primaryButton: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFFFF", paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22 },
  primaryButtonText: { color: "#000000", fontWeight: "800", fontSize: 13 },
  sectionHeader: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 11, flexDirection: "row", alignItems: "center" },
  sectionTitle: { color: CINEMAX.white, fontSize: 18, fontWeight: "800", flex: 1 },
  sectionAction: { color: CINEMAX.muted, fontSize: 12, fontWeight: "700" },
  rail: { paddingHorizontal: 16, gap: 12 },
  posterCard: { gap: 6 },
  posterImage: { borderRadius: 10, backgroundColor: CINEMAX.surface },
  posterTitle: { color: CINEMAX.white, fontSize: 13, lineHeight: 17, fontWeight: "700" },
  posterMeta: { color: CINEMAX.muted, fontSize: 11 },
  chip: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised },
  chipActive: { backgroundColor: CINEMAX.white },
  chipText: { color: CINEMAX.muted, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: CINEMAX.bg },
  categoryTile: { flex: 1, minWidth: 76, alignItems: "center", gap: 8 },
  categoryIcon: { width: 50, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  categoryLabel: { color: CINEMAX.white, fontSize: 11, fontWeight: "700", textAlign: "center" },
  listRow: { marginHorizontal: 16, marginBottom: 10, padding: 13, backgroundColor: CINEMAX.surface, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  listIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" },
  listCopy: { flex: 1 },
  listTitle: { color: CINEMAX.white, fontSize: 14, fontWeight: "800" },
  listSubtitle: { color: CINEMAX.muted, fontSize: 11, marginTop: 3 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40 },
  emptyIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center", marginBottom: 18 },
  emptyTitle: { color: CINEMAX.white, fontSize: 20, fontWeight: "800", textAlign: "center" },
  emptyDetail: { color: CINEMAX.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 8 },
  pressed: { opacity: 0.72 },
});

export function ProfileAvatar({ profile, size = 34 }: { profile: Profile; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: profile.color, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#FFFFFF", fontSize: size * 0.42, fontWeight: "900" }}>{profile.kids ? "K" : profile.name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function ProfileAvatarButton() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    let active = true;
    void getActiveProfile().then((p) => { if (active) setProfile(p); });
    const off = subscribeProfile(setProfile);
    return () => { active = false; off(); };
  }, []);
  if (!profile) return null;
  return (
    <Pressable onPress={() => router.push("/profiles" as Href)} hitSlop={8} accessibilityLabel={`Profile ${profile.name}. Switch profile`}>
      <ProfileAvatar profile={profile} size={32} />
    </Pressable>
  );
}

export function ToggleRow({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 14, backgroundColor: CINEMAX.surface, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && styles.pressed]}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{title}</Text>
        {subtitle ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3, lineHeight: 16 }}>{subtitle}</Text> : null}
      </View>
      <View style={{ width: 48, height: 28, borderRadius: 14, backgroundColor: value ? CINEMAX.white : CINEMAX.border, justifyContent: "center", paddingHorizontal: 3 }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? CINEMAX.bg : CINEMAX.muted, alignSelf: value ? "flex-end" : "flex-start" }} />
      </View>
    </Pressable>
  );
}

export function ChoiceRow<T extends string>({ title, subtitle, options, value, onChange }: { title: string; subtitle?: string; options: { label: string; value: T }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 10, padding: 14, backgroundColor: CINEMAX.surface, borderRadius: 16 }}>
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{title}</Text>
      {subtitle ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3, lineHeight: 16 }}>{subtitle}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {options.map((option) => (
          <Chip key={option.value} label={option.label} active={option.value === value} onPress={() => onChange(option.value)} />
        ))}
      </View>
    </View>
  );
}

export function SkeletonGrid({ count = 9 }: { count?: number }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingTop: 12 }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={{ width: "31.5%", gap: 6, marginBottom: 8 }}>
          <View style={{ aspectRatio: 0.7, borderRadius: 10, backgroundColor: CINEMAX.surface }} />
          <View style={{ width: "80%", height: 12, borderRadius: 5, backgroundColor: CINEMAX.surfaceRaised }} />
        </View>
      ))}
    </View>
  );
}

/** White primary action — the one button hierarchy used app-wide. */
export function PrimaryButton({ label, icon, onPress, flex }: { label: string; icon?: IconName; onPress?: () => void; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: CINEMAX.white, borderRadius: DESIGN.radiusPill, paddingHorizontal: 20, paddingVertical: 13 }, flex && { flex: 1 }, pressed && styles.pressed]}>
      {icon ? <Icon name={icon} size={18} color="#000000" /> : null}
      <Text style={{ color: "#000000", fontSize: 14, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
}

/** Dark secondary action. */
export function SecondaryButton({ label, icon, onPress, flex }: { label: string; icon?: IconName; onPress?: () => void; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: CINEMAX.surfaceRaised, borderRadius: DESIGN.radiusPill, paddingHorizontal: 20, paddingVertical: 13 }, flex && { flex: 1 }, pressed && styles.pressed]}>
      {icon ? <Icon name={icon} size={18} color={CINEMAX.white} /> : null}
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
}

/** Calm inline error with optional retry — replaces ad-hoc pink text. */
export function ErrorState({ title = "Something went wrong", detail, onRetry }: { title?: string; detail?: string; onRetry?: () => void }) {
  return (
    <View style={{ marginHorizontal: DESIGN.edge, marginTop: 16, padding: 18, borderRadius: DESIGN.radiusCard, backgroundColor: CINEMAX.surface, alignItems: "center" }}>
      <Icon name="cloud-off" size={30} color={CINEMAX.muted} />
      <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800", marginTop: 10, textAlign: "center" }}>{title}</Text>
      {detail ? <Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 5, textAlign: "center" }}>{detail}</Text> : null}
      {onRetry ? <View style={{ marginTop: 14 }}><SecondaryButton label="Try again" icon="refresh" onPress={onRetry} /></View> : null}
    </View>
  );
}

/** Skeleton list rows — the loading pattern for list screens. */
export function SkeletonRows({ count = 4, height = 76 }: { count?: number; height?: number }) {
  return (
    <View style={{ paddingHorizontal: DESIGN.edge, paddingTop: 14, gap: 10 }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={{ height, borderRadius: DESIGN.radiusCard, backgroundColor: CINEMAX.surface, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: CINEMAX.surfaceRaised }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ width: "62%", height: 13, borderRadius: 6, backgroundColor: CINEMAX.surfaceRaised }} />
            <View style={{ width: "38%", height: 11, borderRadius: 5, backgroundColor: CINEMAX.surfaceRaised }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function LiveBadge({ label = "LIVE" }: { label?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: CINEMAX.red, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" }} />
      <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "900", letterSpacing: 0.8 }}>{label}</Text>
    </View>
  );
}
