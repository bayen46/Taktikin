import React, { useEffect, useRef } from 'react';
import { PipShape } from '../types/vtuber';

interface PipPreviewBoxProps {
  stageCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  pipShape: PipShape;
  pipSize: number;
  title?: string;
}

/**
 * Shared live PiP preview box matching the exact shape (Normal/Kotak/Lingkaran)
 * and pixel size (56px–240px) configured in Setting -> PiP Atas Aplikasi Lain.
 */
export const PipPreviewBox: React.FC<PipPreviewBoxProps> = ({
  stageCanvasRef,
  pipShape,
  pipSize,
  title = 'Preview PiP',
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clampedH = Math.max(56, Math.min(240, Math.round(pipSize || 120)));
  const isFramed = pipShape === 'square' || pipShape === 'circle';
  const boxW = isFramed ? clampedH : Math.max(42, Math.round(clampedH * 0.75));
  const boxH = clampedH;

  useEffect(() => {
    const dst = previewCanvasRef.current;
    if (!dst) return;
    const ctx = dst.getContext('2d', { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(boxW * dpr));
    const targetH = Math.max(1, Math.round(boxH * dpr));
    if (dst.width !== targetW || dst.height !== targetH) {
      dst.width = targetW;
      dst.height = targetH;
    }

    let rafId = 0;
    let lastDraw = 0;

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (now - lastDraw < 32) return;
      lastDraw = now;

      const src = stageCanvasRef?.current;
      const dw = dst.width;
      const dh = dst.height;
      ctx.clearRect(0, 0, dw, dh);

      if (!src || src.width === 0 || src.height === 0) return;

      if (isFramed) {
        const sSide = Math.min(src.width, src.height);
        const sx = (src.width - sSide) * 0.5;
        const sy = Math.max(0, (src.height - sSide) * 0.28);
        ctx.drawImage(src, sx, sy, sSide, sSide, 0, 0, dw, dh);
      } else {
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

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [stageCanvasRef, isFramed, boxW, boxH]);

  const shapeLabel =
    pipShape === 'circle' ? 'Lingkaran' : pipShape === 'square' ? 'Kotak' : 'Normal';

  return (
    <div className="space-y-1.5 rounded-xl border border-white/8 bg-canvas/70 p-2.5">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-semibold text-[#F4F5F7]">{title}</span>
        <span className="font-mono-num font-medium text-accent-soft">
          {shapeLabel} · {boxW}×{boxH}px
        </span>
      </div>
      <div className="relative flex min-h-[144px] w-full items-center justify-center overflow-hidden rounded-lg border border-white/8 bg-surface-deep p-3">
        {/* Simulated background app lines so floating PiP context is easy to judge */}
        <div
          className="pointer-events-none absolute inset-x-4 top-3 flex flex-col gap-2 opacity-20"
          aria-hidden="true"
        >
          <div className="h-2 w-24 rounded-full bg-white/30" />
          <div className="h-1.5 w-36 rounded-full bg-white/20" />
          <div className="h-1.5 w-28 rounded-full bg-white/15" />
        </div>
        <div
          className="pointer-events-none absolute inset-x-4 bottom-3 flex items-center justify-between opacity-20"
          aria-hidden="true"
        >
          <div className="h-2 w-20 rounded-full bg-white/20" />
          <div className="h-2 w-12 rounded-full bg-white/20" />
        </div>

        <div
          style={{ width: `${boxW}px`, height: `${boxH}px` }}
          className={`relative z-10 max-w-full shrink-0 overflow-hidden bg-canvas shadow-2xl ring-1 ring-white/25 transition-all duration-150 ${
            pipShape === 'circle'
              ? 'rounded-full'
              : pipShape === 'square'
                ? 'rounded-xl'
                : 'rounded-lg'
          }`}
        >
          <canvas ref={previewCanvasRef} className="block h-full w-full" />
        </div>
      </div>
    </div>
  );
};
