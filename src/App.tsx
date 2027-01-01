import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  PictureInPicture2,
  Radio,
  ScanFace,
  Settings,
  Smile,
  Sparkles,
  UserRound,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { AvatarStage } from './components/AvatarStage';
import { FloatingAvatarPip } from './components/FloatingAvatarPip';
import {
  AvatarPanel,
  BackgroundPanel,
  TrackingPanel,
} from './components/InspectorPanels';
import { ExternalCameraModal, extractExtCamRoomKey } from './components/ExternalCameraModal';
import { ExternalCameraReceiver } from './components/ExternalCameraReceiver';
import { LiveStreamPanel } from './components/LiveStreamPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { DownloadApkModal } from './components/DownloadApkModal';
import { apiUrl, isNativeApk } from './utils/api';
import { setAppRecordingBusy } from './utils/autoUpdate';
import { applyUiTheme, loadStoredUiTheme, UiThemeId } from './utils/theme';
import {
  AVATAR_PRESETS,
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_LIVE_PERSONA,
  DEFAULT_TRACKING_SETTINGS,
  EXPRESSION_OPTIONS,
  generateRoomKey,
} from './data/presets';
import { useAvatarRecorder } from './hooks/useAvatarRecorder';
import { useFaceTracker } from './hooks/useFaceTracker';
import { useSystemPip } from './hooks/useSystemPip';
import { useTikTokLive } from './hooks/useTikTokLive';
import { useWakeLock } from './hooks/useWakeLock';
import {
  AvatarConfig,
  BackgroundConfig,
  ExpressionId,
  LiveGesture,
  LiveMode,
  LivePersona,
  StudioTab,
  TrackingSettings,
} from './types/vtuber';

const STORAGE_KEYS = {
  avatar: 'kirovt_avatar_v1',
  tracking: 'kirovt_tracking_v1',
  background: 'kirovt_bg_v1',
  customBgImage: 'kirovt_bg_image_v1',
  customFgImage: 'kirovt_fg_image_v1',
  persona: 'kirovt_live_persona_v1',
  liveMode: 'kirovt_live_mode_v1',
  expression: 'kirovt_expression_v1',
  activeTab: 'kirovt_active_tab_v1',
  extCamKey: 'kirovt_extcam_key_v1',
};

const VALID_EXPRESSIONS = new Set<ExpressionId>(EXPRESSION_OPTIONS.map((e) => e.id));
const VALID_TABS = new Set<StudioTab>(['stage', 'live', 'avatar', 'tracking', 'background']);

function loadStored<T extends Record<string, any>>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...fallback };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...fallback };
    }
    const result: Record<string, any> = { ...fallback };
    for (const k of Object.keys(fallback)) {
      const defVal = fallback[k];
      const val = (parsed as Record<string, unknown>)[k];
      if (val === undefined || val === null) continue;
      if (typeof defVal === 'string' && typeof val === 'string') {
        result[k] = val;
      } else if (typeof defVal === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        result[k] = val;
      } else if (typeof defVal === 'boolean' && typeof val === 'boolean') {
        result[k] = val;
      }
    }
    return result as T;
  } catch {
    return { ...fallback };
  }
}

function generateExtCamKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = 'ext-';
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function getInitialUrlParams() {
  if (typeof window === 'undefined') {
    return { extCamKey: null as string | null, role: null as string | null, clean: false };
  }
  const sp = new URLSearchParams(window.location.search);
  const rawKey = sp.get('extcam');
  const extCamKey = rawKey ? extractExtCamRoomKey(rawKey) : null;
  const role = sp.get('role');
  const clean = sp.get('clean') === '1';
  return { extCamKey, role, clean };
}

