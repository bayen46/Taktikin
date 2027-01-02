import React, { useEffect, useRef, useState } from 'react';
import {
  Crop,
  Eye,
  EyeOff,
  Layers,
  MoveHorizontal,
  MoveVertical,
  Pipette,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { DEFAULT_BACKGROUND_CONFIG } from '../data/presets';
import {
  BackgroundConfig,
  SourceAccessoryItem,
} from '../types/vtuber';
import { BackgroundPanel } from './InspectorPanels';

interface SourcesPanelProps {
  accessories: SourceAccessoryItem[];
  accessoryUrls: Record<string, string>;
  background: BackgroundConfig;
  isRecording: boolean;
  recordingSeconds: number;
  recordError: string | null;
  isExtCamBroadcasting: boolean;
  extCamReceivers: number;
  onUploadAccessory: (slotId: string, file: File) => Promise<void>;
  onUpdateAccessory: (slotId: string, patch: Partial<SourceAccessoryItem>) => void;
  onRemoveAccessory: (slotId: string) => void;
  onOpenExtCam: () => void;
  onOpenDownloadApk?: () => void;
  onChangeBackground: (patch: Partial<BackgroundConfig>) => void;
  onSnapshot: () => void;
  onToggleRecord: () => void;
}

type EditorSubTab = 'position' | 'crop' | 'chroma';

const CHROMA_SWATCHES = [
  { hex: '#00B140', label: 'Hijau' },
  { hex: '#0047BB', label: 'Biru' },
  { hex: '#FFFFFF', label: 'Putih' },
  { hex: '#000000', label: 'Hitam' },
] as const;

export const SourcesPanel: React.FC<SourcesPanelProps> = ({
  accessories,
  accessoryUrls,
  background,
  isRecording,
  recordingSeconds,
  recordError,
  isExtCamBroadcasting,
  extCamReceivers,
  onUploadAccessory,
  onUpdateAccessory,
  onRemoveAccessory,
  onOpenExtCam,
  onOpenDownloadApk,
  onChangeBackground,
  onSnapshot,
  onToggleRecord,
}) => {
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => {
    const firstWithMedia = accessories.find((a) => a.hasMedia);
    return firstWithMedia?.id || accessories[0]?.id || 'acc_1';
  });
  const [editorTab, setEditorTab] = useState<EditorSubTab>('position');
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pickingChroma, setPickingChroma] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadSlotRef = useRef<string>('acc_1');

  const selectedSlot =
    accessories.find((a) => a.id === selectedSlotId) || accessories[0];
  const selectedMediaUrl = selectedSlot ? accessoryUrls[selectedSlot.id] || '' : '';
  const hasSelectedMedia = Boolean(selectedSlot?.hasMedia && selectedMediaUrl);
  const activeCount = accessories.filter((a) => a.hasMedia && a.visible).length;

  useEffect(() => {
    if (!hasSelectedMedia || editorTab !== 'chroma' || !selectedSlot?.chromaEnabled) {
      setPickingChroma(false);
    }
  }, [hasSelectedMedia, editorTab, selectedSlot?.chromaEnabled, selectedSlotId]);

  const triggerSlotUpload = (slotId: string) => {
    pendingUploadSlotRef.current = slotId;
    setSelectedSlotId(slotId);
    setUploadError(null);
    fileInputRef.current?.click();
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetId = pendingUploadSlotRef.current || selectedSlotId;
    setUploadError(null);
    setBusySlotId(targetId);
    try {
      await onUploadAccessory(targetId, file);
      setSelectedSlotId(targetId);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal memuat file Aksesoris.'
      );
    } finally {
      setBusySlotId(null);
    }
  };

  const handleSamplePixel = (
    e: React.MouseEvent<HTMLImageElement | HTMLVideoElement>
  ) => {
    if (!selectedSlot) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const natW =
      el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth || el.width;
    const natH =
      el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight || el.height;
    if (!natW || !natH) return;

    const imgRatio = natW / natH;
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

    const px = Math.min(natW - 1, Math.max(0, Math.floor(relX * natW)));
    const py = Math.min(natH - 1, Math.max(0, Math.floor(relY * natH)));

    try {
      const tmp = document.createElement('canvas');
      tmp.width = natW;
      tmp.height = natH;
      const ctx = tmp.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, natW, natH);
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      const hex = `#${[pixel[0], pixel[1], pixel[2]]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()}`;
      onUpdateAccessory(selectedSlot.id, {
        chromaEnabled: true,
        chromaColor: hex,
      });
      setPickingChroma(false);
    } catch {
      setPickingChroma(false);
    }
  };

  const isPositionDirty =
    selectedSlot &&
    (selectedSlot.x !== 0 ||
      selectedSlot.y !== 0 ||
      selectedSlot.z !== 1 ||
      Math.abs(selectedSlot.scale - 1) > 0.005 ||
      selectedSlot.rotation !== 0);

  const isCropDirty =
    selectedSlot &&
    (selectedSlot.crop.top > 0 ||
      selectedSlot.crop.bottom > 0 ||
      selectedSlot.crop.left > 0 ||
      selectedSlot.crop.right > 0);

  const isChromaDirty =
    selectedSlot &&
    (selectedSlot.chromaColor.toUpperCase() !== DEFAULT_BACKGROUND_CONFIG.fgChromaColor ||
      Math.round(selectedSlot.chromaSimilarity) !==
        DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity ||
      Math.round(selectedSlot.chromaSmoothness) !==
        DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness ||
      Math.round(selectedSlot.chromaSpill) !== DEFAULT_BACKGROUND_CONFIG.fgChromaSpill);

  return (
    <div className="space-y-4 pb-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.jgo,.png,.gif,.webp,.webm,.mp4,image/jpeg,image/png,image/gif,image/webp,video/webm,video/mp4"
        className="hidden"
        onChange={(e) => void handleFilePicked(e)}
      />

      {/* Section 1: Aksesoris (6 kolom upload + pengaturan X, Y, Z, Crop, Chroma Key) */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-surface-card p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <Layers className="h-3.5 w-3.5 text-accent" />
            <span>Aksesoris</span>
          </span>
          <span className="font-mono-num text-[9.5px] text-[#9AA0AD]">
            {activeCount}/6 aktif · JPG/PNG/GIF/WebM/MP4
          </span>
        </div>

        {/* 6 Columns Upload Buttons */}
        <div className="grid grid-cols-6 gap-1">
          {accessories.map((item) => {
            const url = accessoryUrls[item.id];
            const filled = Boolean(item.hasMedia && url);
            const selected = selectedSlot?.id === item.id;
            const busy = busySlotId === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={busySlotId !== null}
                onClick={() => {
                  if (!filled) {
                    triggerSlotUpload(item.id);
                  } else {
                    setSelectedSlotId(item.id);
                  }
                }}
                title={
                  filled
                    ? `${item.name} (${item.formatLabel}) · Ketuk untuk atur`
                    : `Upload Aksesoris ${item.slotIndex} (JPG, PNG, GIF, WebM, MP4)`
                }
                className={`group relative flex aspect-square min-h-[44px] w-full flex-col items-center justify-center overflow-hidden rounded-lg border transition-all active:scale-95 ${
                  selected
                    ? 'border-accent ring-1 ring-accent/60 bg-accent/12'
                    : filled
                      ? 'border-white/15 bg-canvas/80 hover:border-white/30'
                      : 'border-dashed border-white/15 bg-canvas/50 hover:border-accent/60 hover:bg-canvas/80'
                }`}
              >
                {busy ? (
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-accent" />
                ) : filled ? (
                  <>
                    {item.mediaKind === 'video' ? (
                      <video
                        src={url}
                        muted
                        loop
                        playsInline
                        autoPlay
                        className={`h-full w-full object-cover ${
                          item.visible ? '' : 'opacity-35'
                        }`}
                      />
                    ) : (
                      <img
                        src={url}
                        alt={item.name}
                        className={`h-full w-full object-contain bg-checkerboard p-0.5 ${
                          item.visible ? '' : 'opacity-35'
                        }`}
                      />
                    )}
                    <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[7.5px] font-bold text-white">
                      {item.slotIndex}
                    </span>
                    {item.formatLabel && (
                      <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[7px] font-semibold text-accent-soft">
                        {item.formatLabel}
                      </span>
                    )}
                    {!item.visible && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-white/80">
                        <EyeOff className="h-3 w-3" />
                      </span>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-0.5 text-[#9AA0AD] group-hover:text-white">
                    <Upload className="h-3 w-3 text-accent" />
                    <span className="font-mono-num text-[8.5px] font-semibold">
                      {item.slotIndex}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {uploadError && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[9.5px] text-amber-200">
            {uploadError}
          </p>
        )}

        {/* Selected Slot Actions & Controls */}
        {selectedSlot && (
          <div className="space-y-2.5 rounded-lg border border-white/8 bg-canvas/65 p-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded bg-accent/20 text-[9.5px] font-bold text-accent-soft">
                  {selectedSlot.slotIndex}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10.5px] font-semibold text-[#F4F5F7]">
                    {hasSelectedMedia
                      ? selectedSlot.name
                      : `Slot Aksesoris ${selectedSlot.slotIndex}`}
                  </p>
                  <p className="text-[8.5px] text-[#9AA0AD]">
                    {hasSelectedMedia
                      ? `${selectedSlot.formatLabel || 'Media'} · Z:${selectedSlot.z >= 0 ? `+${selectedSlot.z}` : selectedSlot.z} (${selectedSlot.z < 0 ? 'Belakang' : 'Depan'})`
                      : 'Kosong · Klik Upload untuk memilih file'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={busySlotId !== null}
                  onClick={() => triggerSlotUpload(selectedSlot.id)}
                  className="flex h-[24px] items-center gap-1 rounded-md border border-white/12 bg-surface-elevated px-2 text-[9.5px] font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="h-2.5 w-2.5 text-accent" />
                  <span>{hasSelectedMedia ? 'Ganti' : 'Upload'}</span>
                </button>

                {hasSelectedMedia && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAccessory(selectedSlot.id, {
                          visible: !selectedSlot.visible,
                        })
                      }
                      aria-label={
                        selectedSlot.visible ? 'Sembunyikan aksesoris' : 'Tampilkan aksesoris'
                      }
                      title={selectedSlot.visible ? 'Sembunyikan' : 'Tampilkan'}
                      className={`flex h-[24px] w-[24px] items-center justify-center rounded-md border transition-colors ${
                        selectedSlot.visible
                          ? 'border-white/12 bg-surface-elevated text-accent'
                          : 'border-white/10 bg-surface-deep text-[#6C7280]'
                      }`}
                    >
                      {selectedSlot.visible ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveAccessory(selectedSlot.id)}
                      aria-label="Hapus aksesoris"
                      title="Hapus aksesoris"
                      className="flex h-[24px] w-[24px] items-center justify-center rounded-md border border-white/10 bg-surface-elevated text-[#9AA0AD] transition-colors hover:border-red-500/40 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {hasSelectedMedia && (
              <>
                {/* Sub-tabs: Posisi X/Y/Z · Crop · Chroma Key */}
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/8 bg-surface-deep p-0.5">
                  {(
                    [
                      { id: 'position', label: 'Posisi X/Y/Z', icon: Sliders },
                      { id: 'crop', label: 'Crop', icon: Crop },
                      { id: 'chroma', label: 'Chroma Key', icon: Sparkles },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = editorTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setEditorTab(t.id)}
                        className={`flex min-h-[24px] items-center justify-center gap-1 rounded-md px-1.5 text-[9.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-accent text-accent-ink'
                            : 'text-[#9AA0AD] hover:text-white'
                        }`}
                      >
                        <Icon className="h-2.5 w-2.5 shrink-0" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab 1: Posisi X, Y, Z, Skala, Putar */}
                {editorTab === 'position' && (
                  <div className="space-y-2">
                    <label className="block space-y-0.5">
                      <span className="flex items-center justify-between text-[9.5px]">
                        <span className="flex items-center gap-1 text-[#C8CDD8]">
                          <MoveHorizontal className="h-3 w-3 text-accent" />
                          Posisi X
                        </span>
                        <span className="font-mono-num text-[#9AA0AD]">
                          {selectedSlot.x > 0
                            ? `+${Math.round(selectedSlot.x)}`
                            : Math.round(selectedSlot.x)}
                          %
                        </span>
                      </span>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(selectedSlot.x)}
                        onChange={(e) =>
                          onUpdateAccessory(selectedSlot.id, {
                            x: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>

                    <label className="block space-y-0.5">
                      <span className="flex items-center justify-between text-[9.5px]">
                        <span className="flex items-center gap-1 text-[#C8CDD8]">
                          <MoveVertical className="h-3 w-3 text-accent" />
                          Posisi Y
                        </span>
                        <span className="font-mono-num text-[#9AA0AD]">
                          {selectedSlot.y > 0
                            ? `+${Math.round(selectedSlot.y)}`
                            : Math.round(selectedSlot.y)}
                          %
                        </span>
                      </span>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(selectedSlot.y)}
                        onChange={(e) =>
                          onUpdateAccessory(selectedSlot.id, {
                            y: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>

                    <div className="space-y-1">
                      <label className="block space-y-0.5">
                        <span className="flex items-center justify-between text-[9.5px]">
                          <span className="flex items-center gap-1 text-[#C8CDD8]">
                            <Layers className="h-3 w-3 text-accent" />
                            Posisi Z ({selectedSlot.z < 0 ? 'Belakang Avatar' : 'Depan Avatar'})
                          </span>
                          <span className="font-mono-num text-accent-soft">
                            Z {selectedSlot.z >= 0 ? `+${selectedSlot.z}` : selectedSlot.z}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={-5}
                          max={5}
                          step={1}
                          value={Math.round(selectedSlot.z)}
                          onChange={(e) =>
                            onUpdateAccessory(selectedSlot.id, {
                              z: Number(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAccessory(selectedSlot.id, {
                              z: selectedSlot.z < 0 ? selectedSlot.z : -1,
                            })
                          }
                          className={`min-h-[22px] rounded-md border text-[9px] font-semibold transition-colors ${
                            selectedSlot.z < 0
                              ? 'border-accent bg-accent/15 text-white'
                              : 'border-white/10 bg-surface-elevated text-[#9AA0AD] hover:text-white'
                          }`}
                        >
                          Belakang Avatar (Z-)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAccessory(selectedSlot.id, {
                              z: selectedSlot.z >= 0 ? selectedSlot.z : 1,
                            })
                          }
                          className={`min-h-[22px] rounded-md border text-[9px] font-semibold transition-colors ${
                            selectedSlot.z >= 0
                              ? 'border-accent bg-accent/15 text-white'
                              : 'border-white/10 bg-surface-elevated text-[#9AA0AD] hover:text-white'
                          }`}
                        >
                          Depan Avatar (Z+)
                        </button>
                      </div>
                    </div>

                    <label className="block space-y-0.5">
                      <span className="flex items-center justify-between text-[9.5px]">
                        <span className="flex items-center gap-1 text-[#C8CDD8]">
                          <ZoomIn className="h-3 w-3 text-accent" />
                          Ukuran
                        </span>
                        <span className="font-mono-num text-[#9AA0AD]">
                          {Math.round(selectedSlot.scale * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={300}
                        step={1}
                        value={Math.round(selectedSlot.scale * 100)}
                        onChange={(e) =>
                          onUpdateAccessory(selectedSlot.id, {
                            scale: Number(e.target.value) / 100,
                          })
                        }
                        className="studio-slider"
                      />
                    </label>

                    <label className="block space-y-0.5">
                      <span className="flex items-center justify-between text-[9.5px]">
                        <span className="flex items-center gap-1 text-[#C8CDD8]">
                          <RotateCw className="h-3 w-3 text-accent" />
                          Putar
                        </span>
                        <span className="font-mono-num text-[#9AA0AD]">
                          {selectedSlot.rotation > 0
                            ? `+${Math.round(selectedSlot.rotation)}`
                            : Math.round(selectedSlot.rotation)}
                          °
                        </span>
                      </span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={Math.round(selectedSlot.rotation)}
                        onChange={(e) =>
                          onUpdateAccessory(selectedSlot.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>

                    {isPositionDirty && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAccessory(selectedSlot.id, {
                              x: 0,
                              y: 0,
                              z: 1,
                              scale: 1,
                              rotation: 0,
                            })
                          }
                          className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Reset Posisi
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Crop */}
                {editorTab === 'crop' && (
                  <div className="space-y-2">
                    {(
                      [
                        { key: 'top', label: 'Crop Atas' },
                        { key: 'bottom', label: 'Crop Bawah' },
                        { key: 'left', label: 'Crop Kiri' },
                        { key: 'right', label: 'Crop Kanan' },
                      ] as const
                    ).map((side) => (
                      <label key={side.key} className="block space-y-0.5">
                        <span className="flex items-center justify-between text-[9.5px]">
                          <span className="text-[#C8CDD8]">{side.label}</span>
                          <span className="font-mono-num text-[#9AA0AD]">
                            {Math.round(selectedSlot.crop[side.key])}%
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={45}
                          step={1}
                          value={Math.round(selectedSlot.crop[side.key])}
                          onChange={(e) =>
                            onUpdateAccessory(selectedSlot.id, {
                              crop: {
                                ...selectedSlot.crop,
                                [side.key]: Number(e.target.value),
                              },
                            })
                          }
                          className="studio-slider"
                        />
                      </label>
                    ))}

                    {isCropDirty && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAccessory(selectedSlot.id, {
                              crop: { top: 0, right: 0, bottom: 0, left: 0 },
                            })
                          }
                          className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Reset Crop
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: Chroma Key */}
                {editorTab === 'chroma' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-[#F4F5F7]">
                          Chroma Key Aksesoris
                        </p>
                        <p className="text-[9px] text-[#9AA0AD]">
                          Hapus latar hijau/biru/warna polos pada gambar, GIF &amp; video
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAccessory(selectedSlot.id, {
                            chromaEnabled: !selectedSlot.chromaEnabled,
                          })
                        }
                        className={`min-h-[24px] shrink-0 rounded-lg border px-2.5 text-[9.5px] font-semibold transition-colors ${
                          selectedSlot.chromaEnabled
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-white/12 bg-surface-elevated text-[#C8CDD8] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {selectedSlot.chromaEnabled ? 'Aktif' : 'Mati'}
                      </button>
                    </div>

                    {selectedSlot.chromaEnabled && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1">
                          {CHROMA_SWATCHES.map((swatch) => {
                            const active =
                              selectedSlot.chromaColor.toUpperCase() === swatch.hex;
                            return (
                              <button
                                key={swatch.hex}
                                type="button"
                                onClick={() => {
                                  onUpdateAccessory(selectedSlot.id, {
                                    chromaColor: swatch.hex,
                                  });
                                  setPickingChroma(false);
                                }}
                                className={`flex h-[24px] items-center gap-1 rounded-md border px-2 text-[9px] font-medium transition-colors ${
                                  active
                                    ? 'border-accent bg-accent/15 text-white'
                                    : 'border-white/10 bg-surface-elevated text-[#C8CDD8] hover:border-white/25'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-sm border border-white/25"
                                  style={{ backgroundColor: swatch.hex }}
                                />
                                {swatch.label}
                              </button>
                            );
                          })}

                          <label
                            className="flex h-[24px] cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9px] text-[#C8CDD8] hover:border-white/25"
                            title="Pilih warna kustom"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-sm border border-white/25"
                              style={{ backgroundColor: selectedSlot.chromaColor }}
                            />
                            <span className="font-mono-num">
                              {selectedSlot.chromaColor.toUpperCase()}
                            </span>
                            <input
                              type="color"
                              value={selectedSlot.chromaColor}
                              onChange={(e) => {
                                onUpdateAccessory(selectedSlot.id, {
                                  chromaColor: e.target.value.toUpperCase(),
                                });
                                setPickingChroma(false);
                              }}
                              className="sr-only"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => setPickingChroma((v) => !v)}
                            className={`flex h-[24px] items-center gap-1 rounded-md border px-2 text-[9px] font-medium transition-colors ${
                              pickingChroma
                                ? 'border-accent bg-accent text-accent-ink'
                                : 'border-white/10 bg-surface-elevated text-[#E4E7EC] hover:border-white/25'
                            }`}
                          >
                            <Pipette className="h-2.5 w-2.5" />
                            {pickingChroma ? 'Batal' : 'Pipet'}
                          </button>
                        </div>

                        {pickingChroma && selectedMediaUrl && (
                          <div className="space-y-1 rounded-lg border border-accent/60 bg-surface-deep p-1.5">
                            <p className="text-center text-[9px] font-medium text-accent-pale">
                              Ketuk bagian warna pada media yang ingin dihapus
                            </p>
                            <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded bg-checkerboard">
                              {selectedSlot.mediaKind === 'video' ? (
                                <video
                                  src={selectedMediaUrl}
                                  muted
                                  loop
                                  playsInline
                                  autoPlay
                                  onClick={handleSamplePixel}
                                  className="h-full w-full cursor-crosshair object-contain"
                                />
                              ) : (
                                <img
                                  src={selectedMediaUrl}
                                  alt="Pilih warna chroma key"
                                  onClick={handleSamplePixel}
                                  className="h-full w-full cursor-crosshair object-contain"
                                />
                              )}
                            </div>
                          </div>
                        )}

                        <label className="block space-y-0.5">
                          <span className="flex items-center justify-between text-[9.5px]">
                            <span className="text-[#C8CDD8]">Toleransi</span>
                            <span className="font-mono-num text-[#9AA0AD]">
                              {Math.round(selectedSlot.chromaSimilarity)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={5}
                            max={90}
                            step={1}
                            value={Math.round(selectedSlot.chromaSimilarity)}
                            onChange={(e) =>
                              onUpdateAccessory(selectedSlot.id, {
                                chromaSimilarity: Number(e.target.value),
                              })
                            }
                            className="studio-slider"
                          />
                        </label>

                        <label className="block space-y-0.5">
                          <span className="flex items-center justify-between text-[9.5px]">
                            <span className="text-[#C8CDD8]">Kehalusan Tepi</span>
                            <span className="font-mono-num text-[#9AA0AD]">
                              {Math.round(selectedSlot.chromaSmoothness)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={50}
                            step={1}
                            value={Math.round(selectedSlot.chromaSmoothness)}
                            onChange={(e) =>
                              onUpdateAccessory(selectedSlot.id, {
                                chromaSmoothness: Number(e.target.value),
                              })
                            }
                            className="studio-slider"
                          />
                        </label>

                        <label className="block space-y-0.5">
                          <span className="flex items-center justify-between text-[9.5px]">
                            <span className="text-[#C8CDD8]">Kurangi Pantulan</span>
                            <span className="font-mono-num text-[#9AA0AD]">
                              {Math.round(selectedSlot.chromaSpill)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(selectedSlot.chromaSpill)}
                            onChange={(e) =>
                              onUpdateAccessory(selectedSlot.id, {
                                chromaSpill: Number(e.target.value),
                              })
                            }
                            className="studio-slider"
                          />
                        </label>

                        {isChromaDirty && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateAccessory(selectedSlot.id, {
                                  chromaColor: DEFAULT_BACKGROUND_CONFIG.fgChromaColor,
                                  chromaSimilarity:
                                    DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity,
                                  chromaSmoothness:
                                    DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness,
                                  chromaSpill: DEFAULT_BACKGROUND_CONFIG.fgChromaSpill,
                                })
                              }
                              className="flex h-[22px] items-center gap-1 rounded-md border border-white/10 bg-surface-elevated px-2 text-[9.5px] font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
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
              </>
            )}
          </div>
        )}
      </section>

      {/* Section 2+: Latar Panggung, Ekspor & Rekaman, Kamera Eksternal, Aplikasi Perangkat */}
      <BackgroundPanel
        background={background}
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        recordError={recordError}
        isExtCamBroadcasting={isExtCamBroadcasting}
        extCamReceivers={extCamReceivers}
        onOpenExtCam={onOpenExtCam}
        onOpenDownloadApk={onOpenDownloadApk}
        onChange={onChangeBackground}
        onSnapshot={onSnapshot}
        onToggleRecord={onToggleRecord}
      />
    </div>
  );
};
