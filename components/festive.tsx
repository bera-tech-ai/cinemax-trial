import { useEffect, useMemo, useState } from "react";
import { Animated, AppState, Easing, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop } from "react-native-svg";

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
const PINE_DARK = "#0C3520";
const PINE = "#14532D";
const PINE_LIGHT = "#22703F";
const PINE_TIP = "#3E9B5F";
const BAUBLE_RED = "#C8102E";
const BAUBLE_GOLD = "#E8A812";
const WARM = "#FFC46B";
const SNOW_SHADOW = "#C7DCEF";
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

/* ---------------- Shared SVG drawing helpers ----------------
 * Rich static decoration matching the festive reference: layered pine
 * branches, baubles, warm string lights, gifts, a tree, snow ground.
 * Everything is plain SVG shapes — no assets, no animation — so the
 * Galaxy A06 only pays a one-off draw. */

const BULB_COLORS = [RED, GOLD, GREEN, WHITE];

/** One pine branch: a stem with needles fanning off both sides. */
function pineBranch(
  key: string,
  x: number,
  y: number,
  length: number,
  angleDeg: number,
  color: string,
  needle = 13,
  strokeWidth = 2.1,
) {
  const a = (angleDeg * Math.PI) / 180;
  const ex = x + length * Math.cos(a);
  const ey = y + length * Math.sin(a);
  const lines = [
    <Line key={`${key}-stem`} x1={x} y1={y} x2={ex} y2={ey} stroke={color} strokeWidth={strokeWidth + 0.6} strokeLinecap="round" />,
  ];
  const steps = Math.max(4, Math.round(length / 7));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const bx = x + (ex - x) * t;
    const by = y + (ey - y) * t;
    const nl = needle * (1 - t * 0.45);
    for (const side of [-1, 1]) {
      const na = a + side * 0.72;
      lines.push(
        <Line
          key={`${key}-${i}-${side}`}
          x1={bx}
          y1={by}
          x2={bx + nl * Math.cos(na)}
          y2={by + nl * Math.sin(na)}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />,
      );
    }
  }
  return lines;
}

/** Shiny bauble with cap, shading and a highlight. */
function bauble(key: string, cx: number, cy: number, r: number, color: string) {
  return (
    <G key={key}>
      <Circle cx={cx} cy={cy} r={r * 1.55} fill={color} opacity={0.16} />
      <Rect x={cx - r * 0.32} y={cy - r - 3.4} width={r * 0.64} height={4} rx={1.2} fill="#8A6D2F" />
      <Circle cx={cx} cy={cy} r={r} fill={color} />
      <Ellipse cx={cx} cy={cy + r * 0.55} rx={r * 0.82} ry={r * 0.42} fill="#000000" opacity={0.22} />
      <Ellipse cx={cx - r * 0.36} cy={cy - r * 0.4} rx={r * 0.3} ry={r * 0.18} fill={WHITE} opacity={0.85} transform={`rotate(-24 ${cx - r * 0.36} ${cy - r * 0.4})`} />
    </G>
  );
}

/** Warm glowing bulb. */
function glowLight(key: string, cx: number, cy: number, r = 2.6, color = WARM) {
  return (
    <G key={key}>
      <Circle cx={cx} cy={cy} r={r * 2.6} fill={color} opacity={0.2} />
      <Circle cx={cx} cy={cy} r={r} fill={color} />
      <Circle cx={cx} cy={cy} r={r * 0.42} fill="#FFF6DE" />
    </G>
  );
}

/** Six-armed snowflake centred on (cx, cy). */
function snowflakeMark(key: string, cx: number, cy: number, r: number, color = WHITE, opacity = 0.9) {
  const lines = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const ex = cx + r * Math.cos(a);
    const ey = cy + r * Math.sin(a);
    lines.push(<Line key={`${key}-a${i}`} x1={cx} y1={cy} x2={ex} y2={ey} stroke={color} strokeWidth={1.5} strokeLinecap="round" />);
    for (const side of [-1, 1]) {
      const ba = a + side * 0.78;
      const bx = cx + r * 0.58 * Math.cos(a);
      const by = cy + r * 0.58 * Math.sin(a);
      lines.push(
        <Line key={`${key}-b${i}-${side}`} x1={bx} y1={by} x2={bx + r * 0.34 * Math.cos(ba)} y2={by + r * 0.34 * Math.sin(ba)} stroke={color} strokeWidth={1.3} strokeLinecap="round" />,
      );
    }
  }
  return (
    <G key={key} opacity={opacity}>
      {lines}
    </G>
  );
}

function starPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function goldStar(key: string, cx: number, cy: number, r: number) {
  return (
    <G key={key}>
      <Circle cx={cx} cy={cy} r={r * 1.5} fill={GOLD} opacity={0.22} />
      <Polygon points={starPoints(cx, cy, r)} fill={GOLD} stroke="#B97E0A" strokeWidth={0.8} strokeLinejoin="round" />
      <Polygon points={starPoints(cx - r * 0.12, cy - r * 0.12, r * 0.55)} fill="#FFE08A" opacity={0.8} />
    </G>
  );
}

/** Wrapped gift box with lid, ribbon cross and a bow. (x, y) = top-left. */
function giftBox(key: string, x: number, y: number, w: number, h: number, body: string, ribbon: string, dots = true) {
  const lidH = Math.max(7, h * 0.18);
  const ribbonW = Math.max(5, w * 0.16);
  const cx = x + w / 2;
  const bowY = y - 1;
  const bowR = w * 0.17;
  const dotEls = [];
  if (dots) {
    for (let i = 0; i < 6; i += 1) {
      const dx = x + ((i * 37) % 90) / 100 * w + 3;
      const dy = y + lidH + 5 + ((i * 53) % 70) / 100 * (h - lidH - 8);
      if (Math.abs(dx - cx) < ribbonW) continue;
      dotEls.push(<Circle key={`${key}-dot${i}`} cx={dx} cy={dy} r={1.7} fill={GOLD} opacity={0.75} />);
    }
  }
  return (
    <G key={key}>
      <Rect x={x} y={y + lidH} width={w} height={h - lidH} rx={2.5} fill={body} />
      <Rect x={x} y={y + lidH} width={w * 0.34} height={h - lidH} fill={WHITE} opacity={0.1} />
      <Rect x={x + w * 0.78} y={y + lidH} width={w * 0.22} height={h - lidH} fill="#000000" opacity={0.18} />
      {dotEls}
      <Rect x={cx - ribbonW / 2} y={y + lidH} width={ribbonW} height={h - lidH} fill={ribbon} />
      <Rect x={x - 2} y={y} width={w + 4} height={lidH} rx={2.5} fill={body} />
      <Rect x={x - 2} y={y} width={w + 4} height={lidH * 0.45} rx={2.5} fill={WHITE} opacity={0.14} />
      <Rect x={cx - ribbonW / 2} y={y} width={ribbonW} height={lidH} fill={ribbon} />
      {/* Bow loops */}
      <Ellipse cx={cx - bowR * 0.95} cy={bowY - bowR * 0.45} rx={bowR} ry={bowR * 0.52} fill={ribbon} transform={`rotate(-28 ${cx - bowR * 0.95} ${bowY - bowR * 0.45})`} />
      <Ellipse cx={cx + bowR * 0.95} cy={bowY - bowR * 0.45} rx={bowR} ry={bowR * 0.52} fill={ribbon} transform={`rotate(28 ${cx + bowR * 0.95} ${bowY - bowR * 0.45})`} />
      <Ellipse cx={cx - bowR * 0.95} cy={bowY - bowR * 0.5} rx={bowR * 0.55} ry={bowR * 0.26} fill={WHITE} opacity={0.25} transform={`rotate(-28 ${cx - bowR * 0.95} ${bowY - bowR * 0.5})`} />
      <Circle cx={cx} cy={bowY - bowR * 0.35} r={bowR * 0.42} fill={ribbon} stroke="#00000022" strokeWidth={0.6} />
    </G>
  );
}

