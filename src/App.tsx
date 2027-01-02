import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  LayoutGrid,
  PictureInPicture2,
  Radio,
  Save,
  ScanFace,
  Settings,
  SlidersHorizontal,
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
  TrackingPanel,
} from './components/InspectorPanels';
import { ExternalCameraModal, extractExtCamRoomKey } from './components/ExternalCameraModal';
import { ExternalCameraReceiver } from './components/ExternalCameraReceiver';
import { LiveStreamPanel } from './components/LiveStreamPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ScenePanel } from './components/ScenePanel';
import { SettingsModal } from './components/SettingsModal';
import { SourcesPanel } from './components/SourcesPanel';
import { DownloadApkModal } from './components/DownloadApkModal';
import { SourceAccessoryRenderLayer } from './engine/avatarRenderer';
import { apiUrl, isNativeApk } from './utils/api';
import { setAppRecordingBusy } from './utils/autoUpdate';
import {
  deleteAccessoryBlob,
  loadAllAccessoryBlobs,
  processSourceMediaFile,
  saveAccessoryBlob,
} from './utils/sourceMediaStorage';
import { applyUiTheme, loadStoredUiTheme, UiThemeId } from './utils/theme';
import {
  AVATAR_PRESETS,
  createDefaultSourceAccessory,
  DEFAULT_BACKGROUND_CONFIG,
  DEFAULT_LIVE_PERSONA,
  DEFAULT_SCENE_LAYERS,
  DEFAULT_SCENE_PRESETS,
  DEFAULT_SCENE_TRANSITION,
  DEFAULT_SOURCE_ACCESSORIES,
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
  SceneId,
  SceneLayerConfig,
  ScenePreset,
  SceneTransitionConfig,
  SceneTransitionType,
  SourceAccessoryItem,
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
  scenes: 'kirovt_scenes_v1',
  activeScene: 'kirovt_active_scene_v1',
  sceneTransition: 'kirovt_scene_transition_v1',
  scenePositionLock: 'kirovt_scene_pos_lock_v1',
  sceneBgPrefix: 'kirovt_scene_bg_',
  sceneFgPrefix: 'kirovt_scene_fg_',
  sourceAccessories: 'kirovt_source_accessories_v1',
  legacyDeckPresets: 'kirovt_deck_presets_v1',
  legacyActiveDeck: 'kirovt_active_deck_v1',
};

type SceneMediaMap = Record<SceneId, { bg: string | null; fg: string | null }>;

function getSceneBgKey(sceneId: SceneId): string {
  return `${STORAGE_KEYS.sceneBgPrefix}${sceneId}`;
}

function getSceneFgKey(sceneId: SceneId): string {
  return `${STORAGE_KEYS.sceneFgPrefix}${sceneId}`;
}

function loadInitialActiveSceneId(): SceneId {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEYS.activeScene) ||
      localStorage.getItem(STORAGE_KEYS.legacyActiveDeck);
    if (raw === 'deck_1' || raw === 'scene_1') return 'scene_1';
    if (raw === 'deck_2' || raw === 'scene_2') return 'scene_2';
    if (raw === 'deck_3' || raw === 'scene_3') return 'scene_3';
    if (raw === 'deck_4' || raw === 'scene_4') return 'scene_4';
    return 'scene_1';
  } catch {
    return 'scene_1';
  }
}

function loadStoredSceneMedia(): SceneMediaMap {
  const map: SceneMediaMap = {
    scene_1: { bg: null, fg: null },
    scene_2: { bg: null, fg: null },
    scene_3: { bg: null, fg: null },
    scene_4: { bg: null, fg: null },
  };
  try {
    const legacyBg = localStorage.getItem(STORAGE_KEYS.customBgImage) || null;
    const legacyFg = localStorage.getItem(STORAGE_KEYS.customFgImage) || null;
    let hasAnySceneBg = false;
    let hasAnySceneFg = false;

    for (const id of ['scene_1', 'scene_2', 'scene_3', 'scene_4'] as SceneId[]) {
      const bg = localStorage.getItem(getSceneBgKey(id));
      const fg = localStorage.getItem(getSceneFgKey(id));
      if (bg !== null) {
        map[id].bg = bg || null;
        hasAnySceneBg = true;
      }
      if (fg !== null) {
        map[id].fg = fg || null;
        hasAnySceneFg = true;
      }
    }

    if (!hasAnySceneBg && legacyBg) {
      map.scene_1.bg = legacyBg;
    }
    if (!hasAnySceneFg && legacyFg) {
      map.scene_1.fg = legacyFg;
    }
  } catch {
    // ignore storage access errors
  }
  return map;
}

function persistSceneMediaItem(
  sceneId: SceneId,
  kind: 'bg' | 'fg',
  dataUrl: string | null
): boolean {
  const key = kind === 'bg' ? getSceneBgKey(sceneId) : getSceneFgKey(sceneId);
  const legacyKey = kind === 'bg' ? STORAGE_KEYS.customBgImage : STORAGE_KEYS.customFgImage;
  try {
    if (dataUrl) {
      localStorage.setItem(key, dataUrl);
    } else {
      localStorage.removeItem(key);
    }
    if (sceneId === 'scene_1') {
      localStorage.removeItem(legacyKey);
    }
    return true;
  } catch {
    return false;
  }
}

const VALID_EXPRESSIONS = new Set<ExpressionId>(EXPRESSION_OPTIONS.map((e) => e.id));
const VALID_TABS = new Set<StudioTab>(['stage', 'live', 'avatar', 'tracking', 'background', 'scene']);
const VALID_SCENE_IDS = new Set<SceneId>(['scene_1', 'scene_2', 'scene_3', 'scene_4']);
const VALID_TRANSITION_TYPES = new Set<SceneTransitionType>(['cut', 'fade', 'zoom', 'slide']);

function cloneScenePreset(def: ScenePreset): ScenePreset {
  return {
    id: def.id,
    label: def.label,
    avatar: { ...def.avatar },
    background: { ...def.background },
    expression: def.expression,
    layers: { ...def.layers },
  };
}

