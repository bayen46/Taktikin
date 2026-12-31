import { apiUrl, isNativeApk } from './api';

export const DEFAULT_APK_DOWNLOAD_URL =
  'https://github.com/bayen46/Taktikin/releases/latest/download/Taktikin-Android.apk';
const APK_URL_STORAGE_KEY = 'taktikin_apk_url_v1';

export interface ApkDownloadInfo {
  available: boolean;
  downloadUrl: string | null;
  fileName: string;
  sizeBytes?: number;
  source: 'custom' | 'env' | 'server_env' | 'local' | 'none';
}

export function normalizeApkUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  throw new Error('Format link APK tidak valid. Gunakan URL http:// atau https://.');
}

export function getCustomApkUrl(): string {
  try {
    return localStorage.getItem(APK_URL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setCustomApkUrl(rawUrl: string): string {
  const normalized = normalizeApkUrl(rawUrl);
  try {
    if (normalized) {
      localStorage.setItem(APK_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(APK_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getEnvApkUrl(): string {
  const envUrl = (import.meta.env.VITE_APK_DOWNLOAD_URL as string | undefined) || '';
  return envUrl.trim();
}

export function shouldShowApkDownload(): boolean {
  return !isNativeApk();
}

export function formatBytes(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function fetchApkDownloadInfo(): Promise<ApkDownloadInfo> {
  const customUrl = getCustomApkUrl();
  if (customUrl) {
    return {
      available: true,
      downloadUrl: customUrl,
      fileName: 'Taktikin-Android.apk',
      source: 'custom',
    };
  }

  const envUrl = getEnvApkUrl();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return {
      available: true,
      downloadUrl: envUrl,
      fileName: 'Taktikin-Android.apk',
      source: 'env',
    };
  }

  try {
    const res = await fetch(apiUrl('/api/apk/info'), { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        available?: boolean;
        downloadUrl?: string | null;
        fileName?: string;
        sizeBytes?: number;
        source?: string;
      };
      if (data.available && data.downloadUrl) {
        const resolvedUrl = data.downloadUrl.startsWith('/')
          ? apiUrl(data.downloadUrl)
          : data.downloadUrl;
        return {
          available: true,
          downloadUrl: resolvedUrl,
          fileName: data.fileName || 'Taktikin-Android.apk',
          sizeBytes: data.sizeBytes,
          source: data.source === 'local' ? 'local' : 'server_env',
        };
      }
    }
  } catch {
    // ignore transient fetch errors
  }

  return {
    available: true,
    downloadUrl: DEFAULT_APK_DOWNLOAD_URL,
    fileName: 'Taktikin-Android.apk',
    source: 'env',
  };
}
