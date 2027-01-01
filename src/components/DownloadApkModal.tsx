import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  ApkDownloadInfo,
  fetchApkDownloadInfo,
  formatBytes,
  getCustomApkUrl,
  setCustomApkUrl,
} from '../utils/apkDownload';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DownloadApkModalProps {
  onClose: () => void;
}

export const DownloadApkModal: React.FC<DownloadApkModalProps> = ({ onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [info, setInfo] = useState<ApkDownloadInfo>({
    available: false,
    downloadUrl: null,
    fileName: 'Taktikin-Android.apk',
    source: 'none',
  });
  const [loading, setLoading] = useState(true);
  const [showLinkConfig, setShowLinkConfig] = useState(false);
  const [linkInput, setLinkInput] = useState(() => getCustomApkUrl());
  const [linkStatus, setLinkStatus] = useState<{
    kind: 'idle' | 'ok' | 'error';
    message: string;
  }>({ kind: 'idle', message: '' });

  const refreshInfo = async () => {
    setLoading(true);
    const result = await fetchApkDownloadInfo();
    setInfo(result);
    setLoading(false);
  };

  useEffect(() => {
    void refreshInfo();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = setCustomApkUrl(linkInput);
      setLinkInput(saved);
      setLinkStatus({
        kind: 'ok',
        message: saved
          ? 'Link download APK disimpan.'
          : 'Link kustom dihapus. Kembali ke sumber server.',
      });
      await refreshInfo();
    } catch (err) {
      setLinkStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Format link tidak valid.',
      });
    }
  };

  const sizeLabel = formatBytes(info.sizeBytes);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Download APK Android"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-surface shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-accent" />
            <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
              Download Taktikin APK
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9AA0AD] transition-colors hover:bg-white/8 hover:text-white"
            aria-label="Tutup dialog download APK"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="studio-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-surface-card p-3.5">
            <img
              src="/pwa-192x192.png"
              alt="Ikon Taktikin"
              className="h-12 w-12 shrink-0 rounded-xl border border-white/10 object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">Taktikin untuk Android</div>
              <div className="mt-0.5 text-[11px] text-[#9AA0AD]">
                Android 8+ · Update OTA otomatis{sizeLabel ? ` · ${sizeLabel}` : ''}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[84px] items-center justify-center gap-2 rounded-xl border border-white/8 bg-surface-card text-xs text-[#C8CDD8]">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <span>Memeriksa ketersediaan file APK...</span>
            </div>
          ) : info.available && info.downloadUrl ? (
            <div className="space-y-3">
              <a
                href={info.downloadUrl}
                download={info.fileName}
                rel="noopener noreferrer"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-hover active:scale-[0.99]"
              >
                <Download className="h-4 w-4" />
                <span>Download APK Sekarang</span>
              </a>
              <div className="rounded-xl border border-white/8 bg-surface-card p-3 text-[11px] leading-relaxed text-[#9AA0AD]">
                <p className="font-semibold text-[#E4E7EC]">Cara pasang di HP Android:</p>
                <ol className="mt-1.5 space-y-1">
                  <li>1. Ketuk file <strong>{info.fileName}</strong> setelah selesai diunduh.</li>
                  <li>2. Jika diminta, izinkan <em>Instal aplikasi tidak dikenal</em>.</li>
                  <li>3. Buka Taktikin — pembaruan berikutnya berjalan otomatis (OTA).</li>
                </ol>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100">
                <p className="font-semibold">File APK belum ditautkan ke server.</p>
                <p className="mt-1 text-[11px] text-amber-100/85">
                  Pemilik aplikasi dapat menambahkan file <strong>public/taktikin.apk</strong>,
                  mengisi variabel <strong>APK_DOWNLOAD_URL</strong>, atau memasukkan link download
                  langsung (misalnya dari GitHub Releases) pada menu di bawah.
                </p>
              </div>

              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  <Download className="h-4 w-4" />
                  <span>Pasang Cepat dari Browser (PWA)</span>
                </button>
              )}

              {isIOS && !isInstalled && (
                <p className="rounded-xl border border-white/10 bg-surface-card p-3 text-[11px] leading-relaxed text-[#C8CDD8]">
                  Untuk pengguna iPhone / iPad, file APK tidak didukung. Ketuk tombol{' '}
                  <strong className="text-white">Bagikan</strong> di Safari lalu pilih{' '}
                  <strong className="text-white">Tambahkan ke Layar Utama</strong>.
                </p>
              )}
            </div>
          )}

          {/* Optional direct APK link config */}
          <div className="rounded-xl border border-white/8 bg-surface-card">
            <button
              type="button"
              onClick={() => setShowLinkConfig((v) => !v)}
              className="flex min-h-[40px] w-full items-center justify-between px-3.5 text-[11px] font-semibold text-[#C8CDD8] hover:text-white"
            >
              <span>Atur Link APK</span>
              {showLinkConfig ? (
                <ChevronUp className="h-3.5 w-3.5 text-[#9AA0AD]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[#9AA0AD]" />
              )}
            </button>

            {showLinkConfig && (
              <form
                onSubmit={handleSaveLink}
                className="space-y-2.5 border-t border-white/8 px-3.5 py-3"
              >
                <p className="text-[11px] leading-snug text-[#9AA0AD]">
                  Tempel link langsung file <strong>.apk</strong> (disimpan di browser ini).
                </p>
                <input
                  type="text"
                  inputMode="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://github.com/.../Taktikin-Android.apk"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-h-[40px] w-full rounded-lg border border-white/10 bg-canvas px-3 text-xs text-white placeholder:text-[#6C7280] focus:border-accent focus:outline-none"
                />
                {linkStatus.kind !== 'idle' && (
                  <p
                    className={`flex items-center gap-1.5 text-[11px] ${
                      linkStatus.kind === 'ok' ? 'text-emerald-300' : 'text-amber-200'
                    }`}
                  >
                    {linkStatus.kind === 'ok' && <Check className="h-3.5 w-3.5 shrink-0" />}
                    <span>{linkStatus.message}</span>
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="min-h-[36px] flex-1 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink hover:bg-accent-hover"
                  >
                    Simpan Link
                  </button>
                  {linkInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomApkUrl('');
                        setLinkInput('');
                        setLinkStatus({ kind: 'ok', message: 'Link kustom dihapus.' });
                        void refreshInfo();
                      }}
                      className="min-h-[36px] rounded-lg border border-white/12 bg-surface-deep px-3 text-xs font-medium text-[#C8CDD8] hover:text-white"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
