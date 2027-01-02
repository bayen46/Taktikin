import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Gift,
  X,
} from 'lucide-react';
import {
  createPhysicsState,
  renderAvatarFrame,
  SourceAccessoryRenderLayer,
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
  PipShape,
  SceneLayerConfig,
  SceneTransitionConfig,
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
  customBgImage: string | null;
  customFgImage: string | null;
  settings: TrackingSettings;
  activeSource: TrackingSource;
  isCameraActive: boolean;
  isLoadingModel: boolean;
  faceDetected: boolean;
  trackingFps: number;
  calibrationStatus?: CalibrationStatus;
  isFullscreen: boolean;
  isSystemPip?: boolean;
  keepBackgroundRender?: boolean;
  pipShape?: PipShape;
  pipSize?: number;
  isRecording: boolean;
  recordingSeconds: number;
  isExtCamBroadcasting: boolean;
  showOverlays: boolean;
  sceneLayers?: SceneLayerConfig;
  sceneTransition?: SceneTransitionConfig;
  sceneSwitchSeq?: number;
  sourceAccessories?: SourceAccessoryRenderLayer[];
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
  customBgImage,
  customFgImage,
  settings,
  activeSource,
  isCameraActive,
  isLoadingModel,
  faceDetected,
  trackingFps,
  calibrationStatus = 'idle',
  isFullscreen,
  isSystemPip = false,
  keepBackgroundRender = false,
  pipShape = 'normal',
  pipSize = 120,
  isRecording,
  recordingSeconds,
  isExtCamBroadcasting,
  showOverlays,
  sceneLayers,
  sceneTransition,
  sceneSwitchSeq = 0,
  sourceAccessories,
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
  const [captureShieldActive, setCaptureShieldActive] = useState(false);
  const captureShieldTimerRef = useRef<number | null>(null);
  const prevSceneSnapRef = useRef<HTMLCanvasElement | null>(null);
  const sceneAnimRef = useRef<{
    active: boolean;
    startedAt: number;
    durationMs: number;
    type: 'cut' | 'fade' | 'zoom' | 'slide';
  }>({ active: false, startedAt: 0, durationMs: 320, type: 'fade' });
  const lastSceneSwitchSeqRef = useRef(sceneSwitchSeq);

  const privacyShieldEnabled = settings.facePrivacyShield !== false;
  const shouldHideFaceVisuals =
    !settings.showCameraPreview ||
    isFullscreen ||
    (privacyShieldEnabled && (isRecording || isExtCamBroadcasting || captureShieldActive));

  // Auto-hide face detection visuals on print, screenshot keys, blur, or OS overlay transitions
  useEffect(() => {
    if (!privacyShieldEnabled) {
      setCaptureShieldActive(false);
      return;
    }

    const triggerTemporaryShield = (durationMs = 2400) => {
      setCaptureShieldActive(true);
      if (captureShieldTimerRef.current) {
        window.clearTimeout(captureShieldTimerRef.current);
      }
      captureShieldTimerRef.current = window.setTimeout(() => {
        setCaptureShieldActive(false);
        captureShieldTimerRef.current = null;
      }, durationMs);
    };

    const handleBeforePrint = () => setCaptureShieldActive(true);
    const handleAfterPrint = () => triggerTemporaryShield(600);
    const handleBlur = () => setCaptureShieldActive(true);
    const handleFocus = () => triggerTemporaryShield(250);
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        setCaptureShieldActive(true);
      } else {
        triggerTemporaryShield(250);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key?.toLowerCase();
      const isPrintScreen = key === 'printscreen';
      const isWinSnip = (e.metaKey || e.ctrlKey) && e.shiftKey && key === 's';
      const isMacShot = e.metaKey && e.shiftKey && (key === '3' || key === '4' || key === '5');
      if (isPrintScreen || isWinSnip || isMacShot) {
        triggerTemporaryShield(2800);
      }
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (captureShieldTimerRef.current) {
        window.clearTimeout(captureShieldTimerRef.current);
        captureShieldTimerRef.current = null;
      }
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [privacyShieldEnabled]);

  // Immediately wipe any lingering landmark dots when hidden
  useEffect(() => {
    if (!shouldHideFaceVisuals) return;
    const pCanvas = previewCanvasRef.current;
    if (!pCanvas) return;
    const pctx = pCanvas.getContext('2d');
    pctx?.clearRect(0, 0, pCanvas.width, pCanvas.height);
  }, [shouldHideFaceVisuals, previewCanvasRef]);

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
    if (!isFullscreen || isSystemPip) return;
    setShowExitHint(true);
    if (exitRevealTimerRef.current) window.clearTimeout(exitRevealTimerRef.current);
    exitRevealTimerRef.current = window.setTimeout(() => {
      setShowExitHint(false);
    }, 2400);
  };

  // Trigger smooth OBS-style canvas transition whenever sceneSwitchSeq increments
  useEffect(() => {
    if (sceneSwitchSeq === lastSceneSwitchSeqRef.current) return;
    lastSceneSwitchSeqRef.current = sceneSwitchSeq;
    const tType = sceneTransition?.type || 'fade';
    const dur = Math.max(80, Math.min(1000, sceneTransition?.durationMs || 320));
    if (tType === 'cut') {
      sceneAnimRef.current.active = false;
      return;
    }
    const mainCanvas = canvasRef.current;
    if (mainCanvas && mainCanvas.width > 0 && mainCanvas.height > 0) {
      if (!prevSceneSnapRef.current) {
        prevSceneSnapRef.current = document.createElement('canvas');
      }
      const snap = prevSceneSnapRef.current;
      snap.width = mainCanvas.width;
      snap.height = mainCanvas.height;
      const sctx = snap.getContext('2d');
      if (sctx) {
        sctx.clearRect(0, 0, snap.width, snap.height);
        sctx.drawImage(mainCanvas, 0, 0);
      }
    }
    sceneAnimRef.current = {
      active: true,
      startedAt: performance.now(),
      durationMs: dur,
      type: tType,
    };
  }, [sceneSwitchSeq, sceneTransition, canvasRef]);

  // Refs so RAF loop never restarts on UI state changes
  const propsRef = useRef({
    avatar,
    expression,
    background,
    customBgImage,
    customFgImage,
    settings,
    activeSource,
    sceneLayers,
    sourceAccessories,
    keepBackgroundRender,
  });
  useEffect(() => {
    propsRef.current = {
      avatar,
      expression,
      background,
      customBgImage,
      customFgImage,
      settings,
      activeSource,
      sceneLayers,
      sourceAccessories,
      keepBackgroundRender,
    };
  }, [
    avatar,
    expression,
    background,
    customBgImage,
    customFgImage,
    settings,
    activeSource,
    sceneLayers,
    sourceAccessories,
    keepBackgroundRender,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let bgTimerId = 0;
    let lastTime = performance.now();
    let lastRenderedAt = 0;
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

    const renderTick = (now: number) => {
      lastRenderedAt = now;
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const {
        avatar: curAvatar,
        expression: curExp,
        background: curBg,
        customBgImage: curBgImg,
        customFgImage: curFgImg,
        settings: curSettings,
        activeSource: curSrc,
        sceneLayers: curSceneLayers,
        sourceAccessories: curSourceAccessories,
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

      const antiStatic = curSettings.antiStaticMotion !== false;
      stepPhysics(physicsRef.current, renderTrack, dt, curSettings.autoBlink, antiStatic);

      const matchedPreset = BACKGROUND_PRESETS.find((b) => b.id === curBg.preset);
      const bgColor =
        curBg.preset === 'transparent'
          ? null
          : curBg.preset === 'custom'
            ? curBg.customColor
            : curBg.preset === 'custom_image'
              ? '#14171F'
              : matchedPreset?.color || '#14171F';
      const bgImageUrl =
        curBg.preset === 'custom_image'
          ? curBgImg || null
          : curBg.preset === 'transparent' || curBg.preset === 'custom'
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
        bgImageUrl,
        {
          scale: curBg.scale,
          offsetX: curBg.offsetX,
          offsetY: curBg.offsetY,
          rotation: curBg.rotation,
        },
        {
          imageUrl: curFgImg,
          visible: curBg.fgVisible && curSceneLayers?.showForeground !== false,
          scale: curBg.fgScale,
          offsetX: curBg.fgOffsetX,
          offsetY: curBg.fgOffsetY,
          rotation: curBg.fgRotation,
          chromaEnabled: curBg.fgChromaEnabled,
          chromaColor: curBg.fgChromaColor,
          chromaSimilarity: curBg.fgChromaSimilarity,
          chromaSmoothness: curBg.fgChromaSmoothness,
          chromaSpill: curBg.fgChromaSpill,
        },
        antiStatic,
        curSceneLayers
          ? {
              showBackground: curSceneLayers.showBackground,
              showAvatar: curSceneLayers.showAvatar,
              avatarOffsetX: curSceneLayers.avatarOffsetX,
              avatarFlipX: curSceneLayers.avatarFlipX,
              bannerVisible: curSceneLayers.bannerVisible,
              bannerText: curSceneLayers.bannerText,
              bannerPosition: curSceneLayers.bannerPosition,
              bannerAccentColor: curAvatar.accessoryColor,
            }
          : undefined,
        curSourceAccessories
      );

      // Composite OBS-style scene transition directly onto canvas (captured by PiP & Recorder)
      const anim = sceneAnimRef.current;
      const snap = prevSceneSnapRef.current;
      if (anim.active && snap && snap.width > 0 && snap.height > 0) {
        const rawP = (now - anim.startedAt) / anim.durationMs;
        if (rawP >= 1) {
          anim.active = false;
        } else {
          // Smooth ease-out cubic
          const eased = 1 - Math.pow(1 - Math.max(0, rawP), 3);
          ctx.save();
          if (anim.type === 'fade') {
            ctx.globalAlpha = 1 - eased;
            ctx.drawImage(snap, 0, 0, canvas.width, canvas.height);
          } else if (anim.type === 'zoom') {
            const scaleOut = 1 + eased * 0.14;
            ctx.globalAlpha = 1 - eased;
            ctx.translate(canvas.width * 0.5, canvas.height * 0.5);
            ctx.scale(scaleOut, scaleOut);
            ctx.drawImage(snap, -canvas.width * 0.5, -canvas.height * 0.5, canvas.width, canvas.height);
          } else if (anim.type === 'slide') {
            ctx.drawImage(snap, -eased * canvas.width, 0, canvas.width, canvas.height);
          }
          ctx.restore();
        }
      }

      fpsFrames += 1;
      if (now - fpsTime >= 750) {
        setRenderFps(Math.round((fpsFrames * 1000) / (now - fpsTime)));
        fpsFrames = 0;
        fpsTime = now;
      }
    };

    const rafLoop = (now: number) => {
      rafId = requestAnimationFrame(rafLoop);
      renderTick(now);
    };

    rafId = requestAnimationFrame(rafLoop);

    // When minimized behind Android Floating Overlay PiP, requestAnimationFrame pauses;
    // keep avatar animations & canvas frames updating smoothly via interval fallback.
    bgTimerId = window.setInterval(() => {
      if (!propsRef.current.keepBackgroundRender) return;
      const now = performance.now();
      if (document.visibilityState === 'hidden' || now - lastRenderedAt >= 48) {
        renderTick(now);
      }
    }, 33);

    return () => {
      cancelAnimationFrame(rafId);
      if (bgTimerId) window.clearInterval(bgTimerId);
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
  const clampedPipSize = Math.max(56, Math.min(240, Math.round(pipSize || 120)));
  const pipInnerScalePct =
    clampedPipSize < 120 ? Math.max(42, Math.round((clampedPipSize / 120) * 100)) : 100;
  const useFramedNativePip =
    isSystemPip && (pipShape === 'square' || pipShape === 'circle' || pipInnerScalePct < 100);
  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const stageElement = (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerDown={(e) => {
        handlePointerMove(e);
        if (isFullscreen) revealExitTemporarily();
      }}
      onDoubleClick={() => {
        if (isFullscreen && !isSystemPip) onToggleFullscreen();
      }}
      onPointerLeave={handlePointerLeave}
      style={
        useFramedNativePip
          ? pipShape === 'square' || pipShape === 'circle'
            ? {
                width: `${pipInnerScalePct}vmin`,
                height: `${pipInnerScalePct}vmin`,
              }
            : {
                width: `${pipInnerScalePct}%`,
                height: `${pipInnerScalePct}%`,
              }
          : undefined
      }
      className={`relative overflow-hidden select-none touch-none ${
        useFramedNativePip
          ? `${
              pipShape === 'circle'
                ? 'rounded-full ring-1 ring-white/20 shadow-2xl'
                : pipShape === 'square'
                  ? 'rounded-xl ring-1 ring-white/20 shadow-2xl'
                  : 'rounded-lg'
            }`
          : 'h-full w-full'
      } ${
        isTransparent && !isFullscreen ? 'bg-checkerboard' : isFullscreen && isTransparent ? 'bg-transparent' : 'bg-surface-deep'
      }`}
    >
      {/* Hidden or PiP video feed for MediaPipe (kept offscreen/opacity-0 so tracking runs silently without being captured) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={
          isCameraActive && !shouldHideFaceVisuals
            ? `face-detection-shield pointer-events-none absolute bottom-2 left-2 z-20 h-18 w-24 rounded-lg border border-white/15 bg-black object-cover shadow-xl sm:h-20 sm:w-28 ${
                settings.mirror ? '-scale-x-100' : ''
              }`
            : 'face-detection-shield pointer-events-none absolute -left-[9999px] h-px w-px opacity-0'
        }
      />
      {isCameraActive && !shouldHideFaceVisuals && (
        <canvas
          ref={previewCanvasRef}
          width={160}
          height={120}
          className="face-detection-shield pointer-events-none absolute bottom-2 left-2 z-20 h-18 w-24 rounded-lg sm:h-20 sm:w-28"
        />
      )}

      {/* Main Avatar Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* TikTok Live Gift Alert Banner (hidden in pure avatar capture mode) */}
      {!isFullscreen && showOverlays && activeGiftAlert && (
        <div className="pointer-events-none absolute left-1/2 top-10 z-30 flex max-w-[88%] -translate-x-1/2 items-center gap-2 rounded-xl border border-accent/50 bg-surface-deep/92 px-2.5 py-1.5 shadow-2xl backdrop-blur-md">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink">
            <Gift className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[10.5px] font-semibold text-white">
              {activeGiftAlert.user} mengirim {activeGiftAlert.giftName} x
              {activeGiftAlert.repeatCount}
            </p>
            <p className="font-mono-num text-[9.5px] text-accent-pale">
              {activeGiftAlert.totalCoins.toLocaleString('id-ID')} koin
            </p>
          </div>
        </div>
      )}

      {/* TikTok Live AI Subtitle or Pinned Comment (hidden in pure avatar capture mode) */}
      {!isFullscreen && showOverlays && stageCaption && (
        <div
          className={`absolute bottom-2 left-1/2 z-30 w-[min(90%,440px)] -translate-x-1/2 rounded-xl border bg-canvas/88 px-3 py-1.5 shadow-2xl backdrop-blur-md ${
            isCameraActive && !shouldHideFaceVisuals
              ? 'sm:bottom-2 sm:left-auto sm:right-2 sm:w-[min(52%,360px)] sm:translate-x-0'
              : ''
          } ${stageCaption.kind === 'pinned' ? 'border-amber-400/40' : 'border-white/12'}`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0 flex-1">
              <p
                className={`truncate text-[9.5px] font-semibold ${
                  stageCaption.kind === 'pinned' ? 'text-amber-300' : 'text-accent-soft'
                }`}
              >
                {stageCaption.label}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#F4F5F7]">
                {stageCaption.text}
              </p>
            </div>
            {stageCaption.kind === 'pinned' && (
              <button
                onClick={onDismissCaption}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9AA0AD] hover:bg-white/10 hover:text-white"
                aria-label="Tutup komentar disematkan"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading overlay while MediaPipe initializes on first camera start */}
      {!isFullscreen && isLoadingModel && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-canvas/60 backdrop-blur-sm">
          <div className="rounded-xl border border-white/10 bg-surface px-4 py-2.5 text-center shadow-2xl">
            <div className="mx-auto mb-2 h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-accent" />
            <p className="text-xs font-medium text-[#F4F5F7]">Menyiapkan pelacak wajah...</p>
            <p className="mt-0.5 text-[10px] text-[#9AA0AD]">
              Unduhan ringan hanya pada pemakaian pertama
            </p>
          </div>
        </div>
      )}

      {/* Subtle top-left readout inside stage (only meaningful real data) */}
      {!isFullscreen && (
        <div className="pointer-events-none absolute left-2 top-2 z-20 flex items-center gap-1.5 rounded-md bg-canvas/65 px-2 py-1 text-[9.5px] font-medium text-[#E2E5EC] backdrop-blur-md">
          {isCameraActive && !shouldHideFaceVisuals && (
            <span
              className={`face-detection-shield h-1.5 w-1.5 rounded-full ${
                faceDetected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
          )}
          <span className="font-mono-num">{renderFps} FPS</span>
          {isCameraActive && !shouldHideFaceVisuals && (
            <span className="face-detection-shield flex items-center gap-1.5">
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
            </span>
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
              <span className="text-[#9AA0AD]">Sentuh arah mata</span>
            </>
          )}
        </div>
      )}

      {/* Recording indicator (hidden in pure avatar capture mode) */}
      {!isFullscreen && isRecording && (
        <div className="absolute right-2 top-11 z-20 flex items-center gap-1.5 rounded-md bg-red-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-lg">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          <span className="font-mono-num">Merekam {formatTime(recordingSeconds)}</span>
        </div>
      )}

      {/* Top-right fullscreen toggle (auto-hidden in pure avatar capture mode) */}
      {!isFullscreen ? (
        <div className="absolute right-2 top-2 z-20 flex items-center">
          <button
            onClick={onToggleFullscreen}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-canvas/65 text-[#F4F5F7] backdrop-blur-md transition-colors hover:bg-canvas/90"
            title="Mode tangkap avatar bersih (Stream)"
            aria-label="Mode tangkap avatar bersih (Stream)"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : !isSystemPip ? (
        <button
          onClick={onToggleFullscreen}
          className={`fixed right-2 top-2 z-30 flex items-center gap-1 rounded-md bg-canvas/75 px-2.5 py-1.5 text-[10.5px] font-medium text-[#F4F5F7] backdrop-blur-md transition-opacity duration-200 ${
            showExitHint ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          title="Keluar mode layar avatar bersih"
          aria-label="Keluar mode layar avatar bersih"
        >
          <Minimize2 className="h-3 w-3" />
          <span>Keluar</span>
        </button>
      ) : null}
    </div>
  );

  if (useFramedNativePip) {
    return (
      <div className="flex h-full w-full items-center justify-center overflow-hidden bg-canvas">
        {stageElement}
      </div>
    );
  }

  return stageElement;
};
