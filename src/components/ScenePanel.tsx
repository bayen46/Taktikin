import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Eye,
  EyeOff,
  FlipHorizontal2,
  ImagePlus,
  Layers,
  Lock,
  MoveHorizontal,
  MoveVertical,
  Pencil,
  Pipette,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { BACKGROUND_PRESETS, DEFAULT_BACKGROUND_CONFIG } from '../data/presets';
import {
  AvatarConfig,
  BackgroundConfig,
  PipShape,
  SceneId,
  SceneLayerConfig,
  ScenePreset,
  SceneTransitionConfig,
  SceneTransitionType,
} from '../types/vtuber';
import { processUploadedImage } from '../utils/imageUpload';
import { PipPreviewBox } from './PipPreviewBox';

interface ScenePanelProps {
  scenes: ScenePreset[];
  activeSceneId: SceneId;
  activeLayers: SceneLayerConfig;
  avatar: AvatarConfig;
  background: BackgroundConfig;
  customBgImage: string | null;
  customFgImage: string | null;
  sceneMediaFlags?: Record<SceneId, { hasBg: boolean; hasFg: boolean }>;
  transition: SceneTransitionConfig;
  stageCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  pipShape?: PipShape;
  pipSize?: number;
  scenePositionLocked?: boolean;
  onToggleScenePositionLock?: () => void;
  onSelectScene: (sceneId: SceneId) => void;
  onSaveCurrentToScene: (sceneId: SceneId) => void;
  onRenameScene: (sceneId: SceneId, nextLabel: string) => void;
  onResetScene: (sceneId: SceneId) => void;
  onUpdateLayers: (patch: Partial<SceneLayerConfig>) => void;
  onUpdateAvatar: (patch: Partial<AvatarConfig>) => void;
  onChangeBackground: (patch: Partial<BackgroundConfig>) => void;
  onSaveBackground?: () => void;
  onSetCustomBgImage: (dataUrl: string | null) => boolean;
  onSetCustomFgImage: (dataUrl: string | null) => boolean;
  onUpdateTransition: (patch: Partial<SceneTransitionConfig>) => void;
  onTestTransition: () => void;
}

const TRANSITION_OPTIONS: { id: SceneTransitionType; label: string; desc: string }[] = [
  { id: 'cut', label: 'Cut', desc: 'Instan' },
  { id: 'fade', label: 'Fade', desc: 'Halus' },
  { id: 'zoom', label: 'Zoom', desc: 'Dekat' },
  { id: 'slide', label: 'Slide', desc: 'Geser' },
];

const QUICK_FRAMINGS: {
  id: string;
  label: string;
  scale: number;
  offsetX: number;
  offsetY: number;
}[] = [
  { id: 'center', label: 'Tengah', scale: 1, offsetX: 0, offsetY: 0 },
  { id: 'closeup', label: 'Close-Up', scale: 1.32, offsetX: 0, offsetY: 0.22 },
  { id: 'left', label: 'Kiri', scale: 0.96, offsetX: -0.34, offsetY: 0.04 },
  { id: 'right', label: 'Kanan', scale: 0.96, offsetX: 0.34, offsetY: 0.04 },
  { id: 'full', label: 'Jauh', scale: 0.8, offsetX: 0, offsetY: -0.06 },
];

