import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export async function clearKiroVTCacheAndReload(resetSettings = false) {
  try {
    if (resetSettings && typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('kirovt_')) keysToRemove.push(k);
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignore storage access errors
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // ignore SW unregister errors
  }

  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
  } catch {
    // ignore CacheStorage errors
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : 'Terjadi kesalahan pada tampilan.';
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown) {
    console.error('Taktikin render error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-canvas p-5 text-[#F4F5F7]">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface p-6 shadow-2xl">
          <h1 className="font-display text-lg font-bold text-white">
            Tampilan Gagal Dimuat
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#9AA0AD]">
            Terjadi gangguan sementara atau data pengaturan lama tidak cocok dengan versi terbaru.
            Silakan muat ulang atau reset pengaturan lokal.
          </p>
          {this.state.errorMessage && (
            <p className="mt-3 rounded-lg border border-white/8 bg-canvas px-3 py-2 font-mono text-[11px] text-amber-200 break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => clearKiroVTCacheAndReload(false)}
              className="min-h-[44px] flex-1 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink hover:bg-accent-hover"
            >
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={() => clearKiroVTCacheAndReload(true)}
              className="min-h-[44px] flex-1 rounded-xl border border-white/12 bg-surface-elevated px-4 text-xs font-medium text-[#E2E5EC] hover:border-white/25"
            >
              Reset Pengaturan &amp; Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
