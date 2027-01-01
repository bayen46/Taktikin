import { Capacitor } from '@capacitor/core';

const DEFAULT_NATIVE_API_BASE = 'https://taktikin.ai.studio';
const STORAGE_KEY = 'taktikin_api_base_v1';
export const APK_OTA_SESSION_KEY = 'taktikin_apk_ota_v1';
export const OTA_ENABLED_KEY = 'taktikin_ota_enabled_v1';

export function isBundledApk(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isApkLiveOtaActive(): boolean {
  if (typeof window === 'undefined' || isBundledApk()) return false;
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('apk_ota') === '1') return true;
    return sessionStorage.getItem(APK_OTA_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function isNativeApk(): boolean {
  return isBundledApk() || isApkLiveOtaActive();
}

export function isLiveOtaEnabled(): boolean {
  try {
    return localStorage.getItem(OTA_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setLiveOtaEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(OTA_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function isAiStudioPreviewUrl(url: string): boolean {
  return /^https:\/\/ais-(?:dev|pre)-[^/]+\.run\.app(?:\/|$)/i.test(url.trim());
}

export function isLocalhostOrigin(url: string): boolean {
  return /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url.trim());
}

export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    const isLocalHost = /^(?:localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(
      candidate
    );
    candidate = `${isLocalHost ? 'http' : 'https'}://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Format URL server tidak valid. Contoh: https://nama-app.run.app');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Format URL harus diawali http:// atau https://');
  }

  return parsed.origin;
}

export function getCustomApiBaseUrl(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    if (!raw) return '';
    const normalized = normalizeServerUrl(raw);
    if (isAiStudioPreviewUrl(normalized) || isLocalhostOrigin(normalized)) {
      localStorage.removeItem(STORAGE_KEY);
      return '';
    }
    return normalized;
  } catch {
    return '';
  }
}

export function setCustomApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    return '';
  }

  const normalized = normalizeServerUrl(trimmed);
  try {
    localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // ignore quota errors
  }
  return normalized;
}

export function getSuggestedPublicBackendUrl(): string {
  const custom = getCustomApiBaseUrl();
  if (custom && !isAiStudioPreviewUrl(custom) && !isLocalhostOrigin(custom)) {
    return custom;
  }

  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (envUrl) {
    try {
      const normalized = normalizeServerUrl(envUrl);
      if (!isAiStudioPreviewUrl(normalized) && !isLocalhostOrigin(normalized)) {
        return normalized;
      }
    } catch {
      // ignore invalid env URL
    }
  }

  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    if (
      /^https?:\/\//i.test(origin) &&
      !isAiStudioPreviewUrl(origin) &&
      !isLocalhostOrigin(origin)
    ) {
      return origin;
    }
  }

  if (
    DEFAULT_NATIVE_API_BASE &&
    !isAiStudioPreviewUrl(DEFAULT_NATIVE_API_BASE) &&
    !isLocalhostOrigin(DEFAULT_NATIVE_API_BASE)
  ) {
    return DEFAULT_NATIVE_API_BASE;
  }

  return '';
}

export function getOtaTargetUrl(): string {
  const suggested = getSuggestedPublicBackendUrl();
  if (!suggested || isAiStudioPreviewUrl(suggested) || isLocalhostOrigin(suggested)) {
    return '';
  }
  return suggested;
}

export function getApiBaseUrl(): string {
  const custom = getCustomApiBaseUrl();
  if (custom) return custom;
  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (envUrl) {
    try {
      const normalized = normalizeServerUrl(envUrl);
      if (!isAiStudioPreviewUrl(normalized) && !isLocalhostOrigin(normalized)) {
        return normalized;
      }
    } catch {
      // ignore invalid env URL
    }
  }
  if (isBundledApk()) {
    return DEFAULT_NATIVE_API_BASE;
  }
  return '';
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

export function formatServerConnectionError(): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Perangkat sedang offline. Aktifkan Wi-Fi atau Data Seluler lalu coba lagi.';
  }
  const base = getApiBaseUrl();
  if (isNativeApk() && isAiStudioPreviewUrl(base)) {
    return 'Server preview AI Studio memblokir akses langsung dari APK. Publish aplikasi terlebih dahulu lalu tempel URL publiknya di pengaturan untuk mengaktifkan Live.';
  }
  if (isNativeApk()) {
    return 'Tidak dapat menghubungi server. Periksa koneksi Wi-Fi / Data Seluler atau URL server aplikasi.';
  }
  return 'Tidak dapat menghubungi server. Periksa koneksi internet Anda atau coba beberapa saat lagi.';
}