export const ScenePanel: React.FC<ScenePanelProps> = ({
  scenes,
  activeSceneId,
  activeLayers,
  avatar,
  background,
  customBgImage,
  customFgImage,
  sceneMediaFlags,
  transition,
  stageCanvasRef,
  pipShape = 'normal',
  pipSize = 120,
  scenePositionLocked = true,
  onToggleScenePositionLock,
  onSelectScene,
  onSaveCurrentToScene,
  onRenameScene,
  onResetScene,
  onUpdateLayers,
  onUpdateAvatar,
  onChangeBackground,
  onSaveBackground,
  onSetCustomBgImage,
  onSetCustomFgImage,
  onUpdateTransition,
  onTestTransition,
}) => {
  const [editingSceneId, setEditingSceneId] = useState<SceneId | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [savedSceneFlash, setSavedSceneFlash] = useState<SceneId | null>(null);

  // Per-scene upload & position state
  const [layerTab, setLayerTab] = useState<'bg' | 'fg'>('bg');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = useState<'bg' | 'fg' | null>(null);
  const [pickingChroma, setPickingChroma] = useState(false);
  const [isEditingBgPos, setIsEditingBgPos] = useState(false);
  const [isEditingFgPos, setIsEditingFgPos] = useState(false);
  const [isEditingAvatarPos, setIsEditingAvatarPos] = useState(false);
  const [bgDraftSnapshot, setBgDraftSnapshot] = useState<{
    scale: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
  } | null>(null);
  const [fgDraftSnapshot, setFgDraftSnapshot] = useState<{
    fgScale: number;
    fgOffsetX: number;
    fgOffsetY: number;
    fgRotation: number;
  } | null>(null);
  const [avatarDraftSnapshot, setAvatarDraftSnapshot] = useState<{
    scale: number;
    offsetY: number;
    avatarOffsetX: number;
    avatarFlipX: boolean;
  } | null>(null);
  const [bgSavedNotice, setBgSavedNotice] = useState(false);
  const [fgSavedNotice, setFgSavedNotice] = useState(false);
  const [avatarSavedNotice, setAvatarSavedNotice] = useState(false);
  const bgSavedTimerRef = useRef<number | null>(null);
  const fgSavedTimerRef = useRef<number | null>(null);
  const avatarSavedTimerRef = useRef<number | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const fgInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (bgSavedTimerRef.current) window.clearTimeout(bgSavedTimerRef.current);
      if (fgSavedTimerRef.current) window.clearTimeout(fgSavedTimerRef.current);
      if (avatarSavedTimerRef.current) window.clearTimeout(avatarSavedTimerRef.current);
    };
  }, []);

  // Reset uncommitted edit/pipet states when switching Scene slots (auto-locks again)
  useEffect(() => {
    setIsEditingBgPos(false);
    setIsEditingFgPos(false);
    setIsEditingAvatarPos(false);
    setBgDraftSnapshot(null);
    setFgDraftSnapshot(null);
    setAvatarDraftSnapshot(null);
    setPickingChroma(false);
    setUploadError(null);
    setBgSavedNotice(false);
    setFgSavedNotice(false);
    setAvatarSavedNotice(false);
  }, [activeSceneId]);

  const activeScene = scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const hasCustomFg = Boolean(customFgImage);

  const fgChromaEnabled = Boolean(background.fgChromaEnabled);
  const fgChromaColor = background.fgChromaColor || DEFAULT_BACKGROUND_CONFIG.fgChromaColor;
  const fgChromaSimilarity = Number.isFinite(background.fgChromaSimilarity)
    ? background.fgChromaSimilarity
    : DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity;
  const fgChromaSmoothness = Number.isFinite(background.fgChromaSmoothness)
    ? background.fgChromaSmoothness
    : DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness;
  const fgChromaSpill = Number.isFinite(background.fgChromaSpill)
    ? background.fgChromaSpill
    : DEFAULT_BACKGROUND_CONFIG.fgChromaSpill;

  const isChromaDirty =
    fgChromaColor.toUpperCase() !== DEFAULT_BACKGROUND_CONFIG.fgChromaColor ||
    Math.round(fgChromaSimilarity) !== DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity ||
    Math.round(fgChromaSmoothness) !== DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness ||
    Math.round(fgChromaSpill) !== DEFAULT_BACKGROUND_CONFIG.fgChromaSpill;

  useEffect(() => {
    if (!customFgImage || layerTab !== 'fg' || !fgChromaEnabled) {
      setPickingChroma(false);
    }
  }, [customFgImage, layerTab, fgChromaEnabled]);

  const handleSampleChromaPixel = (e: React.MouseEvent<HTMLImageElement>) => {
    const imgEl = e.currentTarget;
    const rect = imgEl.getBoundingClientRect();
    if (!rect.width || !rect.height || !imgEl.naturalWidth || !imgEl.naturalHeight) return;

    // Account for object-contain letterboxing inside the preview box
    const imgRatio = imgEl.naturalWidth / imgEl.naturalHeight;
    const boxRatio = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offX = 0;
    let offY = 0;
    if (imgRatio > boxRatio) {
      drawH = rect.width / imgRatio;
      offY = (rect.height - drawH) * 0.5;
    } else {
      drawW = rect.height * imgRatio;
      offX = (rect.width - drawW) * 0.5;
    }
    const relX = (e.clientX - rect.left - offX) / drawW;
    const relY = (e.clientY - rect.top - offY) / drawH;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return;

    const px = Math.min(imgEl.naturalWidth - 1, Math.max(0, Math.floor(relX * imgEl.naturalWidth)));
    const py = Math.min(imgEl.naturalHeight - 1, Math.max(0, Math.floor(relY * imgEl.naturalHeight)));

    try {
      const tmp = document.createElement('canvas');
      tmp.width = imgEl.naturalWidth;
      tmp.height = imgEl.naturalHeight;
      const ctx = tmp.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(imgEl, 0, 0);
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      const hex = `#${[pixel[0], pixel[1], pixel[2]]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()}`;
      onChangeBackground({ fgChromaEnabled: true, fgChromaColor: hex });
      setPickingChroma(false);
    } catch {
      setPickingChroma(false);
    }
  };

  const activePresetMeta = BACKGROUND_PRESETS.find((bg) => bg.id === background.preset);
  const hasImageBg =
    Boolean(activePresetMeta?.imageUrl) ||
    (background.preset === 'custom_image' && Boolean(customBgImage));
  const hasFgImage = Boolean(customFgImage);

  const handleUploadFile = async (
    kind: 'bg' | 'fg',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadBusy(kind);
    try {
      const dataUrl = await processUploadedImage(file, {
        maxDimension: kind === 'bg' ? 1280 : 960,
        preserveAlpha: kind === 'fg' || file.type === 'image/png' || file.type === 'image/webp',
      });
      const persisted =
        kind === 'bg' ? onSetCustomBgImage(dataUrl) : onSetCustomFgImage(dataUrl);
      setLayerTab(kind);
      if (!persisted) {
        setUploadError(
          'Gambar terpasang di scene ini, tetapi memori penyimpanan penuh sehingga mungkin tidak tersimpan saat aplikasi ditutup.'
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memuat gambar.');
    } finally {
      setUploadBusy(null);
    }
  };

  const isBgTab = layerTab === 'bg';
  const layerActive = isBgTab ? hasImageBg : hasFgImage;
  const layerPosLocked = isBgTab ? !isEditingBgPos : !isEditingFgPos;
  const avatarPosLocked = !isEditingAvatarPos;

  const handleStartEditBgPos = () => {
    setBgDraftSnapshot({
      scale: Number.isFinite(background.scale) ? background.scale : 1,
      offsetX: Number.isFinite(background.offsetX) ? background.offsetX : 0,
      offsetY: Number.isFinite(background.offsetY) ? background.offsetY : 0,
      rotation: Number.isFinite(background.rotation) ? background.rotation : 0,
    });
    setBgSavedNotice(false);
    setIsEditingBgPos(true);
  };

  const handleCancelEditBgPos = () => {
    if (bgDraftSnapshot) {
      onChangeBackground(bgDraftSnapshot);
    }
    setBgDraftSnapshot(null);
    setIsEditingBgPos(false);
  };

  const handleSaveEditBgPos = () => {
    setBgDraftSnapshot(null);
    setIsEditingBgPos(false);
    onSaveBackground?.();
    setBgSavedNotice(true);
    if (bgSavedTimerRef.current) window.clearTimeout(bgSavedTimerRef.current);
    bgSavedTimerRef.current = window.setTimeout(() => setBgSavedNotice(false), 2000);
  };

  const handleStartEditFgPos = () => {
    setFgDraftSnapshot({
      fgScale: Number.isFinite(background.fgScale) ? background.fgScale : 1,
      fgOffsetX: Number.isFinite(background.fgOffsetX) ? background.fgOffsetX : 0,
      fgOffsetY: Number.isFinite(background.fgOffsetY) ? background.fgOffsetY : 0,
      fgRotation: Number.isFinite(background.fgRotation) ? background.fgRotation : 0,
    });
    setFgSavedNotice(false);
    setIsEditingFgPos(true);
  };

  const handleCancelEditFgPos = () => {
    if (fgDraftSnapshot) {
      onChangeBackground(fgDraftSnapshot);
    }
    setFgDraftSnapshot(null);
    setIsEditingFgPos(false);
  };

  const handleSaveEditFgPos = () => {
    setFgDraftSnapshot(null);
    setIsEditingFgPos(false);
    onSaveBackground?.();
    setFgSavedNotice(true);
    if (fgSavedTimerRef.current) window.clearTimeout(fgSavedTimerRef.current);
    fgSavedTimerRef.current = window.setTimeout(() => setFgSavedNotice(false), 2000);
  };

  const handleStartEditAvatarPos = () => {
    setAvatarDraftSnapshot({
      scale: Number.isFinite(avatar.scale) ? avatar.scale : 1,
      offsetY: Number.isFinite(avatar.offsetY) ? avatar.offsetY : 0,
      avatarOffsetX: Number.isFinite(activeLayers.avatarOffsetX) ? activeLayers.avatarOffsetX : 0,
      avatarFlipX: Boolean(activeLayers.avatarFlipX),
    });
    setAvatarSavedNotice(false);
    setIsEditingAvatarPos(true);
  };

  const handleCancelEditAvatarPos = () => {
    if (avatarDraftSnapshot) {
      onUpdateAvatar({
        scale: avatarDraftSnapshot.scale,
        offsetY: avatarDraftSnapshot.offsetY,
      });
      onUpdateLayers({
        avatarOffsetX: avatarDraftSnapshot.avatarOffsetX,
        avatarFlipX: avatarDraftSnapshot.avatarFlipX,
      });
    }
    setAvatarDraftSnapshot(null);
    setIsEditingAvatarPos(false);
  };

  const handleSaveEditAvatarPos = () => {
    setAvatarDraftSnapshot(null);
    setIsEditingAvatarPos(false);
    onSaveBackground?.();
    setAvatarSavedNotice(true);
    if (avatarSavedTimerRef.current) window.clearTimeout(avatarSavedTimerRef.current);
    avatarSavedTimerRef.current = window.setTimeout(() => setAvatarSavedNotice(false), 2000);
  };

  const scaleVal = isBgTab
    ? Number.isFinite(background.scale)
      ? background.scale
      : 1
    : Number.isFinite(background.fgScale)
      ? background.fgScale
      : 1;
  const offsetXVal = isBgTab
    ? Number.isFinite(background.offsetX)
      ? background.offsetX
      : 0
    : Number.isFinite(background.fgOffsetX)
      ? background.fgOffsetX
      : 0;
  const offsetYVal = isBgTab
    ? Number.isFinite(background.offsetY)
      ? background.offsetY
      : 0
    : Number.isFinite(background.fgOffsetY)
      ? background.fgOffsetY
      : 0;
  const rotationVal = isBgTab
    ? Number.isFinite(background.rotation)
      ? background.rotation
      : 0
    : Number.isFinite(background.fgRotation)
      ? background.fgRotation
      : 0;

  const isTransformDirty = isBgTab
    ? Math.abs(scaleVal - DEFAULT_BACKGROUND_CONFIG.scale) > 0.001 ||
      Math.abs(offsetXVal - DEFAULT_BACKGROUND_CONFIG.offsetX) > 0.1 ||
      Math.abs(offsetYVal - DEFAULT_BACKGROUND_CONFIG.offsetY) > 0.1 ||
      Math.abs(rotationVal - DEFAULT_BACKGROUND_CONFIG.rotation) > 0.1
    : Math.abs(scaleVal - DEFAULT_BACKGROUND_CONFIG.fgScale) > 0.001 ||
      Math.abs(offsetXVal - DEFAULT_BACKGROUND_CONFIG.fgOffsetX) > 0.1 ||
      Math.abs(offsetYVal - DEFAULT_BACKGROUND_CONFIG.fgOffsetY) > 0.1 ||
      Math.abs(rotationVal - DEFAULT_BACKGROUND_CONFIG.fgRotation) > 0.1;

  const handleTransformChange = (
    field: 'scale' | 'offsetX' | 'offsetY' | 'rotation',
    val: number
  ) => {
    if (isBgTab) {
      onChangeBackground({ [field]: val });
    } else {
      const key =
        field === 'scale'
          ? 'fgScale'
          : field === 'offsetX'
            ? 'fgOffsetX'
            : field === 'offsetY'
              ? 'fgOffsetY'
              : 'fgRotation';
      onChangeBackground({ [key]: val });
    }
  };

  const handleResetTransform = () => {
    if (isBgTab) {
      onChangeBackground({
        scale: DEFAULT_BACKGROUND_CONFIG.scale,
        offsetX: DEFAULT_BACKGROUND_CONFIG.offsetX,
        offsetY: DEFAULT_BACKGROUND_CONFIG.offsetY,
        rotation: DEFAULT_BACKGROUND_CONFIG.rotation,
      });
    } else {
      onChangeBackground({
        fgScale: DEFAULT_BACKGROUND_CONFIG.fgScale,
        fgOffsetX: DEFAULT_BACKGROUND_CONFIG.fgOffsetX,
        fgOffsetY: DEFAULT_BACKGROUND_CONFIG.fgOffsetY,
        fgRotation: DEFAULT_BACKGROUND_CONFIG.fgRotation,
      });
    }
  };

  const beginRename = (scene: ScenePreset) => {
    setEditingSceneId(scene.id);
    setDraftLabel(scene.label);
  };

  const commitRename = () => {
    if (editingSceneId) {
      const trimmed = draftLabel.trim();
      if (trimmed) onRenameScene(editingSceneId, trimmed.slice(0, 18));
    }
    setEditingSceneId(null);
  };

  const handleSaveSlot = (sceneId: SceneId) => {
    onSaveCurrentToScene(sceneId);
    setSavedSceneFlash(sceneId);
    window.setTimeout(() => {
      setSavedSceneFlash((cur) => (cur === sceneId ? null : cur));
    }, 1500);
  };

  const sourceRows: {
    key: string;
    label: string;
    hint: string;
    visible: boolean;
    disabled?: boolean;
    onToggle: () => void;
  }[] = [
    {
      key: 'bg',
      label: 'Latar Belakang',
      hint: 'Gambar studio / warna / chroma',
      visible: activeLayers.showBackground,
      onToggle: () => onUpdateLayers({ showBackground: !activeLayers.showBackground }),
    },
    {
      key: 'avatar',
      label: 'Avatar VTuber',
      hint: 'Matikan untuk scene BRB / jeda',
      visible: activeLayers.showAvatar,
      onToggle: () => onUpdateLayers({ showAvatar: !activeLayers.showAvatar }),
    },
    {
      key: 'fg',
      label: 'Aksesoris Depan (FG)',
      hint: hasCustomFg ? 'Layer gambar depan aktif' : 'Belum ada gambar FG diunggah',
      visible: activeLayers.showForeground,
      disabled: !hasCustomFg,
      onToggle: () => onUpdateLayers({ showForeground: !activeLayers.showForeground }),
    },
    {
      key: 'overlays',
      label: 'Overlay Live (Gift & Subtitle)',
      hint: 'Notifikasi gift & teks komentar',
      visible: activeLayers.showOverlays,
      onToggle: () => onUpdateLayers({ showOverlays: !activeLayers.showOverlays }),
    },
    {
      key: 'banner',
      label: 'Teks Banner Scene',
      hint: 'Label judul ala lower-third OBS',
      visible: activeLayers.bannerVisible,
      onToggle: () => onUpdateLayers({ bannerVisible: !activeLayers.bannerVisible }),
    },
  ];

  return (
    <div className="space-y-5 pb-4">
      {/* Hidden File Inputs */}
      <input
        ref={bgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleUploadFile('bg', e)}
      />
      <input
        ref={fgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleUploadFile('fg', e)}
      />

      {/* 1. OBS "Scenes" Dock */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <Clapperboard className="h-3.5 w-3.5 text-accent" />
            <span>Scenes ({scenes.length} Slot)</span>
          </span>
          {onToggleScenePositionLock ? (
            <button
              type="button"
              onClick={onToggleScenePositionLock}
              aria-pressed={scenePositionLocked}
              title={
                scenePositionLocked
                  ? 'Posisi avatar & latar otomatis terkunci saat ganti scene'
                  : 'Posisi mengikuti preset masing-masing scene'
              }
              className={`inline-flex h-[22px] items-center gap-1 rounded-md border px-2 text-[9px] font-semibold transition-colors active:scale-[0.98] ${
                scenePositionLocked
                  ? 'border-accent/50 bg-accent/15 text-accent-soft'
                  : 'border-white/12 bg-surface-elevated text-[#9AA0AD] hover:text-white'
              }`}
            >
              {scenePositionLocked ? (
                <Lock className="h-2.5 w-2.5 shrink-0" />
              ) : (
                <Unlock className="h-2.5 w-2.5 shrink-0" />
              )}
              <span>{scenePositionLocked ? 'Posisi Terkunci' : 'Ikut Scene'}</span>
            </button>
          ) : (
            <span className="text-[9.5px] font-medium text-accent-soft">{activeScene?.label}</span>
          )}
        </div>

        <div className="space-y-1.5">
          {scenes.map((scene, idx) => {
            const isActive = scene.id === activeSceneId;
            const isEditing = editingSceneId === scene.id;
            const isFlashed = savedSceneFlash === scene.id;
            return (
              <div
                key={scene.id}
                className={`flex items-center gap-2 rounded-xl border p-2 transition-colors ${
                  isActive
                    ? 'border-accent bg-accent/12'
                    : 'border-white/8 bg-canvas/60 hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectScene(scene.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className={`font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[9.5px] font-bold ${
                      isActive ? 'bg-accent text-accent-ink' : 'bg-white/10 text-[#E2E5EC]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <input
                        type="text"
                        value={draftLabel}
                        maxLength={18}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setDraftLabel(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setEditingSceneId(null);
                        }}
                        className="w-full rounded-md border border-accent bg-canvas px-1.5 py-0.5 text-xs font-semibold text-white focus:outline-none"
                      />
                    ) : (
                      <p className="truncate text-xs font-semibold text-[#F4F5F7]">{scene.label}</p>
                    )}
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] text-[#9AA0AD]">
                      <span
                        className="h-2 w-2 rounded-full border border-white/25"
                        style={{ backgroundColor: scene.avatar.hairColor }}
                      />
                      <span
                        className="h-2 w-2 rounded-full border border-white/25"
                        style={{ backgroundColor: scene.avatar.accessoryColor }}
                      />
                      <span className="truncate">
                        {scene.avatar.name || 'Avatar'}
                        {!scene.layers.showAvatar ? ' · Tanpa Avatar' : ''}
                      </span>
                      {scene.id === 'scene_4' && (
                        <span className="shrink-0 rounded bg-accent/20 px-1 py-px text-[8px] font-bold text-accent-soft">
                          PiP
                        </span>
                      )}
                      {sceneMediaFlags?.[scene.id]?.hasBg && (
                        <span className="shrink-0 rounded bg-accent/18 px-1 py-px text-[8px] font-bold text-accent-soft">
                          BG
                        </span>
                      )}
                      {sceneMediaFlags?.[scene.id]?.hasFg && (
                        <span className="shrink-0 rounded bg-white/12 px-1 py-px text-[8px] font-bold text-[#E2E5EC]">
                          FG
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => beginRename(scene)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA0AD] transition-colors hover:bg-white/10 hover:text-white"
                    title="Ubah nama scene"
                    aria-label={`Ubah nama ${scene.label}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSlot(scene.id)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      isFlashed
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-[#9AA0AD] hover:bg-white/10 hover:text-accent-soft'
                    }`}
                    title="Simpan tampilan saat ini ke scene ini"
                    aria-label={`Simpan ke ${scene.label}`}
                  >
                    {isFlashed ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetScene(scene.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA0AD] transition-colors hover:bg-white/10 hover:text-white"
                    title="Reset scene ke bawaan"
                    aria-label={`Reset ${scene.label}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[9.5px] leading-relaxed text-[#9AA0AD]">
          {scenePositionLocked ? (
            <>
              Posisi avatar, latar belakang &amp; aksesoris{' '}
              <strong className="text-accent-soft">otomatis terkunci</strong> sehingga tidak
              berubah saat berpindah antar scene.
            </>
          ) : (
            <>
              Setiap scene menyimpan dan memakai posisinya sendiri di{' '}
              <strong className="text-[#E2E5EC]">{activeScene?.label}</strong>.
            </>
          )}
        </p>

        {/* Preview terpisah mengikuti settingan PiP Mode saat Scene 4 aktif */}
        {activeSceneId === 'scene_4' && (
          <PipPreviewBox
            stageCanvasRef={stageCanvasRef}
            pipShape={pipShape}
            pipSize={pipSize}
            title={`Preview ${activeScene?.label || 'Scene 4'} (Mode PiP)`}
          />
        )}
      </section>

      {/* 2. Upload Latar Belakang & Latar Depan (Aksesoris) per Scene */}
      <section className="space-y-2 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ImagePlus className="h-3.5 w-3.5 text-accent" />
            <h3 className="text-xs font-semibold text-[#F4F5F7]">Upload Latar & Aksesoris</h3>
          </div>
          <span className="truncate text-[9.5px] font-medium text-accent-soft">
            {activeScene?.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Card: Latar Belakang */}
          <div
            className={`flex flex-col justify-between rounded-xl border p-2 transition-colors ${
              background.preset === 'custom_image' && customBgImage
                ? 'border-accent bg-accent/10'
                : 'border-white/10 bg-canvas/60'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (customBgImage) {
                  onChangeBackground({ preset: 'custom_image' });
                  setLayerTab('bg');
                } else {
                  bgInputRef.current?.click();
                }
              }}
              className="group relative flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/15 bg-canvas"
              title={customBgImage ? 'Gunakan latar ini' : 'Pilih gambar latar belakang'}
            >
              {customBgImage ? (
                <>
                  <img
                    src={customBgImage}
                    alt="Latar belakang unggahan"
                    className="h-full w-full object-cover"
                  />
                  {background.preset === 'custom_image' && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-accent-ink">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </>
              ) : (
                <span className="flex flex-col items-center gap-0.5 text-[9.5px] text-[#9AA0AD] group-hover:text-white">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih Gambar
                </span>
              )}
            </button>

            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="truncate text-[9.5px] font-semibold text-[#E4E7EC]">
                Latar Belakang
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                disabled={uploadBusy !== null}
                onClick={() => bgInputRef.current?.click()}
                className="flex h-[24px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#E4E7EC] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <Upload className="h-3 w-3 text-accent" />
                {uploadBusy === 'bg' ? 'Memuat...' : customBgImage ? 'Ganti' : 'Upload'}
              </button>
              {customBgImage && (
                <button
                  type="button"
                  onClick={() => {
                    onSetCustomBgImage(null);
                    setUploadError(null);
                  }}
                  className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-surface-elevated text-[#9AA0AD] transition-colors hover:border-red-500/40 hover:text-red-300"
                  aria-label="Hapus latar belakang"
                  title="Hapus latar belakang"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Card: Latar Depan / Aksesoris */}
          <div
            className={`flex flex-col justify-between rounded-xl border p-2 transition-colors ${
              customFgImage && background.fgVisible
                ? 'border-accent bg-accent/10'
                : 'border-white/10 bg-canvas/60'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (customFgImage) {
                  setLayerTab('fg');
                } else {
                  fgInputRef.current?.click();
                }
              }}
              className="group relative flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/15 bg-checkerboard"
              title={customFgImage ? 'Atur posisi aksesoris' : 'Pilih gambar aksesoris depan'}
            >
              {customFgImage ? (
                <img
                  src={customFgImage}
                  alt="Aksesoris latar depan"
                  className={`h-full w-full object-contain p-1 ${
                    background.fgVisible ? '' : 'opacity-40'
                  }`}
                />
              ) : (
                <span className="flex flex-col items-center gap-0.5 rounded bg-canvas/75 px-2 py-1 text-[9.5px] text-[#C8CDD8] group-hover:text-white">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih PNG
                </span>
              )}
            </button>

            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="truncate text-[9.5px] font-semibold text-[#E4E7EC]">
                Latar Depan
              </span>
              {customFgImage && (
                <span className="text-[9px] text-[#9AA0AD]">
                  {background.fgVisible ? 'Aktif' : 'Sembunyi'}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                disabled={uploadBusy !== null}
                onClick={() => fgInputRef.current?.click()}
                className="flex h-[24px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#E4E7EC] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <Upload className="h-3 w-3 text-accent" />
                {uploadBusy === 'fg' ? 'Memuat...' : customFgImage ? 'Ganti' : 'Upload'}
              </button>
              {customFgImage && (
                <>
                  <button
                    type="button"
                    onClick={() => onChangeBackground({ fgVisible: !background.fgVisible })}
                    className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-surface-elevated text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                    aria-label={
                      background.fgVisible
                        ? 'Sembunyikan latar depan'
                        : 'Tampilkan latar depan'
                    }
                    title={background.fgVisible ? 'Sembunyikan' : 'Tampilkan'}
                  >
                    {background.fgVisible ? (
                      <Eye className="h-3 w-3" />
                    ) : (
                      <EyeOff className="h-3 w-3 text-[#6C7280]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSetCustomFgImage(null);
                      setUploadError(null);
                    }}
                    className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-surface-elevated text-[#9AA0AD] transition-colors hover:border-red-500/40 hover:text-red-300"
                    aria-label="Hapus latar depan"
                    title="Hapus latar depan"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <p className="text-[9.5px] leading-snug text-[#9AA0AD]">
          Tip: tiap slot Scene menyimpan gambar latar & aksesoris depannya sendiri. Gunakan
          PNG/WebP transparan untuk mic, meja podcast, bingkai, atau stiker.
        </p>
        {uploadError && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[9.5px] text-amber-200">
            {uploadError}
          </p>
        )}
      </section>

      {/* 3. Posisi Lapisan: Perbesar, Geser, Putar (Tab Belakang / Depan) */}
      <section className="space-y-3 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-accent" />
            <h3 className="text-xs font-semibold text-[#F4F5F7]">Posisi</h3>
          </div>

          <div className="flex rounded-lg border border-white/10 bg-canvas p-0.5">
            <button
              type="button"
              onClick={() => setLayerTab('bg')}
              className={`relative rounded-md px-2.5 py-1 text-[9.5px] font-semibold transition-colors ${
                isBgTab ? 'bg-accent text-accent-ink' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              Belakang
              {!isBgTab && isEditingBgPos && (
                <span
                  className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-300 align-middle"
                  aria-hidden="true"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setLayerTab('fg')}
              className={`rounded-md px-2.5 py-1 text-[9.5px] font-semibold transition-colors ${
                !isBgTab ? 'bg-accent text-accent-ink' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              Depan
            </button>
          </div>
        </div>

        {/* Bar Edit & Simpan (Belakang & Depan otomatis terkunci agar posisi tidak bergeser) */}
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
            !layerPosLocked
              ? 'border-accent/50 bg-accent/10'
              : 'border-white/8 bg-surface-deep'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[9.5px] font-medium">
            {!layerPosLocked ? (
              <>
                <Pencil className="h-3 w-3 shrink-0 text-accent-soft" />
                <span className="truncate text-accent-pale">Mode edit aktif</span>
              </>
            ) : (isBgTab ? bgSavedNotice : fgSavedNotice) ? (
              <>
                <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                <span className="truncate text-emerald-300">Posisi tersimpan &amp; terkunci</span>
              </>
            ) : (
              <>
                <Lock className="h-3 w-3 shrink-0 text-accent-soft" />
                <span className="truncate text-[#9AA0AD]">Posisi terkunci</span>
              </>
            )}
          </span>

          <div className="flex shrink-0 items-center gap-1">
            {!layerPosLocked ? (
              <>
                {isTransformDirty && (
                  <button
                    type="button"
                    onClick={handleResetTransform}
                    className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                    title={isBgTab ? 'Reset posisi latar belakang' : 'Reset posisi aksesoris'}
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={isBgTab ? handleCancelEditBgPos : handleCancelEditFgPos}
                  className="flex h-[22px] items-center rounded-md border border-white/12 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={isBgTab ? handleSaveEditBgPos : handleSaveEditFgPos}
                  className="flex h-[22px] items-center gap-1 rounded-md bg-accent px-2.5 text-[9.5px] font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  <Save className="h-2.5 w-2.5" />
                  Simpan
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={isBgTab ? handleStartEditBgPos : handleStartEditFgPos}
                className="flex h-[22px] items-center gap-1 rounded-md border border-white/12 bg-surface-elevated px-2.5 text-[9.5px] font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:bg-accent/15"
              >
                <Pencil className="h-2.5 w-2.5 text-accent" />
                Edit
              </button>
            )}
          </div>
        </div>

        {!layerActive && (
          <p className="text-[9.5px] leading-snug text-[#9AA0AD]">
            {isBgTab
              ? 'Pilih Studio Podcast di menu Latar atau upload gambar Latar Belakang untuk melihat perubahan.'
              : 'Upload gambar di Latar Depan untuk menampilkan dan mengatur posisi aksesoris.'}
          </p>
        )}

        <div
          className={`space-y-2.5 ${
            layerPosLocked ? 'pointer-events-none opacity-55' : layerActive ? '' : 'opacity-50'
          }`}
        >
          {/* Perbesar */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-[9.5px]">
              <span className="flex items-center gap-1.5 text-[#C8CDD8]">
                <ZoomIn className="h-3 w-3 text-accent" />
                Perbesar
              </span>
              <span className="font-mono-num text-[#9AA0AD]">{Math.round(scaleVal * 100)}%</span>
            </span>
            <input
              type="range"
              disabled={layerPosLocked}
              min={isBgTab ? 50 : 10}
              max={300}
              step={1}
              value={Math.round(scaleVal * 100)}
              onChange={(e) => handleTransformChange('scale', Number(e.target.value) / 100)}
              className="studio-slider"
            />
          </label>

          {/* Geser X */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-[9.5px]">
              <span className="flex items-center gap-1.5 text-[#C8CDD8]">
                <MoveHorizontal className="h-3 w-3 text-accent" />
                Geser Kiri / Kanan
              </span>
              <span className="font-mono-num text-[#9AA0AD]">
                {offsetXVal > 0 ? `+${Math.round(offsetXVal)}` : Math.round(offsetXVal)}%
              </span>
            </span>
            <input
              type="range"
              disabled={layerPosLocked}
              min={-100}
              max={100}
              step={1}
              value={Math.round(offsetXVal)}
              onChange={(e) => handleTransformChange('offsetX', Number(e.target.value))}
              className="studio-slider"
            />
          </label>

          {/* Geser Y */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-[9.5px]">
              <span className="flex items-center gap-1.5 text-[#C8CDD8]">
                <MoveVertical className="h-3 w-3 text-accent" />
                Geser Atas / Bawah
              </span>
              <span className="font-mono-num text-[#9AA0AD]">
                {offsetYVal > 0 ? `+${Math.round(offsetYVal)}` : Math.round(offsetYVal)}%
              </span>
            </span>
            <input
              type="range"
              disabled={layerPosLocked}
              min={-100}
              max={100}
              step={1}
              value={Math.round(offsetYVal)}
              onChange={(e) => handleTransformChange('offsetY', Number(e.target.value))}
              className="studio-slider"
            />
          </label>

          {/* Putar */}
          <div className="space-y-1.5">
            <label className="block space-y-1">
              <span className="flex items-center justify-between text-[9.5px]">
                <span className="flex items-center gap-1.5 text-[#C8CDD8]">
                  <RotateCw className="h-3 w-3 text-accent" />
                  Putar
                </span>
                <span className="font-mono-num text-[#9AA0AD]">
                  {rotationVal > 0 ? `+${Math.round(rotationVal)}` : Math.round(rotationVal)}°
                </span>
              </span>
              <input
                type="range"
                disabled={layerPosLocked}
                min={-180}
                max={180}
                step={1}
                value={Math.round(rotationVal)}
                onChange={(e) => handleTransformChange('rotation', Number(e.target.value))}
                className="studio-slider"
              />
            </label>
            <div className="grid grid-cols-4 gap-1">
              {([-90, 0, 90, 180] as const).map((deg) => {
                const active = Math.round(rotationVal) === deg;
                return (
                  <button
                    key={deg}
                    type="button"
                    disabled={layerPosLocked}
                    onClick={() => handleTransformChange('rotation', deg)}
                    className={`min-h-[24px] rounded-md border font-mono-num text-[9.5px] font-medium transition-colors ${
                      active
                        ? 'border-accent bg-accent/15 text-white'
                        : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20 hover:text-white'
                    }`}
                  >
                    {deg > 0 ? `+${deg}°` : `${deg}°`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chroma Key Latar Depan (visible in Depan tab) */}
        {!isBgTab && (
          <div className="space-y-2.5 border-t border-white/8 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-[9.5px] font-semibold text-[#F4F5F7]">
                  Chroma Key Latar Depan
                </h4>
                <p className="text-[9.5px] text-[#9AA0AD]">
                  Hapus latar warna polos dari aksesoris
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeBackground({ fgChromaEnabled: !fgChromaEnabled })}
                className={`min-h-[24px] shrink-0 rounded-lg border px-2.5 text-[9.5px] font-semibold transition-colors ${
                  fgChromaEnabled
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-white/12 bg-surface-elevated text-[#C8CDD8] hover:border-white/25 hover:text-white'
                }`}
              >
                {fgChromaEnabled ? 'Aktif' : 'Mati'}
              </button>
            </div>

            {fgChromaEnabled && (
              <div className={`space-y-2.5 ${hasFgImage ? '' : 'opacity-50'}`}>
                {/* Preset warna + Pipet */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { hex: '#00B140', label: 'Hijau' },
                      { hex: '#0047BB', label: 'Biru' },
                      { hex: '#FFFFFF', label: 'Putih' },
                      { hex: '#000000', label: 'Hitam' },
                    ] as const
                  ).map((swatch) => {
                    const active = fgChromaColor.toUpperCase() === swatch.hex;
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => {
                          onChangeBackground({ fgChromaColor: swatch.hex });
                          setPickingChroma(false);
                        }}
                        className={`flex h-[24px] items-center gap-1.5 rounded-md border px-2 text-[9.5px] font-medium transition-colors ${
                          active
                            ? 'border-accent bg-accent/15 text-white'
                            : 'border-white/10 bg-surface-elevated text-[#C8CDD8] hover:border-white/25'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-sm border border-white/25"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        {swatch.label}
                      </button>
                    );
                  })}

                  <label
                    className="flex h-[24px] cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] text-[#C8CDD8] hover:border-white/25"
                    title="Pilih warna kustom"
                  >
                    <span
                      className="h-3 w-3 rounded-sm border border-white/25"
                      style={{ backgroundColor: fgChromaColor }}
                    />
                    <span className="font-mono-num">{fgChromaColor.toUpperCase()}</span>
                    <input
                      type="color"
                      value={fgChromaColor}
                      onChange={(e) => {
                        onChangeBackground({ fgChromaColor: e.target.value.toUpperCase() });
                        setPickingChroma(false);
                      }}
                      className="sr-only"
                    />
                  </label>

                  {hasFgImage && (
                    <button
                      type="button"
                      onClick={() => setPickingChroma((v) => !v)}
                      className={`flex h-[24px] items-center gap-1 rounded-md border px-2 text-[9.5px] font-medium transition-colors ${
                        pickingChroma
                          ? 'border-accent bg-accent text-accent-ink'
                          : 'border-white/10 bg-surface-elevated text-[#E4E7EC] hover:border-white/25'
                      }`}
                      title="Ketuk warna pada gambar aksesoris"
                    >
                      <Pipette className="h-3 w-3" />
                      {pickingChroma ? 'Batal' : 'Pipet'}
                    </button>
                  )}
                </div>

                {/* Inline tap-to-sample preview when Pipet active */}
                {pickingChroma && customFgImage && (
                  <div className="space-y-1 rounded-lg border border-accent/60 bg-canvas p-2">
                    <p className="text-center text-[9.5px] font-medium text-accent-pale">
                      Ketuk bagian latar pada gambar yang ingin dihapus
                    </p>
                    <div className="flex h-32 w-full items-center justify-center overflow-hidden rounded-md bg-checkerboard">
                      <img
                        src={customFgImage}
                        alt="Pilih warna chroma key"
                        onClick={handleSampleChromaPixel}
                        className="h-full w-full cursor-crosshair object-contain"
                      />
                    </div>
                  </div>
                )}

                {/* Toleransi */}
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[9.5px]">
                    <span className="text-[#C8CDD8]">Toleransi</span>
                    <span className="font-mono-num text-[#9AA0AD]">
                      {Math.round(fgChromaSimilarity)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={90}
                    step={1}
                    value={Math.round(fgChromaSimilarity)}
                    onChange={(e) =>
                      onChangeBackground({ fgChromaSimilarity: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                {/* Kehalusan Tepi */}
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[9.5px]">
                    <span className="text-[#C8CDD8]">Kehalusan Tepi</span>
                    <span className="font-mono-num text-[#9AA0AD]">
                      {Math.round(fgChromaSmoothness)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={Math.round(fgChromaSmoothness)}
                    onChange={(e) =>
                      onChangeBackground({ fgChromaSmoothness: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                {/* Kurangi Pantulan (Despill) */}
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[9.5px]">
                    <span className="text-[#C8CDD8]">Kurangi Pantulan</span>
                    <span className="font-mono-num text-[#9AA0AD]">
                      {Math.round(fgChromaSpill)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(fgChromaSpill)}
                    onChange={(e) =>
                      onChangeBackground({ fgChromaSpill: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                {isChromaDirty && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeBackground({
                          fgChromaColor: DEFAULT_BACKGROUND_CONFIG.fgChromaColor,
                          fgChromaSimilarity: DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity,
                          fgChromaSmoothness: DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness,
                          fgChromaSpill: DEFAULT_BACKGROUND_CONFIG.fgChromaSpill,
                        })
                      }
                      className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Reset Chroma
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* OBS "Scene Transitions" Dock */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            <span>Transisi Scene</span>
          </span>
          <button
            type="button"
            onClick={onTestTransition}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-surface-deep px-2 py-1 text-[9.5px] font-semibold text-[#E2E5EC] hover:border-accent/50 hover:text-white"
          >
            <Play className="h-2.5 w-2.5 fill-current text-accent" />
            <span>Tes</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {TRANSITION_OPTIONS.map((opt) => {
            const active = transition.type === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateTransition({ type: opt.id })}
                className={`flex min-h-[22px] flex-col items-center justify-center rounded-lg border px-1.5 py-1 transition-colors ${
                  active
                    ? 'border-accent bg-accent/15 text-white'
                    : 'border-white/8 bg-canvas/60 text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                <span className="text-[9.5px] font-semibold">{opt.label}</span>
                <span className="text-[9px] text-[#9AA0AD]">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        {transition.type !== 'cut' && (
          <div>
            <div className="flex justify-between text-[9.5px] text-[#C8CDD8]">
              <span>Durasi Transisi</span>
              <span className="font-mono-num">{transition.durationMs} ms</span>
            </div>
            <input
              type="range"
              min={120}
              max={800}
              step={20}
              value={transition.durationMs}
              onChange={(e) => onUpdateTransition({ durationMs: parseInt(e.target.value, 10) })}
              className="studio-slider"
            />
          </div>
        )}
      </section>

      {/* OBS "Transform" Dock */}
      <section className="space-y-3 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <ZoomIn className="h-3.5 w-3.5 text-accent" />
            <span>Transformasi Avatar</span>
          </span>
        </div>

        {/* Bar Edit & Simpan posisi avatar */}
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
            !avatarPosLocked
              ? 'border-accent/50 bg-accent/10'
              : 'border-white/8 bg-surface-deep'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[9.5px] font-medium">
            {!avatarPosLocked ? (
              <>
                <Pencil className="h-3 w-3 shrink-0 text-accent-soft" />
                <span className="truncate text-accent-pale">Mode edit aktif</span>
              </>
            ) : avatarSavedNotice ? (
              <>
                <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                <span className="truncate text-emerald-300">Posisi tersimpan &amp; terkunci</span>
              </>
            ) : (
              <>
                <Lock className="h-3 w-3 shrink-0 text-accent-soft" />
                <span className="truncate text-[#9AA0AD]">Posisi terkunci</span>
              </>
            )}
          </span>

          <div className="flex shrink-0 items-center gap-1">
            {!avatarPosLocked ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateAvatar({ scale: 1, offsetY: 0 });
                    onUpdateLayers({ avatarOffsetX: 0, avatarFlipX: false });
                  }}
                  className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                  title="Reset posisi avatar"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleCancelEditAvatarPos}
                  className="flex h-[22px] items-center rounded-md border border-white/12 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditAvatarPos}
                  className="flex h-[22px] items-center gap-1 rounded-md bg-accent px-2.5 text-[9.5px] font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  <Save className="h-2.5 w-2.5" />
                  Simpan
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleStartEditAvatarPos}
                className="flex h-[22px] items-center gap-1 rounded-md border border-white/12 bg-surface-elevated px-2.5 text-[9.5px] font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:bg-accent/15"
              >
                <Pencil className="h-2.5 w-2.5 text-accent" />
                Edit
              </button>
            )}
          </div>
        </div>

        <div className={`space-y-3 ${avatarPosLocked ? 'pointer-events-none opacity-55' : ''}`}>
          {/* Quick framing presets */}
          <div className="grid grid-cols-5 gap-1">
            {QUICK_FRAMINGS.map((f) => {
              const active =
                Math.abs(avatar.scale - f.scale) < 0.03 &&
                Math.abs(activeLayers.avatarOffsetX - f.offsetX) < 0.03 &&
                Math.abs(avatar.offsetY - f.offsetY) < 0.03;
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={avatarPosLocked}
                  onClick={() => {
                    onUpdateAvatar({ scale: f.scale, offsetY: f.offsetY });
                    onUpdateLayers({ avatarOffsetX: f.offsetX });
                  }}
                  className={`min-h-[22px] rounded-lg border px-1 text-[9.5px] font-semibold transition-colors ${
                    active
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-white/10 bg-canvas/60 text-[#C8CDD8] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="flex items-center justify-between text-[9.5px] text-[#C8CDD8]">
                <span className="flex items-center gap-1">
                  <ZoomIn className="h-3 w-3 text-[#9AA0AD]" />
                  <span>Skala (Zoom)</span>
                </span>
                <span className="font-mono-num">{Math.round(avatar.scale * 100)}%</span>
              </div>
              <input
                type="range"
                disabled={avatarPosLocked}
                min={0.65}
                max={1.55}
                step={0.02}
                value={avatar.scale}
                onChange={(e) => onUpdateAvatar({ scale: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[9.5px] text-[#C8CDD8]">
                <span className="flex items-center gap-1">
                  <MoveHorizontal className="h-3 w-3 text-[#9AA0AD]" />
                  <span>Posisi X (Kiri / Kanan)</span>
                </span>
                <span className="font-mono-num">{Math.round(activeLayers.avatarOffsetX * 100)}%</span>
              </div>
              <input
                type="range"
                disabled={avatarPosLocked}
                min={-0.6}
                max={0.6}
                step={0.02}
                value={activeLayers.avatarOffsetX}
                onChange={(e) => onUpdateLayers({ avatarOffsetX: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[9.5px] text-[#C8CDD8]">
                <span className="flex items-center gap-1">
                  <MoveVertical className="h-3 w-3 text-[#9AA0AD]" />
                  <span>Posisi Y (Atas / Bawah)</span>
                </span>
                <span className="font-mono-num">{Math.round(avatar.offsetY * 100)}</span>
              </div>
              <input
                type="range"
                disabled={avatarPosLocked}
                min={-0.35}
                max={0.35}
                step={0.01}
                value={avatar.offsetY}
                onChange={(e) => onUpdateAvatar({ offsetY: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={avatarPosLocked}
            onClick={() => onUpdateLayers({ avatarFlipX: !activeLayers.avatarFlipX })}
            className={`flex min-h-[24px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
              activeLayers.avatarFlipX
                ? 'border-accent bg-accent/15 text-white'
                : 'border-white/10 bg-canvas/60 text-[#C8CDD8] hover:border-white/25 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5 text-accent" />
            <span>{activeLayers.avatarFlipX ? 'Flip Horizontal: Aktif' : 'Balik Horizontal (Flip)'}</span>
          </button>
        </div>
      </section>

      {/* OBS "Sources" / Layer Visibility Dock (paling bawah) */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <Layers className="h-3.5 w-3.5 text-accent" />
            <span>Sources / Layer</span>
          </span>
          <span className="text-[9.5px] text-[#9AA0AD]">Klik mata untuk sembunyi</span>
        </div>

        <div className="space-y-1.5">
          {sourceRows.map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={row.onToggle}
              className={`flex min-h-[22px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                row.visible && !row.disabled
                  ? 'border-white/10 bg-surface-elevated text-[#F4F5F7]'
                  : 'border-white/6 bg-canvas/50 text-[#8E96A4]'
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{row.label}</p>
                <p className="truncate text-[9.5px] text-[#9AA0AD]">{row.hint}</p>
              </div>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  row.visible ? 'bg-accent/18 text-accent' : 'bg-white/6 text-[#6C7280]'
                }`}
              >
                {row.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </span>
            </button>
          ))}
        </div>

        {/* Lower-third banner text editor */}
        <div className="space-y-2 rounded-xl border border-white/8 bg-canvas/60 p-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[9.5px] font-semibold text-[#E2E5EC]">
              <Type className="h-3.5 w-3.5 text-accent" />
              <span>Teks Banner Scene</span>
            </span>
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-surface-deep p-0.5 text-[9.5px]">
              {(['top', 'bottom'] as const).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onUpdateLayers({ bannerPosition: pos })}
                  className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                    activeLayers.bannerPosition === pos
                      ? 'bg-accent text-accent-ink'
                      : 'text-[#9AA0AD] hover:text-white'
                  }`}
                >
                  {pos === 'top' ? 'Atas' : 'Bawah'}
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            value={activeLayers.bannerText}
            maxLength={42}
            onChange={(e) =>
              onUpdateLayers({
                bannerText: e.target.value,
                bannerVisible: e.target.value.trim() ? true : activeLayers.bannerVisible,
              })
            }
            placeholder="Contoh: LIVE · Ngobrol Santuy / BRB"
            className="min-h-[29px] w-full rounded-lg border border-white/10 bg-surface-deep px-2.5 text-xs text-white placeholder:text-[#6C7280] focus:border-accent focus:outline-none"
          />
        </div>
      </section>
    </div>
  );
};
