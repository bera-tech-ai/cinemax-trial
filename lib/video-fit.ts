export type VideoFit = "fit" | "fill" | "stretch";

export const VIDEO_FIT_ORDER: VideoFit[] = ["fit", "fill", "stretch"];

export function isVideoFit(value: unknown): value is VideoFit {
  return value === "fit" || value === "fill" || value === "stretch";
}

export function nextVideoFit(current: VideoFit): VideoFit {
  const index = VIDEO_FIT_ORDER.indexOf(current);
  return VIDEO_FIT_ORDER[(index + 1) % VIDEO_FIT_ORDER.length];
}

export function videoFitLabel(fit: VideoFit): string {
  return fit === "fit" ? "Fit" : fit === "fill" ? "Fill" : "Stretch";
}

/** expo-video contentFit for each mode. */
export function expoContentFit(fit: VideoFit): "contain" | "cover" | "fill" {
  return fit === "fit" ? "contain" : fit === "fill" ? "cover" : "fill";
}
