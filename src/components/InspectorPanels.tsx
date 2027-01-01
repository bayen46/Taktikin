import React from 'react';
import {
  Camera,
  Mic,
  MousePointer2,
  RotateCcw,
  SwitchCamera,
  Crosshair,
  Download,
  Circle,
  Square,
  Sliders,
  QrCode,
  Sparkles,
  CheckCircle2,
  Smile,
  ZoomIn,
  MoveHorizontal,
  MoveVertical,
  RotateCw,
  Check,
  Upload,
  Trash2,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Pipette,
  Lock,
  Pencil,
  Save,
  Smartphone,
} from 'lucide-react';
import {
  ACCENT_SWATCHES,
  ACCESSORY_OPTIONS,
  AVATAR_PRESETS,
  BACKGROUND_PRESETS,
  DEFAULT_BACKGROUND_CONFIG,
  EYE_STYLES,
  EYE_SWATCHES,
  HAIR_STYLES,
  HAIR_SWATCHES,
  OUTFIT_STYLES,
  SKIN_SWATCHES,
} from '../data/presets';
import {
  AvatarConfig,
  BackgroundConfig,
  CalibrationStatus,
  TrackingResolution,
  TrackingSettings,
  TrackingSource,
} from '../types/vtuber';
import { PWAInstallButton } from './PWAInstallButton';
import { processUploadedImage } from '../utils/imageUpload';

interface SwatchRowProps {
  label: string;
  colors: string[];
  value: string;
  onChange: (color: string) => void;
}

const SwatchRow: React.FC<SwatchRowProps> = ({ label, colors, value, onChange }) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-[#C8CDD8]">{label}</span>
      <span className="font-mono-num text-[#6C7280]">{value.toUpperCase()}</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {colors.map((c) => {
        const active = value.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            onClick={() => onChange(c)}
            className={`h-8 w-8 rounded-lg border transition-transform active:scale-95 ${
              active
                ? 'scale-105 border-white ring-2 ring-accent/70'
                : 'border-white/15 hover:scale-105'
            }`}
            style={{ backgroundColor: c }}
            aria-label={`Pilih warna ${label} ${c}`}
          />
        );
      })}
      <label
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-dashed border-white/25 text-xs text-[#9AA0AD] hover:border-white/50 hover:text-white"
        title="Pilih warna kustom"
      >
        +
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
  </div>
);

interface AvatarPanelProps {
  avatar: AvatarConfig;
  hostName: string;
  onChange: (patch: Partial<AvatarConfig>) => void;
  onSyncHostName: (name: string) => void;
  onSelectPreset: (preset: AvatarConfig) => void;
}

