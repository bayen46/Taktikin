import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { clearKiroVTCacheAndReload } from '../components/ErrorBoundary';
import {
  APK_OTA_SESSION_KEY,
  apiUrl,
  getOtaTargetUrl,
  isAiStudioPreviewUrl,
  isApkLiveOtaActive,
  isBundledApk,
  isLiveOtaEnabled,
  setLiveOtaEnabled,
} from './api';

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'updating'
  | 'update_ready'
  | 'error';

export interface AutoUpdateState {
  phase: UpdatePhase;
  message: string;
  currentBuildId: string;
  latestServerVersion: string | null;
  isApkLiveOta: boolean;
  isBundledApk: boolean;
  otaEnabled: boolean;
}

const OTA_SKIP_SESSION_KEY = 'taktikin_ota_skipped_session';
const RELOADED_VERSION_SESSION_KEY = 'taktikin_reloaded_for_version';
const BUSY_RECORDING_KEY = 'taktikin_recording_active';
const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__ ? __APP_BUILD_ID__ : 'dev';

let initialized = false;
let swRegistration: ServiceWorkerRegistration | undefined;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | undefined;
let lastAutoCheckAt = 0;
let reloadingNow = false;
let pendingDeferredReload = false;

let currentState: AutoUpdateState = {
  phase: 'idle',
  message: '',
  currentBuildId: CURRENT_BUILD_ID,
  latestServerVersion: null,
  isApkLiveOta: false,
  isBundledApk: false,
  otaEnabled: true,
};

const listeners = new Set<(state: AutoUpdateState) => void>();

function refreshRuntimeFlags(patch: Partial<AutoUpdateState> = {}) {
  currentState = {
    ...currentState,
    ...patch,
    isApkLiveOta: isApkLiveOtaActive(),
    isBundledApk: isBundledApk(),
    otaEnabled: isLiveOtaEnabled(),
  };
  for (const fn of listeners) {
    fn(currentState);
  }
}

export function getAutoUpdateState(): AutoUpdateState {
  return currentState;
}

