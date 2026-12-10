import { requireNativeViewManager } from "expo-modules-core";
import { Platform, type ViewProps } from "react-native";

export type LivePlayerSource = {
  url: string;
  /** Provider DRM fields, passed through untouched to the native player. */
  scheme?: string;
  api?: string;
  tokenApi?: string;
  headers?: Record<string, string>;
};

export type LivePlayerStatusEvent = {
  nativeEvent: { status: "readyToPlay" | "buffering" | "playing" | "paused" | "ended" | "error"; error?: string };
};

type LivePlayerViewProps = ViewProps & {
  source: LivePlayerSource;
  playing?: boolean;
  volume?: number;
  onStatusChange?: (event: LivePlayerStatusEvent) => void;
};

let NativeView: React.ComponentType<LivePlayerViewProps> | null | undefined;

function getNativeView(): React.ComponentType<LivePlayerViewProps> | null {
  if (Platform.OS !== "android") return null;
  if (NativeView !== undefined) return NativeView;
  try {
    NativeView = requireNativeViewManager<LivePlayerViewProps>("CinemaxLivePlayer");
  } catch {
    NativeView = null;
  }
  return NativeView;
}

/** True when the native Media3 live player is in this build (Android). */
export function isLivePlayerSupported(): boolean {
  return Boolean(getNativeView());
}

export function CinemaxLivePlayerView(props: LivePlayerViewProps) {
  const View = getNativeView();
  if (!View) return null;
  return <View {...props} />;
}
