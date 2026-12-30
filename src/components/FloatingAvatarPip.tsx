import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  X,
} from 'lucide-react';

interface FloatingAvatarPipProps {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isLiveActive: boolean;
  isSpeaking: boolean;
  hasGiftAlert: boolean;
  label: string;
  onExpandToStage: () => void;
  onDismiss: () => void;
}

export const FloatingAvatarPip: React.FC<FloatingAvatarPipProps> = ({
  sourceCanvasRef,
  isLiveActive,
  isSpeaking,
  hasGiftAlert,
  label,
  onExpandToStage,
  onDismiss,
}) => {
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const osVideoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [osPipActive, setOsPipActive] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });

  const width = expanded ? 156 : 116;
  const height = expanded ? 196 : 148;

  const canOsPip =
    typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    document.pictureInPictureEnabled;

  // Set default top-right position inside safe viewport area
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setPos({
      x: Math.max(12, window.innerWidth - width - 12),
      y: 62,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clamp position if size or viewport changes
  useEffect(() => {
    const clampPos = () => {
      setPos((prev) => {
        if (!prev) return prev;
        const maxX = Math.max(8, window.innerWidth - width - 8);
        const maxY = Math.max(58, window.innerHeight - height - 76);
        return {
          x: Math.max(8, Math.min(maxX, prev.x)),
          y: Math.max(58, Math.min(maxY, prev.y)),
        };
      });
    };
    clampPos();
    window.addEventListener('resize', clampPos);
    return () => window.removeEventListener('resize', clampPos);
  }, [width, height]);

  // Lightweight blit loop from main avatar canvas to PiP canvas (~30fps cap for Android 8+ battery)
  useEffect(() => {
    const dst = pipCanvasRef.current;
    if (!dst) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    dst.width = Math.round(width * dpr);
    dst.height = Math.round(height * dpr);

    const ctx = dst.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;

    const blit = (now: number) => {
      rafId = requestAnimationFrame(blit);
      if (now - lastDraw < 32) return; // ~30 fps lightweight mirror
      lastDraw = now;

      const src = sourceCanvasRef.current;
      if (!src || src.width === 0 || src.height === 0) return;

      ctx.clearRect(0, 0, dst.width, dst.height);

      // Center-top cover crop so head & shoulders stay well-framed in portrait PiP
      const srcAspect = src.width / src.height;
      const dstAspect = dst.width / dst.height;

      let sx = 0;
      let sy = 0;
      let sw = src.width;
      let sh = src.height;

      if (srcAspect > dstAspect) {
        sw = src.height * dstAspect;
        sx = (src.width - sw) * 0.5;
      } else {
        sh = src.width / dstAspect;
        sy = (src.height - sh) * 0.36;
      }

      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dst.width, dst.height);
    };

    rafId = requestAnimationFrame(blit);
    return () => cancelAnimationFrame(rafId);
  }, [sourceCanvasRef, width, height]);

  // Track native OS PiP exit
  useEffect(() => {
    const vid = osVideoRef.current;
    if (!vid) return;
    const onLeave = () => {
      setOsPipActive(false);
      const stream = vid.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
      vid.srcObject = null;
    };
    vid.addEventListener('leavepictureinpicture', onLeave);
    return () => vid.removeEventListener('leavepictureinpicture', onLeave);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const cur = pos || { x: Math.max(12, window.innerWidth - width - 12), y: 62 };
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.dragging) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;

    const maxX = Math.max(8, window.innerWidth - width - 8);
    const maxY = Math.max(58, window.innerHeight - height - 76);
    setPos({
      x: Math.max(8, Math.min(maxX, d.origX + dx)),
      y: Math.max(58, Math.min(maxY, d.origY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.dragging) return;
    d.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!d.moved) {
      setShowControls((s) => !s);
    }
  };

  const handleToggleOsPip = async () => {
    const src = sourceCanvasRef.current;
    const vid = osVideoRef.current;
    if (!src || !vid || typeof src.captureStream !== 'function') return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setOsPipActive(false);
        return;
      }
      const stream = src.captureStream(24);
      vid.srcObject = stream;
      await vid.play();
      await vid.requestPictureInPicture();
      setOsPipActive(true);
    } catch {
      setOsPipActive(false);
    }
  };

  const stylePos = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px`, width: `${width}px`, height: `${height}px` }
    : { right: '12px', top: '62px', width: `${width}px`, height: `${height}px` };

  return (
    <>
      <video
        ref={osVideoRef}
        muted
        playsInline
        className="pointer-events-none fixed h-px w-px opacity-0"
      />
      <div
        ref={containerRef}
        style={stylePos}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`fixed z-40 overflow-hidden rounded-2xl border bg-[#14171F] shadow-2xl transition-[border-color,width,height] duration-150 select-none touch-none lg:hidden ${
          hasGiftAlert
            ? 'border-[#FF5C77] shadow-[#FF5C77]/25'
            : isSpeaking
              ? 'border-emerald-400/75 shadow-emerald-500/20'
              : 'border-white/20 shadow-black/60'
        }`}
        aria-label="Pratinjau PiP Avatar"
      >
        <canvas ref={pipCanvasRef} className="block h-full w-full" />

        {/* Subtle label top-left */}
        <div className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1 rounded-md bg-[#0F1115]/75 px-1.5 py-0.5 text-[10px] font-medium text-[#F4F5F7] backdrop-blur-sm">
          {isLiveActive && (
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF5C77]" aria-hidden="true" />
          )}
          <span className="truncate max-w-[68px]">{label}</span>
        </div>

        {/* Dismiss button top-right */}
        <button
          onClick={onDismiss}
          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-[#0F1115]/75 text-[#E2E5EC] backdrop-blur-sm hover:bg-[#0F1115]"
          aria-label="Sembunyikan PiP"
          title="Sembunyikan PiP"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        {/* Bottom quick action bar (tap PiP bubble to toggle) */}
        {showControls && (
          <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1 rounded-lg bg-[#0F1115]/80 p-1 backdrop-blur-sm">
            <button
              onClick={() => setExpanded((v) => !v)}
              className="flex h-7 flex-1 items-center justify-center rounded-md text-[#E2E5EC] hover:bg-white/15"
              aria-label={expanded ? 'Perkecil PiP' : 'Perbesar PiP'}
              title={expanded ? 'Perkecil' : 'Perbesar'}
            >
              {expanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            {canOsPip && (
              <button
                onClick={handleToggleOsPip}
                className={`flex h-7 flex-1 items-center justify-center rounded-md transition-colors hover:bg-white/15 ${
                  osPipActive ? 'text-[#FF5C77]' : 'text-[#E2E5EC]'
                }`}
                aria-label="Buka PiP jendela luar"
                title="PiP jendela luar"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={onExpandToStage}
              className="flex h-7 flex-1 items-center justify-center rounded-md text-[#E2E5EC] hover:bg-white/15"
              aria-label="Kembali ke panggung penuh"
              title="Tutup menu"
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </>
  );
};
