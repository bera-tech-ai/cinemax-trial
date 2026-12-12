import { useEffect, useMemo, useState } from "react";
import { Animated, AppState, Easing, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";

import { ScaledText as Text } from "@/components/scaled-text";
import { SNOWFLAKE_COUNT, useFestive, type FestiveIntensity } from "@/lib/festive";

/**
 * Christmas decoration, shown only while the admin festive theme is on.
 * Everything here is drawn with Views/SVG/Animated — no image assets, no
 * extra dependencies — and renders nothing at all when the theme is off,
 * so the normal design is untouched.
 */

const RED = "#FF151B";
const GREEN = "#1FA855";
const GOLD = "#F5C542";
const WHITE = "#FFFFFF";
const SURFACE = "#151515";
const MUTED = "#A7A7A7";

/* ---------------- Snowfall ---------------- */

type Flake = {
  x: number; // 0..1 across the screen
  size: number;
  opacity: number;
  duration: number;
  delay: number;
  sway: number; // px of horizontal drift
};

// Deterministic pseudo-random so flakes keep their places across re-renders.
function makeFlakes(count: number, intensity: FestiveIntensity): Flake[] {
  let seed = 20261225;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const maxSize = intensity === "full" ? 5.5 : 4.5;
  return Array.from({ length: count }, () => ({
    x: rand(),
    size: 2 + rand() * (maxSize - 2),
    opacity: 0.35 + rand() * 0.55,
    duration: 7000 + rand() * 7000,
    delay: -rand() * 14000, // negative: flakes already mid-fall on mount
    sway: 8 + rand() * 22,
  }));
}

function Snowflake({ flake, width, height }: { flake: Flake; width: number; height: number }) {
  const progress = useMemo(() => new Animated.Value(0), []);
  useEffect(() => {
    const fall = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: flake.duration,
        delay: Math.max(0, flake.delay),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    // Start part-way through the first fall so snow is already in the air.
    if (flake.delay < 0) progress.setValue(Math.min(0.95, -flake.delay / flake.duration));
    fall.start();
    return () => fall.stop();
  }, [flake, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-12, height + 12] });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, flake.sway, 0, -flake.sway, 0],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.08, 0.9, 1],
    outputRange: [0, flake.opacity, flake.opacity, 0],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: flake.x * width,
        width: flake.size,
        height: flake.size,
        borderRadius: flake.size / 2,
        backgroundColor: WHITE,
        opacity,
        transform: [{ translateY }, { translateX }],
      }}
    />
  );
}

/**
 * App-wide gentle snowfall. Mounted once in the root layout; the layout
 * hides it on player routes so playback stays clean. Pauses (unmounts)
 * while the app is backgrounded, and never renders under data saver.
 */
export function SnowfallOverlay({ hidden = false }: { hidden?: boolean }) {
  const festive = useFestive();
  const { width, height } = useWindowDimensions();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setAppActive(next === "active"));
    return () => sub.remove();
  }, []);
  const count = SNOWFLAKE_COUNT[festive.intensity];
  const flakes = useMemo(() => makeFlakes(count, festive.intensity), [count, festive.intensity]);

  if (!festive.enabled || festive.dataSaver || hidden || !appActive) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 40 }]}>
      {flakes.map((flake, index) => (
        <Snowflake key={index} flake={flake} width={width} height={height} />
      ))}
    </View>
  );
}

/* ---------------- Garland string lights ---------------- */

const BULB_COLORS = [RED, GOLD, GREEN, WHITE];

