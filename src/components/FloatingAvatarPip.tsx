import React, { useEffect, useRef } from 'react';
import { PipShape } from '../types/vtuber';

interface FloatingAvatarPipProps {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isLiveActive: boolean;
  isSpeaking: boolean;
  hasGiftAlert: boolean;
  label: string;
  isTransparentBg?: boolean;
  pipShape?: PipShape;
  pipSize?: number;
  canUseSystemPip: boolean;
  isSystemPipActive: boolean;
  onEnterSystemPip: () => void;
  onExpandToStage: () => void;
  onDismiss: () => void;
}

/**
 * Clean live preview shown above the mobile bottom sheet whenever a menu is open.
 * Mirrors the main avatar canvas cleanly with no HUD, badges, labels, or floating controls:
 * - normal: full-width uncropped contain preview
 * - square / circle: crisp centered frame sized by pipSize (supports shrinking down to 56px)
 */
export const FloatingAvatarPip: React.FC<FloatingAvatarPipProps> = ({
  sourceCanvasRef,
  isTransparentBg = false,
  pipShape = 'normal',
  pipSize = 120,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const clampedSize = Math.max(56, Math.min(240, Math.round(pipSize || 120)));
  const isFramedShape = pipShape === 'square' || pipShape === 'circle';

  useEffect(() => {
    const container = frameRef.current;
    const dst = previewCanvasRef.current;
    if (!container || !dst) return;

    const ctx = dst.getContext('2d', { alpha: true });
    if (!ctx) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (dst.width !== w || dst.height !== h) {
        dst.width = w;
        dst.height = h;
      }
    };

    resize();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastDraw = 0;

    const blit = (now: number) => {
      rafId = requestAnimationFrame(blit);
      if (now - lastDraw < 16) return; // smooth ~60fps cap synced to device refresh
      lastDraw = now;

      const src = sourceCanvasRef.current;
      if (!src || src.width === 0 || src.height === 0) return;

      const dw = dst.width;
      const dh = dst.height;
      ctx.clearRect(0, 0, dw, dh);

      if (isFramedShape) {
        // Head-biased square cover crop so avatar face stays centered inside square/circle frame
        const sSide = Math.min(src.width, src.height);
        const sx = (src.width - sSide) * 0.5;
        const sy = Math.max(0, (src.height - sSide) * 0.28);
        ctx.drawImage(src, sx, sy, sSide, sSide, 0, 0, dw, dh);
      } else {
        // Clean contain framing so background, foreground accessories, and banners stay fully visible
        const srcAspect = src.width / src.height;
        const dstAspect = dw / dh;

        let drawW = dw;
        let drawH = dh;
        let dx = 0;
        let dy = 0;

        if (srcAspect > dstAspect) {
          drawH = dw / srcAspect;
          dy = (dh - drawH) * 0.5;
        } else {
          drawW = dh * srcAspect;
          dx = (dw - drawW) * 0.5;
        }

        ctx.drawImage(src, 0, 0, src.width, src.height, dx, dy, drawW, drawH);
      }
    };

    rafId = requestAnimationFrame(blit);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [sourceCanvasRef, isFramedShape, clampedSize]);

  if (isFramedShape) {
    return (
      <div
        className="fixed inset-x-0 top-[40px] bottom-[calc(48vh+3rem)] z-[25] flex items-center justify-center overflow-hidden bg-surface-deep/95 p-2 select-none lg:hidden"
        aria-label={pipShape === 'circle' ? 'Preview PiP lingkaran' : 'Preview PiP kotak'}
      >
        <div
          ref={frameRef}
          style={{
            width: `${clampedSize}px`,
            height: `${clampedSize}px`,
          }}
          className={`aspect-square max-h-full max-w-full overflow-hidden shadow-2xl ring-1 ring-white/20 ${
            pipShape === 'circle' ? 'rounded-full' : 'rounded-xl'
          } ${isTransparentBg ? 'bg-checkerboard' : 'bg-canvas'}`}
        >
          <canvas ref={previewCanvasRef} className="block h-full w-full" />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={frameRef}
      className={`fixed inset-x-0 top-[40px] bottom-[calc(48vh+3rem)] z-[25] overflow-hidden select-none lg:hidden ${
        isTransparentBg ? 'bg-checkerboard' : 'bg-surface-deep'
      }`}
      aria-label="Preview tampilan bersih"
    >
      <canvas ref={previewCanvasRef} className="block h-full w-full" />
    </div>
  );
};
