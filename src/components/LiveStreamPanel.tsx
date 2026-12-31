import React, { useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Gift,
  Heart,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pin,
  Play,
  Plug,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Square,
  Trash2,
  UserPlus,
  UserRound,
  Volume2,
  VolumeX,
  Zap,
  Globe,
} from 'lucide-react';
import {
  AI_STYLE_PRESETS,
  CHARACTER_STYLE_PRESETS,
  DEFAULT_LIVE_PERSONA,
  GEMINI_TTS_VOICES,
  INSTRUCTION_TEMPLATES,
  TIKTOK_GIFTS,
  TTS_VOICE_PRESETS,
  VOICE_GENDER_OPTIONS,
  generateRoomKey,
} from '../data/presets';
import {
  ExpressionId,
  GeminiTtsVoice,
  LiveEvent,
  LiveEventType,
  LiveGesture,
  LiveMode,
  LivePersona,
  TikTokConnectionStatus,
  VoiceGender,
} from '../types/vtuber';
import type { IncomingEventInput, TtsVoiceOption } from '../hooks/useTikTokLive';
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

interface LiveStreamPanelProps {
  liveMode: LiveMode;
  persona: LivePersona;
  events: LiveEvent[];
  stats: {
    totalCoins: number;
    totalGifts: number;
    totalComments: number;
    totalInteractions: number;
  };
  isAiBusy: boolean;
  isSpeaking: boolean;
  aiError: string | null;
  sseConnected: boolean;
  availableVoices: TtsVoiceOption[];
  tiktokStatus: TikTokConnectionStatus;
  onChangeMode: (mode: LiveMode) => void;
  onUpdatePersona: (patch: Partial<LivePersona>) => void;
  onRefreshVoices: () => void;
  onPreviewVoice: (sampleText?: string) => void;
  onConnectTikTok: (username: string) => void;
  onDisconnectTikTok: () => void;
  onReconnectServer?: () => void;
  onEnqueueEvent: (input: IncomingEventInput) => void;
  onReplyWithAi: (ev: LiveEvent) => void;
  onSpeakCustomMessage: (
    text: string,
    options?: {
      targetUser?: string;
      expression?: ExpressionId;
      gesture?: LiveGesture;
    }
  ) => void;
  onGreetViewer: (ev: LiveEvent) => void;
  onPinComment: (ev: LiveEvent) => void;
  onReadAloud: (ev: LiveEvent) => void;
  onMarkRead: (id: string) => void;
  onStopSpeaking: () => void;
  onClearEvents: () => void;
  onClearAiError: () => void;
  onQuickReaction: (exp: ExpressionId, gesture: LiveGesture) => void;
}