/** Santa hat shape in a 40x33 box, placed by transform. */
function santaHatShape(key: string, transform: string) {
  return (
    <G key={key} transform={transform}>
      <Path d="M6 27 Q10 6 24 3 Q34 1 36 8 Q30 9 27 15 Q24 21 27 27 Z" fill={BAUBLE_RED} />
      <Path d="M10 24 Q14 9 24 5 Q18 12 16 24 Z" fill={WHITE} opacity={0.16} />
      <Ellipse cx={17} cy={28} rx={13.5} ry={4.6} fill={WHITE} />
      <Ellipse cx={17} cy={29.6} rx={12} ry={2.6} fill={SNOW_SHADOW} opacity={0.55} />
      <Circle cx={36} cy={9} r={4.8} fill={WHITE} />
      <Circle cx={34.6} cy={7.6} r={1.8} fill={SNOW_SHADOW} opacity={0.6} />
    </G>
  );
}

/** Holly sprig: spiky leaves + red berries, centred near (cx, cy). */
function hollySprig(key: string, cx: number, cy: number, s = 1) {
  const leaf = (lx: number, ly: number, rotate: number, color: string, k: string) => (
    <Path
      key={k}
      d="M0 0 Q5 -3 4 -7 Q8 -6 8 -10 Q12 -8 11 -13 Q15 -11 14 -16 L16 -20 Q12 -19 11 -15 Q7 -17 7 -12 Q3 -14 3 -9 Q-1 -10 0 -5 Q-3 -3 0 0 Z"
      fill={color}
      transform={`translate(${lx} ${ly}) rotate(${rotate}) scale(${s})`}
    />
  );
  return (
    <G key={key}>
      {leaf(cx - 2, cy + 8, -52, PINE, `${key}-l1`)}
      {leaf(cx + 3, cy + 9, 38, PINE_LIGHT, `${key}-l2`)}
      {leaf(cx, cy + 10, -6, PINE_TIP, `${key}-l3`)}
      <Circle cx={cx - 4 * s} cy={cy + 4 * s} r={3.6 * s} fill={BAUBLE_RED} />
      <Circle cx={cx + 3.5 * s} cy={cy + 6 * s} r={3.2 * s} fill={RED} />
      <Circle cx={cx - 0.5 * s} cy={cy + 9 * s} r={3 * s} fill={BAUBLE_RED} />
      <Circle cx={cx - 5.2 * s} cy={cy + 2.8 * s} r={1.1 * s} fill={WHITE} opacity={0.9} />
      <Circle cx={cx + 2.4 * s} cy={cy + 4.9 * s} r={1 * s} fill={WHITE} opacity={0.9} />
    </G>
  );
}

/** Ribbon bow with tails, centred on (cx, cy), overall width w. */
function ribbonBow(key: string, cx: number, cy: number, w: number, color = BAUBLE_RED) {
  const hw = w / 2;
  return (
    <G key={key}>
      <Path d={`M${cx - 3} ${cy + 2} L${cx - hw * 0.72} ${cy + hw * 0.95} L${cx - hw * 0.34} ${cy + hw * 0.86} L${cx - hw * 0.2} ${cy + hw * 1.05} L${cx + 1} ${cy + 4} Z`} fill={color} opacity={0.92} />
      <Path d={`M${cx + 3} ${cy + 2} L${cx + hw * 0.72} ${cy + hw * 0.95} L${cx + hw * 0.34} ${cy + hw * 0.86} L${cx + hw * 0.2} ${cy + hw * 1.05} L${cx - 1} ${cy + 4} Z`} fill={color} opacity={0.92} />
      <Path d={`M${cx} ${cy} Q${cx - hw * 1.05} ${cy - hw * 0.72} ${cx - hw} ${cy - hw * 0.08} Q${cx - hw * 0.94} ${cy + hw * 0.5} ${cx} ${cy + 3} Z`} fill={color} />
      <Path d={`M${cx} ${cy} Q${cx + hw * 1.05} ${cy - hw * 0.72} ${cx + hw} ${cy - hw * 0.08} Q${cx + hw * 0.94} ${cy + hw * 0.5} ${cx} ${cy + 3} Z`} fill={color} />
      <Path d={`M${cx - 2} ${cy - 1} Q${cx - hw * 0.7} ${cy - hw * 0.5} ${cx - hw * 0.82} ${cy - hw * 0.12} Q${cx - hw * 0.4} ${cy + hw * 0.1} ${cx - 2} ${cy + 2} Z`} fill={WHITE} opacity={0.18} />
      <Path d={`M${cx + 2} ${cy - 1} Q${cx + hw * 0.7} ${cy - hw * 0.5} ${cx + hw * 0.82} ${cy - hw * 0.12} Q${cx + hw * 0.4} ${cy + hw * 0.1} ${cx + 2} ${cy + 2} Z`} fill={WHITE} opacity={0.18} />
      <Rect x={cx - w * 0.09} y={cy - w * 0.11} width={w * 0.18} height={w * 0.24} rx={w * 0.06} fill={color} stroke="#7A0A1E" strokeWidth={0.7} />
    </G>
  );
}

