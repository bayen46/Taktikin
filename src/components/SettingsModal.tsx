import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Download,
  EyeOff,
  Globe,
  Link2,
  Loader2,
  Palette,
  PictureInPicture2,
  RectangleVertical,
  RefreshCw,
  Settings,
  Shield,
  Smartphone,
  Square,
  X,
} from 'lucide-react';
import {
  getApiBaseUrl,
  getSuggestedPublicBackendUrl,
  isAiStudioPreviewUrl,
  isLocalhostOrigin,
  isNativeApk,
  setCustomApiBaseUrl,
} from '../utils/api';
import {
  applyPendingUpdateNow,
  checkForUpdatesNow,
  jumpToLiveOta,
  switchToOfflineApkBundle,
  toggleLiveOtaMode,
  useAutoUpdateState,
} from '../utils/autoUpdate';

import { UI_THEMES, UiThemeId } from '../utils/theme';
import { PipShape, TrackingSettings } from '../types/vtuber';
import { PipPreviewBox } from './PipPreviewBox';

interface SettingsModalProps {
  roomKey: string;
  uiTheme: UiThemeId;
  trackingSettings: TrackingSettings;
  stageCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  canUseSystemPip?: boolean;
  isSystemPipActive?: boolean;
  isFloatingOverlaySupported?: boolean;
  hasOverlayPermission?: boolean;
  onRequestOverlayPermission?: () => void;
  onEnterSystemPip?: () => void;
  onChangeUiTheme: (themeId: UiThemeId) => void;
  onUpdateTracking: (patch: Partial<TrackingSettings>) => void;
  onRegenerateRoomKey: () => void;
  onReconnectServer?: () => void;
  onOpenDownloadApk?: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  roomKey,
  uiTheme,
  trackingSettings,
  stageCanvasRef,
  canUseSystemPip = false,
  isSystemPipActive = false,
  isFloatingOverlaySupported = false,
  hasOverlayPermission = false,
  onRequestOverlayPermission,
  onEnterSystemPip,
  onChangeUiTheme,
  onUpdateTracking,
  onRegenerateRoomKey,
  onReconnectServer,
  onOpenDownloadApk,
  onClose,
}) => {
  const [showThemeConfig, setShowThemeConfig] = useState(true);
  const [showPrivacyConfig, setShowPrivacyConfig] = useState(true);
  const [showWebhookConfig, setShowWebhookConfig] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedServerUrl, setCopiedServerUrl] = useState(false);

  const [serverUrlInput, setServerUrlInput] = useState(() => {
    const suggested = getSuggestedPublicBackendUrl();
    if (suggested) return suggested;
    const base = getApiBaseUrl();
    if (base && !isAiStudioPreviewUrl(base)) return base;
    if (typeof window !== 'undefined' && !isNativeApk()) {
      return window.location.origin;
    }
    return base;
  });
  const [serverCheckStatus, setServerCheckStatus] = useState<{
    kind: 'idle' | 'checking' | 'ok' | 'error';
    message: string;
  }>({ kind: 'idle', message: '' });

  const updateState = useAutoUpdateState();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeBaseOrigin =
    getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  const webhookUrl = activeBaseOrigin
    ? `${activeBaseOrigin}/api/tiktok-live/event`
    : '/api/tiktok-live/event';

  const samplePayload = JSON.stringify(
    {
      roomKey,
      type: 'gift',
      user: 'Budi',
      giftName: 'Mawar',
      coins: 1,
      repeatCount: 5,
    },
    null,
    2
  );

  const handleCopyPayload = () => {
    navigator.clipboard
      ?.writeText(`POST ${webhookUrl}\nContent-Type: application/json\n\n${samplePayload}`)
      .then(() => {
        setCopiedKey(true);
        window.setTimeout(() => setCopiedKey(false), 2000);
      })
      .catch(() => {});
  };

  const testAndSaveServerUrl = async (rawUrl: string) => {
    try {
      const saved = setCustomApiBaseUrl(rawUrl);
      if (saved) setServerUrlInput(saved);
      const target = saved || getApiBaseUrl();
      setServerCheckStatus({ kind: 'checking', message: 'Memeriksa koneksi server...' });
      onReconnectServer?.();
      const healthUrl = target ? `${target}/api/health` : '/api/health';
      const res = await fetch(healthUrl, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        let resolvedUrl = saved || target;
        if (
          !saved &&
          typeof data.publicUrl === 'string' &&
          data.publicUrl &&
          !isAiStudioPreviewUrl(data.publicUrl)
        ) {
          const autoSaved = setCustomApiBaseUrl(data.publicUrl);
          if (autoSaved) {
            setServerUrlInput(autoSaved);
            resolvedUrl = autoSaved;
          }
        }
        if (
          updateState.isBundledApk &&
          updateState.otaEnabled &&
          resolvedUrl &&
          !isAiStudioPreviewUrl(resolvedUrl) &&
          !isLocalhostOrigin(resolvedUrl)
        ) {
          const jumped = await jumpToLiveOta(resolvedUrl, { silent: false });
          setServerCheckStatus({
            kind: 'ok',
            message: jumped
              ? 'Terhubung! Membuka versi terbaru tanpa install ulang...'
              : 'Terhubung ke server. APK sudah memakai versi terbaru.',
          });
          return;
        }
        setServerCheckStatus({
          kind: 'ok',
          message: 'Terhubung ke server. Koneksi Wi-Fi & Data Seluler siap dipakai.',
        });
      } else {
        setServerCheckStatus({
          kind: 'error',
          message: `Server merespons HTTP ${res.status}. Pastikan URL mengarah ke server Taktikin yang aktif.`,
        });
      }
    } catch (err) {
      const target = rawUrl.trim() || getApiBaseUrl();
      if (err instanceof Error && err.message.startsWith('Format URL')) {
        setServerCheckStatus({ kind: 'error', message: err.message });
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setServerCheckStatus({
          kind: 'error',
          message: 'Perangkat sedang offline. Aktifkan Wi-Fi atau Data Seluler.',
        });
      } else if (isNativeApk() && isAiStudioPreviewUrl(target)) {
        setServerCheckStatus({
          kind: 'error',
          message:
            'URL preview AI Studio memblokir akses dari APK. Publish aplikasi dulu lalu tempel URL publiknya di sini.',
        });
      } else {
        setServerCheckStatus({
          kind: 'error',
          message:
            'Tidak dapat menghubungi server. Periksa URL server dan izin Wi-Fi / Data Seluler.',
        });
      }
    }
  };

  const handleSaveAndTestServer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await testAndSaveServerUrl(serverUrlInput);
  };

  const handleAutoFillServer = async () => {
    const suggested = getSuggestedPublicBackendUrl();
    if (suggested && !isAiStudioPreviewUrl(suggested)) {
      setServerUrlInput(suggested);
      await testAndSaveServerUrl(suggested);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip && /(?:https?:\/\/|\.run\.app|:\d{2,5})/i.test(clip)) {
          setServerUrlInput(clip);
          await testAndSaveServerUrl(clip);
          return;
        }
      } catch {
        // ignore clipboard permission denial
      }
    }

    const fallbackOrigin =
      !isNativeApk() && typeof window !== 'undefined'
        ? window.location.origin
        : getApiBaseUrl();
    if (fallbackOrigin) {
      setServerUrlInput(fallbackOrigin);
      await testAndSaveServerUrl(fallbackOrigin);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Setting"
    >
      <div
        className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-surface shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-accent" />
            <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">Setting</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9AA0AD] transition-colors hover:bg-white/8 hover:text-white"
            aria-label="Tutup setting"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="studio-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {/* 1. Tema UI Aplikasi */}
          <div className="rounded-xl border border-white/8 bg-surface-card">
            <button
              type="button"
              onClick={() => setShowThemeConfig((v) => !v)}
              className="flex min-h-[22px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
            >
              <span className="flex items-center gap-2">
                <Palette className="h-3.5 w-3.5 text-accent" />
                <span>Tema UI Aplikasi</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[9.5px] font-medium text-[#9AA0AD]">
                  {UI_THEMES.find((t) => t.id === uiTheme)?.name || 'Sakura Neon'}
                </span>
                {showThemeConfig ? (
                  <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
                )}
              </span>
            </button>
            {showThemeConfig && (
              <div className="border-t border-white/8 px-3.5 py-3">
                <div className="grid grid-cols-2 gap-2">
                  {UI_THEMES.map((theme) => {
                    const active = uiTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onChangeUiTheme(theme.id)}
                        aria-pressed={active}
                        className={`group flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
                          active
                            ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
                            : 'border-white/10 bg-canvas/60 hover:border-white/25'
                        }`}
                      >
                        {/* Mini live studio palette swatch */}
                        <div
                          className="relative flex h-11 w-full items-center justify-between overflow-hidden rounded-lg border border-white/10 px-2"
                          style={{ backgroundColor: theme.canvas }}
                        >
                          <div
                            className="flex h-6 w-[62%] items-center gap-1.5 rounded-md border border-white/10 px-1.5"
                            style={{ backgroundColor: theme.surfaceCard }}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: theme.accent }}
                            />
                            <span
                              className="h-1.5 flex-1 rounded-full opacity-75"
                              style={{ backgroundColor: theme.accentSoft }}
                            />
                          </div>
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[9.5px]"
                            style={{
                              backgroundColor: theme.accent,
                              color: theme.accentInk,
                            }}
                          >
                            {active ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#F4F5F7]">
                            {theme.name}
                          </p>
                          <p className="truncate text-[9.5px] text-[#9AA0AD]">{theme.tagline}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2. Privasi Deteksi Wajah */}
          <div className="rounded-xl border border-white/8 bg-surface-card">
            <button
              type="button"
              onClick={() => setShowPrivacyConfig((v) => !v)}
              className="flex min-h-[22px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
            >
              <span className="flex items-center gap-2">
                <EyeOff className="h-3.5 w-3.5 text-accent" />
                <span>Privasi Deteksi Wajah</span>
              </span>
              <span className="flex items-center gap-2">
                <span
                  className={`text-[9.5px] font-medium ${
                    !trackingSettings.showCameraPreview || trackingSettings.facePrivacyShield !== false
                      ? 'text-emerald-300'
                      : 'text-[#9AA0AD]'
                  }`}
                >
                  {!trackingSettings.showCameraPreview ? 'Siluman' : 'Otomatis'}
                </span>
                {showPrivacyConfig ? (
                  <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
                )}
              </span>
            </button>
            {showPrivacyConfig && (
              <div className="space-y-2.5 border-t border-white/8 px-3.5 py-3 text-xs">
                <p className="leading-relaxed text-[#9AA0AD]">
                  Sembunyikan pratinjau kamera, titik wajah, dan status deteksi agar tidak ikut
                  tertangkap perekaman layar maupun tangkapan layar. Pelacakan tetap berjalan aktif
                  di latar belakang.
                </p>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateTracking({ showCameraPreview: !trackingSettings.showCameraPreview })
                  }
                  className="flex min-h-[22px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-canvas/70 px-3 py-2 text-left text-xs text-[#E2E5EC] hover:border-white/20"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#F4F5F7]">Mode Siluman Wajah</p>
                    <p className="text-[9.5px] text-[#9AA0AD]">
                      Sembunyikan visual deteksi wajah setiap saat
                    </p>
                  </div>
                  <span
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      !trackingSettings.showCameraPreview ? 'bg-accent' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${
                        !trackingSettings.showCameraPreview ? 'left-6' : 'left-1'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateTracking({
                      facePrivacyShield: !(trackingSettings.facePrivacyShield !== false),
                    })
                  }
                  className="flex min-h-[22px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-canvas/70 px-3 py-2 text-left text-xs text-[#E2E5EC] hover:border-white/20"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#F4F5F7]">Auto Sembunyi saat Rekam</p>
                    <p className="text-[9.5px] text-[#9AA0AD]">
                      Otomatis sembunyikan saat rekam, stream &amp; screenshot
                    </p>
                  </div>
                  <span
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      trackingSettings.facePrivacyShield !== false ? 'bg-accent' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${
                        trackingSettings.facePrivacyShield !== false ? 'left-6' : 'left-1'
                      }`}
                    />
                  </span>
                </button>

                {isNativeApk() && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTracking({
                        androidSecureScreen: !trackingSettings.androidSecureScreen,
                      })
                    }
                    className="flex min-h-[22px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-canvas/70 px-3 py-2 text-left text-xs text-[#E2E5EC] hover:border-white/20"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                        <Shield className="h-3.5 w-3.5 text-accent-soft" />
                        <span>Blokir Screenshot Sistem (Android)</span>
                      </p>
                      <p className="text-[9.5px] text-[#9AA0AD]">
                        Layar jadi hitam di rekaman layar OS. Matikan saat live screen share.
                      </p>
                    </div>
                    <span
                      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                        trackingSettings.androidSecureScreen ? 'bg-accent' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${
                          trackingSettings.androidSecureScreen ? 'left-6' : 'left-1'
                        }`}
                      />
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3. PiP Atas Aplikasi Lain */}
          <div className="space-y-2.5 rounded-xl border border-white/8 bg-surface-card p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold text-[#E2E5EC]">
                <PictureInPicture2 className="h-3.5 w-3.5 text-accent" />
                <span>PiP Atas Aplikasi Lain</span>
              </span>
              <span
                className={`text-[9.5px] font-medium ${
                  isSystemPipActive
                    ? 'text-emerald-300'
                    : trackingSettings.autoPip
                      ? 'text-accent-soft'
                      : 'text-[#9AA0AD]'
                }`}
              >
                {isSystemPipActive ? 'Aktif' : trackingSettings.autoPip ? 'Auto' : 'Manual'}
              </span>
            </div>
            <p className="leading-relaxed text-[#9AA0AD]">
              Tampilkan avatar melayang di atas aplikasi lain yang bisa diseret dan ditempatkan
              di mana saja (otomatis di APK Android 8+, atau lewat tombol di bawah pada browser).
            </p>
            {isFloatingOverlaySupported && (
              <div className="rounded-xl border border-white/8 bg-canvas/70 p-2.5">
                {hasOverlayPermission ? (
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-emerald-300">
                      Seret Bebas di Atas Aplikasi Lain Aktif
                    </span>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-200">
                      Diizinkan
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[9.5px] leading-snug text-amber-200/90">
                      Aktifkan izin overlay mengambang agar PiP bisa diseret bebas ke posisi mana
                      saja (tidak terkunci di sudut layar).
                    </p>
                    <button
                      type="button"
                      onClick={() => onRequestOverlayPermission?.()}
                      className="flex min-h-[28px] w-full items-center justify-center rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/25 active:scale-[0.98]"
                    >
                      Izinkan Tampil di Atas Aplikasi Lain
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => onUpdateTracking({ autoPip: !trackingSettings.autoPip })}
              className="flex min-h-[22px] w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-canvas/70 px-3 py-2 text-left text-xs text-[#E2E5EC] hover:border-white/20"
            >
              <span className="font-semibold text-[#F4F5F7]">
                Auto PiP saat Pindah Aplikasi (Android)
              </span>
              <span
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  trackingSettings.autoPip ? 'bg-accent' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${
                    trackingSettings.autoPip ? 'left-6' : 'left-1'
                  }`}
                />
              </span>
            </button>

            {/* Preview khusus menu PiP Atas Aplikasi Lain */}
            <PipPreviewBox
              stageCanvasRef={stageCanvasRef}
              pipShape={trackingSettings.pipShape || 'normal'}
              pipSize={trackingSettings.pipSize || 120}
            />

            {/* Bentuk Tampilan PiP */}
            <div className="space-y-1.5 rounded-xl border border-white/8 bg-canvas/70 p-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold text-[#F4F5F7]">Bentuk Tampilan PiP</span>
                <span className="font-medium text-accent-soft">
                  {trackingSettings.pipShape === 'circle'
                    ? 'Lingkaran'
                    : trackingSettings.pipShape === 'square'
                      ? 'Kotak'
                      : 'Normal'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'normal', label: 'Normal', icon: RectangleVertical },
                    { id: 'square', label: 'Kotak', icon: Square },
                    { id: 'circle', label: 'Lingkaran', icon: Circle },
                  ] as { id: PipShape; label: string; icon: React.ComponentType<{ className?: string }> }[]
                ).map((opt) => {
                  const active = (trackingSettings.pipShape || 'normal') === opt.id;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateTracking({ pipShape: opt.id })}
                      className={`flex min-h-[28px] items-center justify-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition-colors active:scale-[0.98] ${
                        active
                          ? 'border-accent bg-accent text-accent-ink'
                          : 'border-white/10 bg-surface-deep text-[#C8CDD8] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3 w-3 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ukuran PiP (bisa diperkecil hingga 56px) */}
            <div className="space-y-1.5 rounded-xl border border-white/8 bg-canvas/70 p-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold text-[#F4F5F7]">Ukuran PiP</span>
                <span className="font-mono-num font-semibold text-accent-soft">
                  {Math.max(56, Math.min(240, Math.round(trackingSettings.pipSize || 120)))}px
                </span>
              </div>
              <input
                type="range"
                min={56}
                max={240}
                step={4}
                value={Math.max(56, Math.min(240, Math.round(trackingSettings.pipSize || 120)))}
                onChange={(e) => onUpdateTracking({ pipSize: Number(e.target.value) })}
                aria-label="Ukuran PiP"
                className="studio-slider w-full"
              />
              <div className="grid grid-cols-4 gap-1">
                {[56, 80, 120, 180].map((presetPx) => {
                  const currentPx = Math.max(
                    56,
                    Math.min(240, Math.round(trackingSettings.pipSize || 120))
                  );
                  const active = currentPx === presetPx;
                  return (
                    <button
                      key={presetPx}
                      type="button"
                      onClick={() => onUpdateTracking({ pipSize: presetPx })}
                      className={`font-mono-num min-h-[22px] rounded-md border text-[9.5px] font-medium transition-colors active:scale-[0.98] ${
                        active
                          ? 'border-accent/60 bg-accent/15 text-accent-soft'
                          : 'border-white/10 bg-surface-deep text-[#9AA0AD] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {presetPx}px
                    </button>
                  );
                })}
              </div>
              <p className="text-[9px] leading-snug text-[#8E96A4]">
                Berlaku untuk jendela PiP di atas aplikasi lain — dapat diseret dan ditempatkan di
                mana saja (bisa diperkecil hingga 56px). Preview saat kustomisasi avatar tetap tampil
                penuh.
              </p>
            </div>

            {canUseSystemPip && onEnterSystemPip && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEnterSystemPip();
                }}
                className="flex min-h-[24px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-hover active:scale-[0.98]"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                <span>{isSystemPipActive ? 'Keluar Mode PiP' : 'Aktifkan PiP Sekarang'}</span>
              </button>
            )}
          </div>

          {/* 4. Koneksi Bridge TikTok Live */}
          <div className="rounded-xl border border-white/8 bg-surface-card">
            <button
              type="button"
              onClick={() => setShowWebhookConfig((v) => !v)}
              className="flex min-h-[22px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
            >
              <span className="flex items-center gap-2">
                <Link2 className="h-3.5 w-3.5 text-accent" />
                <span>Koneksi Bridge TikTok Live</span>
              </span>
              {showWebhookConfig ? (
                <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
              )}
            </button>
            {showWebhookConfig && (
              <div className="space-y-3 border-t border-white/8 px-3.5 py-3 text-xs">
                <p className="leading-relaxed text-[#9AA0AD]">
                  Teruskan event asli dari TikFinity, EulerStream, atau skrip connector TikTok
                  Live ke endpoint webhook berikut agar dibaca real-time oleh Taktikin.
                </p>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9.5px] text-[#9AA0AD]">
                    <span>Kode Ruang (roomKey)</span>
                    <button
                      type="button"
                      onClick={onRegenerateRoomKey}
                      className="inline-flex items-center gap-1 text-accent-soft hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Buat baru
                    </button>
                  </div>
                  <div className="font-mono-num rounded-lg border border-white/10 bg-canvas px-3 py-2 text-xs text-white">
                    {roomKey}
                  </div>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-white/10 bg-canvas p-2.5 font-mono text-[9.5px] leading-relaxed text-[#C8CDD8]">
                  {`POST ${webhookUrl}\n${samplePayload}`}
                </pre>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="flex min-h-[24px] w-full items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/5 text-xs font-medium text-white hover:bg-white/10"
                >
                  {copiedKey ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey ? 'Disalin' : 'Salin Contoh Webhook'}
                </button>
              </div>
            )}
          </div>

          {/* 2. Server & Update Otomatis */}
          <div className="rounded-xl border border-white/8 bg-surface-card">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="flex min-h-[22px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
            >
              <span className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-accent" />
                <span>Server &amp; Update Otomatis</span>
              </span>
              <span className="flex items-center gap-2">
                {updateState.isApkLiveOta && (
                  <span className="text-[9.5px] font-medium text-emerald-300">Live OTA</span>
                )}
                {showServerConfig ? (
                  <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
                )}
              </span>
            </button>
            {showServerConfig && (
              <div className="space-y-3 border-t border-white/8 px-3.5 py-3 text-xs">
                <form onSubmit={handleSaveAndTestServer} className="space-y-3">
                  <p className="leading-relaxed text-[#9AA0AD]">
                    Untuk koneksi TikTok Live, AI, dan pembaruan otomatis tanpa install ulang di
                    APK, gunakan URL publik hasil <strong>Publish</strong> aplikasi atau server
                    Taktikin Anda.
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      inputMode="url"
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="https://taktikin.ai.studio"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="min-h-[22px] min-w-0 flex-1 rounded-xl border border-white/10 bg-canvas px-3 text-xs text-white placeholder:text-[#6C7280] focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = serverUrlInput.trim();
                        if (!val) return;
                        navigator.clipboard
                          ?.writeText(val)
                          .then(() => {
                            setCopiedServerUrl(true);
                            window.setTimeout(() => setCopiedServerUrl(false), 1800);
                          })
                          .catch(() => {});
                      }}
                      title="Salin URL server"
                      aria-label="Salin URL server"
                      className="flex min-h-[22px] w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-canvas text-[#C8CDD8] hover:border-white/25 hover:text-white"
                    >
                      {copiedServerUrl ? (
                        <Check className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {serverCheckStatus.kind !== 'idle' && (
                    <p
                      className={`rounded-lg border px-2.5 py-2 text-[9.5px] leading-relaxed ${
                        serverCheckStatus.kind === 'ok'
                          ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                          : serverCheckStatus.kind === 'checking'
                            ? 'border-white/10 bg-canvas text-[#C8CDD8]'
                            : 'border-amber-400/25 bg-amber-500/10 text-amber-100'
                      }`}
                    >
                      {serverCheckStatus.message}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={serverCheckStatus.kind === 'checking'}
                      className="flex min-h-[24px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
                    >
                      {serverCheckStatus.kind === 'checking' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      <span>Simpan &amp; Tes</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAutoFillServer}
                      disabled={serverCheckStatus.kind === 'checking'}
                      className="min-h-[24px] rounded-xl border border-white/12 bg-surface-deep px-3 text-xs font-medium text-[#E2E5EC] hover:border-white/25 hover:text-white disabled:opacity-60"
                    >
                      Isi Otomatis
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomApiBaseUrl('');
                        const fallback =
                          getSuggestedPublicBackendUrl() ||
                          (!isNativeApk() && typeof window !== 'undefined'
                            ? window.location.origin
                            : getApiBaseUrl());
                        setServerUrlInput(fallback);
                        setServerCheckStatus({ kind: 'idle', message: '' });
                        onReconnectServer?.();
                      }}
                      className="min-h-[24px] rounded-xl border border-white/12 bg-surface-deep px-3 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
                    >
                      Reset
                    </button>
                  </div>
                </form>

                {/* Automatic Updates without Reinstall */}
                <div className="space-y-2.5 border-t border-white/8 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#F4F5F7]">
                        Update Otomatis Tanpa Install Ulang
                      </p>
                      <p className="text-[9.5px] leading-snug text-[#9AA0AD]">
                        {updateState.isApkLiveOta
                          ? 'Aktif · APK memuat versi terbaru langsung dari server.'
                          : updateState.isBundledApk
                            ? 'Otomatis sinkron ke versi terbaru saat ada internet.'
                            : 'Otomatis memperbarui aplikasi PWA di latar belakang.'}
                      </p>
                    </div>
                    {(updateState.isBundledApk || updateState.isApkLiveOta) && (
                      <button
                        type="button"
                        onClick={() => void toggleLiveOtaMode(!updateState.otaEnabled)}
                        className={`min-h-[24px] shrink-0 rounded-lg border px-3 text-[9.5px] font-semibold transition-colors ${
                          updateState.otaEnabled
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/12 bg-canvas text-[#9AA0AD]'
                        }`}
                      >
                        {updateState.otaEnabled ? 'Aktif' : 'Mati'}
                      </button>
                    )}
                  </div>

                  {updateState.message && (
                    <p
                      className={`rounded-lg border px-2.5 py-2 text-[9.5px] leading-relaxed ${
                        updateState.phase === 'up_to_date' || updateState.phase === 'updating'
                          ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                          : updateState.phase === 'error'
                            ? 'border-amber-400/25 bg-amber-500/10 text-amber-100'
                            : 'border-white/10 bg-canvas text-[#C8CDD8]'
                      }`}
                    >
                      {updateState.message}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {updateState.phase === 'update_ready' ? (
                      <button
                        type="button"
                        onClick={() => void applyPendingUpdateNow()}
                        className="flex min-h-[24px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-white hover:bg-emerald-400"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Terapkan Update Sekarang</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          updateState.phase === 'checking' || updateState.phase === 'updating'
                        }
                        onClick={() => void checkForUpdatesNow({ manual: true })}
                        className="flex min-h-[24px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-surface-deep px-3 text-xs font-medium text-[#E2E5EC] hover:border-white/25 hover:text-white disabled:opacity-60"
                      >
                        {updateState.phase === 'checking' || updateState.phase === 'updating' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>Cek Update Sekarang</span>
                      </button>
                    )}

                    {updateState.isApkLiveOta && (
                      <button
                        type="button"
                        onClick={switchToOfflineApkBundle}
                        className="min-h-[24px] rounded-xl border border-white/12 bg-canvas px-3 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
                      >
                        Versi Offline
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Download APK Android (khusus pengunjung browser) */}
          {onOpenDownloadApk && (
            <button
              type="button"
              onClick={onOpenDownloadApk}
              className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-accent/40 bg-accent/12 px-3.5 text-left text-xs font-semibold text-white transition-colors hover:bg-accent/20"
            >
              <span className="flex items-center gap-2">
                <Smartphone className="h-3.5 w-3.5 text-accent" />
                <span>Download APK Android</span>
              </span>
              <Download className="h-3.5 w-3.5 text-accent-soft" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