function loadStoredScenes(): ScenePreset[] {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEYS.scenes) ||
      localStorage.getItem(STORAGE_KEYS.legacyDeckPresets);
    if (!raw) return DEFAULT_SCENE_PRESETS.map(cloneScenePreset);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SCENE_PRESETS.map(cloneScenePreset);

    return DEFAULT_SCENE_PRESETS.map((def, idx) => {
      const legacyId = `deck_${idx + 1}`;
      const found = parsed.find(
        (item) => item && typeof item === 'object' && (item.id === def.id || item.id === legacyId)
      );
      if (!found) return cloneScenePreset(def);

      const nextExp =
        typeof found.expression === 'string' && VALID_EXPRESSIONS.has(found.expression as ExpressionId)
          ? (found.expression as ExpressionId)
          : def.expression;
      const nextAvatar =
        found.avatar && typeof found.avatar === 'object'
          ? { ...def.avatar, ...found.avatar }
          : { ...def.avatar };
      const nextBg =
        found.background && typeof found.background === 'object'
          ? { ...def.background, ...found.background }
          : { ...def.background };
      const nextLayers: SceneLayerConfig =
        found.layers && typeof found.layers === 'object'
          ? {
              showBackground:
                typeof found.layers.showBackground === 'boolean'
                  ? found.layers.showBackground
                  : def.layers.showBackground,
              showAvatar:
                typeof found.layers.showAvatar === 'boolean'
                  ? found.layers.showAvatar
                  : def.layers.showAvatar,
              showForeground:
                typeof found.layers.showForeground === 'boolean'
                  ? found.layers.showForeground
                  : def.layers.showForeground,
              showOverlays:
                typeof found.layers.showOverlays === 'boolean'
                  ? found.layers.showOverlays
                  : def.layers.showOverlays,
              avatarOffsetX:
                typeof found.layers.avatarOffsetX === 'number' && Number.isFinite(found.layers.avatarOffsetX)
                  ? Math.max(-0.6, Math.min(0.6, found.layers.avatarOffsetX))
                  : def.layers.avatarOffsetX,
              avatarFlipX:
                typeof found.layers.avatarFlipX === 'boolean'
                  ? found.layers.avatarFlipX
                  : def.layers.avatarFlipX,
              bannerVisible:
                typeof found.layers.bannerVisible === 'boolean'
                  ? found.layers.bannerVisible
                  : def.layers.bannerVisible,
              bannerText:
                typeof found.layers.bannerText === 'string'
                  ? found.layers.bannerText.slice(0, 42)
                  : def.layers.bannerText,
              bannerPosition:
                found.layers.bannerPosition === 'top' || found.layers.bannerPosition === 'bottom'
                  ? found.layers.bannerPosition
                  : def.layers.bannerPosition,
            }
          : { ...def.layers };

      const rawLabel = typeof found.label === 'string' ? found.label.trim() : '';
      const migratedLabel =
        rawLabel && !/^deck\s+\d+$/i.test(rawLabel) ? rawLabel.slice(0, 18) : def.label;

      return {
        id: def.id,
        label: migratedLabel,
        avatar: nextAvatar,
        background: nextBg,
        expression: nextExp,
        layers: nextLayers,
      };
    });
  } catch {
    return DEFAULT_SCENE_PRESETS.map(cloneScenePreset);
  }
}

function loadStoredSceneTransition(): SceneTransitionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.sceneTransition);
    if (!raw) return { ...DEFAULT_SCENE_TRANSITION };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SCENE_TRANSITION };
    const type = VALID_TRANSITION_TYPES.has(parsed.type as SceneTransitionType)
      ? (parsed.type as SceneTransitionType)
      : DEFAULT_SCENE_TRANSITION.type;
    const durationMs =
      typeof parsed.durationMs === 'number' && Number.isFinite(parsed.durationMs)
        ? Math.max(120, Math.min(800, Math.round(parsed.durationMs)))
        : DEFAULT_SCENE_TRANSITION.durationMs;
    return { type, durationMs };
  } catch {
    return { ...DEFAULT_SCENE_TRANSITION };
  }
}