/** Gold bell hanging with its top at (cx, y). */
function goldBell(key: string, cx: number, y: number, s = 1) {
  return (
    <G key={key} transform={`translate(${cx} ${y}) scale(${s})`}>
      <Circle cx={0} cy={2} r={3} fill="none" stroke="#B97E0A" strokeWidth={1.8} />
      <Path d="M-3 4 Q-11 8 -11.5 17 Q-12 23 -15 26 L15 26 Q12 23 11.5 17 Q11 8 3 4 Z" fill={BAUBLE_GOLD} />
      <Path d="M-6 6 Q-10 11 -10.4 18 L-13 24 L-7 24 Q-8.6 14 -3.5 7 Z" fill="#FFE08A" opacity={0.85} />
      <Path d="M7 7 Q10.6 12 11 19 L13.4 24 L8.6 24 Q9.4 14 5 8 Z" fill="#9A6508" opacity={0.55} />
      <Rect x={-15.5} y={25} width={31} height={4.4} rx={2.2} fill="#C98A0E" />
      <Circle cx={0} cy={32.5} r={3.6} fill="#8A5A06" />
      <Circle cx={-1.2} cy={31.2} r={1.2} fill="#FFE08A" />
    </G>
  );
}

/** Wavy snow-ground path across `width`, top edge around y, down to bottom. */
function snowGroundPath(width: number, y: number, bottom: number, amp = 7): string {
  const seg = width / 6;
  let d = `M0 ${y + amp * 0.4}`;
  for (let i = 0; i < 6; i += 1) {
    const x0 = i * seg;
    const lift = i % 2 === 0 ? -amp : amp * 0.55;
    d += ` Q ${x0 + seg * 0.5} ${y + lift} ${x0 + seg} ${y + amp * 0.4}`;
  }
  return `${d} L ${width} ${bottom} L 0 ${bottom} Z`;
}

/* ---------------- Top pine garland (Home header) ---------------- */

/**
 * Rich pine garland across the very top of Home, overlapping the header
 * like the reference: layered branches, hanging red/gold baubles, warm
 * string lights and snowflakes. In-flow with a negative bottom margin so
 * it drapes over the header; renders nothing (and reserves no space)
 * when the theme is off. Pointer events pass through to the header.
 */
