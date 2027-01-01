import { useCallback, useEffect, useRef, useState } from 'react';

interface UseSystemPipOptions {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  autoPipEnabled: boolean;
}

export interface SystemPipController {
  isNativePip: boolean;
  isBrowserPip: boolean;
  isSystemPipActive: boolean;
  isNativePipSupported: boolean;
  canUseSystemPip: boolean;
  pipVideoRef: React.RefObject<HTMLVideoElement | null>;
  pipError: string | null;
  clearPipError: () => void;
  enterSystemPip: () => Promise<void>;
  exitSystemPip: () => Promise<void>;
  toggleSystemPip: () => Promise<void>;
}

/**
 * Unified Picture-in-Picture controller that floats the avatar ON TOP of other apps:
 * 1. Android 8+ APK: Uses native Activity Picture-in-Picture via TaktikinNativeBridge
 *    (plus auto-enter when switching away to another app).
 * 2. Browsers (Chrome Android, Desktop Chrome/Edge/Safari): Uses canvas.captureStream()
 *    with HTMLVideoElement.requestPictureInPicture().
 */
export function useSystemPip({
  canvasRef,
  autoPipEnabled,
}: UseSystemPipOptions): SystemPipController {
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isNativePip, setIsNativePip] = useState(false);
  const [isBrowserPip, setIsBrowserPip] = useState(false);
  const [pipError, setPipError] = useState<string | null>(null);

  const isNativePipSupported = (() => {
    if (typeof window === 'undefined') return false;
    try {
      const bridge = window.TaktikinNativeBridge;
      if (!bridge || typeof bridge.enterSystemPip !== 'function') return false;
      if (typeof bridge.isSystemPipSupported === 'function') {
        return Boolean(bridge.isSystemPipSupported());
      }
      return true;
    } catch {
      return false;
    }
  })();

  const isBrowserPipSupported =
    typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    Boolean(document.pictureInPictureEnabled);

  const canUseSystemPip = isNativePipSupported || isBrowserPipSupported;
  const isSystemPipActive = isNativePip || isBrowserPip;

  // Listen for native Android PiP enter/exit events
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handler = (inPip: boolean) => {
      setIsNativePip(Boolean(inPip));
      if (inPip) setPipError(null);
    };
    window.__taktikinOnNativePipChange = handler;
    return () => {
      if (window.__taktikinOnNativePipChange === handler) {
        delete window.__taktikinOnNativePipChange;
      }
    };
  }, []);

  // Sync Auto PiP preference to native Android Activity (for onUserLeaveHint & Android 12+ auto-enter)
  useEffect(() => {
    try {
      window.TaktikinNativeBridge?.setSystemPipAuto?.(Boolean(autoPipEnabled));
    } catch {
      // ignore if native bridge is unavailable
    }
  }, [autoPipEnabled]);

  // Listen for browser video PiP enter/exit events & clean up captured stream tracks
  useEffect(() => {
    const vid = pipVideoRef.current;
    if (!vid) return undefined;

    const handleEnter = () => {
      setIsBrowserPip(true);
      setPipError(null);
    };
    const handleLeave = () => {
      setIsBrowserPip(false);
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
    };

    vid.addEventListener('enterpictureinpicture', handleEnter);
    vid.addEventListener('leavepictureinpicture', handleLeave);
    return () => {
      vid.removeEventListener('enterpictureinpicture', handleEnter);
      vid.removeEventListener('leavepictureinpicture', handleLeave);
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
    };
  }, []);

  const clearPipError = useCallback(() => setPipError(null), []);

  const exitSystemPip = useCallback(async () => {
    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // ignore exit errors
      }
    }
    setIsBrowserPip(false);
  }, []);

  const enterSystemPip = useCallback(async () => {
    setPipError(null);
    const canvas = canvasRef.current;

    // 1. Prefer true native Android 8+ PiP over all apps inside APK
    if (isNativePipSupported) {
      try {
        const rect = canvas?.getBoundingClientRect();
        const w = rect && rect.width > 0 ? Math.round(rect.width) : 3;
        const h = rect && rect.height > 0 ? Math.round(rect.height) : 4;
        const started = window.TaktikinNativeBridge?.enterSystemPip?.(w, h);
        if (started !== false) {
          return;
        }
      } catch {
        // fall through to browser PiP if available
      }
    }

    // 2. Browser Video PiP (floats over other apps/windows on Chrome Android, Chrome/Edge Desktop, Safari)
    const vid = pipVideoRef.current;
    if (!canvas || !vid || !isBrowserPipSupported || typeof canvas.captureStream !== 'function') {
      setPipError(
        'Browser ini belum mendukung PiP di atas aplikasi lain. Gunakan Chrome atau APK Android 8+.'
      );
      return;
    }

    try {
      // Clean up any stale stream before starting a fresh one
      const prevStream = vid.srcObject as MediaStream | null;
      prevStream?.getTracks().forEach((track) => track.stop());

      const stream = canvas.captureStream(30);
      vid.srcObject = stream;
      vid.muted = true;
      await vid.play();
      await vid.requestPictureInPicture();
      setIsBrowserPip(true);
    } catch {
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
      setIsBrowserPip(false);
      setPipError(
        'PiP diblokir perangkat/browser. Pastikan izin Picture-in-Picture aktif di pengaturan.'
      );
    }
  }, [canvasRef, isNativePipSupported, isBrowserPipSupported]);

  const toggleSystemPip = useCallback(async () => {
    if (isBrowserPip || (typeof document !== 'undefined' && document.pictureInPictureElement)) {
      await exitSystemPip();
      return;
    }
    await enterSystemPip();
  }, [isBrowserPip, enterSystemPip, exitSystemPip]);

  return {
    isNativePip,
    isBrowserPip,
    isSystemPipActive,
    isNativePipSupported,
    canUseSystemPip,
    pipVideoRef,
    pipError,
    clearPipError,
    enterSystemPip,
    exitSystemPip,
    toggleSystemPip,
  };
}
