import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  Copy,
  Link2,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  X,
} from 'lucide-react';

export function extractExtCamRoomKey(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Accept direct room key format
  if (/^[a-zA-Z0-9_-]{8,48}$/.test(trimmed)) {
    return trimmed;
  }

  // Safely parse URL and extract only extcam query param (no external redirect)
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get('extcam');
    if (param && /^[a-zA-Z0-9_-]{8,48}$/.test(param.trim())) {
      return param.trim();
    }
  } catch {
    // Fallback regex for partial query string
    const match = trimmed.match(/extcam=([a-zA-Z0-9_-]{8,48})/);
    if (match?.[1]) return match[1];
  }
  return null;
}

interface ExternalCameraModalProps {
  roomKey: string;
  isBroadcasting: boolean;
  receiverCount: number;
  onClose: () => void;
  onSetBroadcasting: (active: boolean) => void;
  onConnectRoomKey: (nextKey: string, startBroadcast: boolean) => void;
  onRegenerateKey: () => void;
  onOpenReceiverPreview: () => void;
}

export const ExternalCameraModal: React.FC<ExternalCameraModalProps> = ({
  roomKey,
  isBroadcasting,
  receiverCount,
  onClose,
  onSetBroadcasting,
  onConnectRoomKey,
  onRegenerateKey,
  onOpenReceiverPreview,
}) => {
  const [tab, setTab] = useState<'qr' | 'scan'>('qr');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedMode, setCopiedMode] = useState<'normal' | 'obs' | null>(null);

  // Scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [scanFacing, setScanFacing] = useState<'environment' | 'user'>('environment');
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSuccess, setScanSuccess] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const receiverUrl = `${origin}/?extcam=${encodeURIComponent(roomKey)}&role=receiver`;
  const obsCleanUrl = `${origin}/?extcam=${encodeURIComponent(roomKey)}&role=receiver&clean=1`;

  // Generate QR code encoding the receiver URL
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(receiverUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0F1115', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [receiverUrl]);

  const stopScanner = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Start real camera QR scanner using jsQR when tab === 'scan'
  useEffect(() => {
    if (tab !== 'scan') {
      stopScanner();
      return;
    }

    let cancelled = false;
    setScanError(null);
    setScanSuccess(null);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError(
          'Browser ini tidak mendukung akses kamera pemindai. Tempel kode ruang secara manual di bawah.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: scanFacing,
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const vid = videoRef.current;
        if (!vid) return;
        vid.srcObject = stream;
        await vid.play();

        const canvas = scanCanvasRef.current;
        const ctx = canvas?.getContext('2d', { willReadFrequently: true });
        let lastScan = 0;

        const tick = (now: number) => {
          if (cancelled) return;
          rafRef.current = requestAnimationFrame(tick);

          // Throttle decoding to ~8 Hz to stay super light on Android 8+
          if (now - lastScan < 120) return;
          lastScan = now;

          if (!vid || vid.readyState < 2 || !canvas || !ctx) return;
          const w = 360;
          const h = Math.max(180, Math.round((vid.videoHeight / (vid.videoWidth || 1)) * w));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx.drawImage(vid, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });

          if (code?.data) {
            const foundKey = extractExtCamRoomKey(code.data);
            if (foundKey) {
              stopScanner();
              setScanSuccess(foundKey);
              onConnectRoomKey(foundKey, true);
              window.setTimeout(() => {
                setTab('qr');
              }, 900);
            }
          }
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setScanError('Izin kamera ditolak. Aktifkan izin kamera untuk memindai QR code.');
        } else {
          setScanError('Tidak dapat membuka kamera. Anda dapat menempel kode ruang secara manual.');
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [tab, scanFacing, stopScanner, onConnectRoomKey]);

  const handleCopy = (url: string, mode: 'normal' | 'obs') => {
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopiedMode(mode);
        window.setTimeout(() => setCopiedMode(null), 2000);
      })
      .catch(() => {});
  };

  const handleManualConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const key = extractExtCamRoomKey(manualInput);
    if (!key) {
      setScanError('Kode ruang atau link QR tidak valid.');
      return;
    }
    setScanError(null);
    stopScanner();
    setScanSuccess(key);
    onConnectRoomKey(key, true);
    setManualInput('');
    window.setTimeout(() => setTab('qr'), 700);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-accent" />
            <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
              Kamera Eksternal (QR)
            </h2>
          </div>
          <button
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9AA0AD] hover:bg-white/8 hover:text-white"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-elevated p-1">
            <button
              onClick={() => setTab('qr')}
              className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'qr' ? 'bg-accent text-accent-ink' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              <QrCode className="h-4 w-4" />
              <span>Tampilkan QR</span>
            </button>
            <button
              onClick={() => setTab('scan')}
              className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'scan' ? 'bg-accent text-accent-ink' : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              <span>Scan QR</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === 'qr' ? (
            <div className="space-y-4">
              {/* Broadcast toggle & live status */}
              <div className="flex items-center justify-between rounded-xl border border-white/8 bg-surface-elevated px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F5F7]">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isBroadcasting ? 'bg-emerald-400' : 'bg-white/25'
                      }`}
                    />
                    <span>{isBroadcasting ? 'Siaran aktif' : 'Siaran berhenti'}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#9AA0AD]">
                    <span className="font-mono-num">{receiverCount}</span> perangkat penerima
                    terhubung
                  </p>
                </div>
                <button
                  onClick={() => onSetBroadcasting(!isBroadcasting)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    isBroadcasting
                      ? 'bg-surface-hover text-white hover:bg-[#353B48]'
                      : 'bg-accent text-accent-ink hover:bg-accent-hover'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  {isBroadcasting ? 'Hentikan' : 'Siarkan'}
                </button>
              </div>

              {/* QR Display */}
              <div className="flex flex-col items-center rounded-2xl border border-white/8 bg-canvas p-4">
                <div className="overflow-hidden rounded-xl bg-white p-2 shadow-lg">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="QR Code Kamera Eksternal Taktikin"
                      className="h-44 w-44"
                    />
                  ) : (
                    <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-500">
                      Membuat QR...
                    </div>
                  )}
                </div>
                <p className="mt-3 text-center text-xs leading-relaxed text-[#9AA0AD]">
                  Pindai QR ini dari PC/laptop atau tambahkan tautan di bawah sebagai{' '}
                  <strong className="text-[#F4F5F7]">Browser Source</strong> di OBS / PRISM Live
                  Studio.
                </p>
              </div>

              {/* Room Key */}
              <div className="flex items-center justify-between rounded-xl border border-white/8 bg-surface-elevated px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#9AA0AD]">Kode Ruang</span>
                  <span className="font-mono-num font-semibold text-white">{roomKey}</span>
                </div>
                <button
                  onClick={onRegenerateKey}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-accent-soft hover:bg-white/5 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Baru
                </button>
              </div>

              {/* Copy Links */}
              <div className="space-y-2">
                <button
                  onClick={() => handleCopy(obsCleanUrl, 'obs')}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  {copiedMode === 'obs' ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copiedMode === 'obs'
                    ? 'Link OBS Disalin'
                    : 'Salin Link Browser Source OBS (Bersih)'}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleCopy(receiverUrl, 'normal')}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-elevated px-3 text-xs font-medium text-[#F4F5F7] hover:border-white/25"
                  >
                    {copiedMode === 'normal' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedMode === 'normal' ? 'Disalin' : 'Salin Link'}
                  </button>
                  <button
                    onClick={onOpenReceiverPreview}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-elevated px-3 text-xs font-medium text-[#F4F5F7] hover:border-white/25"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Mode Penerima
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[#9AA0AD]">
                Arahkan kamera ke QR code pada layar penerima (PC / OBS) untuk otomatis
                menjadikan avatar di perangkat ini sebagai kamera eksternal.
              </p>

              {/* Camera Scanner Frame */}
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-white/10 bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />
                <canvas ref={scanCanvasRef} className="hidden" />

                {/* Corner reticle */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-44 w-44 rounded-2xl border-2 border-accent/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]" />
                </div>

                {/* Flip camera button */}
                <button
                  onClick={() =>
                    setScanFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-canvas/75 text-white backdrop-blur-sm hover:bg-canvas"
                  aria-label="Balik kamera pemindai"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              </div>

              {scanSuccess && (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-200">
                  Berhasil terhubung ke ruang <strong className="font-mono-num">{scanSuccess}</strong>. Siaran dimulai!
                </div>
              )}

              {scanError && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                  {scanError}
                </div>
              )}

              {/* Manual code fallback */}
              <form onSubmit={handleManualConnect} className="space-y-2">
                <label className="text-[11px] font-medium text-[#9AA0AD]">
                  Atau tempel kode ruang / link QR
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="Contoh: ext-a1b2c3d4"
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/10 bg-canvas px-3 text-sm text-white focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] shrink-0 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink hover:bg-accent-hover"
                  >
                    Hubungkan
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