export function GarlandLights() {
  const festive = useFestive();
  const { width } = useWindowDimensions();
  if (!festive.enabled) return null;

  const intensity = festive.intensity;
  const height = intensity === "light" ? 42 : 56;
  const branchStep = intensity === "light" ? 74 : intensity === "full" ? 36 : 48;
  const branches: React.ReactNode[] = [];
  let bi = 0;
  // Back layer, darker and longer, hanging lower at the corners.
  for (let x = -14; x < width + 14; x += branchStep) {
    const corner = Math.min(x, width - x) < width * 0.16;
    const len = corner ? 74 : 56;
    branches.push(pineBranch(`gb${bi}`, x, -8, len, x % (branchStep * 2) < branchStep ? 58 : 122, PINE_DARK, 15, 2.4));
    bi += 1;
  }
  // Front layer, lighter tips, offset half a step.
  for (let x = -14 + branchStep / 2; x < width + 14; x += branchStep) {
    const corner = Math.min(x, width - x) < width * 0.16;
    branches.push(pineBranch(`gf${bi}`, x, -10, corner ? 62 : 46, x % (branchStep * 2) < branchStep ? 68 : 112, bi % 2 ? PINE_LIGHT : PINE, 13, 2.1));
    bi += 1;
  }
  if (intensity === "full") {
    for (let x = 6; x < width; x += 30) {
      branches.push(pineBranch(`gt${bi}`, x, -12, 38, x % 60 < 30 ? 78 : 102, PINE_TIP, 10, 1.7));
      bi += 1;
    }
  }

  // Warm string lights on two gentle swags.
  const lights: React.ReactNode[] = [];
  const swags = intensity === "light" ? 1 : 2;
  const bulbsPerSwag = intensity === "full" ? 11 : 8;
  for (let s = 0; s < swags; s += 1) {
    const x0 = (width / swags) * s;
    const sw = width / swags;
    const sag = intensity === "light" ? 12 : 17;
    lights.push(
      <Path key={`wire${s}`} d={`M ${x0} 6 Q ${x0 + sw / 2} ${6 + sag * 2} ${x0 + sw} 6`} stroke="#3A2E14" strokeWidth={1.3} fill="none" opacity={0.8} />,
    );
    for (let b = 0; b < bulbsPerSwag; b += 1) {
      const t = (b + 0.5) / bulbsPerSwag;
      const cx = x0 + t * sw;
      const cy = 6 + 4 * sag * t * (1 - t) + 3;
      lights.push(glowLight(`bulb${s}-${b}`, cx, cy, 2.5));
    }
  }

  // Hanging baubles on short strings.
  const baubleSpots =
    intensity === "light"
      ? [0.1, 0.36, 0.64, 0.9]
      : intensity === "full"
        ? [0.05, 0.16, 0.28, 0.4, 0.52, 0.63, 0.75, 0.87, 0.96]
        : [0.07, 0.2, 0.34, 0.5, 0.66, 0.8, 0.93];
  const baubles = baubleSpots.map((f, i) => {
    const cx = f * width;
    const cy = (i % 2 === 0 ? 34 : 27) + (intensity === "light" ? -5 : 0);
    const r = i % 3 === 1 ? 7 : 8.6;
    return (
      <G key={`bauble${i}`}>
        <Line x1={cx} y1={2} x2={cx} y2={cy - r - 3} stroke="#6B5A33" strokeWidth={1.1} />
        {bauble(`bb${i}`, cx, cy, r, i % 2 === 0 ? BAUBLE_RED : BAUBLE_GOLD)}
      </G>
    );
  });

  const flakes =
    intensity === "light"
      ? [snowflakeMark("gf1", width * 0.52, 40, 6, WHITE, 0.75)]
      : [
          snowflakeMark("gf1", width * 0.44, 44, 7.5, WHITE, 0.85),
          snowflakeMark("gf2", width * 0.73, 40, 5.5, WHITE, 0.7),
          ...(intensity === "full" ? [snowflakeMark("gf3", width * 0.15, 46, 6, WHITE, 0.8)] : []),
        ];

  return (
    <View pointerEvents="none" style={{ height, marginBottom: intensity === "light" ? -16 : -24, zIndex: 6 }}>
      <Svg width={width} height={height}>
        {branches}
        {lights}
        {baubles}
        {flakes}
      </Svg>
    </View>
  );
}

/* ---------------- Hero frame overlay ---------------- */

/**
 * Festive frame over the hero carousel, like the reference: snow ground
 * along the bottom, wrapped gifts bottom-right (small one bottom-left), a
 * decorated tree with a gold star at the right edge and a Santa hat
 * top-right. Pure overlay — pointerEvents none, so Watch now, the title
 * and the arrows keep their taps; the dots render after it and sit over
 * the snow. Renders nothing when the theme is off.
 */
