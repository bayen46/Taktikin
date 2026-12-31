import { Capacitor } from '@capacitor/core';

const DEFAULT_NATIVE_API_BASE =
  'https://ais-pre-mrj5chzrl2svtus7sqiezb-1055436330196.asia-southeast1.run.app';
const STORAGE_KEY = 'taktikin_api_base_v1';

export function isNativeApk(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isAiStudioPreviewUrl(url: string): boolean {
  return /^https:\/\/ais-(?:dev|pre)-[^/]+\.run\.app(?:\/|$)/i.test(url.trim());
}

export function getCustomApiBaseUrl(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(trimmed)) {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export function setCustomApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  try {
    if (!trimmed) {
      localStorage.removeItem(STORAGE_KEY);
      return '';
    }
    if (!/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(trimmed)) {
      throw new Error('Format URL harus diawali http:// atau https://');
    }
    localStorage.setItem(STORAGE_KEY, trimmed);
    return trimmed;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Format URL')) {
      throw err;
    }
    return trimmed;
  }
}

export function getApiBaseUrl(): string {
  const custom = getCustomApiBaseUrl();
  if (custom) return custom;
  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  if (isNativeApk()) {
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
    return 'Server preview AI Studio memblokir akses langsung dari APK. Publish aplikasi terlebih dahulu lalu masukkan URL publiknya di menu Server Backend (APK).';
  }
  return 'Tidak dapat menghubungi server. Periksa koneksi Wi-Fi / Data Seluler atau pastikan URL Server Backend aktif.';
}
