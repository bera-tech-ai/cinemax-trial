import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type NativeDownloadStatus = {
  id: number;
  status: "pending" | "running" | "paused" | "completed" | "failed" | "unknown";
  downloadedBytes: number;
  totalBytes: number;
  localUri: string;
  reason: string;
};

type NativeDownloadModule = {
  startDownload(options: { url: string; filename: string; title: string; description: string; headers: Record<string, string>; showNotification?: boolean }): Promise<{ id: number }>;
  getStatus(id: number): Promise<NativeDownloadStatus>;
  cancelDownload(id: number): Promise<void>;
};

let nativeModule: NativeDownloadModule | null | undefined;

function getNativeModule(): NativeDownloadModule | null {
  if (Platform.OS !== "android") return null;
  if (nativeModule !== undefined) return nativeModule;
  try {
    nativeModule = requireNativeModule<NativeDownloadModule>("CinemaxBackgroundDownload");
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

export function isBackgroundDownloadSupported(): boolean {
  return Boolean(getNativeModule());
}

export async function startBackgroundDownload(options: { url: string; filename: string; title: string; description: string; headers: Record<string, string>; showNotification?: boolean }): Promise<{ id: number } | null> {
  return getNativeModule()?.startDownload(options) ?? null;
}

export async function getBackgroundDownloadStatus(id: number): Promise<NativeDownloadStatus | null> {
  return getNativeModule() ? getNativeModule()!.getStatus(id) : null;
}

export async function cancelBackgroundDownload(id: number): Promise<boolean> {
  if (!getNativeModule()) return false;
  await getNativeModule()!.cancelDownload(id);
  return true;
}