export function HeroFestiveOverlay({ width, height }: { width: number; height: number }) {
  const festive = useFestive();
  if (!festive.enabled) return null;
  const intensity = festive.intensity;
  const rich = intensity !== "light";
  const full = intensity === "full";

  const treeCx = width - 36;
  const treeBase = height - 34;
  const tiers = [0, 1, 2, 3].map((i) => {
    const topY = 92 + i * 50;
    const halfW = 19 + i * 9.5;
    const bottomY = topY + 76;
    return (
      <Path
        key={`tier${i}`}
        d={`M ${treeCx} ${topY} L ${treeCx + halfW} ${bottomY} Q ${treeCx + halfW * 0.5} ${bottomY - 13} ${treeCx} ${bottomY - 4} Q ${treeCx - halfW * 0.5} ${bottomY - 13} ${treeCx - halfW} ${bottomY} Z`}
        fill={i % 2 ? PINE : PINE_DARK}
      />
    );
  });
  const treeTrim: React.ReactNode[] = [];
  const trimSpots: [number, number][] = [
    [-8, 128], [9, 142], [-14, 172], [4, 186], [16, 200], [-20, 224], [-2, 238], [18, 252], [-24, 272], [8, 286], [24, 296], [-12, 302],
  ];
  trimSpots.forEach(([dx, y], i) => {
    if (i % 3 === 0) treeTrim.push(bauble(`tb${i}`, treeCx + dx, y, 4.6, i % 6 === 0 ? BAUBLE_RED : BAUBLE_GOLD));
    else treeTrim.push(glowLight(`tl${i}`, treeCx + dx, y, 2.3));
  });
  // Garland swags across the tree.
  const treeGarland = [150, 205, 262].map((y, i) => (
    <Path key={`tg${i}`} d={`M ${treeCx - 22 - i * 6} ${y} Q ${treeCx} ${y + 20} ${treeCx + 22 + i * 6} ${y}`} stroke={GOLD} strokeWidth={1.6} fill="none" opacity={0.75} />
  ));

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="heroSnow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={WHITE} />
            <Stop offset="1" stopColor={SNOW_SHADOW} />
          </LinearGradient>
        </Defs>

        {/* Snow ground */}
        <Path d={snowGroundPath(width, height - (rich ? 34 : 24), height, rich ? 8 : 5)} fill="url(#heroSnow)" opacity={0.96} />
        <Path d={snowGroundPath(width, height - (rich ? 22 : 15), height, 5)} fill={SNOW_SHADOW} opacity={0.5} />

        {/* Decorated tree at the right edge */}
        {rich ? (
          <G>
            <Rect x={treeCx - 5} y={treeBase - 8} width={10} height={18} rx={2} fill="#5A3A1E" />
            {tiers}
            {pineBranch("treeL", treeCx - 6, height - 70, 44, 128, PINE_LIGHT, 11, 1.9)}
            {pineBranch("treeR", treeCx + 6, height - 70, 44, 52, PINE_LIGHT, 11, 1.9)}
            {treeGarland}
            {treeTrim}
            {goldStar("treeStar", treeCx, 76, 13)}
          </G>
        ) : null}

        {/* Gift cluster bottom-right, small gift bottom-left */}
        {rich ? giftBox("giftBig", width - 176, height - 76, 66, 54, BAUBLE_RED, GOLD) : null}
        {rich ? giftBox("giftGold", width - 122, height - 104, 52, 44, "#B97E0A", BAUBLE_RED) : null}
        {full ? giftBox("giftTop", width - 108, height - 138, 40, 34, PINE, GOLD) : null}
        {giftBox("giftSmall", rich ? width - 196 : width - 84, height - 52, rich ? 40 : 52, rich ? 34 : 40, rich ? "#E8E2D4" : BAUBLE_RED, BAUBLE_RED)}
        {giftBox("giftLeft", 8, height - 40, 42, 34, "#EFE9DC", BAUBLE_RED)}

        {/* Santa hat top-right, leaning over the artwork */}
        {santaHatShape("heroHat", `translate(${width - (rich ? 178 : 118)} 2) rotate(13) scale(${rich ? 2.05 : 1.5})`)}

        {/* Snowflake accents */}
        {snowflakeMark("hf1", width * 0.3, 44, 7, WHITE, 0.8)}
        {rich ? snowflakeMark("hf2", width * 0.52, 96, 5.5, WHITE, 0.65) : null}
        {full ? snowflakeMark("hf3", width * 0.14, 120, 6, WHITE, 0.7) : null}
        {full ? snowflakeMark("hf4", width * 0.62, 40, 5, WHITE, 0.75) : null}
      </Svg>
    </View>
  );
}

/* ---------------- Section header icons ---------------- */

export type FestiveSectionIconKind = "holly" | "gift" | "star";