export default function App() {
  const [receiverState, setReceiverState] = useState<{ roomKey: string; clean: boolean } | null>(
    () => {
      const p = getInitialUrlParams();
      if (p.extCamKey && p.role === 'receiver') {
        return { roomKey: p.extCamKey, clean: p.clean };
      }
      return null;
    }
  );

  if (receiverState) {
    return (
      <ExternalCameraReceiver
        roomKey={receiverState.roomKey}
        cleanMode={receiverState.clean}
        onExit={() => {
          setReceiverState(null);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  return (
    <StudioApp
      onEnterReceiver={(roomKey) => {
        setReceiverState({ roomKey, clean: false });
      }}
    />
  );
}

function StudioApp({ onEnterReceiver }: { onEnterReceiver: (roomKey: string) => void }) {
  const [avatar, setAvatar] = useState<AvatarConfig>(() =>
    loadStored(STORAGE_KEYS.avatar, AVATAR_PRESETS[0])
  );
  const [trackingSettings, setTrackingSettings] = useState<TrackingSettings>(() =>
    loadStored(STORAGE_KEYS.tracking, DEFAULT_TRACKING_SETTINGS)
  );
  const [customBgImage, setCustomBgImage] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.customBgImage) || null;
    } catch {
      return null;
    }
  });
  const [customFgImage, setCustomFgImage] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.customFgImage) || null;
    } catch {
      return null;
    }
  });
  const [background, setBackground] = useState<BackgroundConfig>(() => {
    const loaded = loadStored(STORAGE_KEYS.background, DEFAULT_BACKGROUND_CONFIG);
    try {
      if (loaded.preset === 'custom_image' && !localStorage.getItem(STORAGE_KEYS.customBgImage)) {
        return { ...loaded, preset: 'podcast_studio' };
      }
    } catch {
      if (loaded.preset === 'custom_image') {
        return { ...loaded, preset: 'podcast_studio' };
      }
    }
    return loaded;
  });
  const [persona, setPersona] = useState<LivePersona>(() => {
    const loaded = loadStored<LivePersona>(STORAGE_KEYS.persona, {
      ...DEFAULT_LIVE_PERSONA,
      roomKey: generateRoomKey(),
    });
    if (!loaded.roomKey || loaded.roomKey === 'kiro-live-default01') {
      return { ...loaded, roomKey: generateRoomKey() };
    }
    return loaded;
  });
  const [liveMode, setLiveMode] = useState<LiveMode>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.liveMode);
      return raw === 'ai' || raw === 'human' ? raw : 'human';
    } catch {
      return 'human';
    }
  });
  const [expression, setExpression] = useState<ExpressionId>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.expression) as ExpressionId | null;
      return raw && VALID_EXPRESSIONS.has(raw) ? raw : 'neutral';
    } catch {
      return 'neutral';
    }
  });
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.activeTab) as StudioTab | null;
      return raw && VALID_TABS.has(raw) ? raw : 'live';
    } catch {
      return 'live';
    }
  });
  const [mobileSheetTab, setMobileSheetTab] = useState<StudioTab | null>(null);
  const [pipDismissed, setPipDismissed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showExtCamModal, setShowExtCamModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDownloadApkModal, setShowDownloadApkModal] = useState(false);
  const [uiTheme, setUiTheme] = useState<UiThemeId>(() => loadStoredUiTheme());
  const showBrowserApkMenu = !isNativeApk();
  const [showExpressionMenu, setShowExpressionMenu] = useState(false);
  const [showQuickSpeakMenu, setShowQuickSpeakMenu] = useState(false);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [stageQuickSpeakText, setStageQuickSpeakText] = useState('');
  const [mobileEdgeDockOpen, setMobileEdgeDockOpen] = useState(false);
  const isAndroidEdgeMode = isNativeApk();
  const floatingMenuRef = useRef<HTMLDivElement | null>(null);
  const edgeDockTimerRef = useRef<number | null>(null);
  const edgeSwipeStartXRef = useRef<number | null>(null);

  const clearEdgeDockTimer = useCallback(() => {
    if (edgeDockTimerRef.current !== null) {
      window.clearTimeout(edgeDockTimerRef.current);
      edgeDockTimerRef.current = null;
    }
  }, []);

  const scheduleEdgeDockHide = useCallback(() => {
    clearEdgeDockTimer();
    edgeDockTimerRef.current = window.setTimeout(() => {
      setMobileEdgeDockOpen(false);
    }, 4000);
  }, [clearEdgeDockTimer]);

  // Auto-hide floating buttons back to the right edge after inactivity (mobile/Android)
  useEffect(() => {
    if (!mobileEdgeDockOpen) {
      clearEdgeDockTimer();
      return;
    }
    if (showExpressionMenu || showQuickSpeakMenu || showModeMenu) {
      clearEdgeDockTimer();
      return;
    }
    scheduleEdgeDockHide();
    return clearEdgeDockTimer;
  }, [
    mobileEdgeDockOpen,
    showExpressionMenu,
    showQuickSpeakMenu,
    showModeMenu,
    clearEdgeDockTimer,
    scheduleEdgeDockHide,
  ]);

  useEffect(() => {
    if (!showExpressionMenu && !showQuickSpeakMenu && !showModeMenu && !mobileEdgeDockOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        floatingMenuRef.current &&
        !floatingMenuRef.current.contains(e.target as Node)
      ) {
        setShowExpressionMenu(false);
        setShowQuickSpeakMenu(false);
        setShowModeMenu(false);
        setMobileEdgeDockOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowExpressionMenu(false);
        setShowQuickSpeakMenu(false);
        setShowModeMenu(false);
        setMobileEdgeDockOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showExpressionMenu, showQuickSpeakMenu, showModeMenu, mobileEdgeDockOpen]);
  const [extCamKey, setExtCamKey] = useState<string>(() => {
    const p = getInitialUrlParams();
    if (p.extCamKey && p.role === 'sender') return p.extCamKey;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.extCamKey);
      if (saved && /^[a-zA-Z0-9_-]{8,48}$/.test(saved)) return saved;
    } catch {
      // ignore
    }
    return generateExtCamKey();
  });
  const [isExtCamBroadcasting, setIsExtCamBroadcasting] = useState<boolean>(() => {
    const p = getInitialUrlParams();
    return Boolean(p.extCamKey && p.role === 'sender');
  });
  const [extCamReceivers, setExtCamReceivers] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gestureRef = useRef<{ type: LiveGesture; startedAt: number }>({
    type: 'none',
    startedAt: 0,
  });

  const triggerGesture = useCallback((type: LiveGesture) => {
    gestureRef.current = { type, startedAt: performance.now() };
  }, []);

  const tracker = useFaceTracker(trackingSettings);
  const recorder = useAvatarRecorder(canvasRef);
  const systemPip = useSystemPip({
    canvasRef,
    autoPipEnabled: trackingSettings.autoPip,
  });
  const live = useTikTokLive({
    liveMode,
    persona,
    onApplyExpression: setExpression,
    onTriggerGesture: triggerGesture,
  });

  const effectiveFullscreen = isFullscreen || systemPip.isNativePip;

  const isLiveWakeActive =
    live.tiktokStatus.state === 'connected' ||
    live.tiktokStatus.state === 'connecting' ||
    isExtCamBroadcasting ||
    recorder.isRecording ||
    systemPip.isSystemPipActive;
  useWakeLock(isLiveWakeActive);

  useEffect(() => {
    setAppRecordingBusy(recorder.isRecording);
    return () => setAppRecordingBusy(false);
  }, [recorder.isRecording]);

  // Apply chosen UI theme immediately and keep Android system bars matched
  useEffect(() => {
    applyUiTheme(uiTheme, true);
  }, [uiTheme]);

  // Sync optional Android FLAG_SECURE screenshot/screen-recording blocker
  useEffect(() => {
    try {
      window.TaktikinNativeBridge?.setSecureScreen?.(
        Boolean(trackingSettings.androidSecureScreen)
      );
    } catch {
      // ignore if native bridge is unavailable
    }
  }, [trackingSettings.androidSecureScreen]);

  // Keep latest preset snapshot in a ref so we can flush synchronously on app close/background
  const presetSnapshotRef = useRef({
    avatar,
    trackingSettings,
    background,
    customBgImage,
    customFgImage,
    persona,
    liveMode,
    expression,
    activeTab,
    extCamKey,
  });
  presetSnapshotRef.current = {
    avatar,
    trackingSettings,
    background,
    customBgImage,
    customFgImage,
    persona,
    liveMode,
    expression,
    activeTab,
    extCamKey,
  };

  const flushPresetsToStorage = useCallback(() => {
    const snap = presetSnapshotRef.current;
    try {
      localStorage.setItem(STORAGE_KEYS.avatar, JSON.stringify(snap.avatar));
      localStorage.setItem(STORAGE_KEYS.tracking, JSON.stringify(snap.trackingSettings));
      localStorage.setItem(STORAGE_KEYS.background, JSON.stringify(snap.background));
      if (snap.customBgImage) {
        localStorage.setItem(STORAGE_KEYS.customBgImage, snap.customBgImage);
      } else {
        localStorage.removeItem(STORAGE_KEYS.customBgImage);
      }
      if (snap.customFgImage) {
        localStorage.setItem(STORAGE_KEYS.customFgImage, snap.customFgImage);
      } else {
        localStorage.removeItem(STORAGE_KEYS.customFgImage);
      }
      localStorage.setItem(STORAGE_KEYS.persona, JSON.stringify(snap.persona));
      localStorage.setItem(STORAGE_KEYS.liveMode, snap.liveMode);
      localStorage.setItem(STORAGE_KEYS.expression, snap.expression);
      localStorage.setItem(STORAGE_KEYS.activeTab, snap.activeTab);
      localStorage.setItem(STORAGE_KEYS.extCamKey, snap.extCamKey);
    } catch {
      // ignore quota or storage access errors
    }
  }, []);

  // Persist user preferences immediately when changed
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.avatar, JSON.stringify(avatar));
    } catch {
      // ignore quota errors
    }
  }, [avatar]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tracking, JSON.stringify(trackingSettings));
    } catch {
      // ignore quota errors
    }
  }, [trackingSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.background, JSON.stringify(background));
    } catch {
      // ignore quota errors
    }
  }, [background]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.persona, JSON.stringify(persona));
    } catch {
      // ignore quota errors
    }
  }, [persona]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.liveMode, liveMode);
    } catch {
      // ignore quota errors
    }
  }, [liveMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.expression, expression);
    } catch {
      // ignore quota errors
    }
  }, [expression]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeTab, activeTab);
    } catch {
      // ignore quota errors
    }
  }, [activeTab]);

  // Escape exits fullscreen OBS mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  // Persist extCamKey
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.extCamKey, extCamKey);
    } catch {
      // ignore
    }
  }, [extCamKey]);

  // Autosave all presets when the app is closed, hidden, backgrounded, frozen, or unmounted
  useEffect(() => {
    window.__taktikinFlushPresets = flushPresetsToStorage;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPresetsToStorage();
      }
    };
    window.addEventListener('pagehide', flushPresetsToStorage);
    window.addEventListener('beforeunload', flushPresetsToStorage);
    window.addEventListener('freeze', flushPresetsToStorage);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      flushPresetsToStorage();
      if (window.__taktikinFlushPresets === flushPresetsToStorage) {
        delete window.__taktikinFlushPresets;
      }
      window.removeEventListener('pagehide', flushPresetsToStorage);
      window.removeEventListener('beforeunload', flushPresetsToStorage);
      window.removeEventListener('freeze', flushPresetsToStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPresetsToStorage]);

  // Live sender refs for zero-re-render streaming loop
  const liveSnapshotRef = useRef({
    avatar,
    expression,
    background,
    autoBlink: trackingSettings.autoBlink,
    antiStaticMotion: trackingSettings.antiStaticMotion,
    giftAlert: live.activeGiftAlert,
    caption: live.stageCaption,
    showOverlays: persona.showOverlays,
  });
  const pushImmediateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    liveSnapshotRef.current = {
      avatar,
      expression,
      background,
      autoBlink: trackingSettings.autoBlink,
      antiStaticMotion: trackingSettings.antiStaticMotion,
      giftAlert: live.activeGiftAlert,
      caption: live.stageCaption,
      showOverlays: persona.showOverlays,
    };
    // Immediately dispatch updated feature state (name, color, expression, bg, caption, gift)
    pushImmediateRef.current?.();
  }, [
    avatar,
    expression,
    background,
    trackingSettings.autoBlink,
    trackingSettings.antiStaticMotion,
    live.activeGiftAlert,
    live.stageCaption,
    persona.showOverlays,
  ]);

  // Accelerated real-time push: <1ms local BroadcastChannel + instant event-driven ~30Hz HTTP relay
  useEffect(() => {
    if (!isExtCamBroadcasting) {
      pushImmediateRef.current = null;
      setExtCamReceivers(0);
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let dirtyQueued = false;
    let timer = 0;
    let activeAbort: AbortController | null = null;
    let channel: BroadcastChannel | null = null;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(`kirovt_extcam_${extCamKey}`);
      } catch {
        channel = null;
      }
    }

    const buildPayload = () => {
      const snap = liveSnapshotRef.current;
      return {
        ts: Date.now(),
        roomKey: extCamKey,
        tracking: tracker.trackingRef.current,
        avatar: snap.avatar,
        expression: snap.expression,
        background: snap.background,
        autoBlink: snap.autoBlink,
        antiStaticMotion: snap.antiStaticMotion,
        giftAlert: snap.showOverlays ? snap.giftAlert : undefined,
        caption: snap.showOverlays ? snap.caption : undefined,
      };
    };

    const pushFrame = async (force = false) => {
      if (cancelled) return;
      const payload = buildPayload();

      // Instant sub-millisecond delivery to receiver/OBS tabs on the same device
      try {
        channel?.postMessage(payload);
      } catch {
        // ignore closed channel
      }

      if (inFlight) {
        if (force) dirtyQueued = true;
        return;
      }

      inFlight = true;
      dirtyQueued = false;
      const controller = new AbortController();
      activeAbort = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 1800);

      try {
        const res = await fetch(apiUrl('/api/extcam/push'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          signal: controller.signal,
          body: JSON.stringify(payload),
        });
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (typeof data.receivers === 'number') setExtCamReceivers(data.receivers);
        }
      } catch {
        // ignore transient network blip or timeout
      } finally {
        window.clearTimeout(timeoutId);
        if (activeAbort === controller) activeAbort = null;
        inFlight = false;
        if (dirtyQueued && !cancelled) {
          dirtyQueued = false;
          void pushFrame(false);
        }
      }
    };

    pushImmediateRef.current = () => {
      void pushFrame(true);
    };

    void pushFrame(true);
    timer = window.setInterval(() => {
      void pushFrame(false);
    }, 33);

    return () => {
      cancelled = true;
      pushImmediateRef.current = null;
      activeAbort?.abort();
      window.clearInterval(timer);
      try {
        channel?.close();
      } catch {
        // ignore
      }
    };
  }, [isExtCamBroadcasting, extCamKey, tracker.trackingRef]);

  const handleToggleCamera = () => {
    if (tracker.isCameraActive || tracker.isAudioActive) {
      tracker.stopTracking();
    } else {
      tracker.startTracking('camera_audio');
    }
  };

  const handleUpdateAvatar = (patch: Partial<AvatarConfig>) => {
    setAvatar((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateTracking = (patch: Partial<TrackingSettings>) => {
    setTrackingSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateBackground = (patch: Partial<BackgroundConfig>) => {
    setBackground((prev) => ({ ...prev, ...patch }));
  };

  const handleSetCustomBgImage = (dataUrl: string | null): boolean => {
    let persisted = true;
    try {
      if (dataUrl) {
        localStorage.setItem(STORAGE_KEYS.customBgImage, dataUrl);
      } else {
        localStorage.removeItem(STORAGE_KEYS.customBgImage);
      }
    } catch {
      persisted = false;
    }
    setCustomBgImage(dataUrl);
    if (dataUrl) {
      setBackground((prev) => ({
        ...prev,
        preset: 'custom_image',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
      }));
    } else {
      setBackground((prev) =>
        prev.preset === 'custom_image' ? { ...prev, preset: 'podcast_studio' } : prev
      );
    }
    return persisted;
  };

  const handleSetCustomFgImage = (dataUrl: string | null): boolean => {
    let persisted = true;
    try {
      if (dataUrl) {
        localStorage.setItem(STORAGE_KEYS.customFgImage, dataUrl);
      } else {
        localStorage.removeItem(STORAGE_KEYS.customFgImage);
      }
    } catch {
      persisted = false;
    }
    setCustomFgImage(dataUrl);
    if (dataUrl) {
      setBackground((prev) => ({
        ...prev,
        fgVisible: true,
        fgScale: 1,
        fgOffsetX: 0,
        fgOffsetY: 0,
        fgRotation: 0,
      }));
    }
    return persisted;
  };

  const handleUpdatePersona = (patch: Partial<LivePersona>) => {
    setPersona((prev) => ({ ...prev, ...patch }));
  };

  const handleMobileTabClick = (tab: StudioTab) => {
    setPipDismissed(false);
    if (tab === 'stage') {
      setMobileSheetTab(null);
      setActiveTab('stage');
    } else {
      setActiveTab(tab);
      setMobileSheetTab((prev) => (prev === tab ? null : tab));
    }
  };

  const showAutoPip =
    !effectiveFullscreen && mobileSheetTab !== null && trackingSettings.autoPip && !pipDismissed;

  const isStreamingActive = tracker.isCameraActive || tracker.isAudioActive;

  const renderPanelContent = (tab: StudioTab) => {
    if (tab === 'live') {
      return (
        <LiveStreamPanel
          liveMode={liveMode}
          persona={persona}
          events={live.events}
          stats={live.stats}
          isAiBusy={live.isAiBusy}
          isSpeaking={live.isSpeaking}
          aiError={live.aiError}
          sseConnected={live.sseConnected}
          availableVoices={live.availableVoices}
          tiktokStatus={live.tiktokStatus}
          onChangeMode={setLiveMode}
          onUpdatePersona={handleUpdatePersona}
          onRefreshVoices={live.refreshVoices}
          onPreviewVoice={live.previewVoice}
          onConnectTikTok={live.connectByUsername}
          onDisconnectTikTok={live.disconnectTikTok}
          onReconnectServer={live.reconnectServer}
          onEnqueueEvent={live.enqueueEvent}
          onReplyWithAi={live.replyManuallyWithAi}
          onSpeakCustomMessage={live.speakCustomMessage}
          onGreetViewer={live.greetViewer}
          onPinComment={live.pinCommentToStage}
          onReadAloud={live.readEventAloud}
          onMarkRead={live.markEventRead}
          onStopSpeaking={live.stopSpeaking}
          onClearEvents={live.clearEvents}
          onClearAiError={live.clearAiError}
          onQuickReaction={(exp, gesture) => {
            live.cancelAutoExpressionReset();
            setExpression(exp);
            triggerGesture(gesture);
          }}
        />
      );
    }
    if (tab === 'tracking') {
      return (
        <TrackingPanel
          settings={trackingSettings}
          activeSource={tracker.activeSource}
          isCameraActive={tracker.isCameraActive}
          isAudioActive={tracker.isAudioActive}
          audioLevel={tracker.audioLevel}
          cameraMouthLevel={tracker.cameraMouthLevel}
          calibrationStatus={tracker.calibrationStatus}
          isCalibrated={tracker.isCalibrated}
          isMouthCalibrated={tracker.isMouthCalibrated}
          errorMessage={tracker.errorMessage}
          onUpdateSettings={handleUpdateTracking}
          onStartTracking={tracker.startTracking}
          onCalibrate={tracker.calibrateCenter}
          onCalibrateMouthOpen={tracker.calibrateMouthOpen}
          onResetCalibration={tracker.resetCalibration}
          onClearError={tracker.clearError}
        />
      );
    }
    if (tab === 'background') {
      return (
        <BackgroundPanel
          background={background}
          customBgImage={customBgImage}
          customFgImage={customFgImage}
          isRecording={recorder.isRecording}
          recordingSeconds={recorder.recordingSeconds}
          recordError={recorder.recordError}
          isExtCamBroadcasting={isExtCamBroadcasting}
          extCamReceivers={extCamReceivers}
          onOpenExtCam={() => setShowExtCamModal(true)}
          onOpenDownloadApk={showBrowserApkMenu ? () => setShowDownloadApkModal(true) : undefined}
          onChange={handleUpdateBackground}
          onSaveBackground={flushPresetsToStorage}
          onSetCustomBgImage={handleSetCustomBgImage}
          onSetCustomFgImage={handleSetCustomFgImage}
          onSnapshot={() => recorder.takeSnapshot(avatar.name.trim() || 'Avatar')}
          onToggleRecord={() => recorder.toggleRecording(avatar.name.trim() || 'Avatar')}
        />
      );
    }
    return (
      <AvatarPanel
        avatar={avatar}
        hostName={persona.hostName}
        onChange={handleUpdateAvatar}
        onSyncHostName={(nextName) => handleUpdatePersona({ hostName: nextName })}
        onSelectPreset={(preset) => {
          const wasSynced =
            avatar.name.trim().toLowerCase() === persona.hostName.trim().toLowerCase();
          setAvatar({ ...preset });
          if (wasSynced) {
            handleUpdatePersona({ hostName: preset.name });
          }
        }}
      />
    );
  };

  const panelTitle: Record<StudioTab, string> = {
    stage: 'Kustom Avatar',
    live: 'Live Stream TikTok',
    avatar: 'Kustom Avatar',
    tracking: 'Kamera',
    background: 'Latar & Ekspor',
  };

  const navItems: {
    id: StudioTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'stage',
      label: 'Panggung',
      shortLabel: 'Panggung',
      icon: <Sparkles className="h-[20px] w-[20px]" />,
    },
    {
      id: 'live',
      label: 'Live TikTok',
      shortLabel: 'Live',
      icon: <Radio className="h-[20px] w-[20px]" />,
    },
    {
      id: 'avatar',
      label: 'Avatar',
      shortLabel: 'Avatar',
      icon: <UserRound className="h-[20px] w-[20px]" />,
    },
    {
      id: 'tracking',
      label: 'Kamera',
      shortLabel: 'Kamera',
      icon: <Camera className="h-[20px] w-[20px]" />,
    },
    {
      id: 'background',
      label: 'Latar',
      shortLabel: 'Latar',
      icon: <ImageIcon className="h-[20px] w-[20px]" />,
    },
  ];

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-[#F4F5F7]">
      {/* Hidden video element used to stream avatar canvas into browser Picture-in-Picture */}
      <video
        ref={systemPip.pipVideoRef}
        muted
        playsInline
        className="pointer-events-none fixed -left-[9999px] h-px w-px opacity-0"
      />
      {!effectiveFullscreen && <OfflineIndicator />}

      {/* Top Navigation Bar (Compact 52px, 3-zone contract) */}
      {!effectiveFullscreen && (
        <header className="z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-canvas/95 px-3 backdrop-blur-md sm:gap-4 sm:px-4 lg:gap-8 lg:px-6">
          {/* Zone 1: Brand wordmark */}
          <span className="font-display text-lg font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0">
            Taktikin
          </span>

          {/* Zone 2: Desktop single-line tab nav */}
          <nav
            aria-label="Navigasi Studio"
            className="hidden items-center gap-6 text-sm font-medium lg:flex"
          >
            {navItems.map((item) => {
              const active = !showSettingsModal && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-3 transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-[#9AA0AD] hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-accent" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              aria-label="Setting"
              title="Setting"
              className={`relative py-3 transition-colors whitespace-nowrap shrink-0 ${
                showSettingsModal ? 'text-white' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              Setting
              {showSettingsModal && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-accent" />
              )}
            </button>
          </nav>

          {/* Zone 3: Floating PiP, browser APK download & Primary camera action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {systemPip.canUseSystemPip && (
              <button
                type="button"
                onClick={() => void systemPip.toggleSystemPip()}
                className={`inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border transition-colors shrink-0 active:scale-[0.98] ${
                  systemPip.isSystemPipActive
                    ? 'border-accent/60 bg-accent/18 text-accent-soft'
                    : 'border-white/15 bg-white/8 text-[#F4F5F7] hover:border-accent/60 hover:bg-accent/15 hover:text-white'
                }`}
                title="PiP di atas aplikasi lain"
                aria-label="PiP di atas aplikasi lain"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}
            {showBrowserApkMenu && (
              <button
                type="button"
                onClick={() => setShowDownloadApkModal(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2.5 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-white whitespace-nowrap shrink-0 active:scale-[0.98] sm:px-3"
                title="Download Aplikasi Android (APK)"
                aria-label="Download APK Android"
              >
                <Download className="h-3.5 w-3.5 text-accent" />
                <span className="sm:hidden">APK</span>
                <span className="hidden sm:inline">Download APK</span>
              </button>
            )}
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              onClick={handleToggleCamera}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 active:scale-[0.98] sm:gap-2 sm:px-3.5 ${
                isStreamingActive
                  ? 'bg-surface-hover text-white hover:bg-[#353B48]'
                  : 'bg-accent text-accent-ink hover:bg-accent-hover'
              }`}
            >
              {isStreamingActive ? (
                <>
                  <CameraOff className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  <span className="sm:hidden">Kamera</span>
                  <span className="hidden sm:inline">Aktifkan Kamera</span>
                </>
              )}
            </button>
          </div>
        </header>
      )}

      {/* Inline error toast banner if browser/device blocks PiP */}
      {!effectiveFullscreen && systemPip.pipError && (
        <div className="z-20 flex items-center justify-between gap-3 border-b border-amber-400/20 bg-amber-500/12 px-4 py-2 text-xs text-amber-100">
          <span className="truncate">{systemPip.pipError}</span>
          <button
            onClick={systemPip.clearPipError}
            className="text-amber-200/80 hover:text-white shrink-0"
            aria-label="Tutup pesan PiP"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Inline error toast banner if camera fails while sheet is closed */}
      {!effectiveFullscreen &&
        tracker.errorMessage &&
        mobileSheetTab !== 'tracking' &&
        activeTab !== 'tracking' && (
          <div className="z-20 flex items-center justify-between gap-3 border-b border-amber-400/20 bg-amber-500/12 px-4 py-2 text-xs text-amber-100">
            <span className="truncate">{tracker.errorMessage}</span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => {
                  setActiveTab('tracking');
                  setMobileSheetTab('tracking');
                }}
                className="font-semibold text-amber-300 underline"
              >
                Atur
              </button>
              <button
                onClick={tracker.clearError}
                className="text-amber-200/80 hover:text-white"
                aria-label="Tutup pesan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left / Main Stage Column */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1 overflow-x-hidden">
            <AvatarStage
              canvasRef={canvasRef}
              videoRef={tracker.videoRef}
              previewCanvasRef={tracker.previewCanvasRef}
              trackingRef={tracker.trackingRef}
              aiSpeakingRef={live.aiSpeakingRef}
              gestureRef={gestureRef}
              avatar={avatar}
              expression={expression}
              background={background}
              customBgImage={customBgImage}
              customFgImage={customFgImage}
              settings={trackingSettings}
              activeSource={tracker.activeSource}
              isCameraActive={tracker.isCameraActive}
              isLoadingModel={tracker.isLoadingModel}
              faceDetected={tracker.faceDetected}
              trackingFps={tracker.trackingFps}
              calibrationStatus={tracker.calibrationStatus}
              isFullscreen={effectiveFullscreen}
              isSystemPip={systemPip.isNativePip}
              isRecording={recorder.isRecording}
              recordingSeconds={recorder.recordingSeconds}
              isExtCamBroadcasting={isExtCamBroadcasting}
              showOverlays={persona.showOverlays}
              activeGiftAlert={live.activeGiftAlert}
              stageCaption={live.stageCaption}
              onDismissCaption={live.clearCaption}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              onSnapshot={() => recorder.takeSnapshot(avatar.name.trim() || 'Avatar')}
              onToggleRecord={() => recorder.toggleRecording(avatar.name.trim() || 'Avatar')}
              onCalibrate={tracker.calibrateCenter}
              onOpenExtCam={() => setShowExtCamModal(true)}
            />

            {/* Round frosted-glass Mode, Bicara Cepat & Ekspresi floating buttons & popovers
                (Auto-hides to right edge when unused on mobile web & Android APK only) */}
            {!effectiveFullscreen && (() => {
              const dockVisible =
                mobileEdgeDockOpen || showModeMenu || showQuickSpeakMenu || showExpressionMenu;
              const hasActiveState =
                liveMode === 'ai' || live.isSpeaking || expression !== 'neutral';
              return (
                <div
                  ref={floatingMenuRef}
                  className={`absolute bottom-3 z-20 flex flex-col items-end gap-2 ${
                    isAndroidEdgeMode ? 'right-0' : 'right-0 lg:right-3'
                  }`}
                >
                  {showModeMenu && (
                    <div
                      role="menu"
                      aria-label="Pilih mode siaran"
                      className={`w-[196px] rounded-2xl border border-white/15 bg-[#12151C]/75 p-2 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-3' : 'mr-3 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between px-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          Mode Live
                        </span>
                        <span className="text-[10px] text-accent-soft">
                          {liveMode === 'ai' ? 'AI' : 'Human'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={liveMode === 'ai'}
                          onClick={() => {
                            setLiveMode('ai');
                            setShowModeMenu(false);
                          }}
                          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
                            liveMode === 'ai'
                              ? 'bg-accent text-accent-ink shadow-sm'
                              : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          <Bot className="h-3.5 w-3.5 shrink-0" />
                          <span>Mode AI</span>
                        </button>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={liveMode === 'human'}
                          onClick={() => {
                            setLiveMode('human');
                            setShowModeMenu(false);
                          }}
                          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
                            liveMode === 'human'
                              ? 'bg-accent text-accent-ink shadow-sm'
                              : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          <UserRound className="h-3.5 w-3.5 shrink-0" />
                          <span>Human</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {showQuickSpeakMenu && (
                    <div
                      role="menu"
                      aria-label="Bicara cepat ke penonton"
                      className={`w-[min(264px,calc(100vw-24px))] rounded-2xl border border-white/15 bg-[#12151C]/75 p-2 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-3' : 'mr-3 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
                        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          <Zap className="h-3 w-3 text-accent" />
                          <span>Bicara Cepat</span>
                        </span>
                        {live.isSpeaking && (
                          <button
                            type="button"
                            onClick={live.stopSpeaking}
                            className="text-[10px] font-semibold text-accent-soft hover:text-white"
                          >
                            Hentikan
                          </button>
                        )}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const cleaned = stageQuickSpeakText.trim();
                          if (!cleaned) return;
                          live.speakCustomMessage(cleaned, {
                            expression: 'happy',
                            gesture: 'nod',
                          });
                          setStageQuickSpeakText('');
                        }}
                        className="mb-1.5 flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={stageQuickSpeakText}
                          maxLength={200}
                          onChange={(e) => setStageQuickSpeakText(e.target.value)}
                          placeholder="Ketik ucapan..."
                          aria-label="Ketik ucapan untuk penonton"
                          className="h-9 min-w-0 flex-1 rounded-xl border border-white/12 bg-canvas/70 px-2.5 text-[11px] text-white placeholder:text-[#8E96A4] focus:border-accent focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!stageQuickSpeakText.trim()}
                          aria-label="Ucapkan"
                          title="Ucapkan"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink shadow-sm transition-colors hover:bg-accent-hover active:scale-95 disabled:opacity-45"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      </form>

                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          {
                            label: 'Sapa Baru',
                            text: 'Halo sobat semua yang baru gabung! Makasih udah mampir, santuy bareng yuk.',
                            exp: 'happy' as ExpressionId,
                            gesture: 'wave' as LiveGesture,
                          },
                          {
                            label: 'Makasih Gift',
                            text: 'Waduh, makasih banyak buat yang udah kirim gift! Semoga rezekinya makin lancar!',
                            exp: 'surprised' as ExpressionId,
                            gesture: 'bounce' as LiveGesture,
                          },
                          {
                            label: 'Tap Layar',
                            text: 'Yang lagi nonton yuk bantu tap-tap layar dan follow dulu biar live makin rame!',
                            exp: 'wink' as ExpressionId,
                            gesture: 'bounce' as LiveGesture,
                          },
                          {
                            label: persona.slogan?.trim() ? 'Slogan' : 'Ajak Ngobrol',
                            text:
                              persona.slogan?.trim() ||
                              'Malam masih panjang nih, cerita yuk di kolom komentar!',
                            exp: 'happy' as ExpressionId,
                            gesture: 'nod' as LiveGesture,
                          },
                        ].map((q) => (
                          <button
                            key={q.label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              live.speakCustomMessage(q.text, {
                                expression: q.exp,
                                gesture: q.gesture,
                              });
                              setShowQuickSpeakMenu(false);
                            }}
                            className="min-h-[34px] truncate rounded-xl border border-white/10 bg-white/8 px-2 text-[11px] font-medium text-[#E4E7EC] transition-colors hover:bg-white/15 hover:text-white active:scale-95"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showExpressionMenu && (
                    <div
                      role="menu"
                      aria-label="Pilih ekspresi"
                      className={`w-[188px] rounded-2xl border border-white/15 bg-[#12151C]/75 p-2 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-3' : 'mr-3 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between px-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          Ekspresi
                        </span>
                        <span className="text-[10px] text-accent-soft">
                          {EXPRESSION_OPTIONS.find((e) => e.id === expression)?.label || 'Normal'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {EXPRESSION_OPTIONS.map((exp) => {
                          const active = expression === exp.id;
                          return (
                            <button
                              key={exp.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => {
                                live.cancelAutoExpressionReset();
                                setExpression(exp.id);
                                setShowExpressionMenu(false);
                              }}
                              className={`min-h-[34px] rounded-xl px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
                                exp.id === 'neutral' ? 'col-span-2' : ''
                              } ${
                                active
                                  ? 'bg-accent text-accent-ink shadow-sm'
                                  : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                              }`}
                            >
                              {exp.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Row containing the two round frosted buttons + edge handle (mobile/Android) */}
                  <div className="relative flex items-center">
                    {/* Edge reveal handle tab — shown only when tucked on mobile/Android */}
                    <button
                      type="button"
                      onClick={() => setMobileEdgeDockOpen(true)}
                      onTouchStart={(e) => {
                        edgeSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
                      }}
                      onTouchEnd={(e) => {
                        const startX = edgeSwipeStartXRef.current;
                        const endX = e.changedTouches[0]?.clientX ?? null;
                        edgeSwipeStartXRef.current = null;
                        if (startX !== null && endX !== null && startX - endX > 18) {
                          setMobileEdgeDockOpen(true);
                        }
                      }}
                      aria-label="Tampilkan tombol cepat"
                      title="Tampilkan Bicara Cepat & Ekspresi"
                      className={`absolute bottom-0 right-0 flex h-12 w-6 items-center justify-center rounded-l-full border border-r-0 border-white/20 bg-canvas/45 text-[#E4E7EC] shadow-lg backdrop-blur-md transition-all duration-300 ease-out active:scale-95 ${
                        isAndroidEdgeMode ? '' : 'lg:hidden'
                      } ${
                        dockVisible
                          ? 'pointer-events-none translate-x-full opacity-0'
                          : 'pointer-events-auto translate-x-0 opacity-100'
                      }`}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      {hasActiveState && (
                        <span
                          className="absolute left-1.5 top-2 h-1.5 w-1.5 rounded-full bg-accent"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {/* Floating button pair — slides neatly off right edge on mobile/Android */}
                    <div
                      onTouchStart={(e) => {
                        edgeSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
                      }}
                      onTouchEnd={(e) => {
                        const startX = edgeSwipeStartXRef.current;
                        const endX = e.changedTouches[0]?.clientX ?? null;
                        edgeSwipeStartXRef.current = null;
                        if (startX !== null && endX !== null && endX - startX > 28) {
                          setShowExpressionMenu(false);
                          setShowQuickSpeakMenu(false);
                          setShowModeMenu(false);
                          setMobileEdgeDockOpen(false);
                        }
                      }}
                      className={`flex items-center gap-2 transition-all duration-300 ease-out ${
                        isAndroidEdgeMode
                          ? dockVisible
                            ? 'translate-x-0 opacity-100 pointer-events-auto'
                            : 'translate-x-full opacity-0 pointer-events-none'
                          : dockVisible
                            ? 'translate-x-0 opacity-100 pointer-events-auto'
                            : 'translate-x-full opacity-0 pointer-events-none lg:translate-x-0 lg:opacity-100 lg:pointer-events-auto'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMobileEdgeDockOpen(true);
                          setShowQuickSpeakMenu(false);
                          setShowExpressionMenu(false);
                          setShowModeMenu((prev) => !prev);
                        }}
                        aria-expanded={showModeMenu}
                        aria-label="Mode Live"
                        title={`Mode Live: ${liveMode === 'ai' ? 'Mode AI' : 'Mode Human'}`}
                        className={`relative flex h-12 w-12 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                          showModeMenu || liveMode === 'ai'
                            ? 'border-accent/65 bg-canvas/55 text-white'
                            : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                        }`}
                      >
                        {liveMode === 'ai' ? (
                          <Bot className="h-5 w-5" />
                        ) : (
                          <UserRound className="h-5 w-5" />
                        )}
                        <span
                          className={`absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-canvas/70 ${
                            liveMode === 'ai' ? 'bg-accent' : 'bg-emerald-400'
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileEdgeDockOpen(true);
                          setShowModeMenu(false);
                          setShowExpressionMenu(false);
                          setShowQuickSpeakMenu((prev) => !prev);
                        }}
                        aria-expanded={showQuickSpeakMenu}
                        aria-label="Bicara Cepat"
                        title="Bicara Cepat ke Penonton"
                        className={`relative flex h-12 w-12 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                          showQuickSpeakMenu || live.isSpeaking
                            ? 'border-accent/65 bg-canvas/55 text-white'
                            : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                        }`}
                      >
                        <Zap className="h-5 w-5" />
                        {live.isSpeaking && (
                          <span
                            className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas/70"
                            aria-hidden="true"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMobileEdgeDockOpen(true);
                          setShowModeMenu(false);
                          setShowQuickSpeakMenu(false);
                          setShowExpressionMenu((prev) => !prev);
                        }}
                        aria-expanded={showExpressionMenu}
                        aria-label="Ekspresi"
                        title={`Ekspresi: ${EXPRESSION_OPTIONS.find((e) => e.id === expression)?.label || 'Normal'}`}
                        className={`relative flex h-12 w-12 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                          showExpressionMenu || expression !== 'neutral'
                            ? 'border-accent/65 bg-canvas/55 text-white'
                            : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                        }`}
                      >
                        <Smile className="h-5 w-5" />
                        {expression !== 'neutral' && (
                          <span
                            className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas/70"
                            aria-hidden="true"
                          />
                        )}
                      </button>

                      {/* Edge tuck button — mobile/Android only */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowModeMenu(false);
                          setShowExpressionMenu(false);
                          setShowQuickSpeakMenu(false);
                          setMobileEdgeDockOpen(false);
                        }}
                        aria-label="Sembunyikan tombol cepat"
                        title="Sembunyikan ke samping"
                        className={`flex h-10 w-6 items-center justify-center rounded-l-full border border-r-0 border-white/20 bg-canvas/40 text-[#C8CDD8] shadow-md backdrop-blur-md transition-colors hover:bg-canvas/60 hover:text-white active:scale-95 ${
                          isAndroidEdgeMode ? '' : 'lg:hidden'
                        }`}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Spacer for fixed mobile bottom tab bar */}
          {!effectiveFullscreen && <div className="h-16 shrink-0 lg:hidden pb-safe" />}
        </main>

        {/* Desktop Right Inspector Dock */}
        {!effectiveFullscreen && (
          <aside className="hidden w-[380px] shrink-0 flex-col border-l border-white/8 bg-surface lg:flex">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/8 px-5">
              <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
                {panelTitle[activeTab]}
              </h2>
              <span className="text-xs text-[#6C7280]">
                {activeTab === 'live'
                  ? liveMode === 'ai'
                    ? 'Mode AI'
                    : 'Mode Human'
                  : avatar.name.trim() || 'Avatar'}
              </span>
            </div>
            <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {renderPanelContent(activeTab)}
            </div>
          </aside>
        )}
      </div>

      {/* Auto Floating PiP when mobile menu sheet covers the avatar */}
      {showAutoPip && (
        <FloatingAvatarPip
          sourceCanvasRef={canvasRef}
          isLiveActive={isStreamingActive || liveMode === 'ai'}
          isSpeaking={live.isSpeaking}
          hasGiftAlert={Boolean(live.activeGiftAlert)}
          label={avatar.name.trim() || 'Avatar'}
          canUseSystemPip={systemPip.canUseSystemPip}
          isSystemPipActive={systemPip.isSystemPipActive}
          onEnterSystemPip={() => void systemPip.toggleSystemPip()}
          onExpandToStage={() => {
            setMobileSheetTab(null);
            setActiveTab('stage');
          }}
          onDismiss={() => setPipDismissed(true)}
        />
      )}

      {/* Mobile Slide-Up Bottom Sheet */}
      {!effectiveFullscreen && mobileSheetTab && (
        <div className="fixed inset-x-0 bottom-16 z-30 flex max-h-[60vh] flex-col rounded-t-3xl border-t border-white/10 bg-surface/98 shadow-2xl backdrop-blur-lg lg:hidden">
          <div className="flex shrink-0 flex-col items-center border-b border-white/8 px-4 pb-3 pt-2.5">
            <div className="mb-2 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex w-full items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
                {panelTitle[mobileSheetTab]}
              </h2>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    if (!trackingSettings.autoPip) {
                      handleUpdateTracking({ autoPip: true });
                      setPipDismissed(false);
                    } else if (pipDismissed) {
                      setPipDismissed(false);
                    } else {
                      setPipDismissed(true);
                    }
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                    showAutoPip
                      ? 'bg-accent/15 text-accent-soft'
                      : 'text-[#9AA0AD] hover:bg-white/8 hover:text-white'
                  }`}
                  aria-label={showAutoPip ? 'Sembunyikan PiP' : 'Tampilkan PiP'}
                  title={showAutoPip ? 'Sembunyikan PiP' : 'Tampilkan PiP'}
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setMobileSheetTab(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9AA0AD] hover:bg-white/8 hover:text-white"
                  aria-label="Tutup panel"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
          <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {renderPanelContent(mobileSheetTab)}
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      {!effectiveFullscreen && (
        <nav
          aria-label="Navigasi Bawah"
          className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-6 items-center border-t border-white/8 bg-canvas/95 backdrop-blur-md lg:hidden pb-safe"
        >
          {navItems.map((item) => {
            const active =
              !showSettingsModal &&
              (item.id === 'stage' ? mobileSheetTab === null : mobileSheetTab === item.id);
            return (
              <button
                key={item.id}
                onClick={() => handleMobileTabClick(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 px-0.5 transition-colors ${
                  active ? 'text-accent' : 'text-[#9AA0AD] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="max-w-full truncate text-[10px] font-medium tracking-tight">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            aria-label="Setting"
            title="Setting"
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 px-0.5 transition-colors ${
              showSettingsModal ? 'text-accent' : 'text-[#9AA0AD] hover:text-white'
            }`}
          >
            <Settings className="h-[20px] w-[20px]" />
            <span className="max-w-full truncate text-[10px] font-medium tracking-tight">
              Setting
            </span>
          </button>
        </nav>
      )}
      {/* External Camera QR Pairing & Scanner Modal */}
      {!effectiveFullscreen && showExtCamModal && (
        <ExternalCameraModal
          roomKey={extCamKey}
          isBroadcasting={isExtCamBroadcasting}
          receiverCount={extCamReceivers}
          onClose={() => setShowExtCamModal(false)}
          onSetBroadcasting={setIsExtCamBroadcasting}
          onConnectRoomKey={(nextKey, startBroadcast) => {
            setExtCamKey(nextKey);
            if (startBroadcast) setIsExtCamBroadcasting(true);
          }}
          onRegenerateKey={() => setExtCamKey(generateExtCamKey())}
          onOpenReceiverPreview={() => {
            setShowExtCamModal(false);
            onEnterReceiver(extCamKey);
          }}
        />
      )}

      {/* Setting Modal (Tema UI, Privasi Deteksi Wajah, PiP, Bridge TikTok Live & Server / Update Otomatis) */}
      {!effectiveFullscreen && showSettingsModal && (
        <SettingsModal
          roomKey={persona.roomKey}
          uiTheme={uiTheme}
          trackingSettings={trackingSettings}
          canUseSystemPip={systemPip.canUseSystemPip}
          isSystemPipActive={systemPip.isSystemPipActive}
          onEnterSystemPip={() => void systemPip.toggleSystemPip()}
          onChangeUiTheme={setUiTheme}
          onUpdateTracking={handleUpdateTracking}
          onRegenerateRoomKey={() => handleUpdatePersona({ roomKey: generateRoomKey() })}
          onReconnectServer={live.reconnectServer}
          onOpenDownloadApk={
            showBrowserApkMenu
              ? () => {
                  setShowSettingsModal(false);
                  setShowDownloadApkModal(true);
                }
              : undefined
          }
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* Download APK Modal (Browser visitors only) */}
      {!effectiveFullscreen && showBrowserApkMenu && showDownloadApkModal && (
        <DownloadApkModal onClose={() => setShowDownloadApkModal(false)} />
      )}
    </div>
  );
}
