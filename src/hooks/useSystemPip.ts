import { useCallback, useEffect, useRef, useState } from 'react';
import { PipShape } from '../types/vtuber';

interface UseSystemPipOptions {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  autoPipEnabled: boolean;
  pipShape?: PipShape;
  pipSize?: number;
}

export interface SystemPipController {
  isNativePip: boolean;
  isNativeOverlay: boolean;
  isBrowserPip: boolean;
  isSystemPipActive: boolean;
  isNativePipSupported: boolean;
  isFloatingOverlaySupported: boolean;
  hasOverlayPermission: boolean;
  canUseSystemPip: boolean;
  pipVideoRef: React.RefObject<HTMLVideoElement | null>;
  pipError: string | null;
  clearPipError: () => void;
  requestOverlayPermission: () => void;
  enterSystemPip: () => Promise<void>;
  exitSystemPip: () => Promise<void>;
  toggleSystemPip: () => Promise<void>;
}

const OFFSCREEN_PIP_SIZE = 512;
const OVERLAY_FRAME_SIZE = 200;
const PIP_MIN_SIZE = 56;
const PIP_MAX_SIZE = 240;
const PIP_BASE_SIZE = 120;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Unified Picture-in-Picture controller that floats the avatar ON TOP of other apps:
 * 1. Android 8+ APK (Free-Draggable Overlay): Uses WindowManager TYPE_APPLICATION_OVERLAY
 *    via FloatingPipOverlayService so the user can drag & place the avatar ANYWHERE on screen
 *    in Normal, Kotak, or Lingkaran shape down to 56dp.
 * 2. Android 8+ APK (Fallback before overlay permission): Uses native Activity Picture-in-Picture.
 * 3. Browsers (Chrome Android, Desktop Chrome/Edge/Safari): Uses canvas.captureStream()
 *    with HTMLVideoElement.requestPictureInPicture().
 */