/** Festive icon before a Home section title (holly / gift / gold star). */
export function FestiveSectionIcon({ kind }: { kind: FestiveSectionIconKind }) {
  const festive = useFestive();
  if (!festive.enabled) return null;
  return (
    <View pointerEvents="none" style={{ marginRight: 8, marginLeft: -2 }}>
      <Svg width={30} height={30} viewBox="0 0 30 30">
        {kind === "holly" ? hollySprig("secHolly", 15, 6, 0.95) : null}
        {kind === "gift" ? giftBox("secGift", 5, 8, 20, 18, BAUBLE_RED, GOLD, false) : null}
        {kind === "star" ? goldStar("secStar", 15, 15, 12) : null}
        {kind !== "holly" && festive.intensity !== "light" ? snowflakeMark("secFlake", 25, 5, 3.6, WHITE, 0.8) : null}
      </Svg>
    </View>
  );
}

/** Floating Santa hat at the right of the "Browse by genre" header. */
export function FestiveFloatingHat() {
  const festive = useFestive();
  if (!festive.enabled || festive.intensity === "light") return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", right: 8, top: 0, zIndex: 5 }}>
      <Svg width={54} height={45}>
        {santaHatShape("floatHat", "translate(4 2) rotate(10) scale(1.18)")}
      </Svg>
    </View>
  );
}

/* ---------------- Snow strip above the tab bar ---------------- */

/**
 * Snow-covered ground straddling the top edge of the tab bar, with a pine
 * garland, red bow and gold bells centrepiece like the reference. Pure
 * overlay (pointerEvents none) positioned by `bottom` so it sits over the
 * tab bar's top edge without changing its height or blocking tab taps.
 * Renders nothing when the theme is off.
 */
export function TabBarFestive({ bottom }: { bottom: number }) {
  const festive = useFestive();
  const { width } = useWindowDimensions();
  if (!festive.enabled) return null;
  const intensity = festive.intensity;
  const height = 46;
  const cx = width / 2;

  const branches: React.ReactNode[] = [];
  const spread = intensity === "light" ? 70 : 118;
  for (let i = 0; i < (intensity === "light" ? 4 : 7); i += 1) {
    const t = i / (intensity === "light" ? 3 : 6);
    const x = cx - spread + t * spread * 2;
    branches.push(pineBranch(`tab${i}`, cx, 30, Math.abs(x - cx) + 26, x < cx ? 168 : 12, i % 2 ? PINE_LIGHT : PINE, 10, 1.9));
  }

  const edgeSpots = intensity === "light" ? [0.12, 0.88] : intensity === "full" ? [0.06, 0.18, 0.3, 0.7, 0.82, 0.94] : [0.08, 0.22, 0.78, 0.92];
  const edgeDecor = edgeSpots.map((f, i) =>
    i % 2 === 0 ? bauble(`tabB${i}`, f * width, 30, 5.4, i % 4 === 0 ? BAUBLE_RED : BAUBLE_GOLD) : glowLight(`tabL${i}`, f * width, 28, 2.4),
  );

  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom, height, zIndex: 50 }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="tabSnow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={WHITE} />
            <Stop offset="1" stopColor={SNOW_SHADOW} />
          </LinearGradient>
        </Defs>
        {/* Snow ground along the tab bar's top edge */}
        <Path d={snowGroundPath(width, 26, height, 6)} fill="url(#tabSnow)" opacity={0.97} />
        <Path d={snowGroundPath(width, 34, height, 4)} fill={SNOW_SHADOW} opacity={0.45} />
        {branches}
        {edgeDecor}
        {/* Centrepiece: bow + gold bells */}
        {intensity !== "light" ? goldBell("bellL", cx - 21, 22, 0.72) : null}
        {intensity !== "light" ? goldBell("bellR", cx + 21, 22, 0.72) : null}
        {ribbonBow("tabBow", cx, 20, intensity === "light" ? 40 : 56)}
        {intensity === "full" ? snowflakeMark("tabF1", width * 0.38, 14, 5, WHITE, 0.8) : null}
        {intensity === "full" ? snowflakeMark("tabF2", width * 0.62, 12, 4.4, WHITE, 0.75) : null}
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
