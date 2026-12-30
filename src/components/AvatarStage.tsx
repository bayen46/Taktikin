import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Circle,
  Maximize2,
  Minimize2,
  Square,
  Crosshair,
  Gift,
  QrCode,
  X,
} from 'lucide-react';
import {
  createPhysicsState,
  renderAvatarFrame,
  stepPhysics,
} from '../engine/avatarRenderer';
import { BACKGROUND_PRESETS } from '../data/presets';
import {
  AvatarConfig,
  BackgroundConfig,
  CalibrationStatus,
  ExpressionId,
  GiftAlertBanner,
  LiveGesture,
  StageCaption,
  TrackingSettings,
  TrackingSource,
  TrackingState,
} from '../types/vtuber';

interface AvatarStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  trackingRef: React.MutableRefObject<TrackingState>;
  aiSpeakingRef: React.MutableRefObject<boolean>;
  gestureRef: React.MutableRefObject<{ type: LiveGesture; startedAt: number }>;
  avatar: AvatarConfig;
  expression: ExpressionId;
  background: BackgroundConfig;
  settings: TrackingSettings;
  activeSource: TrackingSource;
  isCameraActive: boolean;
  isLoadingModel: boolean;
  faceDetected: boolean;
  trackingFps: number;
  calibrationStatus?: CalibrationStatus;
  isFullscreen: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  isExtCamBroadcasting: boolean;
  showOverlays: boolean;
  activeGiftAlert: GiftAlertBanner | null;
  stageCaption: StageCaption | null;
  onDismissCaption: () => void;
  onToggleFullscreen: () => void;
  onSnapshot: () => void;
  onToggleRecord: () => void;
  onCalibrate: () => void;
  onOpenExtCam: () => void;
}