/** A swag of string lights, drawn as SVG. Sits under the home header. */
export function GarlandLights() {
  const festive = useFestive();
  const { width } = useWindowDimensions();
  if (!festive.enabled) return null;

  const swags = festive.intensity === "light" ? 2 : 3;
  const height = 26;
  const swagWidth = width / swags;
  const sag = 16;
  const bulbsPerSwag = festive.intensity === "full" ? 9 : 7;

  const wire: string[] = [];
  const bulbs: { cx: number; cy: number; color: string }[] = [];
  for (let s = 0; s < swags; s += 1) {
    const x0 = s * swagWidth;
    wire.push(`M ${x0} 2 Q ${x0 + swagWidth / 2} ${2 + sag * 2} ${x0 + swagWidth} 2`);
    for (let b = 0; b < bulbsPerSwag; b += 1) {
      const t = (b + 0.5) / bulbsPerSwag;
      // Point on the quadratic curve, dropped a little for the bulb stem.
      const cx = x0 + t * swagWidth;
      const cy = 2 + 2 * sag * 2 * t * (1 - t) + 3;
      bulbs.push({ cx, cy, color: BULB_COLORS[(s * bulbsPerSwag + b) % BULB_COLORS.length] });
    }
  }
  return (
    <View pointerEvents="none" style={{ height, marginTop: -4 }}>
      <Svg width={width} height={height}>
        {wire.map((d, index) => (
          <Path key={index} d={d} stroke="#2E4A34" strokeWidth={1.6} fill="none" />
        ))}
        {bulbs.map((bulb, index) => (
          <Circle key={`glow-${index}`} cx={bulb.cx} cy={bulb.cy} r={5.2} fill={bulb.color} opacity={0.22} />
        ))}
        {bulbs.map((bulb, index) => (
          <Circle key={`bulb-${index}`} cx={bulb.cx} cy={bulb.cy} r={2.6} fill={bulb.color} />
        ))}
      </Svg>
    </View>
  );
}

/* ---------------- Santa hat for the logo ---------------- */

/** Small Santa hat, positioned by the caller over the logo's top corner. */
export function SantaHat({ size = 26 }: { size?: number }) {
  const festive = useFestive();
  if (!festive.enabled) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: -size * 0.52, left: -size * 0.34, transform: [{ rotate: "-14deg" }] }}>
      <Svg width={size} height={size * 0.82} viewBox="0 0 40 33">
        {/* Floppy red cone leaning right */}
        <Path d="M6 27 Q10 6 24 3 Q34 1 36 8 Q30 9 27 15 Q24 21 27 27 Z" fill={RED} />
        {/* White brim */}
        <Ellipse cx={17} cy={28} rx={13} ry={4.2} fill={WHITE} />
        {/* Pom-pom */}
        <Circle cx={36} cy={9} r={4.4} fill={WHITE} />
      </Svg>
    </View>
  );
}

/* ---------------- Merry Christmas banner ---------------- */

let bannerDismissedForSession = false;

/** Dismissible greeting at the top of Home; dismissal lasts the session. */
export function FestiveBanner() {
  const festive = useFestive();
  const [dismissed, setDismissed] = useState(bannerDismissedForSession);
  if (!festive.enabled || dismissed) return null;
  return (
    <View
      style={{
        marginHorizontal: 16,
        marginTop: 12,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 16,
        backgroundColor: SURFACE,
        borderWidth: 1,
        borderColor: "#1E3D27",
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: WHITE, fontSize: 17, fontWeight: "900" }}>
          Merry Christmas <Text style={{ color: RED }}>from Cinemax</Text>
        </Text>
        <Text style={{ color: MUTED, fontSize: 12, marginTop: 3 }}>
          Festive picks, live matches and holiday movies — enjoy the season.
        </Text>
        <View style={{ flexDirection: "row", gap: 5, marginTop: 9 }}>
          {BULB_COLORS.concat(BULB_COLORS).map((color, index) => (
            <View key={index} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
          ))}
        </View>
      </View>
      <Pressable
        hitSlop={12}
        accessibilityLabel="Dismiss Christmas greeting"
        onPress={() => {
          bannerDismissedForSession = true;
          setDismissed(true);
        }}
        style={{ padding: 4 }}
      >
        <Text style={{ color: MUTED, fontSize: 16, fontWeight: "800" }}>✕</Text>
      </Pressable>
    </View>
  );
}