export const LiveStreamPanel: React.FC<LiveStreamPanelProps> = ({
  liveMode,
  persona,
  events,
  stats,
  isAiBusy,
  isSpeaking,
  aiError,
  sseConnected,
  availableVoices,
  tiktokStatus,
  onChangeMode,
  onUpdatePersona,
  onRefreshVoices,
  onPreviewVoice,
  onConnectTikTok,
  onDisconnectTikTok,
  onReconnectServer,
  onEnqueueEvent,
  onReplyWithAi,
  onSpeakCustomMessage,
  onGreetViewer,
  onPinComment,
  onReadAloud,
  onMarkRead,
  onStopSpeaking,
  onClearEvents,
  onClearAiError,
  onQuickReaction,
}) => {
  const [inputTab, setInputTab] = useState<'comment' | 'gift' | 'action'>('comment');
  const [viewerName, setViewerName] = useState('Raka');
  const [commentText, setCommentText] = useState('');
  const [quickSpeakText, setQuickSpeakText] = useState('');
  const [selectedGiftId, setSelectedGiftId] = useState(TIKTOK_GIFTS[0].id);
  const [giftCount, setGiftCount] = useState(1);

  const [showPersonaConfig, setShowPersonaConfig] = useState(false);
  const [expandInstruction, setExpandInstruction] = useState(false);
  const [voiceTestText, setVoiceTestText] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [showWebhookConfig, setShowWebhookConfig] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(
    () => isNativeApk() && isAiStudioPreviewUrl(getApiBaseUrl())
  );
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
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedServerUrl, setCopiedServerUrl] = useState(false);

  const MAX_INSTRUCTION_LEN = 2000;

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
          setServerCheckStatus({
            kind: 'ok',
            message: 'Terhubung! Membuka versi terbaru tanpa install ulang...',
          });
          void jumpToLiveOta(resolvedUrl, { silent: false });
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

  const handleSelectVoiceGender = (gender: VoiceGender) => {
    const opt = VOICE_GENDER_OPTIONS.find((o) => o.id === gender) || VOICE_GENDER_OPTIONS[0];
    const patch: Partial<LivePersona> = {
      voiceGender: gender,
      speechRate: opt.defaultRate,
      speechPitch: opt.defaultPitch,
    };
    if (gender !== 'auto') {
      const idMatch = availableVoices.find(
        (v) => v.lang.toLowerCase().startsWith('id') && v.genderHint === gender
      );
      if (idMatch) {
        patch.speechVoiceURI = idMatch.id;
      } else if (persona.speechVoiceURI) {
        const current = availableVoices.find((v) => v.id === persona.speechVoiceURI);
        if (current?.genderHint && current.genderHint !== gender) {
          patch.speechVoiceURI = '';
        }
      }
    }
    onUpdatePersona(patch);
  };

  const handleSelectVoiceCharacter = (preset: (typeof TTS_VOICE_PRESETS)[number]) => {
    const patch: Partial<LivePersona> = {
      speechRate: preset.rate,
      speechPitch: preset.pitch,
      voiceGender: preset.gender,
      geminiTtsVoice: preset.geminiVoice ?? '',
      ttsVoiceStyleDesc: preset.styleDesc ?? '',
    };
    if (preset.gender !== 'auto') {
      const idMatch = availableVoices.find(
        (v) => v.lang.toLowerCase().startsWith('id') && v.genderHint === preset.gender
      );
      if (idMatch) {
        patch.speechVoiceURI = idMatch.id;
      } else if (persona.speechVoiceURI) {
        const current = availableVoices.find((v) => v.id === persona.speechVoiceURI);
        if (current?.genderHint && current.genderHint !== preset.gender) {
          patch.speechVoiceURI = '';
        }
      }
    }
    onUpdatePersona(patch);
  };

  const handleSelectCharacterPreset = (preset: (typeof CHARACTER_STYLE_PRESETS)[number]) => {
    const patch: Partial<LivePersona> = {
      style: preset.style,
      topic: preset.topic,
      slogan: preset.slogan,
      comedyLevel: preset.comedyLevel,
      customInstruction: preset.customInstruction,
      voiceGender: preset.voiceGender,
      geminiTtsVoice: preset.geminiTtsVoice,
      ttsVoiceStyleDesc: preset.ttsVoiceStyleDesc,
      speechRate: preset.speechRate,
      speechPitch: preset.speechPitch,
    };
    if (preset.voiceGender !== 'auto') {
      const idMatch = availableVoices.find(
        (v) => v.lang.toLowerCase().startsWith('id') && v.genderHint === preset.voiceGender
      );
      if (idMatch) {
        patch.speechVoiceURI = idMatch.id;
      }
    }
    onUpdatePersona(patch);
  };

  const handleSelectGeminiVoice = (voiceId: GeminiTtsVoice) => {
    const info = GEMINI_TTS_VOICES.find((v) => v.id === voiceId) || GEMINI_TTS_VOICES[0];
    const patch: Partial<LivePersona> = {
      geminiTtsVoice: info.id,
      ttsVoiceStyleDesc: info.defaultStyleDesc,
    };
    if (info.gender !== 'auto') {
      patch.voiceGender = info.gender;
    }
    onUpdatePersona(patch);
  };

  const safeTikTokUsername = typeof persona.tiktokUsername === 'string' ? persona.tiktokUsername : '';
  const safeCustomInstruction =
    typeof persona.customInstruction === 'string' ? persona.customInstruction : '';
  const safeSlogan = typeof persona.slogan === 'string' ? persona.slogan : '';
  const safeComedyLevel =
    typeof persona.comedyLevel === 'number' && Number.isFinite(persona.comedyLevel)
      ? Math.max(0, Math.min(100, Math.round(persona.comedyLevel)))
      : 50;
  const safeGeminiVoice: GeminiTtsVoice =
    persona.geminiTtsVoice === 'Puck' ||
    persona.geminiTtsVoice === 'Charon' ||
    persona.geminiTtsVoice === 'Kore' ||
    persona.geminiTtsVoice === 'Fenrir' ||
    persona.geminiTtsVoice === 'Zephyr'
      ? persona.geminiTtsVoice
      : '';
  const safeVoiceStyleDesc =
    typeof persona.ttsVoiceStyleDesc === 'string' ? persona.ttsVoiceStyleDesc : '';
  const safeSpeechRate =
    typeof persona.speechRate === 'number' && Number.isFinite(persona.speechRate)
      ? persona.speechRate
      : 1.05;
  const safeSpeechPitch =
    typeof persona.speechPitch === 'number' && Number.isFinite(persona.speechPitch)
      ? persona.speechPitch
      : 1.15;
  const safeSpeechVolume =
    typeof persona.speechVolume === 'number' && Number.isFinite(persona.speechVolume)
      ? persona.speechVolume
      : 1.0;

  const handleApplyInstructionTemplate = (snippet: string) => {
    const current = safeCustomInstruction.trim();
    const next = current ? `${current}\n${snippet}` : snippet;
    onUpdatePersona({ customInstruction: next.slice(0, MAX_INSTRUCTION_LEN) });
  };

  const isTikTokConnected = tiktokStatus.state === 'connected';
  const isTikTokConnecting = tiktokStatus.state === 'connecting';

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTikTokConnected) {
      onDisconnectTikTok();
      return;
    }
    const target = safeTikTokUsername.trim();
    if (!target) return;
    onConnectTikTok(target);
  };

  const handleSendComment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = commentText.trim();
    if (!cleaned) return;
    onEnqueueEvent({
      type: 'comment',
      user: viewerName.trim() || 'Penonton',
      text: cleaned,
      source: 'manual',
    });
    setCommentText('');
  };

  const handleSendGift = () => {
    const gift = TIKTOK_GIFTS.find((g) => g.id === selectedGiftId) || TIKTOK_GIFTS[0];
    onEnqueueEvent({
      type: 'gift',
      user: viewerName.trim() || 'Penonton',
      text: `Mengirim ${gift.name} x${giftCount}`,
      giftName: gift.name,
      coins: gift.coins,
      repeatCount: giftCount,
      source: 'manual',
    });
  };

  const handleSendAction = (type: LiveEventType, label: string) => {
    onEnqueueEvent({
      type,
      user: viewerName.trim() || 'Penonton',
      text: label,
      source: 'manual',
    });
  };

  const activeBaseOrigin =
    getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  const webhookUrl = activeBaseOrigin ? `${activeBaseOrigin}/api/tiktok-live/event` : '/api/tiktok-live/event';

  const samplePayload = JSON.stringify(
    {
      roomKey: persona.roomKey,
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

  return (
    <div className="space-y-5 pb-4">
      {/* 1. Mode Switcher: Mode AI vs Mode Human */}
      <section className="space-y-2">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#1E222B] p-1">
          <button
            onClick={() => onChangeMode('ai')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              liveMode === 'ai'
                ? 'bg-[#FF5C77] text-white shadow-sm'
                : 'text-[#9AA0AD] hover:text-white'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" />
            <span>Mode AI</span>
          </button>
          <button
            onClick={() => onChangeMode('human')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              liveMode === 'human'
                ? 'bg-[#FF5C77] text-white shadow-sm'
                : 'text-[#9AA0AD] hover:text-white'
            }`}
          >
            <UserRound className="h-4 w-4 shrink-0" />
            <span>Mode Human</span>
          </button>
        </div>
        <p className="text-xs leading-relaxed text-[#9AA0AD]">
          {liveMode === 'ai'
            ? 'AI otomatis membaca komentar, gift, follow, dan interaksi penonton lalu menjawab dengan suara & ekspresi avatar.'
            : 'Anda berbicara langsung memakai kamera & mikrofon. Feed komentar dan alert gift tetap tampil untuk dibaca manual.'}
        </p>
      </section>

      {/* 2. Koneksi Langsung TikTok via Username */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-[#1B1F27] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F5F7]">
            {isTikTokConnected ? (
              <PlugZap className="h-4 w-4 text-emerald-400" />
            ) : (
              <Plug className="h-4 w-4 text-[#FF5C77]" />
            )}
            <span>Koneksi TikTok Live</span>
          </div>
          <span
            className={`text-[11px] font-medium ${
              isTikTokConnected
                ? 'text-emerald-300'
                : isTikTokConnecting
                  ? 'text-amber-300'
                  : tiktokStatus.state === 'error'
                    ? 'text-rose-300'
                    : 'text-[#6C7280]'
            }`}
          >
            {isTikTokConnected
              ? `Live · @${tiktokStatus.username}`
              : isTikTokConnecting
                ? 'Menyambung...'
                : tiktokStatus.state === 'ended'
                  ? 'Live berakhir'
                  : tiktokStatus.state === 'error'
                    ? 'Terputus'
                    : 'Belum terhubung'}
          </span>
        </div>

        <form onSubmit={handleConnectSubmit} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-[#6C7280]">
              @
            </span>
            <input
              type="text"
              value={safeTikTokUsername.replace(/^@+/, '')}
              onChange={(e) => onUpdatePersona({ tiktokUsername: e.target.value })}
              disabled={isTikTokConnected || isTikTokConnecting}
              placeholder="username_tiktok"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={120}
              aria-label="Username TikTok"
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#0F1115] pl-7 pr-3 text-sm text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none disabled:opacity-65"
            />
          </div>
          <button
            type="submit"
            disabled={isTikTokConnecting || (!isTikTokConnected && !safeTikTokUsername.trim())}
            className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors active:scale-[0.98] disabled:opacity-50 ${
              isTikTokConnected
                ? 'bg-[#2A2F3A] text-white hover:bg-[#353B48]'
                : 'bg-[#FF5C77] text-white hover:bg-[#FF4262]'
            }`}
          >
            {isTikTokConnecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {isTikTokConnected
                ? 'Putuskan'
                : isTikTokConnecting
                  ? 'Konek...'
                  : 'Hubungkan'}
            </span>
          </button>
        </form>

        {isTikTokConnected && (
          <div className="flex items-center gap-4 border-t border-white/8 pt-2.5 text-xs text-[#C8CDD8]">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-[#9AA0AD]" />
              <strong className="font-mono-num text-[#F4F5F7]">
                {tiktokStatus.viewerCount.toLocaleString('id-ID')}
              </strong>{' '}
              penonton
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5 text-[#FF5C77]" />
              <strong className="font-mono-num text-[#F4F5F7]">
                {tiktokStatus.totalLikes.toLocaleString('id-ID')}
              </strong>{' '}
              like
            </span>
          </div>
        )}

        {(tiktokStatus.state === 'error' || tiktokStatus.state === 'ended') &&
          tiktokStatus.error && (
            <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
              <p>{tiktokStatus.error}</p>
              {safeTikTokUsername.trim() && (
                <button
                  type="button"
                  onClick={() => onConnectTikTok(safeTikTokUsername.trim())}
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-amber-300 underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Coba hubungkan lagi
                </button>
              )}
            </div>
          )}

        {!isTikTokConnected && !isTikTokConnecting && tiktokStatus.state !== 'error' && (
          <p className="text-[11px] leading-relaxed text-[#9AA0AD]">
            Masukkan username atau tempel link TikTok Live publik yang sedang tayang. Tanpa
            login dan tanpa API key.
          </p>
        )}
      </section>

      {/* Clean unboxed live counters */}
      <div className="flex items-center justify-between border-y border-white/8 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[#C8CDD8]">
          <span>
            <strong className="font-mono-num text-[#F4F5F7]">
              {stats.totalCoins.toLocaleString('id-ID')}
            </strong>{' '}
            koin
          </span>
          <span className="text-white/20" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-mono-num text-[#F4F5F7]">{stats.totalGifts}</strong> gift
          </span>
          <span className="text-white/20" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-mono-num text-[#F4F5F7]">{stats.totalComments}</strong> komen
          </span>
        </div>
        <span
          className={`text-[11px] font-medium ${
            isTikTokConnected
              ? 'text-emerald-300'
              : sseConnected
                ? 'text-[#C8CDD8]'
                : 'text-[#6C7280]'
          }`}
        >
          {isTikTokConnected ? 'Stream aktif' : sseConnected ? 'Siap' : 'Offline'}
        </span>
      </div>

      {/* Mode AI Controls */}
      {liveMode === 'ai' && (
        <section className="space-y-2.5">
          {aiError && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
              <p>{aiError}</p>
              <button
                onClick={onClearAiError}
                className="mt-1.5 font-semibold text-amber-300 underline"
              >
                Tutup pesan
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onUpdatePersona({ autoReply: !persona.autoReply })}
              className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                persona.autoReply
                  ? 'border-[#FF5C77]/60 bg-[#FF5C77]/12 text-white'
                  : 'border-white/10 bg-[#1E222B] text-[#9AA0AD]'
              }`}
            >
              Auto-Balas: {persona.autoReply ? 'Aktif' : 'Jeda'}
            </button>
            <button
              onClick={() => {
                if (persona.ttsEnabled) onStopSpeaking();
                onUpdatePersona({ ttsEnabled: !persona.ttsEnabled });
              }}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                persona.ttsEnabled
                  ? 'border-[#FF5C77]/60 bg-[#FF5C77]/12 text-white'
                  : 'border-white/10 bg-[#1E222B] text-[#9AA0AD]'
              }`}
            >
              {persona.ttsEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>Suara TTS: {persona.ttsEnabled ? 'Hidup' : 'Mati'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdatePersona({ fastReplyMode: !(persona.fastReplyMode !== false) })
            }
            className={`flex min-h-[42px] w-full items-center justify-between rounded-xl border px-3.5 text-xs transition-colors ${
              persona.fastReplyMode !== false
                ? 'border-[#FF5C77]/50 bg-[#FF5C77]/10 text-white'
                : 'border-white/10 bg-[#1E222B] text-[#9AA0AD]'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <Zap
                className={`h-3.5 w-3.5 ${
                  persona.fastReplyMode !== false ? 'text-[#FF8FA3]' : 'text-[#6C7280]'
                }`}
              />
              <span>Akselerasi Balasan (Mode Kilat)</span>
            </span>
            <span className="text-[11px] font-semibold">
              {persona.fastReplyMode !== false ? 'Aktif' : 'Standar'}
            </span>
          </button>

          {(isAiBusy || isSpeaking) && (
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1E222B] px-3.5 py-2 text-xs text-[#E2E5EC]">
              <span>
                {isAiBusy ? 'Menyusun balasan AI...' : 'Sedang membacakan balasan...'}
              </span>
              {isSpeaking && (
                <button
                  onClick={onStopSpeaking}
                  className="font-semibold text-[#FF8FA3] hover:text-white"
                >
                  Hentikan
                </button>
              )}
            </div>
          )}

          {/* Persona Accordion */}
          <div className="rounded-xl border border-white/8 bg-[#1B1F27]">
            <button
              onClick={() => setShowPersonaConfig((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
            >
              <span>Pengaturan Persona AI ({persona.hostName})</span>
              {showPersonaConfig ? (
                <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
              )}
            </button>

            {showPersonaConfig && (
              <div className="space-y-3 border-t border-white/8 px-3.5 py-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[#9AA0AD]">
                    Style Karakter Siap Pakai
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CHARACTER_STYLE_PRESETS.map((cp) => {
                      const active =
                        persona.style === cp.style && safeComedyLevel === cp.comedyLevel;
                      return (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => handleSelectCharacterPreset(cp)}
                          className={`last:odd:col-span-2 flex min-h-[48px] flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors active:scale-[0.98] ${
                            active
                              ? 'border-[#FF5C77] bg-[#FF5C77]/15 text-white'
                              : 'border-white/10 bg-[#0F1115] text-[#C8CDD8] hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <span className="w-full truncate text-[11px] font-semibold">
                            {cp.label}
                          </span>
                          <span className="w-full truncate text-[10px] text-[#9AA0AD]">
                            {cp.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#9AA0AD]">
                    Nama Panggilan / Host AI
                  </label>
                  <input
                    type="text"
                    value={persona.hostName}
                    maxLength={32}
                    onChange={(e) => onUpdatePersona({ hostName: e.target.value })}
                    className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-3 text-sm text-white focus:border-[#FF5C77] focus:outline-none"
                    placeholder="Contoh: Aoi"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#9AA0AD]">Topik Live</label>
                  <input
                    type="text"
                    value={persona.topic}
                    maxLength={120}
                    onChange={(e) => onUpdatePersona({ topic: e.target.value })}
                    className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-3 text-sm text-white focus:border-[#FF5C77] focus:outline-none"
                    placeholder="Ngobrol santai bareng penonton"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#9AA0AD]">Slogan Karakter</label>
                  <input
                    type="text"
                    value={safeSlogan}
                    maxLength={160}
                    onChange={(e) => onUpdatePersona({ slogan: e.target.value })}
                    className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-3 text-xs text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none"
                    placeholder="Contoh: Ngopi dulu biar gak salah paham sama perasaan sendiri!"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#9AA0AD]">Level Komedi</span>
                    <span className="font-mono-num font-semibold text-[#FF8FA3]">
                      {safeComedyLevel} / 100
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={safeComedyLevel}
                    onChange={(e) =>
                      onUpdatePersona({ comedyLevel: parseInt(e.target.value, 10) || 0 })
                    }
                    className="studio-slider"
                  />
                  <div className="flex justify-between text-[10px] text-[#6C7280]">
                    <span>Kalem</span>
                    <span>Akrab</span>
                    <span>Receh &amp; Ngakak</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[#9AA0AD]">Gaya Bicara</label>
                  <input
                    type="text"
                    value={persona.style}
                    maxLength={240}
                    onChange={(e) => onUpdatePersona({ style: e.target.value })}
                    className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-3 text-xs text-white focus:border-[#FF5C77] focus:outline-none"
                    placeholder="Deskripsikan karakter & gaya bicara host..."
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {AI_STYLE_PRESETS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdatePersona({ style: st })}
                        className={`max-w-full truncate rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                          persona.style === st
                            ? 'border-[#FF5C77] bg-[#FF5C77]/15 text-white'
                            : 'border-white/10 bg-[#0F1115] text-[#9AA0AD] hover:text-white'
                        }`}
                      >
                        {st.length > 44 ? `${st.slice(0, 42)}…` : st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="ai-custom-instruction"
                      className="text-[11px] font-medium text-[#9AA0AD]"
                    >
                      Instruksi Tambahan
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono-num text-[#6C7280]">
                        {safeCustomInstruction.length.toLocaleString('id-ID')} /{' '}
                        {MAX_INSTRUCTION_LEN.toLocaleString('id-ID')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandInstruction((v) => !v)}
                        className="inline-flex items-center gap-1 text-[#C8CDD8] hover:text-white"
                        title={expandInstruction ? 'Ringkas kotak' : 'Perluas kotak'}
                      >
                        {expandInstruction ? (
                          <>
                            <Minimize2 className="h-3 w-3" />
                            <span>Ringkas</span>
                          </>
                        ) : (
                          <>
                            <Maximize2 className="h-3 w-3" />
                            <span>Perluas</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <textarea
                    id="ai-custom-instruction"
                    rows={expandInstruction ? 10 : 5}
                    maxLength={MAX_INSTRUCTION_LEN}
                    value={safeCustomInstruction}
                    onChange={(e) => onUpdatePersona({ customInstruction: e.target.value })}
                    placeholder="Tulis aturan kustom sesuka Anda, misalnya sapaan penonton, gaya bahasa, larangan kata, respon khusus gift, atau info promo..."
                    className={`w-full resize-y rounded-lg border border-white/10 bg-[#0F1115] px-3 py-2.5 text-xs leading-relaxed text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none ${
                      expandInstruction ? 'min-h-[220px]' : 'min-h-[120px]'
                    }`}
                  />
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-[#6C7280]">
                      <span>Template cepat (ketuk untuk menambahkan):</span>
                      <div className="flex items-center gap-2.5">
                        {safeCustomInstruction !== DEFAULT_LIVE_PERSONA.customInstruction && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePersona({
                                customInstruction: DEFAULT_LIVE_PERSONA.customInstruction,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[#9AA0AD] hover:text-white"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Default
                          </button>
                        )}
                        {safeCustomInstruction.trim() && (
                          <button
                            type="button"
                            onClick={() => onUpdatePersona({ customInstruction: '' })}
                            className="inline-flex items-center gap-1 text-[#9AA0AD] hover:text-rose-300"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                            Bersihkan
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {INSTRUCTION_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleApplyInstructionTemplate(tpl.text)}
                          className="rounded-lg border border-white/10 bg-[#0F1115] px-2.5 py-1 text-[11px] text-[#C8CDD8] transition-colors hover:border-[#FF5C77]/60 hover:text-white active:scale-95"
                        >
                          + {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {/* Custom Suara TTS */}
                <div className="space-y-3 border-t border-white/8 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F4F5F7]">
                      <Volume2 className="h-3.5 w-3.5 text-[#FF5C77]" />
                      Custom Suara TTS
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshVoices}
                      className="inline-flex items-center gap-1 text-[10px] text-[#9AA0AD] hover:text-white"
                      title="Muat ulang daftar suara perangkat"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Segarkan
                    </button>
                  </div>

                  {/* Mesin Suara AI (Puck, Kore, dll.) */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="gemini-tts-select"
                      className="text-[11px] font-medium text-[#9AA0AD]"
                    >
                      Suara TTS (AI &amp; Perangkat)
                    </label>
                    <select
                      id="gemini-tts-select"
                      value={safeGeminiVoice}
                      onChange={(e) =>
                        handleSelectGeminiVoice(e.target.value as GeminiTtsVoice)
                      }
                      className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-2.5 text-xs text-white focus:border-[#FF5C77] focus:outline-none"
                    >
                      {GEMINI_TTS_VOICES.map((gv) => (
                        <option key={gv.id || 'browser'} value={gv.id}>
                          {gv.label} — {gv.desc}
                        </option>
                      ))}
                    </select>
                  </div>

                  {safeGeminiVoice && (
                    <div className="space-y-1">
                      <label
                        htmlFor="tts-style-desc"
                        className="text-[11px] font-medium text-[#9AA0AD]"
                      >
                        Karakter Suara ({safeGeminiVoice})
                      </label>
                      <input
                        id="tts-style-desc"
                        type="text"
                        maxLength={200}
                        value={safeVoiceStyleDesc}
                        onChange={(e) =>
                          onUpdatePersona({ ttsVoiceStyleDesc: e.target.value })
                        }
                        placeholder="Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab"
                        className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-2.5 text-xs text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Gender Suara TTS */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-[#9AA0AD]">
                      Gender Suara
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {VOICE_GENDER_OPTIONS.map((g) => {
                        const active = (persona.voiceGender || 'auto') === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => handleSelectVoiceGender(g.id)}
                            className={`min-h-[36px] rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'border-[#FF5C77] bg-[#FF5C77]/15 text-white'
                                : 'border-white/10 bg-[#0F1115] text-[#9AA0AD] hover:text-white'
                            }`}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Voice picker */}
                  <div className="space-y-1">
                    <label
                      htmlFor="tts-voice-select"
                      className="text-[11px] font-medium text-[#9AA0AD]"
                    >
                      {safeGeminiVoice
                        ? 'Suara Perangkat (Cadangan Offline)'
                        : 'Pilihan Suara Perangkat'}
                    </label>
                    <select
                      id="tts-voice-select"
                      value={persona.speechVoiceURI || ''}
                      onChange={(e) => onUpdatePersona({ speechVoiceURI: e.target.value })}
                      className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#0F1115] px-2.5 text-xs text-white focus:border-[#FF5C77] focus:outline-none"
                    >
                      <option value="">
                        {persona.voiceGender === 'female'
                          ? 'Otomatis (Indonesia · Perempuan)'
                          : persona.voiceGender === 'male'
                            ? 'Otomatis (Indonesia · Laki-laki)'
                            : 'Otomatis (Bahasa Indonesia Terbaik)'}
                      </option>
                      {availableVoices.map((v, idx) => (
                        <option key={`${v.id}#${idx}`} value={v.id}>
                          {v.name} ({v.lang}
                          {v.genderHint === 'female'
                            ? ' · Perempuan'
                            : v.genderHint === 'male'
                              ? ' · Laki-laki'
                              : ''}
                          )
                        </option>
                      ))}
                    </select>
                    {availableVoices.length === 0 && (
                      <p className="text-[10px] text-[#6C7280]">
                        Daftar suara belum termuat. Ketuk Segarkan jika browser sudah siap.
                      </p>
                    )}
                  </div>

                  {/* Voice character presets */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#9AA0AD]">
                        Karakter Suara ({TTS_VOICE_PRESETS.length} Pilihan)
                      </span>
                      <span className="text-[10px] text-[#6C7280]">
                        {TTS_VOICE_PRESETS.find(
                          (vp) =>
                            Math.abs(safeSpeechRate - vp.rate) < 0.01 &&
                            Math.abs(safeSpeechPitch - vp.pitch) < 0.01 &&
                            (vp.geminiVoice ?? '') === safeGeminiVoice
                        )?.label ||
                          (safeGeminiVoice ? `${safeGeminiVoice} · Kustom` : 'Kustom')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {TTS_VOICE_PRESETS.map((vp) => {
                        const active =
                          Math.abs(safeSpeechRate - vp.rate) < 0.01 &&
                          Math.abs(safeSpeechPitch - vp.pitch) < 0.01 &&
                          (vp.geminiVoice ?? '') === safeGeminiVoice;
                        return (
                          <button
                            key={vp.id}
                            type="button"
                            onClick={() => handleSelectVoiceCharacter(vp)}
                            className={`flex min-h-[46px] flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors active:scale-[0.98] ${
                              active
                                ? 'border-[#FF5C77] bg-[#FF5C77]/15 text-white'
                                : 'border-white/10 bg-[#0F1115] text-[#C8CDD8] hover:border-white/25 hover:text-white'
                            }`}
                          >
                            <span className="w-full truncate text-[11px] font-semibold">
                              {vp.label}
                            </span>
                            <span className="w-full truncate text-[10px] text-[#9AA0AD]">
                              {vp.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rate, Pitch, Volume */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-[#C8CDD8]">
                        <span>Tempo</span>
                        <span className="font-mono-num">{safeSpeechRate.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={safeSpeechRate}
                        onChange={(e) =>
                          onUpdatePersona({ speechRate: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-[#C8CDD8]">
                        <span>Nada (Pitch)</span>
                        <span className="font-mono-num">{safeSpeechPitch.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={safeSpeechPitch}
                        onChange={(e) =>
                          onUpdatePersona({ speechPitch: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#C8CDD8]">
                      <span>Volume Suara</span>
                      <span className="font-mono-num">
                        {Math.round(safeSpeechVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={safeSpeechVolume}
                      onChange={(e) =>
                        onUpdatePersona({ speechVolume: parseFloat(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>

                  {/* Live Test Voice */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={voiceTestText}
                      maxLength={140}
                      onChange={(e) => setVoiceTestText(e.target.value)}
                      placeholder={`Halo! Aku ${persona.hostName || 'Aoi'}...`}
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0F1115] px-2.5 text-xs text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        isSpeaking ? onStopSpeaking() : onPreviewVoice(voiceTestText)
                      }
                      className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors active:scale-95 ${
                        isSpeaking
                          ? 'bg-[#2A2F3A] text-white hover:bg-[#353B48]'
                          : 'bg-[#FF5C77] text-white hover:bg-[#FF4262]'
                      }`}
                    >
                      {isSpeaking ? (
                        <>
                          <Square className="h-3 w-3 fill-current" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current" />
                          <span>Tes</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Mode Human Quick Reactions */}
      {liveMode === 'human' && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-[#9AA0AD]">Reaksi Cepat Host</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onQuickReaction('surprised', 'bounce')}
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#1E222B] px-3 text-xs font-medium text-[#F4F5F7] hover:border-[#FF5C77]/60"
            >
              Kaget Gift
            </button>
            <button
              onClick={() => onQuickReaction('happy', 'bounce')}
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#1E222B] px-3 text-xs font-medium text-[#F4F5F7] hover:border-[#FF5C77]/60"
            >
              Terima Kasih
            </button>
            <button
              onClick={() => onQuickReaction('wink', 'wave')}
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#1E222B] px-3 text-xs font-medium text-[#F4F5F7] hover:border-[#FF5C77]/60"
            >
              Sapa & Wink
            </button>
            <button
              onClick={() => onQuickReaction('shy', 'nod')}
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#1E222B] px-3 text-xs font-medium text-[#F4F5F7] hover:border-[#FF5C77]/60"
            >
              Tersipu Malu
            </button>
          </div>
        </section>
      )}

      {/* Overlay toggle */}
      <button
        onClick={() => onUpdatePersona({ showOverlays: !persona.showOverlays })}
        className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-white/8 bg-[#1E222B] px-3.5 text-xs font-medium text-[#E2E5EC]"
      >
        <span>Tampilkan Alert Gift & Subtitle di Layar</span>
        <span
          className={`relative h-5 w-10 rounded-full transition-colors ${
            persona.showOverlays ? 'bg-[#FF5C77]' : 'bg-white/15'
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
              persona.showOverlays ? 'left-5' : 'left-0.5'
            }`}
          />
        </span>
      </button>

      <div className="h-px bg-white/8" />

      {/* Event Input (Collapsible manual test panel so live feed stays front and center) */}
      <section className="rounded-xl border border-white/8 bg-[#1B1F27]">
        <button
          type="button"
          onClick={() => setShowManualInput((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
        >
          <span>Uji / Simulasi Interaksi Manual</span>
          {showManualInput ? (
            <ChevronUp className="h-4 w-4 text-[#9AA0AD]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#9AA0AD]" />
          )}
        </button>

        {showManualInput && (
          <div className="space-y-3 border-t border-white/8 px-3.5 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#9AA0AD]">Jenis Interaksi</span>
              <div className="flex items-center gap-1 rounded-lg bg-[#0F1115] p-0.5 text-[11px]">
            {(
              [
                { id: 'comment', label: 'Komen' },
                { id: 'gift', label: 'Gift' },
                { id: 'action', label: 'Aksi' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setInputTab(tab.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  inputTab === tab.id ? 'bg-[#FF5C77] text-white' : 'text-[#9AA0AD] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={viewerName}
          maxLength={40}
          onChange={(e) => setViewerName(e.target.value)}
          placeholder="Nama penonton TikTok"
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0F1115] px-3 text-sm text-white focus:border-[#FF5C77] focus:outline-none"
        />

        {inputTab === 'comment' && (
          <form onSubmit={handleSendComment} className="flex gap-2">
            <input
              type="text"
              value={commentText}
              maxLength={200}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Tulis komentar penonton..."
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0F1115] px-3 text-sm text-white focus:border-[#FF5C77] focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#FF5C77] text-white transition-colors hover:bg-[#FF4262] active:scale-95"
              aria-label="Kirim komentar"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        )}

        {inputTab === 'gift' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              {TIKTOK_GIFTS.map((gift) => {
                const active = selectedGiftId === gift.id;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => setSelectedGiftId(gift.id)}
                    className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 text-xs transition-colors ${
                      active
                        ? 'border-[#FF5C77] bg-[#FF5C77]/12 text-white'
                        : 'border-white/8 bg-[#1E222B] text-[#C8CDD8] hover:border-white/20'
                    }`}
                  >
                    <span className="font-medium truncate">{gift.name}</span>
                    <span className="font-mono-num text-[11px] text-[#9AA0AD] shrink-0 ml-1">
                      {gift.coins.toLocaleString('id-ID')}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-[#1E222B] p-1">
                {[1, 5, 10].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setGiftCount(cnt)}
                    className={`font-mono-num min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      giftCount === cnt
                        ? 'bg-white/15 text-white'
                        : 'text-[#9AA0AD] hover:text-white'
                    }`}
                  >
                    x{cnt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSendGift}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF5C77] px-3 text-xs font-semibold text-white hover:bg-[#FF4262] active:scale-[0.98]"
              >
                <Gift className="h-4 w-4" />
                Kirim Gift
              </button>
            </div>
          </div>
        )}

        {inputTab === 'action' && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleSendAction('follow', 'Mulai mengikuti host')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#1E222B] text-xs font-medium text-[#E2E5EC] hover:border-[#FF5C77]/60"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Follow
            </button>
            <button
              type="button"
              onClick={() => handleSendAction('share', 'Membagikan live stream')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#1E222B] text-xs font-medium text-[#E2E5EC] hover:border-[#FF5C77]/60"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
            <button
              type="button"
              onClick={() => handleSendAction('like', 'Mengirim banyak like')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#1E222B] text-xs font-medium text-[#E2E5EC] hover:border-[#FF5C77]/60"
            >
              <Heart className="h-3.5 w-3.5" />
              Like
            </button>
            </div>
            )}
          </div>
        )}
      </section>

      {/* Webhook / TikTok Live Bridge (Alternative fallback) */}
      <div className="rounded-xl border border-white/8 bg-[#1B1F27]">
        <button
          onClick={() => setShowWebhookConfig((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
        >
          <span className="flex items-center gap-2">
            <Link2 className="h-3.5 w-3.5 text-[#FF5C77]" />
            Koneksi Bridge TikTok Live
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
              <div className="flex items-center justify-between text-[11px] text-[#9AA0AD]">
                <span>Kode Ruang (roomKey)</span>
                <button
                  type="button"
                  onClick={() => onUpdatePersona({ roomKey: generateRoomKey() })}
                  className="inline-flex items-center gap-1 text-[#FF8FA3] hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Buat baru
                </button>
              </div>
              <div className="font-mono-num rounded-lg border border-white/10 bg-[#0F1115] px-3 py-2 text-xs text-white">
                {persona.roomKey}
              </div>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#0F1115] p-2.5 font-mono text-[10px] leading-relaxed text-[#C8CDD8]">
              {`POST ${webhookUrl}\n${samplePayload}`}
            </pre>
            <button
              type="button"
              onClick={handleCopyPayload}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/5 text-xs font-medium text-white hover:bg-white/10"
            >
              {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey ? 'Disalin' : 'Salin Contoh Webhook'}
            </button>
          </div>
        )}
      </div>

      {/* Server Backend Configuration (for Android APK / Wi-Fi & Cellular Data) */}
      <div className="rounded-xl border border-white/8 bg-[#1B1F27]">
        <button
          type="button"
          onClick={() => setShowServerConfig((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-semibold text-[#E2E5EC]"
        >
          <span className="flex items-center gap-2">
            <Globe className="h-3.5 w-3.5 text-[#FF5C77]" />
            <span>Server &amp; Update Otomatis</span>
          </span>
          <span className="flex items-center gap-2">
            {updateState.isApkLiveOta && (
              <span className="text-[11px] font-medium text-emerald-300">Live OTA</span>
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
                Untuk koneksi TikTok Live, AI, dan pembaruan otomatis tanpa install ulang di APK,
                gunakan URL publik hasil <strong>Publish</strong> aplikasi atau server Taktikin Anda.
              </p>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  inputMode="url"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder="https://url-publish-anda.run.app"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0F1115] px-3 text-xs text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none"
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
                  className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0F1115] text-[#C8CDD8] hover:border-white/25 hover:text-white"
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
                  className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                    serverCheckStatus.kind === 'ok'
                      ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                      : serverCheckStatus.kind === 'checking'
                        ? 'border-white/10 bg-[#0F1115] text-[#C8CDD8]'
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
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF5C77] px-3 text-xs font-semibold text-white hover:bg-[#FF4262] disabled:opacity-60"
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
                  className="min-h-[40px] rounded-xl border border-white/12 bg-[#14171E] px-3 text-xs font-medium text-[#E2E5EC] hover:border-white/25 hover:text-white disabled:opacity-60"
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
                  className="min-h-[40px] rounded-xl border border-white/12 bg-[#14171E] px-3 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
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
                  <p className="text-[11px] leading-snug text-[#9AA0AD]">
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
                    className={`min-h-[36px] shrink-0 rounded-lg border px-3 text-[11px] font-semibold transition-colors ${
                      updateState.otaEnabled
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/12 bg-[#0F1115] text-[#9AA0AD]'
                    }`}
                  >
                    {updateState.otaEnabled ? 'Aktif' : 'Mati'}
                  </button>
                )}
              </div>

              {updateState.message && (
                <p
                  className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                    updateState.phase === 'up_to_date' || updateState.phase === 'updating'
                      ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                      : updateState.phase === 'error'
                        ? 'border-amber-400/25 bg-amber-500/10 text-amber-100'
                        : 'border-white/10 bg-[#0F1115] text-[#C8CDD8]'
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
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-white hover:bg-emerald-400"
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
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#14171E] px-3 text-xs font-medium text-[#E2E5EC] hover:border-white/25 hover:text-white disabled:opacity-60"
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
                    className="min-h-[40px] rounded-xl border border-white/12 bg-[#0F1115] px-3 text-xs font-medium text-[#C8CDD8] hover:border-white/25 hover:text-white"
                  >
                    Versi Offline
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="h-px bg-white/8" />

      {/* Komunikasi Cepat Host -> Penonton */}
      <section className="space-y-2.5 rounded-xl border border-white/10 bg-[#1B1F27] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
            <Zap className="h-3.5 w-3.5 text-[#FF5C77]" />
            <span>Bicara Cepat ke Penonton</span>
          </span>
          {isSpeaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="text-[11px] font-semibold text-[#FF8FA3] hover:text-white"
            >
              Hentikan suara
            </button>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = quickSpeakText.trim();
            if (!cleaned) return;
            onSpeakCustomMessage(cleaned, { expression: 'happy', gesture: 'nod' });
            setQuickSpeakText('');
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={quickSpeakText}
            maxLength={200}
            onChange={(e) => setQuickSpeakText(e.target.value)}
            placeholder="Ketik ucapan langsung untuk penonton..."
            className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0F1115] px-3 text-xs text-white placeholder:text-[#6C7280] focus:border-[#FF5C77] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickSpeakText.trim()}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF5C77] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF4262] active:scale-95 disabled:opacity-45"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Ucapkan</span>
          </button>
        </form>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            {
              label: 'Sapa Penonton Baru',
              text: 'Halo sobat semua yang baru gabung! Makasih udah mampir, santuy bareng yuk.',
              exp: 'happy' as ExpressionId,
              gesture: 'wave' as LiveGesture,
            },
            {
              label: 'Terima Kasih Gift',
              text: 'Waduh, makasih banyak buat yang udah kirim gift! Semoga rezekinya makin lancar!',
              exp: 'surprised' as ExpressionId,
              gesture: 'bounce' as LiveGesture,
            },
            {
              label: 'Ajak Tap Layar',
              text: 'Yang lagi nonton yuk bantu tap-tap layar dan follow dulu biar live makin rame!',
              exp: 'wink' as ExpressionId,
              gesture: 'bounce' as LiveGesture,
            },
            {
              label: safeSlogan ? 'Slogan Karakter' : 'Ajak Ngobrol',
              text: safeSlogan || 'Malam masih panjang nih, cerita yuk di kolom komentar!',
              exp: 'happy' as ExpressionId,
              gesture: 'nod' as LiveGesture,
            },
          ].map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() =>
                onSpeakCustomMessage(q.text, { expression: q.exp, gesture: q.gesture })
              }
              className="min-h-[38px] truncate rounded-lg border border-white/10 bg-[#0F1115] px-2.5 text-left text-[11px] font-medium text-[#C8CDD8] transition-colors hover:border-[#FF5C77]/60 hover:text-white active:scale-[0.98]"
            >
              {q.label}
            </button>
          ))}
        </div>
      </section>

      {/* Feed Interaksi */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#9AA0AD]">
            Feed Interaksi ({events.length})
          </h3>
          {events.length > 0 && (
            <button
              onClick={onClearEvents}
              className="inline-flex items-center gap-1 text-xs text-[#9AA0AD] hover:text-white"
            >
              <Trash2 className="h-3 w-3" />
              Bersihkan
            </button>
          )}
        </div>

        {events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 px-4 py-6 text-center text-xs text-[#6C7280]">
            Belum ada komentar atau gift masuk. Hubungkan username TikTok di atas atau buka Uji
            / Simulasi Interaksi Manual.
          </div>
        ) : (
          <div className="divide-y divide-white/8 rounded-xl border border-white/8 bg-[#1B1F27]">
            {events.map((ev) => (
              <div
                key={ev.id}
                className={`space-y-1.5 px-3.5 py-3 text-xs ${
                  ev.readByHuman ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {ev.type === 'gift' ? (
                      <Gift className="h-3.5 w-3.5 shrink-0 text-[#FF5C77]" />
                    ) : (
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#9AA0AD]" />
                    )}
                    <span className="truncate font-semibold text-[#F4F5F7]">{ev.user}</span>
                    {ev.type === 'gift' && (
                      <span className="font-mono-num shrink-0 text-[11px] text-[#FFB0BF]">
                        {((ev.coins || 0) * (ev.repeatCount || 1)).toLocaleString('id-ID')} koin
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-[#6C7280]">
                    {ev.status === 'processing'
                      ? 'Menjawab...'
                      : ev.status === 'queued'
                        ? 'Antrean'
                        : ev.status === 'error'
                          ? 'Gagal'
                          : ev.source === 'tiktok'
                            ? 'TikTok'
                            : ev.source === 'webhook'
                              ? 'Bridge'
                              : 'Manual'}
                  </span>
                </div>
                <p className="text-[#C8CDD8]">{ev.text}</p>

                {ev.aiReply && (
                  <p className="rounded-lg bg-[#0F1115]/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-[#FFB8C5]">
                    <strong className="font-semibold text-[#FF8FA3]">{persona.hostName}:</strong>{' '}
                    {ev.aiReply}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-[#9AA0AD]">
                  {liveMode === 'ai' ? (
                    <>
                      <button
                        onClick={() => onReplyWithAi(ev)}
                        className="inline-flex items-center gap-1 font-medium text-[#FF8FA3] hover:text-white"
                      >
                        <Zap className="h-3 w-3" />
                        {ev.aiReply ? 'Balas ulang' : 'Balas kilat'}
                      </button>
                      <button
                        onClick={() => onGreetViewer(ev)}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <Volume2 className="h-3 w-3" />
                        Sapa
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => onGreetViewer(ev)}
                        className="inline-flex items-center gap-1 font-medium text-[#FF8FA3] hover:text-white"
                      >
                        <Volume2 className="h-3 w-3" />
                        Sapa
                      </button>
                      <button
                        onClick={() => onPinComment(ev)}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <Pin className="h-3 w-3" />
                        Sematkan
                      </button>
                      <button
                        onClick={() => onReadAloud(ev)}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <Volume2 className="h-3 w-3" />
                        Bacakan
                      </button>
                      <button
                        onClick={() => onMarkRead(ev.id)}
                        className="hover:text-white"
                      >
                        {ev.readByHuman ? 'Batal dibaca' : 'Sudah dibaca'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