export const AvatarStage: React.FC<AvatarStageProps> = ({
  canvasRef,
  videoRef,
  previewCanvasRef,
  trackingRef,
  aiSpeakingRef,
  gestureRef,
  avatar,
  expression,
  background,
  settings,
  activeSource,
  isCameraActive,
  isLoadingModel,
  faceDetected,
  trackingFps,
  calibrationStatus = 'idle',
  isFullscreen,
  isRecording,
  recordingSeconds,
  isExtCamBroadcasting,
  showOverlays,
  activeGiftAlert,
  stageCaption,
  onDismissCaption,
  onToggleFullscreen,
  onSnapshot,
  onToggleRecord,
  onCalibrate,
  onOpenExtCam,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const physicsRef = useRef(createPhysicsState());
  const manualPointerRef = useRef({ active: false, x: 0, y: 0 });
  const exitRevealTimerRef = useRef<number | null>(null);
  const [renderFps, setRenderFps] = useState(60);
  const [showExitHint, setShowExitHint] = useState(false);

  // Clean up exit hint timer when leaving fullscreen
  useEffect(() => {
    if (!isFullscreen) {
      setShowExitHint(false);
      if (exitRevealTimerRef.current) {
        window.clearTimeout(exitRevealTimerRef.current);
        exitRevealTimerRef.current = null;
      }
    }
    return () => {
      if (exitRevealTimerRef.current) window.clearTimeout(exitRevealTimerRef.current);
    };
  }, [isFullscreen]);

  const revealExitTemporarily = () => {
    if (!isFullscreen) return;
    setShowExitHint(true);
    if (exitRevealTimerRef.current) window.clearTimeout(exitRevealTimerRef.current);
    exitRevealTimerRef.current = window.setTimeout(() => {
      setShowExitHint(false);
    }, 2400);
  };

  // Refs so RAF loop never restarts on UI state changes
  const propsRef = useRef({ avatar, expression, background, settings, activeSource });
  useEffect(() => {
    propsRef.current = { avatar, expression, background, settings, activeSource };
  }, [avatar, expression, background, settings, activeSource]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsTime = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      // Cap DPR at 2 for crisp rendering without stressing Android 8+ GPUs
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    window.addEventListener('resize', resize);

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const {
        avatar: curAvatar,
        expression: curExp,
        background: curBg,
        settings: curSettings,
        activeSource: curSrc,
      } = propsRef.current;

      const track = trackingRef.current;

      // Gentle pointer/touch tracking when camera is not driving head pose
      const aiSpeaking = aiSpeakingRef.current;
      if (curSrc === 'manual' || curSrc === 'audio') {
        const ptr = manualPointerRef.current;
        const targetYaw = ptr.active ? ptr.x * 0.72 : Math.sin(now * 0.00055) * 0.08;
        const targetPitch = ptr.active
          ? ptr.y * 0.52
          : Math.sin(now * 0.00042) * 0.04 + (aiSpeaking ? Math.sin(now * 0.009) * 0.07 : 0);
        const targetRoll = ptr.active
          ? ptr.x * 0.14
          : Math.sin(now * 0.00038) * 0.02 + (aiSpeaking ? Math.sin(now * 0.0048) * 0.05 : 0);
        const targetGazeX = ptr.active ? ptr.x * 0.85 : Math.sin(now * 0.0007) * 0.12;
        const targetGazeY = ptr.active ? ptr.y * 0.65 : 0;

        track.headYaw += (targetYaw - track.headYaw) * 0.12;
        track.headPitch += (targetPitch - track.headPitch) * 0.12;
        track.headRoll += (targetRoll - track.headRoll) * 0.1;
        track.gazeX += (targetGazeX - track.gazeX) * 0.18;
        track.gazeY += (targetGazeY - track.gazeY) * 0.18;
        track.posX += ((ptr.active ? ptr.x * 0.25 : 0) - track.posX) * 0.08;
        track.posY += ((ptr.active ? ptr.y * 0.15 : 0) - track.posY) * 0.08;
        if (curSrc === 'manual' && !aiSpeaking) {
          track.mouthOpen += (0 - track.mouthOpen) * 0.16;
          track.mouthSmile += (0 - track.mouthSmile) * 0.12;
          track.blinkLeft += (0 - track.blinkLeft) * 0.2;
          track.blinkRight += (0 - track.blinkRight) * 0.2;
        }
      }

      // Apply expressive AI lip-sync cadence when TTS or fallback speech runs
      if (aiSpeaking) {
        const syllable =
          0.36 +
          0.32 * Math.sin(now * 0.017) +
          0.18 * Math.sin(now * 0.031 + 1.1) +
          0.12 * Math.cos(now * 0.009);
        const targetMouth = Math.max(0.08, Math.min(0.92, syllable));
        track.mouthOpen += (targetMouth - track.mouthOpen) * 0.42;
      }

      // One-shot gesture impulse (bounce / nod / wave)
      let gestureY = 0;
      let gestureRoll = 0;
      const g = gestureRef.current;
      if (g.type !== 'none') {
        const elapsed = (now - g.startedAt) / 1000;
        if (elapsed > 0.95) {
          g.type = 'none';
        } else {
          const decay = Math.exp(-elapsed * 3.8);
          if (g.type === 'bounce') {
            gestureY = -Math.abs(Math.sin(elapsed * 11)) * 0.18 * decay;
          } else if (g.type === 'nod') {
            track.headPitch += Math.sin(elapsed * 13) * 0.09 * decay;
          } else if (g.type === 'wave') {
            gestureRoll = Math.sin(elapsed * 10) * 0.14 * decay;
          }
        }
      }

      const renderTrack =
        gestureY !== 0 || gestureRoll !== 0
          ? {
              ...track,
              posY: track.posY + gestureY,
              headRoll: track.headRoll + gestureRoll,
            }
          : track;

      stepPhysics(physicsRef.current, renderTrack, dt, curSettings.autoBlink);

      const matchedPreset = BACKGROUND_PRESETS.find((b) => b.id === curBg.preset);
      const bgColor =
        curBg.preset === 'transparent'
          ? null
          : curBg.preset === 'custom'
            ? curBg.customColor
            : matchedPreset?.color || '#14171F';
      const bgImageUrl =
        curBg.preset === 'transparent' || curBg.preset === 'custom'
          ? null
          : matchedPreset?.imageUrl || null;

      renderAvatarFrame(
        ctx,
        canvas.width,
        canvas.height,
        curAvatar,
        renderTrack,
        physicsRef.current,
        curExp,
        bgColor,
        bgImageUrl
      );

      fpsFrames += 1;
      if (now - fpsTime >= 750) {
        setRenderFps(Math.round((fpsFrames * 1000) / (now - fpsTime)));
        fpsFrames = 0;
        fpsTime = now;
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [canvasRef, trackingRef]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    manualPointerRef.current = {
      active: true,
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
  };

  const handlePointerLeave = () => {
    manualPointerRef.current.active = false;
  };

  const isTransparent = background.preset === 'transparent';
  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerDown={(e) => {
        handlePointerMove(e);
        if (isFullscreen) revealExitTemporarily();
      }}
      onDoubleClick={() => {
        if (isFullscreen) onToggleFullscreen();
      }}
      onPointerLeave={handlePointerLeave}
      className={`relative h-full w-full overflow-hidden select-none touch-none ${
        isTransparent && !isFullscreen ? 'bg-checkerboard' : isFullscreen && isTransparent ? 'bg-transparent' : 'bg-[#14171F]'
      }`}
    >
      {/* Hidden or PiP video feed for MediaPipe */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={
          isCameraActive && settings.showCameraPreview && !isFullscreen
            ? `pointer-events-none absolute bottom-3 left-3 z-20 h-24 w-32 rounded-xl border border-white/15 bg-black object-cover shadow-xl sm:h-28 sm:w-36 ${
                settings.mirror ? '-scale-x-100' : ''
              }`
            : 'pointer-events-none absolute h-px w-px opacity-0'
        }
      />
      {isCameraActive && settings.showCameraPreview && !isFullscreen && (
        <canvas
          ref={previewCanvasRef}
          width={160}
          height={120}
          className="pointer-events-none absolute bottom-3 left-3 z-20 h-24 w-32 rounded-xl sm:h-28 sm:w-36"
        />
      )}

      {/* Main Avatar Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* TikTok Live Gift Alert Banner (hidden in pure avatar capture mode) */}
      {!isFullscreen && showOverlays && activeGiftAlert && (
        <div className="pointer-events-none absolute left-1/2 top-14 z-30 flex max-w-[90%] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#FF5C77]/50 bg-[#14171F]/92 px-4 py-2.5 shadow-2xl backdrop-blur-md">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF5C77] text-white">
            <Gift className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {activeGiftAlert.user} mengirim {activeGiftAlert.giftName} x
              {activeGiftAlert.repeatCount}
            </p>
            <p className="font-mono-num text-[11px] text-[#FFB0BF]">
              {activeGiftAlert.totalCoins.toLocaleString('id-ID')} koin
            </p>
          </div>
        </div>
      )}

      {/* TikTok Live AI Subtitle or Pinned Comment (hidden in pure avatar capture mode) */}
      {!isFullscreen && showOverlays && stageCaption && (
        <div
          className={`absolute bottom-3 left-1/2 z-30 w-[min(92%,520px)] -translate-x-1/2 rounded-2xl border bg-[#0F1115]/88 px-4 py-2.5 shadow-2xl backdrop-blur-md ${
            isCameraActive && settings.showCameraPreview && !isFullscreen
              ? 'sm:bottom-3 sm:left-auto sm:right-3 sm:w-[min(56%,420px)] sm:translate-x-0'
              : ''
          } ${stageCaption.kind === 'pinned' ? 'border-amber-400/40' : 'border-white/12'}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p
                className={`truncate text-[11px] font-semibold ${
                  stageCaption.kind === 'pinned' ? 'text-amber-300' : 'text-[#FF8FA3]'
                }`}
              >
                {stageCaption.label}
              </p>
              <p className="mt-0.5 text-sm leading-snug text-[#F4F5F7]">
                {stageCaption.text}
              </p>
            </div>
            {stageCaption.kind === 'pinned' && (
              <button
                onClick={onDismissCaption}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9AA0AD] hover:bg-white/10 hover:text-white"
                aria-label="Tutup komentar disematkan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading overlay while MediaPipe initializes on first camera start */}
      {!isFullscreen && isLoadingModel && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0F1115]/60 backdrop-blur-sm">
          <div className="rounded-xl border border-white/10 bg-[#161920] px-5 py-3.5 text-center shadow-2xl">
            <div className="mx-auto mb-2.5 h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-[#FF5C77]" />
            <p className="text-sm font-medium text-[#F4F5F7]">Menyiapkan pelacak wajah...</p>
            <p className="mt-0.5 text-xs text-[#9AA0AD]">
              Unduhan ringan hanya pada pemakaian pertama
            </p>
          </div>
        </div>
      )}

      {/* Subtle top-left readout inside stage (only meaningful real data) */}
      {!isFullscreen && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg bg-[#0F1115]/65 px-2.5 py-1.5 text-[11px] font-medium text-[#E2E5EC] backdrop-blur-md">
          {isCameraActive && (
            <span
              className={`h-2 w-2 rounded-full ${
                faceDetected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
          )}
          <span className="font-mono-num">{renderFps} FPS</span>
          {isCameraActive && (
            <>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-num text-[#9AA0AD]">
                Deteksi {trackingFps}
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className={faceDetected ? 'text-emerald-300' : 'text-amber-300'}>
                {faceDetected ? 'Wajah aktif' : 'Cari wajah'}
              </span>
            </>
          )}
          {!isCameraActive && activeSource === 'audio' && (
            <>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span>Mode Mikrofon</span>
            </>
          )}
          {!isCameraActive && activeSource === 'manual' && (
            <>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="text-[#9AA0AD]">Sentuh untuk arah mata</span>
            </>
          )}
        </div>
      )}

      {/* Recording indicator (hidden in pure avatar capture mode) */}
      {!isFullscreen && isRecording && (
        <div className="absolute right-3 top-14 z-20 flex items-center gap-2 rounded-lg bg-red-600/90 px-2.5 py-1 text-xs font-medium text-white shadow-lg">
          <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
          <span className="font-mono-num">Merekam {formatTime(recordingSeconds)}</span>
        </div>
      )}

      {/* Top-right compact stage actions (auto-hidden in pure avatar capture mode) */}
      {!isFullscreen ? (
        <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
          {isCameraActive && (
            <button
              onClick={onCalibrate}
              className={`flex h-10 w-10 items-center justify-center rounded-lg backdrop-blur-md transition-colors ${
                calibrationStatus === 'sampling_neutral'
                  ? 'animate-pulse bg-[#FF5C77] text-white'
                  : 'bg-[#0F1115]/65 text-[#F4F5F7] hover:bg-[#0F1115]/90'
              }`}
              title="Kalibrasi netral wajah & mulut"
              aria-label="Kalibrasi netral wajah & mulut"
            >
              <Crosshair className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={onOpenExtCam}
            className={`relative flex h-10 w-10 items-center justify-center rounded-lg backdrop-blur-md transition-colors ${
              isExtCamBroadcasting
                ? 'bg-[#FF5C77] text-white hover:bg-[#FF4262]'
                : 'bg-[#0F1115]/65 text-[#F4F5F7] hover:bg-[#0F1115]/90'
            }`}
            title="Kamera Eksternal (Scan QR / OBS)"
            aria-label="Kamera Eksternal (Scan QR / OBS)"
          >
            <QrCode className="h-4 w-4" />
            {isExtCamBroadcasting && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-white" />
            )}
          </button>
          <button
            onClick={onSnapshot}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F1115]/65 text-[#F4F5F7] backdrop-blur-md transition-colors hover:bg-[#0F1115]/90"
            title="Ambil foto avatar saja (PNG)"
            aria-label="Ambil foto avatar saja (PNG)"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleRecord}
            className={`flex h-10 w-10 items-center justify-center rounded-lg backdrop-blur-md transition-colors ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'bg-[#0F1115]/65 text-[#F4F5F7] hover:bg-[#0F1115]/90'
            }`}
            title={isRecording ? 'Hentikan rekaman avatar' : 'Rekam avatar saja'}
            aria-label={isRecording ? 'Hentikan rekaman avatar' : 'Rekam avatar saja'}
          >
            {isRecording ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Circle className="h-3.5 w-3.5 fill-[#FF5C77] text-[#FF5C77]" />
            )}
          </button>
          <button
            onClick={onToggleFullscreen}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F1115]/65 text-[#F4F5F7] backdrop-blur-md transition-colors hover:bg-[#0F1115]/90"
            title="Mode tangkap avatar bersih (Stream)"
            aria-label="Mode tangkap avatar bersih (Stream)"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          onClick={onToggleFullscreen}
          className={`fixed right-3 top-3 z-30 flex items-center gap-1.5 rounded-lg bg-[#0F1115]/75 px-3 py-2 text-xs font-medium text-[#F4F5F7] backdrop-blur-md transition-opacity duration-200 ${
            showExitHint ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          title="Keluar mode layar avatar bersih"
          aria-label="Keluar mode layar avatar bersih"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          <span>Keluar</span>
        </button>
      )}
    </div>
  );
};
