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
  Check,
  Smartphone,
} from 'lucide-react';
import {
  ACCENT_SWATCHES,
  ACCESSORY_OPTIONS,
  AVATAR_PRESETS,
  BACKGROUND_PRESETS,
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
                className={`flex min-h-[29px] flex-col items-center justify-center rounded-xl border px-2 py-2 transition-colors ${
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
              className="inline-flex items-center gap-1 text-[9.5px] text-[#9AA0AD] hover:text-white"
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
          className="min-h-[22px] w-full rounded-xl border border-white/10 bg-canvas px-3 text-sm text-white placeholder:text-[#6C7280] focus:border-accent focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[9.5px]">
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
              className={`min-h-[22px] rounded-xl border px-3 text-sm font-medium transition-colors whitespace-nowrap ${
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
              className={`min-h-[22px] rounded-xl border px-2 text-sm font-medium transition-colors whitespace-nowrap ${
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
              className={`min-h-[22px] rounded-xl border px-3 text-sm font-medium transition-colors whitespace-nowrap ${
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
              className={`min-h-[22px] rounded-xl border px-2 text-sm font-medium transition-colors whitespace-nowrap ${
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
                <span className="inline-flex items-center gap-1 text-[9.5px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Terkalibrasi
                </span>
              )}
          </div>

          <p className="text-[9.5px] leading-relaxed text-[#9AA0AD]">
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
            <div className="flex items-center justify-between text-[9.5px]">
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
              className={`flex min-h-[22px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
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
              className={`flex min-h-[22px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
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
              className="flex min-h-[24px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-deep px-2.5 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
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
              className="flex min-h-[24px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-deep px-2.5 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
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
                className={`min-h-[24px] rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
                className={`font-mono-num min-h-[24px] rounded-lg border px-2 text-xs font-medium transition-colors ${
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
              className={`min-h-[22px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                settings.delegate === 'CPU'
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              CPU Stabil (Android 8+)
            </button>
            <button
              onClick={() => onUpdateSettings({ delegate: 'GPU' })}
              className={`min-h-[22px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                settings.delegate === 'GPU'
                  ? 'border-accent bg-accent/12 text-white'
                  : 'border-white/8 bg-surface-elevated text-[#C8CDD8] hover:border-white/20'
              }`}
            >
              GPU Cepat (HP Baru)
            </button>
          </div>
          <p className="text-[9.5px] leading-relaxed text-[#6C7280]">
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
            label: 'Auto PiP (Atas Aplikasi) & Preview Bersih Saat Menu Dibuka',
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
            className="flex min-h-[22px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-surface-elevated px-3.5 py-2 text-left text-sm text-[#E2E5EC] transition-colors hover:border-white/20"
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
  isRecording: boolean;
  recordingSeconds: number;
  recordError: string | null;
  isExtCamBroadcasting: boolean;
  extCamReceivers: number;
  onOpenExtCam: () => void;
  onOpenDownloadApk?: () => void;
  onChange: (patch: Partial<BackgroundConfig>) => void;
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
  isRecording,
  recordingSeconds,
  recordError,
  isExtCamBroadcasting,
  extCamReceivers,
  onOpenExtCam,
  onOpenDownloadApk,
  onChange,
  onSnapshot,
  onToggleRecord,
}) => {
  const imagePresets = BACKGROUND_PRESETS.filter((bg) => Boolean(bg.imageUrl));
  const colorPresets = BACKGROUND_PRESETS.filter((bg) => !bg.imageUrl);
  const activePresetMeta = BACKGROUND_PRESETS.find((bg) => bg.id === background.preset);
  const activeLabel =
    background.preset === 'custom_image'
      ? 'Gambar Unggahan (Scene)'
      : activePresetMeta?.label || 'Kustom';

  return (
    <div className="space-y-4 pb-4">
      {/* Latar Panggung (compact) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#C8CDD8]">Latar Panggung</h3>
          <span className="text-[9.5px] text-[#6C7280]">{activeLabel}</span>
        </div>

        {/* Latar Gambar Bawaan */}
        {imagePresets.map((bg) => {
          const active = background.preset === bg.id;
          return (
            <button
              key={bg.id}
              type="button"
              onClick={() => onChange({ preset: bg.id })}
              className={`flex min-h-[24px] w-full items-center gap-2.5 rounded-xl border p-1.5 pr-2.5 text-left transition-colors ${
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
                  <div className="mt-0.5 truncate text-[9.5px] leading-tight text-[#9AA0AD]">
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
                className={`flex min-h-[24px] items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${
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
                <span className="truncate text-[9.5px] font-medium">
                  {COMPACT_PRESET_LABELS[bg.id] || bg.label}
                </span>
              </button>
            );
          })}
        </div>

        {background.preset === 'custom' && (
          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-card px-3 py-1.5">
            <span className="text-[9.5px] text-[#C8CDD8]">Warna Kustom</span>
            <label className="flex cursor-pointer items-center gap-2">
              <span className="font-mono-num text-[9.5px] text-[#9AA0AD]">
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
        <p className="text-[9.5px] leading-snug text-[#9AA0AD]">
          Upload aksesoris 6 slot (JPG, PNG, GIF, WebM, MP4) tersedia di bagian{' '}
          <strong className="text-[#E2E5EC]">Aksesoris</strong> di atas, sedangkan gambar latar
          per-Scene ada di menu <strong className="text-[#E2E5EC]">Scene</strong>.
        </p>
      </section>

      {/* Ekspor & Rekaman (compact) */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#C8CDD8]">Ekspor & Rekaman</h3>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSnapshot}
            className="flex min-h-[29px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-surface-card px-2.5 text-[9.5px] font-semibold text-[#F4F5F7] transition-colors hover:border-white/25 hover:bg-white/8"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">Simpan PNG</span>
          </button>
          <button
            type="button"
            onClick={onToggleRecord}
            className={`flex min-h-[29px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-[9.5px] font-semibold transition-colors ${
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
        {recordError && <p className="text-[9.5px] text-amber-300">{recordError}</p>}
      </section>

      {/* Kamera Eksternal (compact) */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#C8CDD8]">Kamera Eksternal (QR / OBS)</h3>
        <button
          type="button"
          onClick={onOpenExtCam}
          className={`flex min-h-[22px] w-full items-center justify-between rounded-xl border px-3 text-left transition-colors ${
            isExtCamBroadcasting
              ? 'border-accent bg-accent/12 text-white'
              : 'border-white/10 bg-surface-card text-[#F4F5F7] hover:border-white/25 hover:bg-white/8'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <QrCode className="h-4 w-4 shrink-0 text-accent" />
            <span>
              <span className="block text-[9.5px] font-semibold leading-tight">
                Tampilkan / Scan QR
              </span>
              <span className="block text-[9.5px] text-[#9AA0AD]">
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
            className="flex min-h-[24px] w-full items-center justify-center gap-2 rounded-xl border border-accent/45 bg-accent/12 px-3 text-xs font-semibold text-white transition-colors hover:bg-accent/20 active:scale-[0.99]"
          >
            <Smartphone className="h-3.5 w-3.5 text-accent" />
            <span>Download APK Android</span>
          </button>
        )}
        <PWAInstallButton variant="panel" />
        <p className="text-[9.5px] leading-relaxed text-[#6C7280]">
          Semua pengaturan avatar, latar, aksesoris, dan pelacakan tersimpan otomatis di perangkat
          ini.
        </p>
      </section>
    </div>
  );
};
