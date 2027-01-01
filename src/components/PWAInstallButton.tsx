import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'panel' }> = ({
  variant = 'panel',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    if (variant === 'compact') {
      return (
        <button
          onClick={install}
          className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/12 bg-white/5 px-2 py-1 text-[10px] font-medium text-[#F4F5F7] transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          title="Pasang Taktikin di Layar Utama"
        >
          <Download className="h-3 w-3" />
          <span className="hidden sm:inline">Pasang</span>
        </button>
      );
    }

    return (
      <button
        onClick={install}
        className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-[#F4F5F7] transition-colors hover:bg-white/10 active:scale-[0.99]"
      >
        <Download className="h-3.5 w-3.5 text-accent" />
        Pasang di Layar Utama (PWA)
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-[#F4F5F7] transition-colors hover:bg-white/10"
        >
          <Download className="h-3.5 w-3.5 text-accent" />
          Cara Pasang di iPhone / iPad
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-surface p-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#F4F5F7]">
                  Pasang Taktikin di iOS
                </h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#9AA0AD] hover:bg-white/5 hover:text-white"
                  aria-label="Tutup"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs text-[#9AA0AD]">
                <li>1. Ketuk tombol Bagikan (Share) di bilah Safari.</li>
                <li>2. Gulir ke bawah lalu pilih Tambahkan ke Layar Utama.</li>
                <li>3. Ketuk Tambah untuk membuka Taktikin dalam mode layar penuh.</li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 min-h-[34px] w-full rounded-lg bg-accent text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed left-1/2 top-11 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-md border border-amber-400/30 bg-[#1E1A12]/95 px-2.5 py-1 text-[10px] font-medium text-amber-200 shadow-lg backdrop-blur-md">
      <WifiOff className="h-3 w-3" />
      <span>Mode Offline · Avatar dan audio lip-sync tetap aktif</span>
    </div>
  );
};