function loadStoredSourceAccessories(): SourceAccessoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.sourceAccessories);
    if (!raw) return DEFAULT_SOURCE_ACCESSORIES.map((d) => ({ ...d, crop: { ...d.crop } }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_SOURCE_ACCESSORIES.map((d) => ({ ...d, crop: { ...d.crop } }));
    }
    return DEFAULT_SOURCE_ACCESSORIES.map((def) => {
      const found = parsed.find((x) => x && typeof x === 'object' && x.id === def.id);
      if (!found) return { ...def, crop: { ...def.crop } };
      const mediaKind =
        found.mediaKind === 'gif' || found.mediaKind === 'video' || found.mediaKind === 'image'
          ? found.mediaKind
          : def.mediaKind;
      const num = (v: unknown, min: number, max: number, fallback: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
      const c = found.crop && typeof found.crop === 'object' ? found.crop : {};
      return {
        id: def.id,
        slotIndex: def.slotIndex,
        name: typeof found.name === 'string' ? found.name.slice(0, 60) : def.name,
        formatLabel:
          typeof found.formatLabel === 'string' ? found.formatLabel.slice(0, 8) : def.formatLabel,
        mediaKind,
        mimeType: typeof found.mimeType === 'string' ? found.mimeType.slice(0, 40) : def.mimeType,
        hasMedia: typeof found.hasMedia === 'boolean' ? found.hasMedia : def.hasMedia,
        visible: typeof found.visible === 'boolean' ? found.visible : def.visible,
        x: num(found.x, -100, 100, def.x),
        y: num(found.y, -100, 100, def.y),
        z: num(found.z, -5, 5, def.z),
        scale: num(found.scale, 0.1, 3, def.scale),
        rotation: num(found.rotation, -180, 180, def.rotation),
        crop: {
          top: num(c.top, 0, 45, def.crop.top),
          bottom: num(c.bottom, 0, 45, def.crop.bottom),
          left: num(c.left, 0, 45, def.crop.left),
          right: num(c.right, 0, 45, def.crop.right),
        },
        chromaEnabled:
          typeof found.chromaEnabled === 'boolean' ? found.chromaEnabled : def.chromaEnabled,
        chromaColor:
          typeof found.chromaColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(found.chromaColor)
            ? found.chromaColor.toUpperCase()
            : def.chromaColor,
        chromaSimilarity: num(found.chromaSimilarity, 5, 90, def.chromaSimilarity),
        chromaSmoothness: num(found.chromaSmoothness, 0, 50, def.chromaSmoothness),
        chromaSpill: num(found.chromaSpill, 0, 100, def.chromaSpill),
      };
    });
  } catch {
    return DEFAULT_SOURCE_ACCESSORIES.map((d) => ({ ...d, crop: { ...d.crop } }));
  }
}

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
  const [trackingSettings, setTrackingSettings] = useState<TrackingSettings>(() => {
    const loaded = loadStored(STORAGE_KEYS.tracking, DEFAULT_TRACKING_SETTINGS);
    const validShape =
      loaded.pipShape === 'square' || loaded.pipShape === 'circle' || loaded.pipShape === 'normal'
        ? loaded.pipShape
        : 'normal';
    const validSize =
      typeof loaded.pipSize === 'number' && Number.isFinite(loaded.pipSize)
        ? Math.max(56, Math.min(240, Math.round(loaded.pipSize)))
        : 120;
    return { ...loaded, pipShape: validShape, pipSize: validSize };
  });
  const [activeSceneId, setActiveSceneId] = useState<SceneId>(() => loadInitialActiveSceneId());
  const [sceneMedia, setSceneMedia] = useState<SceneMediaMap>(() => loadStoredSceneMedia());
  const [sourceAccessories, setSourceAccessories] = useState<SourceAccessoryItem[]>(() =>
    loadStoredSourceAccessories()
  );
  const [accessoryUrls, setAccessoryUrls] = useState<Record<string, string>>({});
  const accessoryUrlsRef = useRef<Record<string, string>>({});
  accessoryUrlsRef.current = accessoryUrls;
  const customBgImage = sceneMedia[activeSceneId]?.bg ?? null;
  const customFgImage = sceneMedia[activeSceneId]?.fg ?? null;
  const [background, setBackground] = useState<BackgroundConfig>(() => {
    const initialScene = loadInitialActiveSceneId();
    const initialMedia = loadStoredSceneMedia();
    const loaded = loadStored(STORAGE_KEYS.background, DEFAULT_BACKGROUND_CONFIG);
    if (loaded.preset === 'custom_image' && !initialMedia[initialScene]?.bg) {
      return { ...loaded, preset: 'podcast_studio' };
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
  const [showSceneMenu, setShowSceneMenu] = useState(false);
  const [showQuickSpeakMenu, setShowQuickSpeakMenu] = useState(false);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [scenes, setScenes] = useState<ScenePreset[]>(() => loadStoredScenes());
  const [sceneTransition, setSceneTransition] = useState<SceneTransitionConfig>(() =>
    loadStoredSceneTransition()
  );
  const [scenePositionLocked, setScenePositionLocked] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.scenePositionLock);
      return raw === 'false' || raw === '0' ? false : true;
    } catch {
      return true;
    }
  });
  const [sceneSwitchSeq, setSceneSwitchSeq] = useState(0);
  const [sceneSavedFlash, setSceneSavedFlash] = useState(false);
  const sceneSavedTimerRef = useRef<number | null>(null);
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
    if (showExpressionMenu || showSceneMenu || showQuickSpeakMenu || showModeMenu) {
      clearEdgeDockTimer();
      return;
    }
    scheduleEdgeDockHide();
    return clearEdgeDockTimer;
  }, [
    mobileEdgeDockOpen,
    showExpressionMenu,
    showSceneMenu,
    showQuickSpeakMenu,
    showModeMenu,
    clearEdgeDockTimer,
    scheduleEdgeDockHide,
  ]);

  useEffect(() => {
    if (
      !showExpressionMenu &&
      !showSceneMenu &&
      !showQuickSpeakMenu &&
      !showModeMenu &&
      !mobileEdgeDockOpen
    ) {
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (
        floatingMenuRef.current &&
        !floatingMenuRef.current.contains(e.target as Node)
      ) {
        setShowExpressionMenu(false);
        setShowSceneMenu(false);
        setShowQuickSpeakMenu(false);
        setShowModeMenu(false);
        setMobileEdgeDockOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowExpressionMenu(false);
        setShowSceneMenu(false);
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
  }, [showExpressionMenu, showSceneMenu, showQuickSpeakMenu, showModeMenu, mobileEdgeDockOpen]);

  useEffect(() => {
    return () => {
      if (sceneSavedTimerRef.current !== null) {
        window.clearTimeout(sceneSavedTimerRef.current);
      }
    };
  }, []);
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
    pipShape: trackingSettings.pipShape,
    pipSize: trackingSettings.pipSize,
  });
  const live = useTikTokLive({
    liveMode,
    persona,
    onApplyExpression: setExpression,
    onTriggerGesture: triggerGesture,
  });

  // Auto fullscreen whenever PiP mode (native Android or browser floating PiP) is active
  const effectiveFullscreen = isFullscreen || systemPip.isSystemPipActive;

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
    sceneMedia,
    sourceAccessories,
    persona,
    liveMode,
    expression,
    activeTab,
    extCamKey,
    scenes,
    activeSceneId,
    sceneTransition,
  });
  presetSnapshotRef.current = {
    avatar,
    trackingSettings,
    background,
    sceneMedia,
    sourceAccessories,
    persona,
    liveMode,
    expression,
    activeTab,
    extCamKey,
    scenes,
    activeSceneId,
    sceneTransition,
  };

  const flushPresetsToStorage = useCallback(() => {
    const snap = presetSnapshotRef.current;
    try {
      localStorage.setItem(STORAGE_KEYS.avatar, JSON.stringify(snap.avatar));
      localStorage.setItem(STORAGE_KEYS.tracking, JSON.stringify(snap.trackingSettings));
      localStorage.setItem(STORAGE_KEYS.background, JSON.stringify(snap.background));
      localStorage.setItem(
        STORAGE_KEYS.sourceAccessories,
        JSON.stringify(snap.sourceAccessories)
      );
      const activeMedia = snap.sceneMedia[snap.activeSceneId];
      if (activeMedia) {
        persistSceneMediaItem(snap.activeSceneId, 'bg', activeMedia.bg);
        persistSceneMediaItem(snap.activeSceneId, 'fg', activeMedia.fg);
      }
      localStorage.setItem(STORAGE_KEYS.persona, JSON.stringify(snap.persona));
      localStorage.setItem(STORAGE_KEYS.liveMode, snap.liveMode);
      localStorage.setItem(STORAGE_KEYS.expression, snap.expression);
      localStorage.setItem(STORAGE_KEYS.activeTab, snap.activeTab);
      localStorage.setItem(STORAGE_KEYS.extCamKey, snap.extCamKey);
      const syncedScenes = snap.scenes.map((s) =>
        s.id === snap.activeSceneId
          ? { ...s, avatar: { ...snap.avatar }, background: { ...snap.background } }
          : s
      );
      localStorage.setItem(STORAGE_KEYS.scenes, JSON.stringify(syncedScenes));
      localStorage.setItem(STORAGE_KEYS.activeScene, snap.activeSceneId);
      localStorage.setItem(STORAGE_KEYS.sceneTransition, JSON.stringify(snap.sceneTransition));
    } catch {
      // ignore quota or storage access errors
    }
  }, []);

  // Hydrate Aksesoris media blobs from IndexedDB on mount and revoke object URLs on unmount
  useEffect(() => {
    let cancelled = false;
    loadAllAccessoryBlobs()
      .then((blobs) => {
        if (cancelled) return;
        const urls: Record<string, string> = {};
        for (const [slotId, blob] of Object.entries(blobs)) {
          urls[slotId] = URL.createObjectURL(blob);
        }
        setAccessoryUrls(urls);
      })
      .catch(() => {
        // ignore if IndexedDB is unavailable
      });
    return () => {
      cancelled = true;
      for (const url of Object.values(accessoryUrlsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    };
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
      localStorage.setItem(
        STORAGE_KEYS.sourceAccessories,
        JSON.stringify(sourceAccessories)
      );
    } catch {
      // ignore quota errors
    }
  }, [sourceAccessories]);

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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.scenes, JSON.stringify(scenes));
    } catch {
      // ignore quota errors
    }
  }, [scenes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeScene, activeSceneId);
    } catch {
      // ignore quota errors
    }
  }, [activeSceneId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sceneTransition, JSON.stringify(sceneTransition));
    } catch {
      // ignore quota errors
    }
  }, [sceneTransition]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.scenePositionLock, scenePositionLocked ? '1' : '0');
    } catch {
      // ignore quota errors
    }
  }, [scenePositionLocked]);

  const activeScene = scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const activeSceneLayers: SceneLayerConfig = activeScene?.layers || DEFAULT_SCENE_LAYERS;

  const handleApplyScene = useCallback(
    (sceneId: SceneId) => {
      if (!VALID_SCENE_IDS.has(sceneId)) return;
      const target = scenes.find((s) => s.id === sceneId);
      if (!target) return;
      const targetMedia = sceneMedia[sceneId];
      live.cancelAutoExpressionReset();
      if (sceneId !== activeSceneId) {
        setSceneSwitchSeq((n) => n + 1);
      }

      const nextAvatar: AvatarConfig = scenePositionLocked
        ? {
            ...target.avatar,
            scale: avatar.scale,
            offsetY: avatar.offsetY,
          }
        : { ...target.avatar };

      const nextBg: BackgroundConfig = scenePositionLocked
        ? {
            ...target.background,
            preset:
              target.background.preset === 'custom_image' && !targetMedia?.bg
                ? 'podcast_studio'
                : target.background.preset,
            scale: background.scale,
            offsetX: background.offsetX,
            offsetY: background.offsetY,
            rotation: background.rotation,
            fgScale: background.fgScale,
            fgOffsetX: background.fgOffsetX,
            fgOffsetY: background.fgOffsetY,
            fgRotation: background.fgRotation,
          }
        : {
            ...target.background,
            preset:
              target.background.preset === 'custom_image' && !targetMedia?.bg
                ? 'podcast_studio'
                : target.background.preset,
          };

      if (scenePositionLocked) {
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  avatar: nextAvatar,
                  background: nextBg,
                  layers: {
                    ...s.layers,
                    avatarOffsetX: activeSceneLayers.avatarOffsetX,
                    avatarFlipX: activeSceneLayers.avatarFlipX,
                  },
                }
              : s
          )
        );
      }

      setActiveSceneId(sceneId);
      setAvatar(nextAvatar);
      setBackground(nextBg);
      setExpression(target.expression);
      setShowSceneMenu(false);
    },
    [
      scenes,
      sceneMedia,
      activeSceneId,
      scenePositionLocked,
      avatar.scale,
      avatar.offsetY,
      background.scale,
      background.offsetX,
      background.offsetY,
      background.rotation,
      background.fgScale,
      background.fgOffsetX,
      background.fgOffsetY,
      background.fgRotation,
      activeSceneLayers.avatarOffsetX,
      activeSceneLayers.avatarFlipX,
      live,
    ]
  );

  const handleSaveCurrentToScene = useCallback(
    (sceneId: SceneId) => {
      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                avatar: { ...avatar },
                background: { ...background },
                expression,
                layers: { ...activeSceneLayers },
              }
            : s
        )
      );
      if (sceneId !== activeSceneId) {
        const currentMedia = sceneMedia[activeSceneId] || { bg: null, fg: null };
        persistSceneMediaItem(sceneId, 'bg', currentMedia.bg);
        persistSceneMediaItem(sceneId, 'fg', currentMedia.fg);
        setSceneMedia((prev) => ({
          ...prev,
          [sceneId]: { bg: currentMedia.bg, fg: currentMedia.fg },
        }));
      }
      setSceneSavedFlash(true);
      if (sceneSavedTimerRef.current !== null) {
        window.clearTimeout(sceneSavedTimerRef.current);
      }
      sceneSavedTimerRef.current = window.setTimeout(() => {
        setSceneSavedFlash(false);
        sceneSavedTimerRef.current = null;
      }, 1600);
    },
    [avatar, background, expression, activeSceneLayers, activeSceneId, sceneMedia]
  );

  const handleRenameScene = useCallback((sceneId: SceneId, nextLabel: string) => {
    const cleaned = nextLabel.trim().slice(0, 18);
    if (!cleaned) return;
    setScenes((prev) => prev.map((s) => (s.id === sceneId ? { ...s, label: cleaned } : s)));
  }, []);

  const handleResetScene = useCallback(
    (sceneId: SceneId) => {
      const def = DEFAULT_SCENE_PRESETS.find((d) => d.id === sceneId);
      if (!def) return;
      const base = cloneScenePreset(def);
      const cloned: ScenePreset = scenePositionLocked
        ? {
            ...base,
            avatar: {
              ...base.avatar,
              scale: avatar.scale,
              offsetY: avatar.offsetY,
            },
            background: {
              ...base.background,
              scale: background.scale,
              offsetX: background.offsetX,
              offsetY: background.offsetY,
              rotation: background.rotation,
              fgScale: background.fgScale,
              fgOffsetX: background.fgOffsetX,
              fgOffsetY: background.fgOffsetY,
              fgRotation: background.fgRotation,
            },
            layers: {
              ...base.layers,
              avatarOffsetX: activeSceneLayers.avatarOffsetX,
              avatarFlipX: activeSceneLayers.avatarFlipX,
            },
          }
        : base;
      persistSceneMediaItem(sceneId, 'bg', null);
      persistSceneMediaItem(sceneId, 'fg', null);
      setSceneMedia((prev) => ({ ...prev, [sceneId]: { bg: null, fg: null } }));
      setScenes((prev) => prev.map((s) => (s.id === sceneId ? cloned : s)));
      if (sceneId === activeSceneId) {
        setSceneSwitchSeq((n) => n + 1);
        setAvatar({ ...cloned.avatar });
        setBackground({ ...cloned.background });
        setExpression(cloned.expression);
      }
    },
    [
      activeSceneId,
      scenePositionLocked,
      avatar.scale,
      avatar.offsetY,
      background.scale,
      background.offsetX,
      background.offsetY,
      background.rotation,
      background.fgScale,
      background.fgOffsetX,
      background.fgOffsetY,
      background.fgRotation,
      activeSceneLayers.avatarOffsetX,
      activeSceneLayers.avatarFlipX,
    ]
  );

  const handleUpdateActiveSceneLayers = useCallback(
    (patch: Partial<SceneLayerConfig>) => {
      const hasLockedTransform =
        patch.avatarOffsetX !== undefined || patch.avatarFlipX !== undefined;
      setScenes((prev) =>
        prev.map((s) => {
          if (s.id === activeSceneId) {
            return { ...s, layers: { ...s.layers, ...patch } };
          }
          if (scenePositionLocked && hasLockedTransform) {
            return {
              ...s,
              layers: {
                ...s.layers,
                ...(patch.avatarOffsetX !== undefined
                  ? { avatarOffsetX: patch.avatarOffsetX }
                  : {}),
                ...(patch.avatarFlipX !== undefined ? { avatarFlipX: patch.avatarFlipX } : {}),
              },
            };
          }
          return s;
        })
      );
    },
    [activeSceneId, scenePositionLocked]
  );

  const handleUpdateTransition = useCallback((patch: Partial<SceneTransitionConfig>) => {
    setSceneTransition((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTestTransition = useCallback(() => {
    setSceneSwitchSeq((n) => n + 1);
  }, []);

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

  const handleUpdateAvatar = useCallback(
    (patch: Partial<AvatarConfig>) => {
      setAvatar((prev) => ({ ...prev, ...patch }));
      const hasLockedTransform = patch.scale !== undefined || patch.offsetY !== undefined;
      setScenes((prevScenes) =>
        prevScenes.map((s) => {
          if (s.id === activeSceneId) {
            return { ...s, avatar: { ...s.avatar, ...patch } };
          }
          if (scenePositionLocked && hasLockedTransform) {
            return {
              ...s,
              avatar: {
                ...s.avatar,
                ...(patch.scale !== undefined ? { scale: patch.scale } : {}),
                ...(patch.offsetY !== undefined ? { offsetY: patch.offsetY } : {}),
              },
            };
          }
          return s;
        })
      );
    },
    [activeSceneId, scenePositionLocked]
  );

  const handleUpdateTracking = (patch: Partial<TrackingSettings>) => {
    setTrackingSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateBackground = useCallback(
    (patch: Partial<BackgroundConfig>) => {
      setBackground((prev) => ({ ...prev, ...patch }));
      const lockedBgPatch: Partial<BackgroundConfig> = {};
      if (patch.scale !== undefined) lockedBgPatch.scale = patch.scale;
      if (patch.offsetX !== undefined) lockedBgPatch.offsetX = patch.offsetX;
      if (patch.offsetY !== undefined) lockedBgPatch.offsetY = patch.offsetY;
      if (patch.rotation !== undefined) lockedBgPatch.rotation = patch.rotation;
      if (patch.fgScale !== undefined) lockedBgPatch.fgScale = patch.fgScale;
      if (patch.fgOffsetX !== undefined) lockedBgPatch.fgOffsetX = patch.fgOffsetX;
      if (patch.fgOffsetY !== undefined) lockedBgPatch.fgOffsetY = patch.fgOffsetY;
      if (patch.fgRotation !== undefined) lockedBgPatch.fgRotation = patch.fgRotation;
      const hasLockedTransform = Object.keys(lockedBgPatch).length > 0;

      setScenes((prevScenes) =>
        prevScenes.map((s) => {
          if (s.id === activeSceneId) {
            return { ...s, background: { ...s.background, ...patch } };
          }
          if (scenePositionLocked && hasLockedTransform) {
            return { ...s, background: { ...s.background, ...lockedBgPatch } };
          }
          return s;
        })
      );
    },
    [activeSceneId, scenePositionLocked]
  );

  const handleSetCustomBgImage = (dataUrl: string | null): boolean => {
    const persisted = persistSceneMediaItem(activeSceneId, 'bg', dataUrl);
    setSceneMedia((prev) => ({
      ...prev,
      [activeSceneId]: { ...(prev[activeSceneId] || { bg: null, fg: null }), bg: dataUrl },
    }));
    const patch: Partial<BackgroundConfig> = dataUrl
      ? scenePositionLocked
        ? { preset: 'custom_image' }
        : {
            preset: 'custom_image',
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            rotation: 0,
          }
      : background.preset === 'custom_image'
        ? { preset: 'podcast_studio' }
        : {};
    if (Object.keys(patch).length > 0) {
      handleUpdateBackground(patch);
    }
    return persisted;
  };

  const handleSetCustomFgImage = (dataUrl: string | null): boolean => {
    const persisted = persistSceneMediaItem(activeSceneId, 'fg', dataUrl);
    setSceneMedia((prev) => ({
      ...prev,
      [activeSceneId]: { ...(prev[activeSceneId] || { bg: null, fg: null }), fg: dataUrl },
    }));
    if (dataUrl) {
      handleUpdateBackground(
        scenePositionLocked
          ? { fgVisible: true }
          : {
              fgVisible: true,
              fgScale: 1,
              fgOffsetX: 0,
              fgOffsetY: 0,
              fgRotation: 0,
            }
      );
      handleUpdateActiveSceneLayers({ showForeground: true });
    }
    return persisted;
  };

  const handleUploadSourceAccessory = useCallback(async (slotId: string, file: File) => {
    const processed = await processSourceMediaFile(file);
    await saveAccessoryBlob(slotId, processed.blob);
    const nextUrl = URL.createObjectURL(processed.blob);
    setAccessoryUrls((prev) => {
      const oldUrl = prev[slotId];
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      return { ...prev, [slotId]: nextUrl };
    });
    setSourceAccessories((prev) =>
      prev.map((item) =>
        item.id === slotId
          ? {
              ...item,
              name: processed.fileName,
              formatLabel: processed.formatLabel,
              mediaKind: processed.mediaKind,
              mimeType: processed.mimeType,
              hasMedia: true,
              visible: true,
            }
          : item
      )
    );
  }, []);

  const handleUpdateSourceAccessory = useCallback(
    (slotId: string, patch: Partial<SourceAccessoryItem>) => {
      setSourceAccessories((prev) =>
        prev.map((item) =>
          item.id === slotId
            ? {
                ...item,
                ...patch,
                crop: patch.crop ? { ...item.crop, ...patch.crop } : item.crop,
              }
            : item
        )
      );
    },
    []
  );

  const handleRemoveSourceAccessory = useCallback((slotId: string) => {
    setAccessoryUrls((prev) => {
      const oldUrl = prev[slotId];
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    deleteAccessoryBlob(slotId).catch(() => {
      // ignore cleanup errors
    });
    setSourceAccessories((prev) =>
      prev.map((item) =>
        item.id === slotId ? createDefaultSourceAccessory(item.slotIndex) : item
      )
    );
  }, []);

  const sourceAccessoryLayers = useMemo<SourceAccessoryRenderLayer[]>(
    () =>
      sourceAccessories.map((item) => ({
        id: item.id,
        mediaUrl: item.hasMedia ? accessoryUrls[item.id] ?? null : null,
        mediaKind: item.mediaKind,
        visible: item.visible,
        x: item.x,
        y: item.y,
        z: item.z,
        scale: item.scale,
        rotation: item.rotation,
        crop: item.crop,
        chromaEnabled: item.chromaEnabled,
        chromaColor: item.chromaColor,
        chromaSimilarity: item.chromaSimilarity,
        chromaSmoothness: item.chromaSmoothness,
        chromaSpill: item.chromaSpill,
      })),
    [sourceAccessories, accessoryUrls]
  );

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
        <SourcesPanel
          accessories={sourceAccessories}
          accessoryUrls={accessoryUrls}
          background={background}
          isRecording={recorder.isRecording}
          recordingSeconds={recorder.recordingSeconds}
          recordError={recorder.recordError}
          isExtCamBroadcasting={isExtCamBroadcasting}
          extCamReceivers={extCamReceivers}
          onUploadAccessory={handleUploadSourceAccessory}
          onUpdateAccessory={handleUpdateSourceAccessory}
          onRemoveAccessory={handleRemoveSourceAccessory}
          onOpenExtCam={() => setShowExtCamModal(true)}
          onOpenDownloadApk={showBrowserApkMenu ? () => setShowDownloadApkModal(true) : undefined}
          onChangeBackground={handleUpdateBackground}
          onSnapshot={() => recorder.takeSnapshot(avatar.name.trim() || 'Avatar')}
          onToggleRecord={() => recorder.toggleRecording(avatar.name.trim() || 'Avatar')}
        />
      );
    }
    if (tab === 'scene') {
      const sceneMediaFlags: Record<SceneId, { hasBg: boolean; hasFg: boolean }> = {
        scene_1: {
          hasBg: Boolean(sceneMedia.scene_1?.bg),
          hasFg: Boolean(sceneMedia.scene_1?.fg),
        },
        scene_2: {
          hasBg: Boolean(sceneMedia.scene_2?.bg),
          hasFg: Boolean(sceneMedia.scene_2?.fg),
        },
        scene_3: {
          hasBg: Boolean(sceneMedia.scene_3?.bg),
          hasFg: Boolean(sceneMedia.scene_3?.fg),
        },
        scene_4: {
          hasBg: Boolean(sceneMedia.scene_4?.bg),
          hasFg: Boolean(sceneMedia.scene_4?.fg),
        },
      };
      return (
        <ScenePanel
          scenes={scenes}
          activeSceneId={activeSceneId}
          activeLayers={activeSceneLayers}
          avatar={avatar}
          background={background}
          customBgImage={customBgImage}
          customFgImage={customFgImage}
          sceneMediaFlags={sceneMediaFlags}
          transition={sceneTransition}
          stageCanvasRef={canvasRef}
          pipShape={trackingSettings.pipShape}
          pipSize={trackingSettings.pipSize}
          scenePositionLocked={scenePositionLocked}
          onToggleScenePositionLock={() => setScenePositionLocked((v) => !v)}
          onSelectScene={handleApplyScene}
          onSaveCurrentToScene={handleSaveCurrentToScene}
          onRenameScene={handleRenameScene}
          onResetScene={handleResetScene}
          onUpdateLayers={handleUpdateActiveSceneLayers}
          onUpdateAvatar={handleUpdateAvatar}
          onChangeBackground={handleUpdateBackground}
          onSaveBackground={flushPresetsToStorage}
          onSetCustomBgImage={handleSetCustomBgImage}
          onSetCustomFgImage={handleSetCustomFgImage}
          onUpdateTransition={handleUpdateTransition}
          onTestTransition={handleTestTransition}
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
    background: 'Sources',
    scene: 'Kustomisasi Scene',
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
      icon: <Sparkles className="h-[15px] w-[15px]" />,
    },
    {
      id: 'live',
      label: 'Live TikTok',
      shortLabel: 'Live',
      icon: <Radio className="h-[15px] w-[15px]" />,
    },
    {
      id: 'avatar',
      label: 'Avatar',
      shortLabel: 'Avatar',
      icon: <UserRound className="h-[15px] w-[15px]" />,
    },
    {
      id: 'tracking',
      label: 'Kamera',
      shortLabel: 'Kamera',
      icon: <Camera className="h-[15px] w-[15px]" />,
    },
    {
      id: 'background',
      label: 'Sources',
      shortLabel: 'Sources',
      icon: <Layers className="h-[15px] w-[15px]" />,
    },
    {
      id: 'scene',
      label: 'Scene',
      shortLabel: 'Scene',
      icon: <SlidersHorizontal className="h-[15px] w-[15px]" />,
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

      {/* Top Navigation Bar (Compact 40px, 3-zone contract) */}
      {!effectiveFullscreen && (
        <header className="z-30 flex h-[40px] shrink-0 items-center justify-between gap-1.5 border-b border-white/8 bg-canvas/95 px-2.5 backdrop-blur-md sm:gap-3 sm:px-3.5 lg:gap-6 lg:px-5">
          {/* Zone 1: Brand wordmark */}
          <span className="font-display text-sm font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0 sm:text-base">
            Taktikin
          </span>

          {/* Zone 2: Desktop single-line tab nav */}
          <nav
            aria-label="Navigasi Studio"
            className="hidden items-center gap-4 text-xs font-medium lg:flex"
          >
            {navItems.map((item) => {
              const active = !showSettingsModal && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-2.5 transition-colors whitespace-nowrap shrink-0 ${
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
              className={`relative py-2.5 transition-colors whitespace-nowrap shrink-0 ${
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
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {systemPip.canUseSystemPip && (
              <button
                type="button"
                onClick={() => void systemPip.toggleSystemPip()}
                className={`inline-flex h-[28px] w-[28px] items-center justify-center rounded-md border transition-colors shrink-0 active:scale-[0.98] ${
                  systemPip.isSystemPipActive
                    ? 'border-accent/60 bg-accent/18 text-accent-soft'
                    : 'border-white/15 bg-white/8 text-[#F4F5F7] hover:border-accent/60 hover:bg-accent/15 hover:text-white'
                }`}
                title="PiP di atas aplikasi lain"
                aria-label="PiP di atas aplikasi lain"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>
            )}
            {showBrowserApkMenu && (
              <button
                type="button"
                onClick={() => setShowDownloadApkModal(true)}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-white/8 px-2 text-[10px] font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-white whitespace-nowrap shrink-0 active:scale-[0.98] sm:px-2.5"
                title="Download Aplikasi Android (APK)"
                aria-label="Download APK Android"
              >
                <Download className="h-3 w-3 text-accent" />
                <span className="sm:hidden">APK</span>
                <span className="hidden sm:inline">Download APK</span>
              </button>
            )}
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              onClick={handleToggleCamera}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 active:scale-[0.98] sm:gap-1.5 sm:px-2.5 ${
                isStreamingActive
                  ? 'bg-surface-hover text-white hover:bg-[#353B48]'
                  : 'bg-accent text-accent-ink hover:bg-accent-hover'
              }`}
            >
              {isStreamingActive ? (
                <>
                  <CameraOff className="h-3 w-3" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Camera className="h-3 w-3" />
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
              sourceAccessories={sourceAccessoryLayers}
              settings={trackingSettings}
              activeSource={tracker.activeSource}
              isCameraActive={tracker.isCameraActive}
              isLoadingModel={tracker.isLoadingModel}
              faceDetected={tracker.faceDetected}
              trackingFps={tracker.trackingFps}
              calibrationStatus={tracker.calibrationStatus}
              isFullscreen={effectiveFullscreen}
              isSystemPip={systemPip.isNativePip}
              keepBackgroundRender={systemPip.isSystemPipActive}
              pipShape={trackingSettings.pipShape}
              pipSize={trackingSettings.pipSize}
              isRecording={recorder.isRecording}
              recordingSeconds={recorder.recordingSeconds}
              isExtCamBroadcasting={isExtCamBroadcasting}
              showOverlays={persona.showOverlays && activeSceneLayers.showOverlays}
              sceneLayers={activeSceneLayers}
              sceneTransition={sceneTransition}
              sceneSwitchSeq={sceneSwitchSeq}
              activeGiftAlert={live.activeGiftAlert}
              stageCaption={live.stageCaption}
              onDismissCaption={live.clearCaption}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              onSnapshot={() => recorder.takeSnapshot(avatar.name.trim() || 'Avatar')}
              onToggleRecord={() => recorder.toggleRecording(avatar.name.trim() || 'Avatar')}
              onCalibrate={tracker.calibrateCenter}
              onOpenExtCam={() => setShowExtCamModal(true)}
            />

            {/* Round frosted-glass Mode, Bicara Cepat, Scene & Ekspresi floating buttons & popovers
                (Scene stacked vertically above Ekspresi; auto-hides to right edge when unused on mobile/Android) */}
            {!effectiveFullscreen && (() => {
              const dockVisible =
                mobileEdgeDockOpen ||
                showModeMenu ||
                showQuickSpeakMenu ||
                showSceneMenu ||
                showExpressionMenu;
              const activeSceneNumber =
                activeSceneId === 'scene_1'
                  ? '1'
                  : activeSceneId === 'scene_2'
                    ? '2'
                    : activeSceneId === 'scene_3'
                      ? '3'
                      : '4';
              const hasActiveState =
                liveMode === 'ai' || live.isSpeaking || expression !== 'neutral';
              return (
                <div
                  ref={floatingMenuRef}
                  className={`absolute bottom-2 z-20 flex flex-col items-end gap-1.5 ${
                    isAndroidEdgeMode ? 'right-0' : 'right-0 lg:right-2'
                  }`}
                >
                  {showModeMenu && (
                    <div
                      role="menu"
                      aria-label="Pilih mode siaran"
                      className={`w-[168px] rounded-xl border border-white/15 bg-[#12151C]/75 p-1.5 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-2' : 'mr-2 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          Mode Live
                        </span>
                        <span className="text-[9px] text-accent-soft">
                          {liveMode === 'ai' ? 'AI' : 'Human'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={liveMode === 'ai'}
                          onClick={() => {
                            setLiveMode('ai');
                            setShowModeMenu(false);
                          }}
                          className={`flex min-h-[28px] items-center justify-center gap-1 rounded-lg px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
                            liveMode === 'ai'
                              ? 'bg-accent text-accent-ink shadow-sm'
                              : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          <Bot className="h-3 w-3 shrink-0" />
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
                          className={`flex min-h-[28px] items-center justify-center gap-1 rounded-lg px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
                            liveMode === 'human'
                              ? 'bg-accent text-accent-ink shadow-sm'
                              : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          <UserRound className="h-3 w-3 shrink-0" />
                          <span>Human</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {showQuickSpeakMenu && (
                    <div
                      role="menu"
                      aria-label="Bicara cepat ke penonton"
                      className={`w-[min(228px,calc(100vw-20px))] rounded-xl border border-white/15 bg-[#12151C]/75 p-1.5 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-2' : 'mr-2 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 px-1">
                        <span className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          <Zap className="h-2.5 w-2.5 text-accent" />
                          <span>Bicara Cepat</span>
                        </span>
                        {live.isSpeaking && (
                          <button
                            type="button"
                            onClick={live.stopSpeaking}
                            className="text-[9px] font-semibold text-accent-soft hover:text-white"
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
                        className="mb-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={stageQuickSpeakText}
                          maxLength={200}
                          onChange={(e) => setStageQuickSpeakText(e.target.value)}
                          placeholder="Ketik ucapan..."
                          aria-label="Ketik ucapan untuk penonton"
                          className="h-7 min-w-0 flex-1 rounded-lg border border-white/12 bg-canvas/70 px-2 text-[10px] text-white placeholder:text-[#8E96A4] focus:border-accent focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!stageQuickSpeakText.trim()}
                          aria-label="Ucapkan"
                          title="Ucapkan"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink shadow-sm transition-colors hover:bg-accent-hover active:scale-95 disabled:opacity-45"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </form>

                      <div className="grid grid-cols-2 gap-1">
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
                            className="min-h-[26px] truncate rounded-lg border border-white/10 bg-white/8 px-1.5 text-[10px] font-medium text-[#E4E7EC] transition-colors hover:bg-white/15 hover:text-white active:scale-95"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showSceneMenu && (
                    <div
                      role="menu"
                      aria-label="Pilih Scene tampilan"
                      className={`w-[190px] rounded-xl border border-white/15 bg-[#12151C]/75 p-1.5 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-2' : 'mr-2 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          Scene
                        </span>
                        <span className="truncate max-w-[96px] text-[9px] text-accent-soft">
                          {activeScene?.label || `Scene ${activeSceneNumber}`}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        {scenes.map((scene, idx) => {
                          const active = activeSceneId === scene.id;
                          return (
                            <button
                              key={scene.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => handleApplyScene(scene.id)}
                              className={`flex min-h-[30px] items-center justify-between gap-1.5 rounded-lg px-2 text-[10px] font-medium transition-colors active:scale-[0.98] ${
                                active
                                  ? 'bg-accent text-accent-ink shadow-sm'
                                  : 'border border-white/10 bg-white/8 text-[#E4E7EC] hover:bg-white/15 hover:text-white'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`font-mono-num flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] font-bold ${
                                    active ? 'bg-black/20 text-accent-ink' : 'bg-white/12 text-white'
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                                <span className="truncate font-semibold">{scene.label}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1">
                                <span
                                  className="h-2 w-2 rounded-full border border-white/25"
                                  style={{ backgroundColor: scene.avatar.hairColor }}
                                />
                                <span
                                  className="h-2 w-2 rounded-full border border-white/25"
                                  style={{ backgroundColor: scene.avatar.accessoryColor }}
                                />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSaveCurrentToScene(activeSceneId)}
                        className="mt-1 flex min-h-[26px] w-full items-center justify-center gap-1 rounded-lg border border-white/12 bg-canvas/70 px-1.5 text-[10px] font-medium text-[#E4E7EC] transition-colors hover:border-accent/50 hover:text-white active:scale-[0.98]"
                      >
                        <Save className="h-3 w-3 text-accent shrink-0" />
                        <span className="truncate">
                          {sceneSavedFlash
                            ? `Tersimpan di ${activeScene?.label || `Scene ${activeSceneNumber}`}!`
                            : `Simpan ke ${activeScene?.label || `Scene ${activeSceneNumber}`}`}
                        </span>
                      </button>
                    </div>
                  )}

                  {showExpressionMenu && (
                    <div
                      role="menu"
                      aria-label="Pilih ekspresi"
                      className={`w-[162px] rounded-xl border border-white/15 bg-[#12151C]/75 p-1.5 shadow-2xl backdrop-blur-xl ${
                        isAndroidEdgeMode ? 'mr-2' : 'mr-2 lg:mr-0'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9px] font-semibold uppercase tracking-wide text-[#C8CDD8]">
                          Ekspresi
                        </span>
                        <span className="text-[9px] text-accent-soft">
                          {EXPRESSION_OPTIONS.find((e) => e.id === expression)?.label || 'Normal'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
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
                              className={`min-h-[26px] rounded-lg px-2 text-[10px] font-medium transition-colors whitespace-nowrap active:scale-95 ${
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

                  {/* Row containing floating buttons (Scene stacked vertically above Ekspresi) + edge handle */}
                  <div className="relative flex items-end">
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
                      className={`absolute bottom-0 right-0 flex h-9 w-5 items-center justify-center rounded-l-full border border-r-0 border-white/20 bg-canvas/45 text-[#E4E7EC] shadow-lg backdrop-blur-md transition-all duration-300 ease-out active:scale-95 ${
                        isAndroidEdgeMode ? '' : 'lg:hidden'
                      } ${
                        dockVisible
                          ? 'pointer-events-none translate-x-full opacity-0'
                          : 'pointer-events-auto translate-x-0 opacity-100'
                      }`}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      {hasActiveState && (
                        <span
                          className="absolute left-1 top-1.5 h-1.5 w-1.5 rounded-full bg-accent"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {/* Floating button group — slides neatly off right edge on mobile/Android */}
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
                          setShowSceneMenu(false);
                          setShowQuickSpeakMenu(false);
                          setShowModeMenu(false);
                          setMobileEdgeDockOpen(false);
                        }
                      }}
                      className={`flex items-end gap-1.5 transition-all duration-300 ease-out ${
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
                          setShowSceneMenu(false);
                          setShowExpressionMenu(false);
                          setShowModeMenu((prev) => !prev);
                        }}
                        aria-expanded={showModeMenu}
                        aria-label="Mode Live"
                        title={`Mode Live: ${liveMode === 'ai' ? 'Mode AI' : 'Mode Human'}`}
                        className={`relative flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                          showModeMenu || liveMode === 'ai'
                            ? 'border-accent/65 bg-canvas/55 text-white'
                            : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                        }`}
                      >
                        {liveMode === 'ai' ? (
                          <Bot className="h-4 w-4" />
                        ) : (
                          <UserRound className="h-4 w-4" />
                        )}
                        <span
                          className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ring-1 ring-canvas/70 ${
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
                          setShowSceneMenu(false);
                          setShowExpressionMenu(false);
                          setShowQuickSpeakMenu((prev) => !prev);
                        }}
                        aria-expanded={showQuickSpeakMenu}
                        aria-label="Bicara Cepat"
                        title="Bicara Cepat ke Penonton"
                        className={`relative flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                          showQuickSpeakMenu || live.isSpeaking
                            ? 'border-accent/65 bg-canvas/55 text-white'
                            : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                        }`}
                      >
                        <Zap className="h-4 w-4" />
                        {live.isSpeaking && (
                          <span
                            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent ring-1 ring-canvas/70"
                            aria-hidden="true"
                          />
                        )}
                      </button>

                      {/* Vertical column: Scene (3 slot) stacked directly above Ekspresi */}
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileEdgeDockOpen(true);
                            setShowModeMenu(false);
                            setShowQuickSpeakMenu(false);
                            setShowExpressionMenu(false);
                            setShowSceneMenu((prev) => !prev);
                          }}
                          aria-expanded={showSceneMenu}
                          aria-label="Scene"
                          title={`Scene: ${activeScene?.label || `Scene ${activeSceneNumber}`}`}
                          className={`relative flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                            showSceneMenu || activeTab === 'scene'
                              ? 'border-accent/65 bg-canvas/55 text-white'
                              : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                          }`}
                        >
                          <LayoutGrid className="h-4 w-4" />
                          <span
                            className="font-mono-num absolute right-0.5 top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-accent px-0.5 text-[8px] font-bold leading-none text-accent-ink ring-1 ring-canvas/75"
                            aria-hidden="true"
                          >
                            {activeSceneNumber}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMobileEdgeDockOpen(true);
                            setShowModeMenu(false);
                            setShowQuickSpeakMenu(false);
                            setShowSceneMenu(false);
                            setShowExpressionMenu((prev) => !prev);
                          }}
                          aria-expanded={showExpressionMenu}
                          aria-label="Ekspresi"
                          title={`Ekspresi: ${EXPRESSION_OPTIONS.find((e) => e.id === expression)?.label || 'Normal'}`}
                          className={`relative flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-all active:scale-95 ${
                            showExpressionMenu || expression !== 'neutral'
                              ? 'border-accent/65 bg-canvas/55 text-white'
                              : 'border-white/25 bg-canvas/40 text-[#F4F5F7] hover:bg-canvas/60'
                          }`}
                        >
                          <Smile className="h-4 w-4" />
                          {expression !== 'neutral' && (
                            <span
                              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent ring-1 ring-canvas/70"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>

                      {/* Edge tuck button — mobile/Android only */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowModeMenu(false);
                          setShowSceneMenu(false);
                          setShowExpressionMenu(false);
                          setShowQuickSpeakMenu(false);
                          setMobileEdgeDockOpen(false);
                        }}
                        aria-label="Sembunyikan tombol cepat"
                        title="Sembunyikan ke samping"
                        className={`flex h-8 w-5 items-center justify-center rounded-l-full border border-r-0 border-white/20 bg-canvas/40 text-[#C8CDD8] shadow-md backdrop-blur-md transition-colors hover:bg-canvas/60 hover:text-white active:scale-95 ${
                          isAndroidEdgeMode ? '' : 'lg:hidden'
                        }`}
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Spacer for fixed mobile bottom tab bar */}
          {!effectiveFullscreen && <div className="h-12 shrink-0 lg:hidden pb-safe" />}
        </main>

        {/* Desktop Right Inspector Dock */}
        {!effectiveFullscreen && (
          <aside className="hidden w-[316px] shrink-0 flex-col border-l border-white/8 bg-surface lg:flex">
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/8 px-3">
              <h2 className="font-display text-xs font-semibold text-[#F4F5F7]">
                {panelTitle[activeTab]}
              </h2>
              <span className="text-[10px] text-[#6C7280]">
                {activeTab === 'live'
                  ? liveMode === 'ai'
                    ? 'Mode AI'
                    : 'Mode Human'
                  : avatar.name.trim() || 'Avatar'}
              </span>
            </div>
            <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
              {renderPanelContent(activeTab)}
            </div>
          </aside>
        )}
      </div>

      {/* Clean live preview above mobile bottom sheet whenever a menu is open */}
      {showAutoPip && (
        <FloatingAvatarPip
          sourceCanvasRef={canvasRef}
          isLiveActive={isStreamingActive || liveMode === 'ai'}
          isSpeaking={live.isSpeaking}
          hasGiftAlert={Boolean(live.activeGiftAlert)}
          label={avatar.name.trim() || 'Avatar'}
          isTransparentBg={background.preset === 'transparent'}
          usePipModePreview={activeSceneId === 'scene_4' && mobileSheetTab !== 'avatar'}
          pipShape={trackingSettings.pipShape}
          pipSize={trackingSettings.pipSize}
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
        <div className="fixed inset-x-0 bottom-12 z-30 flex max-h-[48vh] flex-col rounded-t-2xl border-t border-white/10 bg-surface/98 shadow-2xl backdrop-blur-lg lg:hidden">
          <div className="flex shrink-0 flex-col items-center border-b border-white/8 px-3 pb-1.5 pt-1.5">
            <div className="mb-1 h-0.5 w-8 rounded-full bg-white/20" />
            <div className="flex w-full items-center justify-between">
              <h2 className="font-display text-xs font-semibold text-[#F4F5F7]">
                {panelTitle[mobileSheetTab]}
              </h2>
              <div className="flex items-center gap-0.5">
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
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    showAutoPip
                      ? 'bg-accent/15 text-accent-soft'
                      : 'text-[#9AA0AD] hover:bg-white/8 hover:text-white'
                  }`}
                  aria-label={showAutoPip ? 'Sembunyikan preview bersih' : 'Tampilkan preview bersih'}
                  title={showAutoPip ? 'Sembunyikan preview bersih' : 'Tampilkan preview bersih'}
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setMobileSheetTab(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#9AA0AD] hover:bg-white/8 hover:text-white"
                  aria-label="Tutup panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
          <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
            {renderPanelContent(mobileSheetTab)}
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      {!effectiveFullscreen && (
        <nav
          aria-label="Navigasi Bawah"
          className="fixed bottom-0 left-0 right-0 z-40 grid h-12 grid-cols-7 items-center border-t border-white/8 bg-canvas/95 backdrop-blur-md lg:hidden pb-safe"
        >
          {navItems.map((item) => {
            const active =
              !showSettingsModal &&
              (item.id === 'stage' ? mobileSheetTab === null : mobileSheetTab === item.id);
            return (
              <button
                key={item.id}
                onClick={() => handleMobileTabClick(item.id)}
                className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                  active ? 'text-accent' : 'text-[#9AA0AD] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="max-w-full truncate text-[8.5px] font-medium tracking-tighter sm:text-[9px]">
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
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
              showSettingsModal ? 'text-accent' : 'text-[#9AA0AD] hover:text-white'
            }`}
          >
            <Settings className="h-[15px] w-[15px]" />
            <span className="max-w-full truncate text-[8.5px] font-medium tracking-tighter sm:text-[9px]">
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
          stageCanvasRef={canvasRef}
          canUseSystemPip={systemPip.canUseSystemPip}
          isSystemPipActive={systemPip.isSystemPipActive}
          isFloatingOverlaySupported={systemPip.isFloatingOverlaySupported}
          hasOverlayPermission={systemPip.hasOverlayPermission}
          onRequestOverlayPermission={systemPip.requestOverlayPermission}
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
