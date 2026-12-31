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
  setNotificationsEnabled(enabled: boolean): Promise<void>;
  getDownloadIdForRecord(recordId: string): Promise<number | null>;
  clearDownloadRecordMapping(recordId: string): Promise<void>;
  startDownload(options: { url: string; filename: string; title: string; description: string; headers: Record<string, string>; completionUrl?: string; recordId?: string; notificationsEnabled?: boolean; refreshJson?: string; kind?: string }): Promise<{ id: number | null }>;
  getStatus(id: number): Promise<NativeDownloadStatus>;
  pauseDownload(id: number): Promise<void>;
  resumeDownload(id: number): Promise<void>;
  cancelDownload(id: number): Promise<void>;
  setPreparingDownloads(active: boolean): Promise<void>;
  ensureDownloads(): Promise<void>;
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

export async function setBackgroundDownloadNotificationsEnabled(enabled: boolean): Promise<void> {
  await getNativeModule()?.setNotificationsEnabled(enabled);
}

export async function getBackgroundDownloadIdForRecord(recordId: string): Promise<number | null> {
  return getNativeModule()?.getDownloadIdForRecord(recordId) ?? null;
}

export async function clearBackgroundDownloadRecordMapping(recordId: string): Promise<void> {
  await getNativeModule()?.clearDownloadRecordMapping(recordId);
}

export async function startBackgroundDownload(options: { url: string; filename: string; title: string; description: string; headers: Record<string, string>; completionUrl?: string; recordId?: string; notificationsEnabled?: boolean; refreshJson?: string; kind?: string }): Promise<{ id: number | null } | null> {
  return getNativeModule()?.startDownload(options) ?? null;
}

export async function getBackgroundDownloadStatus(id: number): Promise<NativeDownloadStatus | null> {
  return getNativeModule() ? getNativeModule()!.getStatus(id) : null;
}

export async function pauseBackgroundDownload(id: number): Promise<boolean> {
  if (!getNativeModule()) return false;
  await getNativeModule()!.pauseDownload(id);
  return true;
}

export async function resumeBackgroundDownload(id: number): Promise<boolean> {
  if (!getNativeModule()) return false;
  await getNativeModule()!.resumeDownload(id);
  return true;
}

export async function cancelBackgroundDownload(id: number): Promise<boolean> {
  if (!getNativeModule()) return false;
  await getNativeModule()!.cancelDownload(id);
  return true;
}

export async function ensureBackgroundDownloads(): Promise<void> {
  await getNativeModule()?.ensureDownloads().catch(() => undefined);
}

export async function setPreparingDownloads(active: boolean): Promise<void> {
  await getNativeModule()?.setPreparingDownloads(active).catch(() => undefined);
}
