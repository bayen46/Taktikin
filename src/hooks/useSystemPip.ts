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

const OFFSCREEN_PIP_SIZE = 512;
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
 * 1. Android 8+ APK: Uses native Activity Picture-in-Picture via TaktikinNativeBridge
 *    (plus auto-enter when switching away to another app, honoring 1:1 aspect for square/circle).
 * 2. Browsers (Chrome Android, Desktop Chrome/Edge/Safari): Uses canvas.captureStream()
 *    with HTMLVideoElement.requestPictureInPicture() — using an offscreen 512x512 mirror
 *    canvas when square/circle framing or shrunk scale is selected.
 */
export function useSystemPip({
  canvasRef,
  autoPipEnabled,
  pipShape = 'normal',
  pipSize = PIP_BASE_SIZE,
}: UseSystemPipOptions): SystemPipController {
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mirrorRafRef = useRef<number>(0);
  const pipShapeRef = useRef<PipShape>(pipShape);
  const pipSizeRef = useRef<number>(pipSize);

  const [isNativePip, setIsNativePip] = useState(false);
  const [isBrowserPip, setIsBrowserPip] = useState(false);
  const [pipError, setPipError] = useState<string | null>(null);

  useEffect(() => {
    pipShapeRef.current = pipShape;
  }, [pipShape]);

  useEffect(() => {
    pipSizeRef.current = Math.max(PIP_MIN_SIZE, Math.min(PIP_MAX_SIZE, Math.round(pipSize || PIP_BASE_SIZE)));
  }, [pipSize]);

  const stopMirrorLoop = useCallback(() => {
    if (mirrorRafRef.current) {
      cancelAnimationFrame(mirrorRafRef.current);
      mirrorRafRef.current = 0;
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

  // Sync PiP aspect ratio to native Android Activity so auto-enter uses 1:1 for square/circle
  useEffect(() => {
    try {
      const bridge = window.TaktikinNativeBridge;
      if (!bridge || typeof bridge.setPipAspectRatio !== 'function') return;
      if (pipShape === 'square' || pipShape === 'circle') {
        bridge.setPipAspectRatio(1, 1);
      } else {
        const rect = canvasRef.current?.getBoundingClientRect();
        const w = rect && rect.width > 0 ? Math.round(rect.width) : 3;
        const h = rect && rect.height > 0 ? Math.round(rect.height) : 4;
        bridge.setPipAspectRatio(w, h);
      }
    } catch {
      // ignore if native bridge is unavailable
    }
  }, [pipShape, canvasRef]);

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

  const exitSystemPip = useCallback(async () => {
    stopMirrorLoop();
    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // ignore exit errors
      }
    }
    setIsBrowserPip(false);
  }, [stopMirrorLoop]);

  const enterSystemPip = useCallback(async () => {
    setPipError(null);
    const canvas = canvasRef.current;
    const activeShape = pipShapeRef.current;
    const activeSize = pipSizeRef.current;

    // 1. Prefer true native Android 8+ PiP over all apps inside APK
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
  }, [canvasRef, isNativePipSupported, isBrowserPipSupported, startMirrorLoop, stopMirrorLoop]);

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
