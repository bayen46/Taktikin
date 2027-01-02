import React, { useEffect, useRef, useState } from 'react';
import { PipShape } from '../types/vtuber';

interface FloatingAvatarPipProps {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isLiveActive: boolean;
  isSpeaking: boolean;
  hasGiftAlert: boolean;
  label: string;
  isTransparentBg?: boolean;
  usePipModePreview?: boolean;
  pipShape?: PipShape;
  pipSize?: number;
  canUseSystemPip: boolean;
  isSystemPipActive: boolean;
  onEnterSystemPip: () => void;
  onExpandToStage: () => void;
  onDismiss: () => void;
}

const PIP_POS_STORAGE_KEY = 'taktikin_inapp_pip_offset_v1';

/**
 * Clean live preview shown above the mobile bottom sheet whenever a menu is open.
 * - Standard scenes & avatar customization: full-width uncropped contain preview
 * - Separated PiP Scene slot (Scene 4 when not on Avatar customization tab):
 *   renders using the shape (Normal/Kotak/Lingkaran) & size (56px-240px) from PiP settings,
 *   and can be dragged and placed anywhere inside the preview area (double-tap to re-center).
 */
export const FloatingAvatarPip: React.FC<FloatingAvatarPipProps> = ({
  sourceCanvasRef,
  isTransparentBg = false,
  usePipModePreview = false,
  pipShape = 'normal',
  pipSize = 120,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem(PIP_POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
        if (
          typeof parsed.x === 'number' &&
          Number.isFinite(parsed.x) &&
          typeof parsed.y === 'number' &&
          Number.isFinite(parsed.y)
        ) {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { x: 0, y: 0 };
  });
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });
  const lastTapRef = useRef(0);

  const clampedH = Math.max(56, Math.min(240, Math.round(pipSize || 120)));
  const isSquareOrCircle = pipShape === 'square' || pipShape === 'circle';
  const pipW = isSquareOrCircle ? clampedH : Math.max(42, Math.round(clampedH * 0.75));
  const pipH = clampedH;

  const clampOffset = (nextX: number, nextY: number): { x: number; y: number } => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return { x: nextX, y: nextY };
    const rect = wrapper.getBoundingClientRect();
    const maxX = Math.max(0, (rect.width - pipW) * 0.5 - 6);
    const maxY = Math.max(0, (rect.height - pipH) * 0.5 - 6);
    return {
      x: Math.max(-maxX, Math.min(maxX, Math.round(nextX))),
      y: Math.max(-maxY, Math.min(maxY, Math.round(nextY))),
    };
  };

  useEffect(() => {
    if (!usePipModePreview) return;
    setDragOffset((prev) => clampOffset(prev.x, prev.y));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usePipModePreview, pipW, pipH]);

  useEffect(() => {
    const container = containerRef.current;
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

      if (usePipModePreview && isSquareOrCircle) {
        // Head-biased 1:1 cover crop matching Setting -> PiP preview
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
  }, [sourceCanvasRef, usePipModePreview, isSquareOrCircle, pipW, pipH]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: dragOffset.x,
      originY: dragOffset.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 4) {
      st.moved = true;
    }
    if (st.moved) {
      setDragOffset(clampOffset(st.originX + dx, st.originY + dy));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    dragStateRef.current.pointerId = null;
    setIsDragging(false);
    if (st.moved) {
      try {
        localStorage.setItem(PIP_POS_STORAGE_KEY, JSON.stringify(dragOffset));
      } catch {
        // ignore storage errors
      }
    } else {
      const now = Date.now();
      if (now - lastTapRef.current < 300) {
        lastTapRef.current = 0;
        const centered = { x: 0, y: 0 };
        setDragOffset(centered);
        try {
          localStorage.setItem(PIP_POS_STORAGE_KEY, JSON.stringify(centered));
        } catch {
          // ignore
        }
      } else {
        lastTapRef.current = now;
      }
    }
  };

  if (usePipModePreview) {
    return (
      <div
        ref={wrapperRef}
        className="fixed inset-x-0 top-[40px] bottom-[calc(48vh+3rem)] z-[25] flex items-center justify-center overflow-hidden bg-surface-deep/95 p-2 select-none lg:hidden"
        aria-label="Preview Scene PiP"
      >
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          title="Seret untuk memindahkan posisi PiP · Ketuk 2x untuk tengah"
          style={{
            width: `${pipW}px`,
            height: `${pipH}px`,
            transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
          }}
          className={`max-h-full max-w-full shrink-0 touch-none overflow-hidden shadow-2xl ring-1 ring-white/25 ${
            isDragging
              ? 'cursor-grabbing scale-[0.98] ring-accent/70'
              : 'cursor-grab transition-transform duration-150'
          } ${
            pipShape === 'circle'
              ? 'rounded-full'
              : pipShape === 'square'
                ? 'rounded-xl'
                : 'rounded-lg'
          } ${isTransparentBg ? 'bg-checkerboard' : 'bg-canvas'}`}
        >
          <canvas ref={previewCanvasRef} className="pointer-events-none block h-full w-full" />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`fixed inset-x-0 top-[40px] bottom-[calc(48vh+3rem)] z-[25] overflow-hidden select-none lg:hidden ${
        isTransparentBg ? 'bg-checkerboard' : 'bg-surface-deep'
      }`}
      aria-label="Preview tampilan bersih"
    >
      <canvas ref={previewCanvasRef} className="block h-full w-full" />
    </div>
  );
};
