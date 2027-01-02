import { useEffect, useRef } from 'react';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

declare global {
  interface Window {
    TaktikinNativeBridge?: {
      setKeepAwake?: (enabled: boolean) => void;
      setSecureScreen?: (enabled: boolean) => void;
      setSystemBarColor?: (hexColor: string) => void;
      isSystemPipSupported?: () => boolean;
      setSystemPipAuto?: (enabled: boolean) => void;
      setPipAspectRatio?: (width: number, height: number) => void;
      enterSystemPip?: (width: number, height: number) => boolean;
      hasOverlayPermission?: () => boolean;
      requestOverlayPermission?: () => void;
      isFloatingOverlayActive?: () => boolean;
      setPipConfig?: (shape: string, sizeDp: number) => void;
      startFloatingOverlayPip?: (
        shape: string,
        sizeDp: number,
        minimizeApp: boolean
      ) => 'started' | 'permission_required' | string;
      stopFloatingOverlayPip?: () => void;
      pushOverlayFrame?: (base64Payload: string) => void;
    };
    __taktikinOnNativePipChange?: (isInPip: boolean) => void;
    __taktikinOnNativeOverlayChange?: (active: boolean) => void;
    __taktikinOnOverlayPermissionResult?: (granted: boolean) => void;
  }
}

/**
 * Keeps the device screen and live connection awake whenever connected
 * to a live platform (TikTok Live, External Camera, or active recording).
 * Uses native Android Window FLAG_KEEP_SCREEN_ON + PARTIAL_WAKE_LOCK via
 * TaktikinNativeBridge when running in the Android APK, plus Web Screen Wake Lock API in browsers.
 */
export function useWakeLock(enabled: boolean): void {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;

    // 1. Native Android APK bridge (FLAG_KEEP_SCREEN_ON + PARTIAL_WAKE_LOCK)
    try {
      window.TaktikinNativeBridge?.setKeepAwake?.(enabled);
    } catch {
      // ignore if native bridge is unavailable
    }

    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return undefined;
    }

    const releaseBrowserWakeLock = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current) {
        try {
          await current.release();
        } catch {
          // ignore already-released sentinel
        }
      }
    };

    if (!enabled) {
      void releaseBrowserWakeLock();
      return undefined;
    }

    let cancelled = false;

    const acquireBrowserWakeLock = async () => {
      if (cancelled || !enabledRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;

      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (type: 'screen') => Promise<WakeLockSentinelLike>;
        };
      };
      if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;

      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled || !enabledRef.current) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Browser may require user gesture or battery saver may block; retried on focus/gesture
      }
    };

    void acquireBrowserWakeLock();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && enabledRef.current) {
        try {
          window.TaktikinNativeBridge?.setKeepAwake?.(true);
        } catch {
          // ignore
        }
        void acquireBrowserWakeLock();
      }
    };

    const handleUserGestureRetry = () => {
      if (enabledRef.current && (!sentinelRef.current || sentinelRef.current.released)) {
        void acquireBrowserWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pointerdown', handleUserGestureRetry, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pointerdown', handleUserGestureRetry);
      void releaseBrowserWakeLock();
      try {
        window.TaktikinNativeBridge?.setKeepAwake?.(false);
      } catch {
        // ignore
      }
    };
  }, [enabled]);
}