export function useSystemPip({
  canvasRef,
  autoPipEnabled,
  pipShape = 'normal',
  pipSize = PIP_BASE_SIZE,
}: UseSystemPipOptions): SystemPipController {
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mirrorRafRef = useRef<number>(0);
  const overlayTimerRef = useRef<number>(0);
  const pipShapeRef = useRef<PipShape>(pipShape);
  const pipSizeRef = useRef<number>(pipSize);

  const [isNativePip, setIsNativePip] = useState(false);
  const [isNativeOverlay, setIsNativeOverlay] = useState(false);
  const [isBrowserPip, setIsBrowserPip] = useState(false);
  const [pipError, setPipError] = useState<string | null>(null);
  const [hasOverlayPermission, setHasOverlayPermission] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(window.TaktikinNativeBridge?.hasOverlayPermission?.());
    } catch {
      return false;
    }
  });

  useEffect(() => {
    pipShapeRef.current = pipShape;
  }, [pipShape]);

  useEffect(() => {
    pipSizeRef.current = Math.max(
      PIP_MIN_SIZE,
      Math.min(PIP_MAX_SIZE, Math.round(pipSize || PIP_BASE_SIZE))
    );
  }, [pipSize]);

  const stopMirrorLoop = useCallback(() => {
    if (mirrorRafRef.current) {
      cancelAnimationFrame(mirrorRafRef.current);
      mirrorRafRef.current = 0;
    }
  }, []);

  const stopOverlayPump = useCallback(() => {
    if (overlayTimerRef.current) {
      window.clearInterval(overlayTimerRef.current);
      overlayTimerRef.current = 0;
    }
  }, []);

  const startMirrorLoop = useCallback(() => {
    stopMirrorLoop();
    const dst = mirrorCanvasRef.current;
    if (!dst) return;
    const ctx = dst.getContext('2d', { alpha: false });
    if (!ctx) return;

    let lastDraw = 0;
    const renderMirror = (now: number) => {
      mirrorRafRef.current = requestAnimationFrame(renderMirror);
      if (now - lastDraw < 32) return; // ~30fps
      lastDraw = now;

      const src = canvasRef.current;
      if (!src || src.width === 0 || src.height === 0) return;

      const shape = pipShapeRef.current;
      const sizeVal = pipSizeRef.current;
      const scale = sizeVal < PIP_BASE_SIZE ? Math.max(0.42, sizeVal / PIP_BASE_SIZE) : 1;

      const dw = dst.width;
      const dh = dst.height;
      ctx.fillStyle = '#0F1115';
      ctx.fillRect(0, 0, dw, dh);

      const drawDim = Math.round(Math.min(dw, dh) * scale);
      const cx = dw * 0.5;
      const cy = dh * 0.5;
      const x = cx - drawDim * 0.5;
      const y = cy - drawDim * 0.5;

      if (shape === 'circle' || shape === 'square') {
        const sSide = Math.min(src.width, src.height);
        const sx = (src.width - sSide) * 0.5;
        // Bias slightly upward so head & shoulders stay centered in square/circle crop
        const sy = Math.max(0, (src.height - sSide) * 0.28);

        ctx.save();
        if (shape === 'circle') {
          ctx.beginPath();
          ctx.arc(cx, cy, drawDim * 0.5 - 2, 0, Math.PI * 2);
          ctx.closePath();
        } else {
          drawRoundedRectPath(ctx, x + 2, y + 2, drawDim - 4, drawDim - 4, Math.round(drawDim * 0.1));
        }
        ctx.clip();
        ctx.drawImage(src, sx, sy, sSide, sSide, x, y, drawDim, drawDim);
        ctx.restore();

        // Crisp subtle border around circle/square shape
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 3;
        if (shape === 'circle') {
          ctx.beginPath();
          ctx.arc(cx, cy, drawDim * 0.5 - 2, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          drawRoundedRectPath(ctx, x + 2, y + 2, drawDim - 4, drawDim - 4, Math.round(drawDim * 0.1));
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Normal contain framing with optional shrunk scale inside PiP video frame
        const srcAspect = src.width / src.height;
        const maxW = dw * scale;
        const maxH = dh * scale;
        let renderW = maxW;
        let renderH = maxW / srcAspect;
        if (renderH > maxH) {
          renderH = maxH;
          renderW = maxH * srcAspect;
        }
        ctx.drawImage(
          src,
          0,
          0,
          src.width,
          src.height,
          (dw - renderW) * 0.5,
          (dh - renderH) * 0.5,
          renderW,
          renderH
        );
      }
    };

    mirrorRafRef.current = requestAnimationFrame(renderMirror);
  }, [canvasRef, stopMirrorLoop]);

  const isFloatingOverlaySupported = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return typeof window.TaktikinNativeBridge?.startFloatingOverlayPip === 'function';
    } catch {
      return false;
    }
  })();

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

  const canUseSystemPip =
    isFloatingOverlaySupported || isNativePipSupported || isBrowserPipSupported;
  const isSystemPipActive = isNativePip || isNativeOverlay || isBrowserPip;

  // Pump live JPEG frames from stage canvas to Android FloatingPipOverlayService (~24fps)
  useEffect(() => {
    if (!isNativeOverlay || !isFloatingOverlaySupported) {
      stopOverlayPump();
      return;
    }

    const pushFrame = () => {
      const bridge = window.TaktikinNativeBridge;
      const src = canvasRef.current;
      if (!bridge?.pushOverlayFrame || !src || src.width === 0 || src.height === 0) {
        return;
      }

      if (!overlayCanvasRef.current) {
        overlayCanvasRef.current = document.createElement('canvas');
      }
      const dst = overlayCanvasRef.current;
      const shape = pipShapeRef.current;
      const targetW =
        shape === 'circle' || shape === 'square'
          ? OVERLAY_FRAME_SIZE
          : Math.round(OVERLAY_FRAME_SIZE * 0.75);
      const targetH = OVERLAY_FRAME_SIZE;
      if (dst.width !== targetW || dst.height !== targetH) {
        dst.width = targetW;
        dst.height = targetH;
      }

      const ctx = dst.getContext('2d', { alpha: false });
      if (!ctx) return;

      ctx.fillStyle = '#0F1115';
      ctx.fillRect(0, 0, targetW, targetH);

      if (shape === 'circle' || shape === 'square') {
        const sSide = Math.min(src.width, src.height);
        const sx = (src.width - sSide) * 0.5;
        const sy = Math.max(0, (src.height - sSide) * 0.28);
        ctx.drawImage(src, sx, sy, sSide, sSide, 0, 0, targetW, targetH);
      } else {
        const srcAspect = src.width / src.height;
        const dstAspect = targetW / targetH;
        let drawW = targetW;
        let drawH = targetH;
        let dx = 0;
        let dy = 0;
        if (srcAspect > dstAspect) {
          drawH = targetW / srcAspect;
          dy = (targetH - drawH) * 0.5;
        } else {
          drawW = targetH * srcAspect;
          dx = (targetW - drawW) * 0.5;
        }
        ctx.drawImage(src, 0, 0, src.width, src.height, dx, dy, drawW, drawH);
      }

      try {
        const dataUrl = dst.toDataURL('image/jpeg', 0.8);
        bridge.pushOverlayFrame(dataUrl);
      } catch {
        // ignore transient canvas export errors
      }
    };

    pushFrame();
    overlayTimerRef.current = window.setInterval(pushFrame, 42);

    return () => {
      stopOverlayPump();
    };
  }, [isNativeOverlay, isFloatingOverlaySupported, canvasRef, stopOverlayPump]);

  // Listen for native Android PiP, Floating Overlay, and Overlay Permission events
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const pipHandler = (inPip: boolean) => {
      setIsNativePip(Boolean(inPip));
      if (inPip) setPipError(null);
    };
    const overlayHandler = (active: boolean) => {
      setIsNativeOverlay(Boolean(active));
      if (active) setPipError(null);
    };
    const permHandler = (granted: boolean) => {
      setHasOverlayPermission(Boolean(granted));
      if (granted) setPipError(null);
    };

    window.__taktikinOnNativePipChange = pipHandler;
    window.__taktikinOnNativeOverlayChange = overlayHandler;
    window.__taktikinOnOverlayPermissionResult = permHandler;

    const syncPermission = () => {
      try {
        const bridge = window.TaktikinNativeBridge;
        if (bridge?.hasOverlayPermission) {
          setHasOverlayPermission(Boolean(bridge.hasOverlayPermission()));
        }
        if (bridge?.isFloatingOverlayActive) {
          setIsNativeOverlay(Boolean(bridge.isFloatingOverlayActive()));
        }
      } catch {
        // ignore
      }
    };
    syncPermission();
    window.addEventListener('focus', syncPermission);

    return () => {
      window.removeEventListener('focus', syncPermission);
      if (window.__taktikinOnNativePipChange === pipHandler) {
        delete window.__taktikinOnNativePipChange;
      }
      if (window.__taktikinOnNativeOverlayChange === overlayHandler) {
        delete window.__taktikinOnNativeOverlayChange;
      }
      if (window.__taktikinOnOverlayPermissionResult === permHandler) {
        delete window.__taktikinOnOverlayPermissionResult;
      }
    };
  }, []);

  // Sync Auto PiP preference to native Android Activity
  useEffect(() => {
    try {
      window.TaktikinNativeBridge?.setSystemPipAuto?.(Boolean(autoPipEnabled));
    } catch {
      // ignore if native bridge is unavailable
    }
  }, [autoPipEnabled]);

  // Sync PiP shape & size to native Android Activity (both Overlay & fallback System PiP)
  useEffect(() => {
    const clamped = Math.max(
      PIP_MIN_SIZE,
      Math.min(PIP_MAX_SIZE, Math.round(pipSize || PIP_BASE_SIZE))
    );
    try {
      const bridge = window.TaktikinNativeBridge;
      bridge?.setPipConfig?.(pipShape, clamped);
      if (bridge && typeof bridge.setPipAspectRatio === 'function') {
        if (pipShape === 'square' || pipShape === 'circle') {
          bridge.setPipAspectRatio(1, 1);
        } else {
          const rect = canvasRef.current?.getBoundingClientRect();
          const w = rect && rect.width > 0 ? Math.round(rect.width) : 3;
          const h = rect && rect.height > 0 ? Math.round(rect.height) : 4;
          bridge.setPipAspectRatio(w, h);
        }
      }
    } catch {
      // ignore if native bridge is unavailable
    }
  }, [pipShape, pipSize, canvasRef]);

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
      stopMirrorLoop();
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
    };

    vid.addEventListener('enterpictureinpicture', handleEnter);
    vid.addEventListener('leavepictureinpicture', handleLeave);
    return () => {
      vid.removeEventListener('enterpictureinpicture', handleEnter);
      vid.removeEventListener('leavepictureinpicture', handleLeave);
      stopMirrorLoop();
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
    };
  }, [stopMirrorLoop]);

  const clearPipError = useCallback(() => setPipError(null), []);

  const requestOverlayPermission = useCallback(() => {
    try {
      window.TaktikinNativeBridge?.requestOverlayPermission?.();
    } catch {
      // ignore
    }
  }, []);

  const exitSystemPip = useCallback(async () => {
    stopMirrorLoop();
    stopOverlayPump();
    if (isNativeOverlay) {
      try {
        window.TaktikinNativeBridge?.stopFloatingOverlayPip?.();
      } catch {
        // ignore
      }
      setIsNativeOverlay(false);
    }
    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // ignore exit errors
      }
    }
    setIsBrowserPip(false);
  }, [isNativeOverlay, stopMirrorLoop, stopOverlayPump]);

  const enterSystemPip = useCallback(async () => {
    setPipError(null);
    const canvas = canvasRef.current;
    const activeShape = pipShapeRef.current;
    const activeSize = pipSizeRef.current;

    // 1. Prefer freely draggable Android Floating Overlay over all other apps inside APK
    if (isFloatingOverlaySupported) {
      try {
        const result = window.TaktikinNativeBridge?.startFloatingOverlayPip?.(
          activeShape,
          activeSize,
          true
        );
        if (result === 'started') {
          setIsNativeOverlay(true);
          return;
        }
        if (result === 'permission_required') {
          setPipError(
            'Aktifkan izin "Tampilkan di atas aplikasi lain" untuk Taktikin agar PiP bisa diseret bebas ke mana saja.'
          );
          return;
        }
      } catch {
        // fall through to OS PiP fallback if needed
      }
    }

    // 2. Fallback to Android OS Picture-in-Picture if overlay bridge isn't available
    if (isNativePipSupported) {
      try {
        let w = 1;
        let h = 1;
        if (activeShape === 'normal') {
          const rect = canvas?.getBoundingClientRect();
          w = rect && rect.width > 0 ? Math.round(rect.width) : 3;
          h = rect && rect.height > 0 ? Math.round(rect.height) : 4;
        }
        const started = window.TaktikinNativeBridge?.enterSystemPip?.(w, h);
        if (started !== false) {
          return;
        }
      } catch {
        // fall through to browser PiP if available
      }
    }

    // 3. Browser Video PiP (floats over other apps/windows on Chrome Android, Chrome/Edge Desktop, Safari)
    const vid = pipVideoRef.current;
    if (!canvas || !vid || !isBrowserPipSupported || typeof canvas.captureStream !== 'function') {
      setPipError(
        'Browser ini belum mendukung PiP di atas aplikasi lain. Gunakan Chrome atau APK Android 8+.'
      );
      return;
    }

    try {
      stopMirrorLoop();
      const prevStream = vid.srcObject as MediaStream | null;
      prevStream?.getTracks().forEach((track) => track.stop());

      let stream: MediaStream;
      if (activeShape === 'square' || activeShape === 'circle' || activeSize < PIP_BASE_SIZE) {
        if (!mirrorCanvasRef.current) {
          mirrorCanvasRef.current = document.createElement('canvas');
        }
        const mirror = mirrorCanvasRef.current;
        if (activeShape === 'square' || activeShape === 'circle') {
          mirror.width = OFFSCREEN_PIP_SIZE;
          mirror.height = OFFSCREEN_PIP_SIZE;
        } else {
          const rect = canvas.getBoundingClientRect();
          const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 3 / 4;
          if (aspect >= 1) {
            mirror.width = OFFSCREEN_PIP_SIZE;
            mirror.height = Math.max(216, Math.round(OFFSCREEN_PIP_SIZE / aspect));
          } else {
            mirror.height = OFFSCREEN_PIP_SIZE;
            mirror.width = Math.max(216, Math.round(OFFSCREEN_PIP_SIZE * aspect));
          }
        }
        startMirrorLoop();
        stream = mirror.captureStream(30);
      } else {
        stream = canvas.captureStream(30);
      }

      vid.srcObject = stream;
      vid.muted = true;
      await vid.play();
      await vid.requestPictureInPicture();
      setIsBrowserPip(true);
    } catch {
      stopMirrorLoop();
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      vid.srcObject = null;
      setIsBrowserPip(false);
      setPipError(
        'PiP diblokir perangkat/browser. Pastikan izin Picture-in-Picture aktif di pengaturan.'
      );
    }
  }, [
    canvasRef,
    isFloatingOverlaySupported,
    isNativePipSupported,
    isBrowserPipSupported,
    startMirrorLoop,
    stopMirrorLoop,
  ]);

  const toggleSystemPip = useCallback(async () => {
    if (
      isNativeOverlay ||
      isBrowserPip ||
      (typeof document !== 'undefined' && document.pictureInPictureElement)
    ) {
      await exitSystemPip();
      return;
    }
    await enterSystemPip();
  }, [isNativeOverlay, isBrowserPip, enterSystemPip, exitSystemPip]);

  return {
    isNativePip,
    isNativeOverlay,
    isBrowserPip,
    isSystemPipActive,
    isNativePipSupported,
    isFloatingOverlaySupported,
    hasOverlayPermission,
    canUseSystemPip,
    pipVideoRef,
    pipError,
    clearPipError,
    requestOverlayPermission,
    enterSystemPip,
    exitSystemPip,
    toggleSystemPip,
  };
}