export const AvatarPanel: React.FC<AvatarPanelProps> = ({
  avatar,
  hostName,
  onChange,
  onSyncHostName,
  onSelectPreset,
}) => {
  const activePreset = AVATAR_PRESETS.find((p) => p.id === avatar.id);
  const displayFallback = activePreset?.name || 'Avatar';
  const isSyncedWithAi =
    (avatar.name.trim() || displayFallback).toLowerCase() === hostName.trim().toLowerCase();

  return (
    <div className="space-y-6 pb-4">
      {/* Presets */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Karakter Bawaan</h3>
        <div className="grid grid-cols-3 gap-2">
          {AVATAR_PRESETS.map((preset) => {
            const active = avatar.id === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => onSelectPreset(preset)}
                className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-2 py-2 transition-colors ${
                  active
                    ? 'border-accent bg-accent/12 text-white'
                    : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                <span className="text-sm font-semibold">{preset.name}</span>
                <span className="mt-1 flex gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: preset.hairColor }}
                  />
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: preset.eyeColor }}
                  />
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: preset.accessoryColor }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Character Name / Nickname */}
      <section className="space-y-2 rounded-xl border border-white/10 bg-surface-card p-3.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="avatar-custom-name"
            className="text-xs font-semibold text-[#F4F5F7]"
          >
            Nama Panggilan / Karakter
          </label>
          {activePreset && avatar.name !== activePreset.name && (
            <button
              type="button"
              onClick={() => {
                onChange({ name: activePreset.name });
                if (isSyncedWithAi) onSyncHostName(activePreset.name);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#9AA0AD] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
        <input
          id="avatar-custom-name"
          type="text"
          value={avatar.name}
          maxLength={24}
          onChange={(e) => {
            const val = e.target.value;
            onChange({ name: val });
            if (isSyncedWithAi && val.trim()) {
              onSyncHostName(val.trim());
            }
          }}
          placeholder={`Contoh: ${displayFallback}`}
          className="min-h-[42px] w-full rounded-xl border border-white/10 bg-canvas px-3 text-sm text-white placeholder:text-[#6C7280] focus:border-accent focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <span className="text-[#9AA0AD]">
            Dipakai di label studio, PiP, & nama file ekspor.
          </span>
          {!isSyncedWithAi && avatar.name.trim() && (
            <button
              type="button"
              onClick={() => onSyncHostName(avatar.name.trim())}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent-soft hover:text-white whitespace-nowrap"
            >
              <Sparkles className="h-3 w-3" />
              Pakai di AI
            </button>
          )}
        </div>
      </section>

      <div className="h-px bg-white/8" />

      {/* Hair Style */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Gaya Rambut</h3>
        <div className="grid grid-cols-2 gap-2">
          {HAIR_STYLES.map((item) => (
            <button
              key={item.id}
              onClick={() => onChange({ hairStyle: item.id })}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                avatar.hairStyle === item.id
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Eye Style */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Bentuk Mata</h3>
        <div className="grid grid-cols-3 gap-2">
          {EYE_STYLES.map((item) => (
            <button
              key={item.id}
              onClick={() => onChange({ eyeStyle: item.id })}
              className={`min-h-[44px] rounded-xl border px-2 text-sm font-medium transition-colors whitespace-nowrap ${
                avatar.eyeStyle === item.id
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Accessories */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Aksesori</h3>
        <div className="grid grid-cols-2 gap-2">
          {ACCESSORY_OPTIONS.map((item) => (
            <button
              key={item.id}
              onClick={() => onChange({ accessory: item.id })}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                avatar.accessory === item.id
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Outfit */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Pakaian</h3>
        <div className="grid grid-cols-3 gap-2">
          {OUTFIT_STYLES.map((item) => (
            <button
              key={item.id}
              onClick={() => onChange({ outfit: item.id })}
              className={`min-h-[44px] rounded-xl border px-2 text-sm font-medium transition-colors whitespace-nowrap ${
                avatar.outfit === item.id
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <div className="h-px bg-white/8" />

      {/* Colors */}
      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Palet Warna</h3>
        <SwatchRow
          label="Rambut"
          colors={HAIR_SWATCHES}
          value={avatar.hairColor}
          onChange={(hairColor) => onChange({ hairColor })}
        />
        <SwatchRow
          label="Highlight Rambut"
          colors={ACCENT_SWATCHES}
          value={avatar.hairAccentColor}
          onChange={(hairAccentColor) => onChange({ hairAccentColor })}
        />
        <SwatchRow
          label="Mata"
          colors={EYE_SWATCHES}
          value={avatar.eyeColor}
          onChange={(eyeColor) => onChange({ eyeColor })}
        />
        <SwatchRow
          label="Kulit"
          colors={SKIN_SWATCHES}
          value={avatar.skinColor}
          onChange={(skinColor) => onChange({ skinColor })}
        />
        <SwatchRow
          label="Pakaian"
          colors={ACCENT_SWATCHES}
          value={avatar.outfitColor}
          onChange={(outfitColor) => onChange({ outfitColor })}
        />
        <SwatchRow
          label="Aksen & Aksesori"
          colors={ACCENT_SWATCHES}
          value={avatar.accessoryColor}
          onChange={(accessoryColor) => onChange({ accessoryColor, outfitAccentColor: accessoryColor })}
        />
      </section>

      <div className="h-px bg-white/8" />

      {/* Framing */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#9AA0AD]">Posisi & Ukuran</h3>
          <button
            onClick={() => onChange({ scale: 1, offsetY: 0 })}
            className="inline-flex items-center gap-1 text-xs text-[#9AA0AD] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Zoom Avatar</span>
            <span className="font-mono-num">{Math.round(avatar.scale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.45}
            step={0.02}
            value={avatar.scale}
            onChange={(e) => onChange({ scale: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Posisi Vertikal</span>
            <span className="font-mono-num">{Math.round(avatar.offsetY * 100)}</span>
          </div>
          <input
            type="range"
            min={-0.35}
            max={0.35}
            step={0.01}
            value={avatar.offsetY}
            onChange={(e) => onChange({ offsetY: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
      </section>
    </div>
  );
};

interface TrackingPanelProps {
  settings: TrackingSettings;
  activeSource: TrackingSource;
  isCameraActive: boolean;
  isAudioActive: boolean;
  audioLevel: number;
  cameraMouthLevel: number;
  calibrationStatus: CalibrationStatus;
  isCalibrated: boolean;
  isMouthCalibrated: boolean;
  errorMessage: string | null;
  onUpdateSettings: (patch: Partial<TrackingSettings>) => void;
  onStartTracking: (source: TrackingSource) => void;
  onCalibrate: () => void;
  onCalibrateMouthOpen: () => void;
  onResetCalibration: () => void;
  onClearError: () => void;
}

export const TrackingPanel: React.FC<TrackingPanelProps> = ({
  settings,
  activeSource,
  isCameraActive,
  isAudioActive,
  audioLevel,
  cameraMouthLevel,
  calibrationStatus,
  isCalibrated,
  isMouthCalibrated,
  errorMessage,
  onUpdateSettings,
  onStartTracking,
  onCalibrate,
  onCalibrateMouthOpen,
  onResetCalibration,
  onClearError,
}) => {
  const sources: { id: TrackingSource; label: string; desc: string; icon: React.ReactNode }[] = [
    {
      id: 'camera_audio',
      label: 'Kamera + Suara',
      desc: 'Wajah penuh + lip-sync mikrofon responsif',
      icon: <Camera className="h-4 w-4" />,
    },
    {
      id: 'camera',
      label: 'Kamera Saja',
      desc: 'Pelacakan kepala, mata, alis & mulut',
      icon: <Camera className="h-4 w-4" />,
    },
    {
      id: 'audio',
      label: 'Mikrofon Saja',
      desc: 'Paling ringan untuk Android 8+ (hemat baterai)',
      icon: <Mic className="h-4 w-4" />,
    },
    {
      id: 'manual',
      label: 'Mode Sentuh',
      desc: 'Gerakkan arah mata langsung dari layar',
      icon: <MousePointer2 className="h-4 w-4" />,
    },
  ];

  const resolutions: { id: TrackingResolution; label: string }[] = [
    { id: '240p', label: '240p Hemat' },
    { id: '360p', label: '360p Sedang' },
    { id: '480p', label: '480p Tajam' },
  ];

  const fpsOptions: (15 | 24 | 30 | 60)[] = [15, 24, 30, 60];

  return (
    <div className="space-y-6 pb-4">
      {errorMessage && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <p>{errorMessage}</p>
          <button
            onClick={onClearError}
            className="mt-2 font-medium text-amber-300 underline hover:text-white"
          >
            Tutup pesan
          </button>
        </div>
      )}

      {/* Source selector */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-[#9AA0AD]">Sumber Pelacakan</h3>
        <div className="space-y-2">
          {sources.map((src) => {
            const active = activeSource === src.id;
            return (
              <button
                key={src.id}
                onClick={() => onStartTracking(src.id)}
                className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent/12 text-white'
                    : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-accent text-accent-ink' : 'bg-white/6 text-[#9AA0AD]'
                  }`}
                >
                  {src.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{src.label}</div>
                  <div className="truncate text-xs text-[#9AA0AD]">{src.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live audio bar when mic active */}
      {isAudioActive && (
        <section className="space-y-2 rounded-xl border border-white/8 bg-surface-elevated p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#C8CDD8]">Level Mikrofon</span>
            <span className="font-mono-num text-[#9AA0AD]">{Math.round(audioLevel * 100)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-accent transition-[width] duration-75"
              style={{ width: `${Math.min(100, Math.round(audioLevel * 100))}%` }}
            />
          </div>
        </section>
      )}

      {/* Camera & mouth calibration controls */}
      {isCameraActive && (
        <section className="space-y-3 rounded-xl border border-white/10 bg-surface-elevated p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F5F7]">
              <Crosshair className="h-3.5 w-3.5 text-accent" />
              <span>Kalibrasi Kamera &amp; Mulut</span>
            </div>
            {(isCalibrated || isMouthCalibrated) &&
              calibrationStatus !== 'sampling_neutral' &&
              calibrationStatus !== 'sampling_mouth_open' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Terkalibrasi
                </span>
              )}
          </div>

          <p className="text-[11px] leading-relaxed text-[#9AA0AD]">
            {calibrationStatus === 'sampling_neutral'
              ? 'Tahan wajah di tengah, tatap lurus, dan tutup mulut rapat...'
              : calibrationStatus === 'sampling_mouth_open'
                ? "Buka mulut lebar (seperti huruf 'A') sebentar..."
                : isCalibrated
                  ? 'Titik nol wajah, mata & mulut tertutup aktif. Ulangi jika posisi kamera bergeser.'
                  : 'Kalibrasi agar posisi kepala, tatapan mata, dan mulut tertutup terbaca akurat.'}
          </p>

          {/* Live camera mouth level bar */}
          <div className="space-y-1.5 rounded-lg bg-surface-deep p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#C8CDD8]">Respon Mulut Kamera</span>
              <span className="font-mono-num text-[#9AA0AD]">
                {Math.round(cameraMouthLevel * 100)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.min(100, Math.round(cameraMouthLevel * 100))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onCalibrate}
              disabled={calibrationStatus === 'sampling_neutral'}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                calibrationStatus === 'sampling_neutral'
                  ? 'border-accent bg-accent/20 text-white'
                  : 'border-accent/45 bg-accent/12 text-white hover:bg-accent/20'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">
                {calibrationStatus === 'sampling_neutral' ? 'Menangkap...' : 'Kalibrasi Netral'}
              </span>
            </button>
            <button
              onClick={onCalibrateMouthOpen}
              disabled={calibrationStatus === 'sampling_mouth_open'}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                calibrationStatus === 'sampling_mouth_open'
                  ? 'border-emerald-400 bg-emerald-500/20 text-white'
                  : 'border-white/12 bg-surface-deep text-[#F4F5F7] hover:border-white/25'
              }`}
            >
              <Smile className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span className="truncate">
                {calibrationStatus === 'sampling_mouth_open'
                  ? 'Buka Mulut...'
                  : 'Kalibrasi Mulut (A)'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onResetCalibration}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-deep px-2.5 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Kalibrasi
            </button>
            <button
              onClick={() => {
                const next = settings.facingMode === 'user' ? 'environment' : 'user';
                onUpdateSettings({ facingMode: next });
                setTimeout(() => onStartTracking(activeSource), 50);
              }}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-deep px-2.5 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              Balik Kamera
            </button>
          </div>
        </section>
      )}

      <div className="h-px bg-white/8" />

      {/* Android 8+ Performance Tuning */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#9AA0AD]">
          <Sliders className="h-3.5 w-3.5" />
          <span>Optimasi Performa Android 8+</span>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#C8CDD8]">Resolusi Kamera</span>
          <div className="grid grid-cols-3 gap-2">
            {resolutions.map((r) => (
              <button
                key={r.id}
                onClick={() => onUpdateSettings({ resolution: r.id })}
                className={`min-h-[40px] rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  settings.resolution === r.id
                    ? 'border-accent bg-accent/12 text-white'
                    : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#C8CDD8]">Target Deteksi FPS</span>
          <div className="grid grid-cols-4 gap-2">
            {fpsOptions.map((fps) => (
              <button
                key={fps}
                onClick={() => onUpdateSettings({ targetFps: fps })}
                className={`font-mono-num min-h-[40px] rounded-lg border px-2 text-xs font-medium transition-colors ${
                  settings.targetFps === fps
                    ? 'border-accent bg-accent/12 text-white'
                    : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                {fps}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#C8CDD8]">Mesin Pemrosesan</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onUpdateSettings({ delegate: 'CPU' })}
              className={`min-h-[42px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                settings.delegate === 'CPU'
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              CPU Stabil (Android 8+)
            </button>
            <button
              onClick={() => onUpdateSettings({ delegate: 'GPU' })}
              className={`min-h-[42px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                settings.delegate === 'GPU'
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              GPU Cepat (HP Baru)
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#6C7280]">
            Perubahan resolusi atau mesin berlaku saat kamera dimulai ulang.
          </p>
        </div>
      </section>

      <div className="h-px bg-white/8" />

      {/* Sliders */}
      <section className="space-y-3">
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Kehalusan Gerak</span>
            <span className="font-mono-num">{Math.round(settings.smoothing * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={0.85}
            step={0.05}
            value={settings.smoothing}
            onChange={(e) => onUpdateSettings({ smoothing: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Sensitivitas Kepala</span>
            <span className="font-mono-num">{settings.headSensitivity.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={settings.headSensitivity}
            onChange={(e) => onUpdateSettings({ headSensitivity: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Sensitivitas Mulut</span>
            <span className="font-mono-num">{settings.mouthSensitivity.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.1}
            value={settings.mouthSensitivity}
            onChange={(e) => onUpdateSettings({ mouthSensitivity: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs text-[#C8CDD8]">
            <span>Ambang Suara Mikrofon</span>
            <span className="font-mono-num">{Math.round(settings.audioThreshold * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.01}
            max={0.18}
            step={0.005}
            value={settings.audioThreshold}
            onChange={(e) => onUpdateSettings({ audioThreshold: parseFloat(e.target.value) })}
            className="studio-slider"
          />
        </div>
      </section>

      {/* Toggles */}
      <section className="space-y-2">
        {[
          {
            label: 'Cermin Kamera (Mirror)',
            checked: settings.mirror,
            onToggle: () => onUpdateSettings({ mirror: !settings.mirror }),
          },
          {
            label: 'Kedip Otomatis Alami',
            checked: settings.autoBlink,
            onToggle: () => onUpdateSettings({ autoBlink: !settings.autoBlink }),
          },
          {
            label: 'Anti Gambar Statis (Aman Live)',
            checked: settings.antiStaticMotion !== false,
            onToggle: () =>
              onUpdateSettings({ antiStaticMotion: !(settings.antiStaticMotion !== false) }),
          },
          {
            label: 'Auto PiP (Atas Aplikasi Lain & Saat Menu Dibuka)',
            checked: settings.autoPip,
            onToggle: () => onUpdateSettings({ autoPip: !settings.autoPip }),
          },
          {
            label: 'Mode Siluman (Sembunyikan Visual Deteksi Wajah)',
            checked: !settings.showCameraPreview,
            onToggle: () => onUpdateSettings({ showCameraPreview: !settings.showCameraPreview }),
          },
          {
            label: 'Auto Sembunyi saat Rekam & Screenshot',
            checked: settings.facePrivacyShield !== false,
            onToggle: () =>
              onUpdateSettings({ facePrivacyShield: !(settings.facePrivacyShield !== false) }),
          },
          {
            label: 'Titik Pelacakan Wajah',
            checked: settings.showLandmarks,
            onToggle: () => onUpdateSettings({ showLandmarks: !settings.showLandmarks }),
          },
        ].map((item) => (
          <button
            key={item.label}
            onClick={item.onToggle}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-surface-elevated px-3.5 py-2 text-left text-sm text-[#E2E5EC] transition-colors hover:border-white/20"
          >
            <span>{item.label}</span>
            <span
              className={`relative h-6 w-11 rounded-full transition-colors ${
                item.checked ? 'bg-accent' : 'bg-white/15'
              }`}
            >
              <span
                className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${
                  item.checked ? 'left-6' : 'left-1'
                }`}
              />
            </span>
          </button>
        ))}
      </section>
    </div>
  );
};

interface BackgroundPanelProps {
  background: BackgroundConfig;
  customBgImage: string | null;
  customFgImage: string | null;
  isRecording: boolean;
  recordingSeconds: number;
  recordError: string | null;
  isExtCamBroadcasting: boolean;
  extCamReceivers: number;
  onOpenExtCam: () => void;
  onOpenDownloadApk?: () => void;
  onChange: (patch: Partial<BackgroundConfig>) => void;
  onSaveBackground?: () => void;
  onSetCustomBgImage: (dataUrl: string | null) => boolean;
  onSetCustomFgImage: (dataUrl: string | null) => boolean;
  onSnapshot: () => void;
  onToggleRecord: () => void;
}

const COMPACT_PRESET_LABELS: Record<string, string> = {
  studio_dark: 'Gelap',
  studio_light: 'Terang',
  chroma_green: 'Green',
  chroma_blue: 'Blue',
  transparent: 'Transparan',
  custom: 'Kustom',
};

export const BackgroundPanel: React.FC<BackgroundPanelProps> = ({
  background,
  customBgImage,
  customFgImage,
  isRecording,
  recordingSeconds,
  recordError,
  isExtCamBroadcasting,
  extCamReceivers,
  onOpenExtCam,
  onOpenDownloadApk,
  onChange,
  onSaveBackground,
  onSetCustomBgImage,
  onSetCustomFgImage,
  onSnapshot,
  onToggleRecord,
}) => {
  const [layerTab, setLayerTab] = React.useState<'bg' | 'fg'>('bg');
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = React.useState<'bg' | 'fg' | null>(null);
  const [pickingChroma, setPickingChroma] = React.useState(false);
  const [isEditingBgPos, setIsEditingBgPos] = React.useState(false);
  const [bgDraftSnapshot, setBgDraftSnapshot] = React.useState<{
    scale: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
  } | null>(null);
  const [bgSavedNotice, setBgSavedNotice] = React.useState(false);
  const bgSavedTimerRef = React.useRef<number | null>(null);
  const bgInputRef = React.useRef<HTMLInputElement | null>(null);
  const fgInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    return () => {
      if (bgSavedTimerRef.current) window.clearTimeout(bgSavedTimerRef.current);
    };
  }, []);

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

  React.useEffect(() => {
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
      onChange({ fgChromaEnabled: true, fgChromaColor: hex });
      setPickingChroma(false);
    } catch {
      setPickingChroma(false);
    }
  };

  const imagePresets = BACKGROUND_PRESETS.filter((bg) => Boolean(bg.imageUrl));
  const colorPresets = BACKGROUND_PRESETS.filter((bg) => !bg.imageUrl);
  const activePresetMeta = BACKGROUND_PRESETS.find((bg) => bg.id === background.preset);
  const activeLabel =
    background.preset === 'custom_image'
      ? 'Gambar Unggahan'
      : activePresetMeta?.label || 'Kustom';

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
          'Gambar terpasang, tetapi memori penyimpanan penuh sehingga mungkin tidak tersimpan saat aplikasi ditutup.'
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memuat gambar.');
    } finally {
      setUploadBusy(null);
    }
  };

  // Active layer transform state
  const isBgTab = layerTab === 'bg';
  const layerActive = isBgTab ? hasImageBg : hasFgImage;
  const bgLocked = isBgTab && !isEditingBgPos;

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
      onChange(bgDraftSnapshot);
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
      onChange({ [field]: val });
    } else {
      const key =
        field === 'scale'
          ? 'fgScale'
          : field === 'offsetX'
            ? 'fgOffsetX'
            : field === 'offsetY'
              ? 'fgOffsetY'
              : 'fgRotation';
      onChange({ [key]: val });
    }
  };

  const handleResetTransform = () => {
    if (isBgTab) {
      onChange({
        scale: DEFAULT_BACKGROUND_CONFIG.scale,
        offsetX: DEFAULT_BACKGROUND_CONFIG.offsetX,
        offsetY: DEFAULT_BACKGROUND_CONFIG.offsetY,
        rotation: DEFAULT_BACKGROUND_CONFIG.rotation,
      });
    } else {
      onChange({
        fgScale: DEFAULT_BACKGROUND_CONFIG.fgScale,
        fgOffsetX: DEFAULT_BACKGROUND_CONFIG.fgOffsetX,
        fgOffsetY: DEFAULT_BACKGROUND_CONFIG.fgOffsetY,
        fgRotation: DEFAULT_BACKGROUND_CONFIG.fgRotation,
      });
    }
  };

  return (
    <div className="space-y-4 pb-4">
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

      {/* Latar Panggung (compact) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#C8CDD8]">Latar Panggung</h3>
          <span className="text-[11px] text-[#6C7280]">{activeLabel}</span>
        </div>

        {/* Latar Gambar Bawaan */}
        {imagePresets.map((bg) => {
          const active = background.preset === bg.id;
          return (
            <button
              key={bg.id}
              type="button"
              onClick={() => {
                onChange({ preset: bg.id });
                setLayerTab('bg');
              }}
              className={`flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border p-1.5 pr-2.5 text-left transition-colors ${
                active
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/10 bg-surface-card text-[#C8CDD8] hover:border-white/25'
              }`}
            >
              <img
                src={bg.imageUrl}
                alt={bg.label}
                referrerPolicy="no-referrer"
                className="h-9 w-14 shrink-0 rounded-lg border border-white/15 object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold leading-tight">{bg.label}</div>
                {bg.desc && (
                  <div className="mt-0.5 truncate text-[10px] leading-tight text-[#9AA0AD]">
                    {bg.desc}
                  </div>
                )}
              </div>
              {active && (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </button>
          );
        })}

        {/* Warna Solid & Chroma Key — Compact 3-column grid */}
        <div className="grid grid-cols-3 gap-1.5">
          {colorPresets.map((bg) => {
            const active = background.preset === bg.id;
            return (
              <button
                key={bg.id}
                type="button"
                onClick={() => onChange({ preset: bg.id })}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent/12 text-white'
                    : 'border-white/8 bg-surface-card text-[#C8CDD8] hover:border-white/20'
                }`}
              >
                <span
                  className={`h-4 w-4 shrink-0 rounded border border-white/20 ${
                    bg.id === 'transparent' ? 'bg-checkerboard' : ''
                  }`}
                  style={
                    bg.id === 'transparent'
                      ? undefined
                      : {
                          backgroundColor:
                            bg.id === 'custom' ? background.customColor : bg.color,
                        }
                  }
                />
                <span className="truncate text-[11px] font-medium">
                  {COMPACT_PRESET_LABELS[bg.id] || bg.label}
                </span>
              </button>
            );
          })}
        </div>

        {background.preset === 'custom' && (
          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-card px-3 py-1.5">
            <span className="text-[11px] text-[#C8CDD8]">Warna Kustom</span>
            <label className="flex cursor-pointer items-center gap-2">
              <span className="font-mono-num text-[11px] text-[#9AA0AD]">
                {background.customColor.toUpperCase()}
              </span>
              <input
                type="color"
                value={background.customColor}
                onChange={(e) => onChange({ customColor: e.target.value })}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </label>
          </div>
        )}
      </section>

      {/* Upload Latar Belakang & Latar Depan (Aksesoris) */}
      <section className="space-y-2">
        <div className="flex items-center gap-1.5">
          <ImagePlus className="h-3.5 w-3.5 text-accent" />
          <h3 className="text-xs font-semibold text-[#C8CDD8]">Upload Latar & Aksesoris</h3>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Card: Latar Belakang */}
          <div
            className={`flex flex-col justify-between rounded-xl border p-2 transition-colors ${
              background.preset === 'custom_image' && customBgImage
                ? 'border-accent bg-accent/10'
                : 'border-white/10 bg-surface-card'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (customBgImage) {
                  onChange({ preset: 'custom_image' });
                  setLayerTab('bg');
                } else {
                  bgInputRef.current?.click();
                }
              }}
              className="group relative flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/15 bg-[#12151B]"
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
                <span className="flex flex-col items-center gap-0.5 text-[10px] text-[#9AA0AD] group-hover:text-white">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih Gambar
                </span>
              )}
            </button>

            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="truncate text-[10px] font-semibold text-[#E4E7EC]">
                Latar Belakang
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                disabled={uploadBusy !== null}
                onClick={() => bgInputRef.current?.click()}
                className="flex h-[30px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#252A35] px-2 text-[10px] font-medium text-[#E4E7EC] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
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
                  className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#252A35] text-[#9AA0AD] transition-colors hover:border-red-500/40 hover:text-red-300"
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
                : 'border-white/10 bg-surface-card'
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
                <span className="flex flex-col items-center gap-0.5 rounded bg-canvas/75 px-2 py-1 text-[10px] text-[#C8CDD8] group-hover:text-white">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih PNG
                </span>
              )}
            </button>

            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="truncate text-[10px] font-semibold text-[#E4E7EC]">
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
                className="flex h-[30px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#252A35] px-2 text-[10px] font-medium text-[#E4E7EC] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <Upload className="h-3 w-3 text-accent" />
                {uploadBusy === 'fg' ? 'Memuat...' : customFgImage ? 'Ganti' : 'Upload'}
              </button>
              {customFgImage && (
                <>
                  <button
                    type="button"
                    onClick={() => onChange({ fgVisible: !background.fgVisible })}
                    className="flex h-[30px] w-[28px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#252A35] text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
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
                    className="flex h-[30px] w-[28px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#252A35] text-[#9AA0AD] transition-colors hover:border-red-500/40 hover:text-red-300"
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

        <p className="text-[10px] leading-snug text-[#6C7280]">
          Tip: gunakan PNG/WebP transparan di Latar Depan untuk menaruh mic, meja podcast, bingkai,
          atau stiker di depan karakter.
        </p>
        {uploadError && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            {uploadError}
          </p>
        )}
      </section>

      {/* Posisi Lapisan: Perbesar, Geser, Putar (Tab Belakang / Depan) */}
      <section className="space-y-3 rounded-xl border border-white/10 bg-surface-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-accent" />
            <h3 className="text-xs font-semibold text-[#F4F5F7]">Posisi</h3>
          </div>

          <div className="flex rounded-lg border border-white/10 bg-[#12151B] p-0.5">
            <button
              type="button"
              onClick={() => setLayerTab('bg')}
              className={`relative rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors ${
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
              className={`rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                !isBgTab ? 'bg-accent text-accent-ink' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              Depan
            </button>
          </div>
        </div>

        {/* Bar Edit & Simpan (khusus Latar Belakang agar posisi tidak mudah berubah) */}
        {isBgTab ? (
          <div
            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
              isEditingBgPos
                ? 'border-accent/50 bg-accent/10'
                : 'border-white/8 bg-surface-deep'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium">
              {isEditingBgPos ? (
                <>
                  <Pencil className="h-3 w-3 shrink-0 text-accent-soft" />
                  <span className="truncate text-[#FFD0D8]">Mode edit aktif</span>
                </>
              ) : bgSavedNotice ? (
                <>
                  <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span className="truncate text-emerald-300">Posisi tersimpan</span>
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3 shrink-0 text-[#9AA0AD]" />
                  <span className="truncate text-[#9AA0AD]">Posisi terkunci</span>
                </>
              )}
            </span>

            <div className="flex shrink-0 items-center gap-1">
              {isEditingBgPos ? (
                <>
                  {isTransformDirty && (
                    <button
                      type="button"
                      onClick={handleResetTransform}
                      className="flex h-[26px] items-center gap-1 rounded-md border border-white/10 bg-[#252A35] px-2 text-[10px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                      title="Reset posisi latar belakang"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCancelEditBgPos}
                    className="flex h-[26px] items-center rounded-md border border-white/12 bg-[#252A35] px-2 text-[10px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditBgPos}
                    className="flex h-[26px] items-center gap-1 rounded-md bg-accent px-2.5 text-[10px] font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                  >
                    <Save className="h-2.5 w-2.5" />
                    Simpan
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleStartEditBgPos}
                  className="flex h-[26px] items-center gap-1 rounded-md border border-white/12 bg-[#252A35] px-2.5 text-[10px] font-semibold text-[#F4F5F7] transition-colors hover:border-accent/60 hover:bg-accent/15"
                >
                  <Pencil className="h-2.5 w-2.5 text-accent" />
                  Edit
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleResetTransform}
              disabled={!isTransformDirty}
              className="flex h-[26px] shrink-0 items-center gap-1 rounded-md border border-white/10 bg-[#252A35] px-2 text-[10px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              title="Reset posisi aksesoris"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset
            </button>
          </div>
        )}

        {!layerActive && (
          <p className="text-[10px] leading-snug text-[#9AA0AD]">
            {isBgTab
              ? 'Pilih Studio Podcast atau upload gambar Latar Belakang untuk melihat perubahan.'
              : 'Upload gambar di Latar Depan untuk menampilkan dan mengatur posisi aksesoris.'}
          </p>
        )}

        <div
          className={`space-y-2.5 ${
            bgLocked ? 'pointer-events-none opacity-55' : layerActive ? '' : 'opacity-50'
          }`}
        >
          {/* Perbesar */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[#C8CDD8]">
                <ZoomIn className="h-3 w-3 text-accent" />
                Perbesar
              </span>
              <span className="font-mono-num text-[#9AA0AD]">{Math.round(scaleVal * 100)}%</span>
            </span>
            <input
              type="range"
              disabled={bgLocked}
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
            <span className="flex items-center justify-between text-[11px]">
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
              disabled={bgLocked}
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
            <span className="flex items-center justify-between text-[11px]">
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
              disabled={bgLocked}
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
              <span className="flex items-center justify-between text-[11px]">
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
                disabled={bgLocked}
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
                    disabled={bgLocked}
                    onClick={() => handleTransformChange('rotation', deg)}
                    className={`min-h-[28px] rounded-md border font-mono-num text-[10px] font-medium transition-colors ${
                      active
                        ? 'border-accent bg-accent/15 text-white'
                        : 'border-white/8 bg-[#252A35] text-[#C8CDD8] hover:border-white/20 hover:text-white'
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
                <h4 className="text-[11px] font-semibold text-[#F4F5F7]">
                  Chroma Key Latar Depan
                </h4>
                <p className="text-[10px] text-[#9AA0AD]">
                  Hapus latar warna polos dari aksesoris
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChange({ fgChromaEnabled: !fgChromaEnabled })}
                className={`min-h-[28px] shrink-0 rounded-lg border px-2.5 text-[10px] font-semibold transition-colors ${
                  fgChromaEnabled
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-white/12 bg-[#252A35] text-[#C8CDD8] hover:border-white/25 hover:text-white'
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
                          onChange({ fgChromaColor: swatch.hex });
                          setPickingChroma(false);
                        }}
                        className={`flex h-[28px] items-center gap-1.5 rounded-md border px-2 text-[10px] font-medium transition-colors ${
                          active
                            ? 'border-accent bg-accent/15 text-white'
                            : 'border-white/10 bg-[#252A35] text-[#C8CDD8] hover:border-white/25'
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
                    className="flex h-[28px] cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-[#252A35] px-2 text-[10px] text-[#C8CDD8] hover:border-white/25"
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
                        onChange({ fgChromaColor: e.target.value.toUpperCase() });
                        setPickingChroma(false);
                      }}
                      className="sr-only"
                    />
                  </label>

                  {hasFgImage && (
                    <button
                      type="button"
                      onClick={() => setPickingChroma((v) => !v)}
                      className={`flex h-[28px] items-center gap-1 rounded-md border px-2 text-[10px] font-medium transition-colors ${
                        pickingChroma
                          ? 'border-accent bg-accent text-accent-ink'
                          : 'border-white/10 bg-[#252A35] text-[#E4E7EC] hover:border-white/25'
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
                  <div className="space-y-1 rounded-lg border border-accent/60 bg-[#12151B] p-2">
                    <p className="text-center text-[10px] font-medium text-accent-pale">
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
                  <span className="flex items-center justify-between text-[11px]">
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
                    onChange={(e) => onChange({ fgChromaSimilarity: Number(e.target.value) })}
                    className="studio-slider"
                  />
                </label>

                {/* Kehalusan Tepi */}
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[11px]">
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
                    onChange={(e) => onChange({ fgChromaSmoothness: Number(e.target.value) })}
                    className="studio-slider"
                  />
                </label>

                {/* Kurangi Pantulan (Despill) */}
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[11px]">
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
                    onChange={(e) => onChange({ fgChromaSpill: Number(e.target.value) })}
                    className="studio-slider"
                  />
                </label>

                {isChromaDirty && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          fgChromaColor: DEFAULT_BACKGROUND_CONFIG.fgChromaColor,
                          fgChromaSimilarity: DEFAULT_BACKGROUND_CONFIG.fgChromaSimilarity,
                          fgChromaSmoothness: DEFAULT_BACKGROUND_CONFIG.fgChromaSmoothness,
                          fgChromaSpill: DEFAULT_BACKGROUND_CONFIG.fgChromaSpill,
                        })
                      }
                      className="flex h-[26px] items-center gap-1 rounded-md border border-white/10 bg-[#252A35] px-2 text-[10px] font-medium text-[#C8CDD8] transition-colors hover:border-white/25 hover:text-white"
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

      {/* Ekspor & Rekaman (compact) */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#C8CDD8]">Ekspor & Rekaman</h3>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSnapshot}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-surface-card px-2.5 text-[11px] font-semibold text-[#F4F5F7] transition-colors hover:border-white/25 hover:bg-white/8"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">Simpan PNG</span>
          </button>
          <button
            type="button"
            onClick={onToggleRecord}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'border border-white/10 bg-surface-card text-[#F4F5F7] hover:border-white/25 hover:bg-white/8'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="h-3 w-3 shrink-0 fill-current" />
                <span className="truncate">Stop ({recordingSeconds}d)</span>
              </>
            ) : (
              <>
                <Circle className="h-3 w-3 shrink-0 fill-accent text-accent" />
                <span className="truncate">Rekam Video</span>
              </>
            )}
          </button>
        </div>
        {recordError && <p className="text-[11px] text-amber-300">{recordError}</p>}
      </section>

      {/* Kamera Eksternal (compact) */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#C8CDD8]">Kamera Eksternal (QR / OBS)</h3>
        <button
          type="button"
          onClick={onOpenExtCam}
          className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 text-left transition-colors ${
            isExtCamBroadcasting
              ? 'border-accent bg-accent/12 text-white'
              : 'border-white/10 bg-surface-card text-[#F4F5F7] hover:border-white/25 hover:bg-white/8'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <QrCode className="h-4 w-4 shrink-0 text-accent" />
            <span>
              <span className="block text-[11px] font-semibold leading-tight">
                Tampilkan / Scan QR
              </span>
              <span className="block text-[10px] text-[#9AA0AD]">
                {isExtCamBroadcasting
                  ? `Menyiarkan · ${extCamReceivers} penerima`
                  : 'Pasangkan ke OBS / PC / browser lain'}
              </span>
            </span>
          </span>
        </button>
      </section>

      {/* Aplikasi Perangkat */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#C8CDD8]">Aplikasi Perangkat</h3>
        {onOpenDownloadApk && (
          <button
            type="button"
            onClick={onOpenDownloadApk}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-accent/45 bg-accent/12 px-3 text-xs font-semibold text-white transition-colors hover:bg-accent/20 active:scale-[0.99]"
          >
            <Smartphone className="h-3.5 w-3.5 text-accent" />
            <span>Download APK Android</span>
          </button>
        )}
        <PWAInstallButton variant="panel" />
        <p className="text-[10px] leading-relaxed text-[#6C7280]">
          Semua pengaturan avatar, latar, aksesoris, dan pelacakan tersimpan otomatis di perangkat
          ini.
        </p>
      </section>
    </div>
  );
};