export function useAutoUpdateState(): AutoUpdateState {
  const [state, setState] = useState<AutoUpdateState>(() => ({
    ...currentState,
    isApkLiveOta: isApkLiveOtaActive(),
    isBundledApk: isBundledApk(),
    otaEnabled: isLiveOtaEnabled(),
  }));

  useEffect(() => {
    listeners.add(setState);
    setState({
      ...currentState,
      isApkLiveOta: isApkLiveOtaActive(),
      isBundledApk: isBundledApk(),
      otaEnabled: isLiveOtaEnabled(),
    });
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return state;
}

export function setAppRecordingBusy(busy: boolean): void {
  try {
    if (busy) {
      sessionStorage.setItem(BUSY_RECORDING_KEY, '1');
    } else {
      sessionStorage.removeItem(BUSY_RECORDING_KEY);
      if (pendingDeferredReload && !reloadingNow) {
        pendingDeferredReload = false;
        void applyPendingUpdateNow();
      }
    }
  } catch {
    // ignore
  }
}

function isAppRecordingBusy(): boolean {
  try {
    return sessionStorage.getItem(BUSY_RECORDING_KEY) === '1';
  } catch {
    return false;
  }
}

function handleStartupUrlFlags(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let dirty = false;

    if (url.searchParams.get('apk_ota') === '1') {
      sessionStorage.setItem(APK_OTA_SESSION_KEY, '1');
      url.searchParams.delete('apk_ota');
      dirty = true;
    }

    if (url.searchParams.get('ota') === '0') {
      setLiveOtaEnabled(false);
      url.searchParams.delete('ota');
      dirty = true;
    }

    if (url.searchParams.get('ota_fallback') === '1') {
      sessionStorage.setItem(OTA_SKIP_SESSION_KEY, '1');
      url.searchParams.delete('ota_fallback');
      dirty = true;
    }

    if (dirty) {
      const next = `${url.pathname}${url.search}${url.hash}` || '/';
      window.history.replaceState({}, '', next);
    }
  } catch {
    // ignore URL manipulation errors
  }
}

async function fetchServerHealth(
  baseOrigin: string,
  timeoutMs = 3500
): Promise<{ ok: boolean; appVersion?: string; publicUrl?: string } | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const healthEndpoint = baseOrigin
      ? `${baseOrigin.replace(/\/+$/, '')}/api/health`
      : apiUrl('/api/health');
    const res = await fetch(healthEndpoint, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      appVersion?: unknown;
      publicUrl?: unknown;
    } | null;
    if (!data?.ok) return null;
    return {
      ok: true,
      appVersion: typeof data.appVersion === 'string' ? data.appVersion : undefined,
      publicUrl: typeof data.publicUrl === 'string' ? data.publicUrl : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function isServerBuildNewer(serverVersion: string | undefined, currentBuildId: string): boolean {
  if (!serverVersion || serverVersion === 'dev' || serverVersion === 'prod') return false;
  if (!serverVersion.startsWith('v-')) return false;
  if (!currentBuildId || currentBuildId === 'dev') return true;
  if (!currentBuildId.startsWith('v-')) return true;
  return serverVersion > currentBuildId;
}

export async function jumpToLiveOta(
  targetOrigin: string,
  options: { silent?: boolean } = {}
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cleanOrigin = targetOrigin.trim().replace(/\/+$/, '');
  if (!cleanOrigin || isAiStudioPreviewUrl(cleanOrigin)) return false;
  if (window.location.origin === cleanOrigin) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  if (!options.silent) {
    refreshRuntimeFlags({
      phase: 'checking',
      message: 'Menghubungkan ke server Live OTA...',
    });
  }

  const health = await fetchServerHealth(cleanOrigin, 3500);
  if (!health?.ok) {
    if (!options.silent) {
      refreshRuntimeFlags({
        phase: 'error',
        message:
          'Server Live OTA belum merespons. Aplikasi tetap berjalan lancar memakai versi offline.',
      });
    }
    return false;
  }

  if (!isServerBuildNewer(health.appVersion, CURRENT_BUILD_ID)) {
    if (!options.silent) {
      refreshRuntimeFlags({
        phase: 'up_to_date',
        latestServerVersion: health.appVersion || null,
        message: 'Aplikasi APK sudah menggunakan versi terbaru (sama atau lebih baru dari server).',
      });
    }
    return false;
  }

  try {
    sessionStorage.removeItem(OTA_SKIP_SESSION_KEY);
  } catch {
    // ignore
  }

  refreshRuntimeFlags({
    phase: 'updating',
    message: 'Memuat versi terbaru tanpa install ulang...',
    latestServerVersion: health.appVersion || null,
  });

  window.__taktikinFlushPresets?.();
  window.location.replace(`${cleanOrigin}/?apk_ota=1`);
  return true;
}

export async function applyPendingUpdateNow(): Promise<void> {
  if (reloadingNow) return;
  reloadingNow = true;
  window.__taktikinFlushPresets?.();
  refreshRuntimeFlags({
    phase: 'updating',
    message: 'Menerapkan pembaruan terbaru...',
  });

  if (updateSWFn) {
    try {
      await updateSWFn(true);
      return;
    } catch {
      // fall through to manual cache refresh
    }
  }
  await clearKiroVTCacheAndReload(false);
}

export function switchToOfflineApkBundle(): void {
  if (typeof window === 'undefined') return;
  window.__taktikinFlushPresets?.();
  setLiveOtaEnabled(false);
  window.location.replace('https://localhost/?ota=0');
}

export async function toggleLiveOtaMode(enabled: boolean): Promise<void> {
  setLiveOtaEnabled(enabled);
  refreshRuntimeFlags({ otaEnabled: enabled });

  if (!enabled) {
    if (isApkLiveOtaActive()) {
      switchToOfflineApkBundle();
    } else {
      refreshRuntimeFlags({
        phase: 'idle',
        message: 'Update otomatis Live OTA dinonaktifkan. APK memakai versi offline.',
      });
    }
    return;
  }

  try {
    sessionStorage.removeItem(OTA_SKIP_SESSION_KEY);
  } catch {
    // ignore
  }

  if (isBundledApk()) {
    const target = getOtaTargetUrl();
    if (target) {
      await jumpToLiveOta(target, { silent: false });
    } else {
      refreshRuntimeFlags({
        phase: 'idle',
        message: 'Live OTA aktif. Masukkan URL publik hasil Publish untuk mulai menyinkronkan.',
      });
    }
  }
}

export async function checkForUpdatesNow(
  options: { manual?: boolean } = {}
): Promise<void> {
  const manual = Boolean(options.manual);
  if (typeof window === 'undefined') return;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (manual) {
      refreshRuntimeFlags({
        phase: 'error',
        message: 'Perangkat sedang offline. Aktifkan Wi-Fi atau Data Seluler untuk cek update.',
      });
    }
    return;
  }

  if (manual) {
    refreshRuntimeFlags({
      phase: 'checking',
      message: 'Memeriksa pembaruan terbaru...',
    });
  }

  // Case 1: Bundled APK on https://localhost -> jump to Live OTA server if configured
  if (isBundledApk()) {
    if (!isLiveOtaEnabled()) {
      if (manual) {
        refreshRuntimeFlags({
          phase: 'idle',
          message: 'Aktifkan Update Otomatis (Live OTA) untuk memuat versi terbaru dari server.',
        });
      }
      return;
    }

    const target = getOtaTargetUrl();
    if (!target) {
      if (manual) {
        refreshRuntimeFlags({
          phase: 'error',
          message:
            'URL publik server belum diisi. Publish aplikasi dulu lalu isi URL-nya di atas agar update otomatis aktif.',
        });
      }
      return;
    }

    await jumpToLiveOta(target, { silent: !manual });
    return;
  }

  // Case 2: Web / PWA or APK Live OTA -> check Service Worker + server build version
  try {
    if (swRegistration) {
      await swRegistration.update();
      if (swRegistration.waiting) {
        if (!isAppRecordingBusy()) {
          await applyPendingUpdateNow();
        } else {
          pendingDeferredReload = true;
          refreshRuntimeFlags({
            phase: 'update_ready',
            message: 'Pembaruan baru siap diterapkan setelah selesai merekam.',
          });
        }
        return;
      }
    }
  } catch {
    // ignore SW update check errors and fall back to /api/health version check
  }

  const health = await fetchServerHealth('', 3500);
  if (!health?.ok) {
    if (manual) {
      refreshRuntimeFlags({
        phase: 'error',
        message: 'Tidak dapat menghubungi server untuk memeriksa versi terbaru.',
      });
    }
    return;
  }

  const serverVer = health.appVersion || null;
  const hasNewServerBuild =
    Boolean(serverVer) &&
    serverVer !== 'dev' &&
    CURRENT_BUILD_ID !== 'dev' &&
    serverVer !== CURRENT_BUILD_ID;

  if (hasNewServerBuild && serverVer) {
    let alreadyReloadedForThis = false;
    try {
      alreadyReloadedForThis =
        sessionStorage.getItem(RELOADED_VERSION_SESSION_KEY) === serverVer;
    } catch {
      // ignore
    }

    if (!alreadyReloadedForThis) {
      if (isAppRecordingBusy()) {
        pendingDeferredReload = true;
        refreshRuntimeFlags({
          phase: 'update_ready',
          latestServerVersion: serverVer,
          message: 'Versi terbaru tersedia di server.',
        });
        return;
      }
      try {
        sessionStorage.setItem(RELOADED_VERSION_SESSION_KEY, serverVer);
      } catch {
        // ignore
      }
      refreshRuntimeFlags({
        phase: 'updating',
        latestServerVersion: serverVer,
        message: 'Versi baru ditemukan. Memuat ulang otomatis...',
      });
      await clearKiroVTCacheAndReload(false);
      return;
    }

    refreshRuntimeFlags({
      phase: 'update_ready',
      latestServerVersion: serverVer,
      message: 'Versi terbaru tersedia di server.',
    });
    return;
  }

  if (manual) {
    refreshRuntimeFlags({
      phase: 'up_to_date',
      latestServerVersion: serverVer,
      message: 'Aplikasi sudah menggunakan versi terbaru.',
    });
  }
}

export function initAutoUpdate(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  handleStartupUrlFlags();
  refreshRuntimeFlags();

  // On bundled APK (https://localhost), skip PWA SW and run Live OTA check if enabled
  if (isBundledApk()) {
    const skipped = (() => {
      try {
        return sessionStorage.getItem(OTA_SKIP_SESSION_KEY) === '1';
      } catch {
        return false;
      }
    })();

    if (!skipped && isLiveOtaEnabled()) {
      const target = getOtaTargetUrl();
      if (target) {
        void jumpToLiveOta(target, { silent: true });
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastAutoCheckAt < 45_000) return;
      lastAutoCheckAt = now;
      if (isLiveOtaEnabled()) {
        const target = getOtaTargetUrl();
        if (target) {
          void jumpToLiveOta(target, { silent: true });
        }
      }
    });

    window.addEventListener('online', () => {
      if (isLiveOtaEnabled()) {
        const target = getOtaTargetUrl();
        if (target) {
          void jumpToLiveOta(target, { silent: true });
        }
      }
    });
    return;
  }

  // In development mode or AI Studio preview environments, do not register a Service Worker.
  // Actively unregister any stale or leftover service worker (e.g. dev-sw.js) to keep dev logs clean.
  const isDevOrPreview =
    Boolean(import.meta.env.DEV) ||
    isAiStudioPreviewUrl(window.location.origin) ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isDevOrPreview) {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.unregister();
          }
        })
        .catch(() => {});
    }

    // Still schedule background version check via /api/health for live server updates
    window.setTimeout(() => {
      void checkForUpdatesNow({ manual: false });
    }, 2500);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastAutoCheckAt < 45_000) return;
      lastAutoCheckAt = now;
      void checkForUpdatesNow({ manual: false });
    });

    window.addEventListener('online', () => {
      void checkForUpdatesNow({ manual: false });
    });
    return;
  }

  // On Production Web / PWA / APK Live OTA origin: register PWA auto-update SW
  const hadController =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller);

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadingNow) return;
      if (isAppRecordingBusy()) {
        pendingDeferredReload = true;
        refreshRuntimeFlags({
          phase: 'update_ready',
          message: 'Pembaruan siap diterapkan setelah selesai merekam.',
        });
        return;
      }
      reloadingNow = true;
      window.location.reload();
    });
  }

  try {
    updateSWFn = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (!registration) return;
        window.setInterval(() => {
          try {
            void registration.update().catch(() => {});
          } catch {
            // ignore update check failures
          }
        }, 5 * 60 * 1000);
      },
      onNeedRefresh() {
        if (isAppRecordingBusy()) {
          pendingDeferredReload = true;
          refreshRuntimeFlags({
            phase: 'update_ready',
            message: 'Versi baru siap diterapkan setelah rekaman selesai.',
          });
          return;
        }
        void applyPendingUpdateNow();
      },
      onOfflineReady() {
        refreshRuntimeFlags();
      },
      onRegisterError(error) {
        console.warn('PWA service worker registration notice:', error);
      },
    });
  } catch {
    // ignore SW registration failure on unsupported contexts
  }

  // Background version check on startup + foreground return + online restore
  window.setTimeout(() => {
    void checkForUpdatesNow({ manual: false });
  }, 2500);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now - lastAutoCheckAt < 45_000) return;
    lastAutoCheckAt = now;
    void checkForUpdatesNow({ manual: false });
  });

  window.addEventListener('online', () => {
    void checkForUpdatesNow({ manual: false });
  });
}
