import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Gift, LogOut, QrCode } from 'lucide-react';
import {
  createPhysicsState,
  renderAvatarFrame,
  stepPhysics,
} from '../engine/avatarRenderer';
import {
  AVATAR_PRESETS,
  BACKGROUND_PRESETS,
  DEFAULT_BACKGROUND_CONFIG,
  NEUTRAL_TRACKING_STATE,
} from '../data/presets';
import {
  AvatarConfig,
  BackgroundConfig,
  ExpressionId,
  GiftAlertBanner,
  StageCaption,
  TrackingState,
} from '../types/vtuber';
import { apiUrl } from '../utils/api';
import { useWakeLock } from '../hooks/useWakeLock';

interface ExternalCameraReceiverProps {
  roomKey: string;
  cleanMode: boolean;
  onExit: () => void;
}

export const ExternalCameraReceiver: React.FC<ExternalCameraReceiverProps> = ({
  roomKey,
  cleanMode,
  onExit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const physicsRef = useRef(createPhysicsState());

  const targetTrackingRef = useRef<TrackingState>({ ...NEUTRAL_TRACKING_STATE });
  const renderTrackingRef = useRef<TrackingState>({ ...NEUTRAL_TRACKING_STATE });
  const avatarRef = useRef<AvatarConfig>(AVATAR_PRESETS[0]);
  const expressionRef = useRef<ExpressionId>('neutral');
  const bgRef = useRef<BackgroundConfig>({
    ...DEFAULT_BACKGROUND_CONFIG,
    preset: 'transparent',
    customColor: '#14171F',
  });
  const autoBlinkRef = useRef<boolean>(true);
  const antiStaticRef = useRef<boolean>(true);
  const overrideBgRef = useRef<'follow' | 'transparent' | 'chroma_green' | 'studio_dark'>('follow');

  const [connected, setConnected] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [overrideBg, setOverrideBg] = useState<'follow' | 'transparent' | 'chroma_green' | 'studio_dark'>('follow');
  const [avatarOnly, setAvatarOnly] = useState(cleanMode);
  const [qrUrl, setQrUrl] = useState('');
  const [copiedObs, setCopiedObs] = useState(false);
  const [giftAlert, setGiftAlert] = useState<GiftAlertBanner | null>(null);
  const [caption, setCaption] = useState<StageCaption | null>(null);

  useWakeLock(connected);

  useEffect(() => {
    overrideBgRef.current = overrideBg;
  }, [overrideBg]);

  // Generate pairing QR so user can scan this receiver screen directly from their Android phone
  useEffect(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pairUrl = `${origin}/?extcam=${encodeURIComponent(roomKey)}&role=sender`;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0F1115', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [roomKey]);

  // Subscribe to BOTH BroadcastChannel (<1ms same-device) and SSE (remote phone -> PC)
  useEffect(() => {
    let lastTs = 0;

    const applyPacket = (data: Record<string, any>) => {
      if (!data || typeof data !== 'object') return;
      if (typeof data.ts === 'number') {
        if (data.ts < lastTs) return;
        lastTs = data.ts;
      }
      if (data.tracking) targetTrackingRef.current = { ...NEUTRAL_TRACKING_STATE, ...data.tracking };
      if (data.avatar) avatarRef.current = data.avatar;
      if (data.expression) expressionRef.current = data.expression;
      if (data.background) {
        bgRef.current = {
          ...DEFAULT_BACKGROUND_CONFIG,
          ...data.background,
        };
      }
      if (typeof data.autoBlink === 'boolean') autoBlinkRef.current = data.autoBlink;
      if (typeof data.antiStaticMotion === 'boolean') antiStaticRef.current = data.antiStaticMotion;
      setGiftAlert(data.giftAlert || null);
      setCaption(data.caption || null);
      setHasFrame(true);
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(`kirovt_extcam_${roomKey}`);
        channel.onmessage = (evt) => {
          applyPacket(evt.data);
          setConnected(true);
        };
      } catch {
        channel = null;
      }
    }

    const es = new EventSource(apiUrl(`/api/extcam/stream?roomKey=${encodeURIComponent(roomKey)}`));
    es.addEventListener('connected', () => setConnected(true));
    es.addEventListener('frame', (evt) => {
      try {
        applyPacket(JSON.parse((evt as MessageEvent).data));
      } catch {
        // ignore malformed packet
      }
    });
    es.onerror = () => setConnected(false);

    return () => {
      es.close();
      try {
        channel?.close();
      } catch {
        // ignore
      }
    };
  }, [roomKey]);

  // Full native 60fps smooth vector render loop with interpolation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const cur = renderTrackingRef.current;
      const tgt = targetTrackingRef.current;
      const lerp = 0.42;

      cur.headYaw += (tgt.headYaw - cur.headYaw) * lerp;
      cur.headPitch += (tgt.headPitch - cur.headPitch) * lerp;
      cur.headRoll += (tgt.headRoll - cur.headRoll) * lerp;
      cur.gazeX += (tgt.gazeX - cur.gazeX) * lerp;
      cur.gazeY += (tgt.gazeY - cur.gazeY) * lerp;
      cur.blinkLeft += (tgt.blinkLeft - cur.blinkLeft) * 0.62;
      cur.blinkRight += (tgt.blinkRight - cur.blinkRight) * 0.62;
      cur.mouthOpen += (tgt.mouthOpen - cur.mouthOpen) * 0.62;
      cur.mouthSmile += (tgt.mouthSmile - cur.mouthSmile) * lerp;
      cur.mouthPucker += (tgt.mouthPucker - cur.mouthPucker) * lerp;
      cur.browLeft += (tgt.browLeft - cur.browLeft) * lerp;
      cur.browRight += (tgt.browRight - cur.browRight) * lerp;
      cur.posX += (tgt.posX - cur.posX) * lerp;
      cur.posY += (tgt.posY - cur.posY) * lerp;

      stepPhysics(physicsRef.current, cur, dt, autoBlinkRef.current, antiStaticRef.current);

      const ov = overrideBgRef.current;
      const bgCfg = bgRef.current;
      let bgColor: string | null = null;
      let bgImageUrl: string | null = null;
      if (ov === 'transparent') {
        bgColor = null;
      } else if (ov === 'chroma_green') {
        bgColor = '#00B140';
      } else if (ov === 'studio_dark') {
        bgColor = '#14171F';
      } else {
        const matchedPreset = BACKGROUND_PRESETS.find((b) => b.id === bgCfg.preset);
        bgColor =
          bgCfg.preset === 'transparent'
            ? null
            : bgCfg.preset === 'custom'
              ? bgCfg.customColor
              : matchedPreset?.color || null;
        bgImageUrl =
          bgCfg.preset === 'transparent' || bgCfg.preset === 'custom'
            ? null
            : matchedPreset?.imageUrl || null;
      }

      renderAvatarFrame(
        ctx,
        canvas.width,
        canvas.height,
        avatarRef.current,
        cur,
        physicsRef.current,
        expressionRef.current,
        bgColor,
        bgImageUrl,
        {
          scale: bgCfg.scale,
          offsetX: bgCfg.offsetX,
          offsetY: bgCfg.offsetY,
          rotation: bgCfg.rotation,
        },
        undefined,
        antiStaticRef.current
      );
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleCopyObs = () => {
    const url = `${window.location.origin}/?extcam=${encodeURIComponent(roomKey)}&role=receiver&clean=1`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopiedObs(true);
        window.setTimeout(() => setCopiedObs(false), 2000);
      })
      .catch(() => {});
  };

  const bgTransparent =
    overrideBg === 'transparent' || (overrideBg === 'follow' && bgRef.current.preset === 'transparent');

  return (
    <div
      className={`relative h-dvh w-screen overflow-hidden ${
        cleanMode ? 'bg-transparent' : bgTransparent ? 'bg-checkerboard' : 'bg-[#14171F]'
      }`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Gift Alert synced from phone (hidden in clean / pure avatar capture mode) */}
      {!cleanMode && !avatarOnly && giftAlert && (
        <div className="pointer-events-none fixed left-1/2 top-6 z-20 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#FF5C77]/50 bg-[#14171F]/92 px-4 py-2.5 shadow-2xl backdrop-blur-md">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF5C77] text-white">
            <Gift className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">
              {giftAlert.user} mengirim {giftAlert.giftName} x{giftAlert.repeatCount}
            </p>
            <p className="font-mono-num text-[11px] text-[#FFB0BF]">
              {giftAlert.totalCoins.toLocaleString('id-ID')} koin
            </p>
          </div>
        </div>
      )}

      {/* Subtitle synced from phone (hidden in clean / pure avatar capture mode) */}
      {!cleanMode && !avatarOnly && caption && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-20 w-[min(90vw,560px)] -translate-x-1/2 rounded-2xl border border-white/12 bg-[#0F1115]/88 px-5 py-3 shadow-2xl backdrop-blur-md">
          <p
            className={`text-[11px] font-semibold ${
              caption.kind === 'pinned' ? 'text-amber-300' : 'text-[#FF8FA3]'
            }`}
          >
            {caption.label}
          </p>
          <p className="mt-0.5 text-sm leading-snug text-[#F4F5F7]">{caption.text}</p>
        </div>
      )}

      {/* Waiting overlay with QR code so phone can scan this screen directly */}
      {!hasFrame && !cleanMode && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0F1115]/82 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#161920] p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5C77]/15 text-[#FF5C77]">
              <QrCode className="h-5 w-5" />
            </div>
            <h1 className="font-display text-lg font-semibold text-white">
              Menunggu Kamera Avatar
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#9AA0AD]">
              Buka Taktikin di HP Anda → ketuk ikon <strong className="text-white">QR</strong> →
              pilih <strong className="text-white">Scan QR</strong> lalu pindai kode ini.
            </p>
            {qrUrl && (
              <div className="mx-auto mt-4 inline-block overflow-hidden rounded-xl bg-white p-2 shadow-lg">
                <img src={qrUrl} alt="QR Pairing Kamera Eksternal" className="h-44 w-44" />
              </div>
            )}
            <p className="mt-3 font-mono-num text-xs text-[#C8CDD8]">
              Kode: {roomKey} · {connected ? 'Siap menerima' : 'Menghubungkan...'}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={handleCopyObs}
                className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF5C77] px-3 text-xs font-semibold text-white hover:bg-[#FF4262]"
              >
                {copiedObs ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedObs ? 'Disalin' : 'Link OBS'}
              </button>
              <button
                onClick={onExit}
                className="min-h-[42px] rounded-xl border border-white/12 px-4 text-xs font-medium text-[#C8CDD8] hover:text-white"
              >
                Kembali
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle corner controls (hidden when ?clean=1 for OBS Browser Source) */}
      {!cleanMode && (
        <div className="fixed bottom-3 right-3 z-40 flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0F1115]/80 p-1.5 opacity-80 backdrop-blur-md transition-opacity hover:opacity-100">
          {(
            [
              { id: 'follow', label: 'Ikuti HP' },
              { id: 'transparent', label: 'Transparan' },
              { id: 'chroma_green', label: 'Green' },
              { id: 'studio_dark', label: 'Gelap' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setOverrideBg(opt.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                overrideBg === opt.id
                  ? 'bg-[#FF5C77] text-white'
                  : 'text-[#9AA0AD] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            onClick={() => setAvatarOnly((v) => !v)}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              avatarOnly ? 'bg-emerald-500/90 text-white' : 'text-[#9AA0AD] hover:text-white'
            }`}
            title="Sembunyikan gift & subtitle"
          >
            Hanya Avatar
          </button>
          <button
            onClick={handleCopyObs}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#C8CDD8] hover:bg-white/10 hover:text-white"
            title="Salin Link OBS Bersih"
            aria-label="Salin Link OBS Bersih"
          >
            {copiedObs ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={onExit}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#C8CDD8] hover:bg-white/10 hover:text-white"
            title="Keluar Mode Penerima"
            aria-label="Keluar Mode Penerima"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
