import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExpressionId,
  GiftAlertBanner,
  LiveEvent,
  LiveEventType,
  LiveGesture,
  LiveMode,
  LivePersona,
  StageCaption,
  TikTokConnectionStatus,
} from '../types/vtuber';
import { apiUrl, formatServerConnectionError } from '../utils/api';
import {
  createPcmStreamSession,
  getCachedClientPcm,
  mergeFloat32Chunks,
  PcmStreamSession,
  setCachedClientPcm,
  warmUpPcmAudio,
} from '../utils/pcmStreamPlayer';

interface UseTikTokLiveOptions {
  liveMode: LiveMode;
  persona: LivePersona;
  onApplyExpression: (exp: ExpressionId) => void;
  onTriggerGesture: (gesture: LiveGesture) => void;
}

export interface IncomingEventInput {
  type: LiveEventType;
  user: string;
  text: string;
  giftName?: string;
  coins?: number;
  repeatCount?: number;
  source?: 'webhook' | 'tiktok' | 'manual';
}

export interface TtsVoiceOption {
  id: string;
  voiceURI: string;
  name: string;
  lang: string;
  genderHint?: 'female' | 'male';
}

function makeVoiceKey(v: { voiceURI: string; lang: string; name: string }): string {
  return `${v.voiceURI}::${v.lang}::${v.name}`;
}

function inferVoiceGender(v: { name: string; voiceURI: string }): 'female' | 'male' | undefined {
  const hay = `${v.name} ${v.voiceURI}`.toLowerCase();
  if (
    /\b(female|woman|girl|wanita|perempuan|cewek|gadis|damayanti|siti|putri|ayu|sari|zira|hazel|susan|heera|kalpana|samantha|victoria|karen|moira|tessa|fiona|aria|jenny|ava|emma|olivia|sonia|libby|natasha|clara|nanami|kyoko|o-ren|haruka|ayumi|sayaka|idc-network|idc-local|id-id-x-idc|id-id-x-dfz)\b/.test(
      hay
    ) ||
    /(^|[^a-z])(female|wanita|perempuan)([^a-z]|$)/.test(hay)
  ) {
    return 'female';
  }
  if (
    /\b(male|man|boy|pria|laki|cowok|ardi|andika|budi|agus|rizky|david|mark|george|ravi|prabhat|daniel|alex|fred|oliver|thomas|ryan|guy|christopher|eric|andrew|brian|steffan|william|keita|otoya|ichiro|hattori|idd-network|idd-local|ide-network|ide-local|id-id-x-idd|id-id-x-ide)\b/.test(
      hay
    ) ||
    /(^|[^a-z])(male|pria)([^a-z]|$)/.test(hay)
  ) {
    return 'male';
  }
  return undefined;
}

interface AiReplyPayload {
  reply: string;
  expression: ExpressionId;
  gesture: LiveGesture;
}

const DEFAULT_TIKTOK_STATUS: TikTokConnectionStatus = {
  state: 'disconnected',
  username: '',
  viewerCount: 0,
  totalLikes: 0,
};

export function useTikTokLive({
  liveMode,
  persona,
  onApplyExpression,
  onTriggerGesture,
}: UseTikTokLiveOptions) {
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [serverRevision, setServerRevision] = useState(0);
  const [availableVoices, setAvailableVoices] = useState<TtsVoiceOption[]>([]);
  const [tiktokStatus, setTiktokStatus] = useState<TikTokConnectionStatus>(DEFAULT_TIKTOK_STATUS);
  const [activeGiftAlert, setActiveGiftAlert] = useState<GiftAlertBanner | null>(null);
  const [stageCaption, setStageCaption] = useState<StageCaption | null>(null);
  const [stats, setStats] = useState({
    totalCoins: 0,
    totalGifts: 0,
    totalComments: 0,
    totalInteractions: 0,
  });

  // Mutable ref polled by AvatarStage RAF loop for smooth 60fps AI lip-sync
  const aiSpeakingRef = useRef(false);
  const speakTimerRef = useRef<number | null>(null);
  const giftAlertTimerRef = useRef<number | null>(null);
  const captionTimerRef = useRef<number | null>(null);
  const processingRef = useRef(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const activePcmSessionRef = useRef<PcmStreamSession | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsCooldownUntilRef = useRef<number>(0);
  const speakGenRef = useRef(0);
  const activeProcessIdRef = useRef(0);
  const expressionResetTimerRef = useRef<number | null>(null);
  const expressionOwnerGenRef = useRef(0);
  const prefetchMapRef = useRef<Map<string, Promise<AiReplyPayload>>>(new Map());

  const personaRef = useRef(persona);
  const liveModeRef = useRef(liveMode);
  const eventsRef = useRef(events);
  const onApplyExpressionRef = useRef(onApplyExpression);
  const onTriggerGestureRef = useRef(onTriggerGesture);

  useEffect(() => {
    personaRef.current = persona;
  }, [persona]);
  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);
  useEffect(() => {
    onApplyExpressionRef.current = onApplyExpression;
  }, [onApplyExpression]);
  useEffect(() => {
    onTriggerGestureRef.current = onTriggerGesture;
  }, [onTriggerGesture]);

  const refreshVoices = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth || typeof synth.getVoices !== 'function') return;
      const list = synth.getVoices();
      if (!Array.isArray(list)) return;
      const scoreLang = (lang: string) => {
        const l = lang.toLowerCase();
        if (l.startsWith('id')) return 0;
        if (l.startsWith('ms')) return 1;
        if (l.startsWith('en')) return 2;
        if (l.startsWith('ja')) return 3;
        return 4;
      };
      const seen = new Set<string>();
      const normalized: TtsVoiceOption[] = [];
      for (const v of list) {
        if (!v) continue;
        const voiceURI = typeof v.voiceURI === 'string' ? v.voiceURI : '';
        const name = typeof v.name === 'string' ? v.name : voiceURI || 'Suara Perangkat';
        const lang = typeof v.lang === 'string' ? v.lang : '';
        const safeVoice = { voiceURI, name, lang };
        const id = makeVoiceKey(safeVoice);
        if (seen.has(id)) continue;
        seen.add(id);
        normalized.push({
          id,
          voiceURI,
          name,
          lang,
          genderHint: inferVoiceGender(safeVoice),
        });
      }
      normalized.sort((a, b) => {
        const diff = scoreLang(a.lang) - scoreLang(b.lang);
        if (diff !== 0) return diff;
        const nameDiff = a.name.localeCompare(b.name);
        if (nameDiff !== 0) return nameDiff;
        return a.lang.localeCompare(b.lang);
      });
      setAvailableVoices(normalized);
    } catch {
      // ignore on older WebViews
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    refreshVoices();
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const prevHandler = synth.onvoiceschanged;
      synth.onvoiceschanged = () => {
        refreshVoices();
        if (typeof prevHandler === 'function') {
          try {
            prevHandler.call(synth, new Event('voiceschanged'));
          } catch {
            // ignore
          }
        }
      };
      return () => {
        try {
          synth.onvoiceschanged = prevHandler ?? null;
        } catch {
          // ignore
        }
      };
    } catch {
      return undefined;
    }
  }, [refreshVoices]);

  const stopSpeaking = useCallback(() => {
    speakGenRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (speakTimerRef.current) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (activePcmSessionRef.current) {
      try {
        activePcmSessionRef.current.abort();
      } catch {
        // ignore PCM abort error
      }
      activePcmSessionRef.current = null;
    }
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.onended = null;
        activeAudioRef.current.onerror = null;
        activeAudioRef.current.onplay = null;
        activeAudioRef.current.pause();
        activeAudioRef.current.removeAttribute('src');
        activeAudioRef.current.load();
      } catch {
        // ignore audio cleanup error
      }
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      } catch {
        // ignore URL cleanup error
      }
      activeAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore on older WebViews
      }
    }
    aiSpeakingRef.current = false;
    setIsSpeaking(false);
  }, []);

  const cancelAutoExpressionReset = useCallback(() => {
    expressionOwnerGenRef.current += 1;
    if (expressionResetTimerRef.current !== null) {
      window.clearTimeout(expressionResetTimerRef.current);
      expressionResetTimerRef.current = null;
    }
  }, []);

  const applyAiExpression = useCallback((expr: ExpressionId): number => {
    if (expressionResetTimerRef.current !== null) {
      window.clearTimeout(expressionResetTimerRef.current);
      expressionResetTimerRef.current = null;
    }
    const nextGen = ++expressionOwnerGenRef.current;
    onApplyExpressionRef.current(expr);
    return nextGen;
  }, []);

  const scheduleExpressionReset = useCallback((ownerGen: number, delayMs = 1200) => {
    if (expressionOwnerGenRef.current !== ownerGen) return;
    if (expressionResetTimerRef.current !== null) {
      window.clearTimeout(expressionResetTimerRef.current);
    }
    expressionResetTimerRef.current = window.setTimeout(() => {
      expressionResetTimerRef.current = null;
      if (expressionOwnerGenRef.current !== ownerGen) return;
      if (aiSpeakingRef.current || processingRef.current) return;
      onApplyExpressionRef.current('neutral');
    }, delayMs);
  }, []);

  const showGiftAlert = useCallback((ev: LiveEvent) => {
    if (ev.type !== 'gift') return;
    if (giftAlertTimerRef.current) {
      window.clearTimeout(giftAlertTimerRef.current);
    }
    const repeat = ev.repeatCount || 1;
    const totalCoins = (ev.coins || 0) * repeat;
    setActiveGiftAlert({
      id: ev.id,
      user: ev.user,
      giftName: ev.giftName || 'Gift',
      repeatCount: repeat,
      totalCoins,
    });
    giftAlertTimerRef.current = window.setTimeout(() => {
      setActiveGiftAlert(null);
    }, 4500);
  }, []);

  const showCaption = useCallback((caption: StageCaption, durationMs = 6500) => {
    if (captionTimerRef.current) {
      window.clearTimeout(captionTimerRef.current);
    }
    setStageCaption(caption);
    if (durationMs > 0) {
      captionTimerRef.current = window.setTimeout(() => {
        setStageCaption((prev) => (prev?.id === caption.id ? null : prev));
      }, durationMs);
    }
  }, []);

  const speakWithDeviceTts = useCallback(
    (text: string, gen: number, rate: number, volume: number, fallbackMs: number): Promise<void> => {
      return new Promise((resolve) => {
        if (gen !== speakGenRef.current) {
          resolve();
          return;
        }
        const p = personaRef.current;

        const startFallbackLipSync = () => {
          if (gen !== speakGenRef.current) {
            resolve();
            return;
          }
          aiSpeakingRef.current = true;
          setIsSpeaking(true);
          speakTimerRef.current = window.setTimeout(() => {
            if (gen === speakGenRef.current) {
              aiSpeakingRef.current = false;
              setIsSpeaking(false);
            }
            resolve();
          }, fallbackMs);
        };

        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          startFallbackLipSync();
          return;
        }

        try {
          const utter = new SpeechSynthesisUtterance(text);
          const voices = window.speechSynthesis.getVoices();
          const selected = p.speechVoiceURI
            ? voices.find((v) => makeVoiceKey(v) === p.speechVoiceURI) ||
              voices.find((v) => v.voiceURI === p.speechVoiceURI)
            : undefined;
          const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
          const desiredGender = p.voiceGender || 'auto';
          const genderMatchedIdVoice =
            desiredGender !== 'auto'
              ? idVoices.find((v) => inferVoiceGender(v) === desiredGender)
              : undefined;
          const idVoice = genderMatchedIdVoice || idVoices[0];
          const chosenVoice = selected || idVoice;

          if (chosenVoice) {
            utter.voice = chosenVoice;
            utter.lang = chosenVoice.lang || 'id-ID';
          } else {
            utter.lang = 'id-ID';
          }

          utter.rate = rate;
          utter.pitch = Math.max(0.5, Math.min(2.0, p.speechPitch || 1.15));
          utter.volume = volume;

          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            if (speakTimerRef.current) {
              window.clearTimeout(speakTimerRef.current);
              speakTimerRef.current = null;
            }
            if (gen === speakGenRef.current) {
              aiSpeakingRef.current = false;
              setIsSpeaking(false);
            }
            resolve();
          };

          utter.onstart = () => {
            if (gen !== speakGenRef.current) return;
            aiSpeakingRef.current = true;
            setIsSpeaking(true);
          };
          utter.onend = finish;
          utter.onerror = finish;

          speakTimerRef.current = window.setTimeout(finish, fallbackMs + 3500);

          aiSpeakingRef.current = true;
          setIsSpeaking(true);
          window.speechSynthesis.speak(utter);
        } catch {
          startFallbackLipSync();
        }
      });
    },
    []
  );

  const speakText = useCallback(
    (text: string, forceTts = false): Promise<void> => {
      warmUpPcmAudio();
      return new Promise((resolve) => {
        stopSpeaking();
        const gen = speakGenRef.current;
        const p = personaRef.current;

        const rate = Math.max(0.5, Math.min(1.8, p.speechRate || 1.05));
        const volume = Math.max(0.1, Math.min(1.0, p.speechVolume ?? 1.0));
        const fallbackMs = Math.max(1400, Math.min(7000, (text.length * 68) / rate));

        const startFallbackLipSync = () => {
          if (gen !== speakGenRef.current) {
            resolve();
            return;
          }
          aiSpeakingRef.current = true;
          setIsSpeaking(true);
          speakTimerRef.current = window.setTimeout(() => {
            if (gen === speakGenRef.current) {
              aiSpeakingRef.current = false;
              setIsSpeaking(false);
            }
            resolve();
          }, fallbackMs);
        };

        const speakWithBrowserTts = () => {
          void speakWithDeviceTts(text, gen, rate, volume, fallbackMs).then(resolve);
        };

        if (!forceTts && !p.ttsEnabled) {
          startFallbackLipSync();
          return;
        }

        const aiVoice = typeof p.geminiTtsVoice === 'string' ? p.geminiTtsVoice.trim() : '';
        if (!aiVoice) {
          speakWithBrowserTts();
          return;
        }

        const styleDesc = p.ttsVoiceStyleDesc || '';
        const cachedSamples = getCachedClientPcm(aiVoice, styleDesc, text);
        if (cachedSamples && cachedSamples.length > 0) {
          void (async () => {
            const session = await createPcmStreamSession({
              volume,
              onStart: () => {
                if (gen === speakGenRef.current) {
                  aiSpeakingRef.current = true;
                  setIsSpeaking(true);
                }
              },
              onEnd: () => {
                if (gen === speakGenRef.current) {
                  aiSpeakingRef.current = false;
                  setIsSpeaking(false);
                }
              },
            });
            if (!session || gen !== speakGenRef.current) {
              session?.abort();
              speakWithBrowserTts();
              return;
            }
            activePcmSessionRef.current = session;
            session.pushSamples(cachedSamples);
            await session.finish();
            if (activePcmSessionRef.current === session) {
              activePcmSessionRef.current = null;
            }
            resolve();
          })();
          return;
        }

        // Skip Gemini TTS requests while cooling down from a 429/RESOURCE_EXHAUSTED response
        if (Date.now() < ttsCooldownUntilRef.current) {
          speakWithBrowserTts();
          return;
        }

        const isQuotaMessage = (msg?: string) =>
          typeof msg === 'string' &&
          /kuota|RESOURCE_EXHAUSTED|quota|rate.?limit|429/i.test(msg);

        class TtsQuotaError extends Error {
          retryAfterSec: number;
          constructor(message: string, retryAfterSec = 60) {
            super(message);
            this.name = 'TtsQuotaError';
            this.retryAfterSec = retryAfterSec;
          }
        }

        const streamGeminiTts = async (
          voice: string,
          controller: AbortController
        ): Promise<boolean> => {
          const [session, res] = await Promise.all([
            createPcmStreamSession({
              volume,
              onStart: () => {
                if (gen === speakGenRef.current) {
                  aiSpeakingRef.current = true;
                  setIsSpeaking(true);
                }
              },
              onEnd: () => {
                if (gen === speakGenRef.current) {
                  aiSpeakingRef.current = false;
                  setIsSpeaking(false);
                }
              },
            }),
            fetch(apiUrl('/api/tiktok-ai/tts-stream'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                text,
                voice,
                styleDesc,
              }),
            }),
          ]);

          if (!session) {
            controller.abort();
            return false;
          }
          if (gen !== speakGenRef.current || controller.signal.aborted) {
            session.abort();
            return false;
          }
          activePcmSessionRef.current = session;

          if (!res.ok || !res.body) {
            session.abort();
            if (activePcmSessionRef.current === session) {
              activePcmSessionRef.current = null;
            }
            const errData = (await res.json().catch(() => ({}))) as {
              error?: string;
              code?: string;
              retryAfterSec?: number;
            };
            const message = errData?.error || `TTS stream gagal (HTTP ${res.status}).`;
            if (
              res.status === 429 ||
              errData?.code === 'QUOTA_EXCEEDED' ||
              isQuotaMessage(message)
            ) {
              throw new TtsQuotaError(message, errData?.retryAfterSec);
            }
            throw new Error(message);
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          const cacheable = text.trim().length <= 180;
          const chunksToCache: Float32Array[] = [];
          let lineBuf = '';
          let receivedAudio = false;

          while (true) {
            if (gen !== speakGenRef.current || controller.signal.aborted) {
              try {
                await reader.cancel();
              } catch {
                // ignore cancel
              }
              session.abort();
              if (activePcmSessionRef.current === session) {
                activePcmSessionRef.current = null;
              }
              return true;
            }

            const { value, done } = await reader.read();
            if (done) break;
            lineBuf += decoder.decode(value, { stream: true });
            const lines = lineBuf.split('\n');
            lineBuf = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              let msg: {
                chunk?: string;
                error?: string;
                code?: string;
                retryAfterSec?: number;
                done?: boolean;
              };
              try {
                msg = JSON.parse(trimmed);
              } catch {
                continue;
              }
              if (msg.error) {
                session.abort();
                if (activePcmSessionRef.current === session) {
                  activePcmSessionRef.current = null;
                }
                if (msg.code === 'QUOTA_EXCEEDED' || isQuotaMessage(msg.error)) {
                  throw new TtsQuotaError(msg.error, msg.retryAfterSec);
                }
                throw new Error(msg.error);
              }
              if (msg.chunk) {
                const samples = session.pushBase64(msg.chunk);
                if (samples.length > 0) {
                  receivedAudio = true;
                  if (cacheable) chunksToCache.push(samples);
                }
              }
            }
          }

          if (lineBuf.trim()) {
            try {
              const tail = JSON.parse(lineBuf.trim()) as {
                chunk?: string;
                error?: string;
                code?: string;
                retryAfterSec?: number;
              };
              if (tail.error) {
                session.abort();
                if (activePcmSessionRef.current === session) {
                  activePcmSessionRef.current = null;
                }
                if (tail.code === 'QUOTA_EXCEEDED' || isQuotaMessage(tail.error)) {
                  throw new TtsQuotaError(tail.error, tail.retryAfterSec);
                }
                throw new Error(tail.error);
              }
              if (tail.chunk) {
                const samples = session.pushBase64(tail.chunk);
                if (samples.length > 0) {
                  receivedAudio = true;
                  if (cacheable) chunksToCache.push(samples);
                }
              }
            } catch (e) {
              if (e instanceof TtsQuotaError) throw e;
              if (e instanceof Error && !receivedAudio) throw e;
            }
          }

          if (!receivedAudio) {
            session.abort();
            if (activePcmSessionRef.current === session) {
              activePcmSessionRef.current = null;
            }
            return false;
          }

          if (cacheable && chunksToCache.length > 0) {
            setCachedClientPcm(voice, styleDesc, text, mergeFloat32Chunks(chunksToCache));
          }

          await session.finish();
          if (activePcmSessionRef.current === session) {
            activePcmSessionRef.current = null;
          }
          return true;
        };

        // Use server-side Gemini TTS (streaming PCM first when fastReplyMode is active)
        const controller = new AbortController();
        ttsAbortRef.current = controller;
        if (forceTts) {
          setIsSpeaking(true);
        }

        void (async () => {
          try {
            if (p.fastReplyMode !== false) {
              try {
                const streamed = await streamGeminiTts(aiVoice, controller);
                if (streamed || gen !== speakGenRef.current) {
                  if (streamed) {
                    ttsCooldownUntilRef.current = 0;
                    setAiError((prev) =>
                      prev && /kuota (suara|tts) gemini/i.test(prev) ? null : prev
                    );
                  }
                  resolve();
                  return;
                }
              } catch (streamErr) {
                if (controller.signal.aborted || gen !== speakGenRef.current) {
                  resolve();
                  return;
                }
                // Never fall through to unary /tts on quota errors (prevents burning 2x quota)
                if (streamErr instanceof TtsQuotaError) {
                  throw streamErr;
                }
              }
            }

            const res = await fetch(apiUrl('/api/tiktok-ai/tts'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                text,
                voice: aiVoice,
                styleDesc,
              }),
            });

            if (gen !== speakGenRef.current) {
              resolve();
              return;
            }

            const data = (await res.json().catch(() => ({}))) as {
              audioBase64?: string;
              mimeType?: string;
              error?: string;
              code?: string;
              retryAfterSec?: number;
            };
            if (!res.ok || !data?.audioBase64) {
              const message = data?.error || `TTS AI gagal (HTTP ${res.status}).`;
              if (
                res.status === 429 ||
                data?.code === 'QUOTA_EXCEEDED' ||
                isQuotaMessage(message)
              ) {
                throw new TtsQuotaError(message, data?.retryAfterSec);
              }
              throw new Error(message);
            }

            ttsCooldownUntilRef.current = 0;
            setAiError((prev) =>
              prev && /kuota (suara|tts) gemini/i.test(prev) ? null : prev
            );

            const binStr = window.atob(data.audioBase64);
            const bytes = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i++) {
              bytes[i] = binStr.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
            const url = URL.createObjectURL(blob);
            activeAudioUrlRef.current = url;

            const audio = new Audio(url);
            audio.volume = volume;
            activeAudioRef.current = audio;

            let settled = false;
            const cleanupAudio = () => {
              if (settled) return;
              settled = true;
              if (speakTimerRef.current) {
                window.clearTimeout(speakTimerRef.current);
                speakTimerRef.current = null;
              }
              if (activeAudioRef.current === audio) {
                activeAudioRef.current = null;
              }
              if (activeAudioUrlRef.current === url) {
                URL.revokeObjectURL(url);
                activeAudioUrlRef.current = null;
              } else {
                URL.revokeObjectURL(url);
              }
              if (gen === speakGenRef.current) {
                aiSpeakingRef.current = false;
                setIsSpeaking(false);
              }
              resolve();
            };

            audio.onplay = () => {
              if (gen !== speakGenRef.current) return;
              aiSpeakingRef.current = true;
              setIsSpeaking(true);
            };
            audio.onended = cleanupAudio;
            audio.onerror = () => {
              cleanupAudio();
            };

            // Safety timeout in case audio element stalls on older mobile WebViews
            speakTimerRef.current = window.setTimeout(cleanupAudio, Math.max(12000, fallbackMs + 8000));

            await audio.play();
          } catch (err) {
            if (controller.signal.aborted || gen !== speakGenRef.current) {
              resolve();
              return;
            }
            if (err instanceof TtsQuotaError) {
              const cooldownSec = Math.max(15, Math.min(300, Math.round(err.retryAfterSec || 60)));
              ttsCooldownUntilRef.current = Date.now() + cooldownSec * 1000;
              setAiError(
                `Kuota suara Gemini sedang penuh. Otomatis memakai suara perangkat selama ~${cooldownSec} detik agar suara live tetap berjalan.`
              );
              speakWithBrowserTts();
              return;
            }
            if (forceTts && err instanceof Error && err.message) {
              setAiError(`Suara AI beralih ke suara perangkat: ${err.message}`);
            }
            speakWithBrowserTts();
          } finally {
            if (ttsAbortRef.current === controller) {
              ttsAbortRef.current = null;
            }
          }
        })();
      });
    },
    [speakWithDeviceTts, stopSpeaking]
  );

  const previewVoice = useCallback(
    (sampleText?: string) => {
      warmUpPcmAudio();
      const p = personaRef.current;
      const customSample = sampleText?.trim();
      const text = customSample
        ? customSample
        : p.slogan?.trim()
          ? `Halo sob! Aku ${p.hostName || 'Aoi'}. ${p.slogan.trim()}`
          : `Halo semuanya! Aku ${p.hostName || 'Aoi'}, terima kasih banyak sudah mampir ke live hari ini!`;
      void speakText(text, true);
    },
    [speakText]
  );

  const buildRespondRequestBody = useCallback((ev: LiveEvent) => {
    const recentContext = eventsRef.current
      .filter((item) => item.status === 'done' && item.id !== ev.id)
      .slice(0, 3)
      .reverse()
      .map((item) => `${item.user}: ${item.text} -> ${item.aiReply || ''}`);

    const p = personaRef.current;
    return {
      eventType: ev.type,
      user: ev.user,
      text: ev.text,
      giftName: ev.giftName,
      coins: ev.coins,
      repeatCount: ev.repeatCount,
      hostName: p.hostName,
      style: p.style,
      topic: p.topic,
      slogan: p.slogan || '',
      comedyLevel: typeof p.comedyLevel === 'number' ? p.comedyLevel : 50,
      fastMode: p.fastReplyMode !== false,
      customInstruction: p.customInstruction,
      voiceGender: p.voiceGender || 'auto',
      recentContext,
    };
  }, []);

  const fetchAiReplyForEvent = useCallback(
    (ev: LiveEvent): Promise<AiReplyPayload> => {
      const existing = prefetchMapRef.current.get(ev.id);
      if (existing) return existing;

      const task = (async (): Promise<AiReplyPayload> => {
        const payload = buildRespondRequestBody(ev);
        const doFetch = async () => {
          return fetch(apiUrl('/api/tiktok-ai/respond'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
        };

        let res: Response;
        try {
          res = await doFetch();
        } catch {
          // Retry once after brief 900ms delay in case of transient mobile connection blip
          try {
            await new Promise((resolve) => setTimeout(resolve, 900));
            res = await doFetch();
          } catch {
            throw new Error(formatServerConnectionError());
          }
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Gagal menghubungi AI (HTTP ${res.status}).`);
        }

        return {
          reply: data.reply,
          expression: data.expression || 'happy',
          gesture: data.gesture || 'nod',
        };
      })();

      prefetchMapRef.current.set(ev.id, task);
      return task;
    },
    [buildRespondRequestBody]
  );

  const pickNextQueuedEvent = useCallback((excludeId?: string): LiveEvent | null => {
    const queued = eventsRef.current.filter((e) => e.status === 'queued' && e.id !== excludeId);
    if (queued.length === 0) return null;
    const getPriority = (type: LiveEventType): number => {
      if (type === 'gift') return 4;
      if (type === 'comment') return 3;
      if (type === 'follow' || type === 'share') return 2;
      return 1;
    };
    const sorted = [...queued].sort((a, b) => {
      const diff = getPriority(b.type) - getPriority(a.type);
      if (diff !== 0) return diff;
      return a.timestamp - b.timestamp;
    });
    return sorted[0] ?? null;
  }, []);

  const processEventWithAi = useCallback(
    async (ev: LiveEvent, options?: { interrupt?: boolean }) => {
      if (options?.interrupt) {
        stopSpeaking();
        prefetchMapRef.current.delete(ev.id);
      } else if (processingRef.current) {
        return;
      }

      const procId = ++activeProcessIdRef.current;
      processingRef.current = true;
      setIsAiBusy(true);
      setAiError(null);

      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, status: 'processing' } : item))
      );

      const p = personaRef.current;
      const aiVoice = typeof p.geminiTtsVoice === 'string' ? p.geminiTtsVoice.trim() : '';
      const styleDesc = p.ttsVoiceStyleDesc || '';
      const canUseSingleHopStream =
        !prefetchMapRef.current.has(ev.id) &&
        p.fastReplyMode !== false &&
        p.ttsEnabled &&
        Boolean(aiVoice) &&
        Date.now() >= ttsCooldownUntilRef.current;

      const scheduleNextPrefetch = () => {
        const latestPersona = personaRef.current;
        if (latestPersona.fastReplyMode !== false && latestPersona.autoReply && liveModeRef.current === 'ai') {
          const nextEv = pickNextQueuedEvent(ev.id);
          if (nextEv && !prefetchMapRef.current.has(nextEv.id)) {
            void fetchAiReplyForEvent(nextEv).catch(() => {
              prefetchMapRef.current.delete(nextEv.id);
            });
          }
        }
      };

      try {
        if (canUseSingleHopStream) {
          stopSpeaking();
          const gen = speakGenRef.current;
          const controller = new AbortController();
          ttsAbortRef.current = controller;

          const rate = Math.max(0.5, Math.min(1.8, p.speechRate || 1.05));
          const volume = Math.max(0.1, Math.min(1.0, p.speechVolume ?? 1.0));

          const sessionPromise = createPcmStreamSession({
            volume,
            onStart: () => {
              if (gen === speakGenRef.current) {
                aiSpeakingRef.current = true;
                setIsSpeaking(true);
              }
            },
            onEnd: () => {
              if (gen === speakGenRef.current) {
                aiSpeakingRef.current = false;
                setIsSpeaking(false);
              }
            },
          });

          try {
            const res = await fetch(apiUrl('/api/tiktok-ai/respond-and-tts-stream'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                ...buildRespondRequestBody(ev),
                ttsEnabled: true,
                ttsVoice: aiVoice,
                ttsStyleDesc: styleDesc,
              }),
            });

            if (activeProcessIdRef.current !== procId || gen !== speakGenRef.current) {
              const s = await sessionPromise;
              s?.abort();
              return;
            }

            if (!res.ok || !res.body) {
              const s = await sessionPromise;
              s?.abort();
              const errData = (await res.json().catch(() => ({}))) as { error?: string };
              throw new Error(errData.error || `Gagal menghubungi AI (HTTP ${res.status}).`);
            }

            const session = await sessionPromise;
            if (session && gen === speakGenRef.current) {
              activePcmSessionRef.current = session;
            }

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let lineBuf = '';
            let metaPayload: AiReplyPayload | null = null;
            let exprGen = 0;
            let receivedAudio = false;
            let ttsQuotaHandled = false;
            let ttsFailedAfterMeta = false;
            const chunksToCache: Float32Array[] = [];

            const handleLine = (trimmed: string) => {
              let msg: {
                meta?: { reply?: string; expression?: ExpressionId; gesture?: LiveGesture };
                chunk?: string;
                done?: boolean;
                ttsSkipped?: boolean;
                ttsQuota?: { code?: string; retryAfterSec?: number; error?: string };
                ttsError?: string;
              };
              try {
                msg = JSON.parse(trimmed);
              } catch {
                return;
              }

              if (msg.meta?.reply && !metaPayload) {
                const reply = msg.meta.reply;
                const expr = msg.meta.expression || 'happy';
                const gesture = msg.meta.gesture || 'nod';
                metaPayload = { reply, expression: expr, gesture };

                setEvents((prev) =>
                  prev.map((item) =>
                    item.id === ev.id
                      ? {
                          ...item,
                          status: 'done',
                          aiReply: reply,
                          aiExpression: expr,
                          aiGesture: gesture,
                        }
                      : item
                  )
                );

                exprGen = applyAiExpression(expr);
                onTriggerGestureRef.current(gesture);
                showCaption({
                  id: `ai-${ev.id}`,
                  label: `${p.hostName} (AI) · ${ev.user}`,
                  text: reply,
                  kind: 'ai',
                });
                scheduleNextPrefetch();
              }

              if (msg.chunk && session && gen === speakGenRef.current) {
                const samples = session.pushBase64(msg.chunk);
                if (samples.length > 0) {
                  receivedAudio = true;
                  if (metaPayload && metaPayload.reply.trim().length <= 180) {
                    chunksToCache.push(samples);
                  }
                }
              }

              if (msg.ttsQuota) {
                ttsQuotaHandled = true;
                const cooldownSec = Math.max(
                  15,
                  Math.min(300, Math.round(msg.ttsQuota.retryAfterSec || 60))
                );
                ttsCooldownUntilRef.current = Date.now() + cooldownSec * 1000;
                setAiError(
                  `Kuota suara Gemini sedang penuh. Otomatis memakai suara perangkat selama ~${cooldownSec} detik agar suara live tetap berjalan.`
                );
              } else if (msg.ttsError) {
                ttsFailedAfterMeta = true;
              }
            };

            while (true) {
              if (
                activeProcessIdRef.current !== procId ||
                gen !== speakGenRef.current ||
                controller.signal.aborted
              ) {
                try {
                  await reader.cancel();
                } catch {
                  // ignore
                }
                session?.abort();
                if (activePcmSessionRef.current === session) {
                  activePcmSessionRef.current = null;
                }
                return;
              }

              const { value, done } = await reader.read();
              if (done) break;
              lineBuf += decoder.decode(value, { stream: true });
              const lines = lineBuf.split('\n');
              lineBuf = lines.pop() ?? '';
              for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed) handleLine(trimmed);
              }
            }

            if (lineBuf.trim()) {
              handleLine(lineBuf.trim());
            }

            if (ttsAbortRef.current === controller) {
              ttsAbortRef.current = null;
            }

            const resolvedMeta = metaPayload as AiReplyPayload | null;
            if (!resolvedMeta) {
              session?.abort();
              if (activePcmSessionRef.current === session) {
                activePcmSessionRef.current = null;
              }
              throw new Error('Respons streaming AI kosong.');
            }

            if (receivedAudio && session) {
              ttsCooldownUntilRef.current = 0;
              setAiError((prev) =>
                prev && /kuota (suara|tts) gemini/i.test(prev) ? null : prev
              );
              if (chunksToCache.length > 0 && resolvedMeta.reply.trim().length <= 180) {
                setCachedClientPcm(
                  aiVoice,
                  styleDesc,
                  resolvedMeta.reply,
                  mergeFloat32Chunks(chunksToCache)
                );
              }
              await session.finish();
              if (activePcmSessionRef.current === session) {
                activePcmSessionRef.current = null;
              }
            } else {
              session?.abort();
              if (activePcmSessionRef.current === session) {
                activePcmSessionRef.current = null;
              }
              if (ttsQuotaHandled || ttsFailedAfterMeta) {
                const fallbackMs = Math.max(
                  1400,
                  Math.min(7000, (resolvedMeta.reply.length * 68) / rate)
                );
                await speakWithDeviceTts(resolvedMeta.reply, gen, rate, volume, fallbackMs);
              } else {
                await speakText(resolvedMeta.reply);
              }
            }

            if (activeProcessIdRef.current === procId && resolvedMeta.expression !== 'neutral') {
              scheduleExpressionReset(exprGen, 1200);
            }
            return;
          } finally {
            if (ttsAbortRef.current === controller) {
              ttsAbortRef.current = null;
            }
          }
        }

        const { reply, expression: expr, gesture } = await fetchAiReplyForEvent(ev);
        prefetchMapRef.current.delete(ev.id);
        if (activeProcessIdRef.current !== procId) return;

        setEvents((prev) =>
          prev.map((item) =>
            item.id === ev.id
              ? {
                  ...item,
                  status: 'done',
                  aiReply: reply,
                  aiExpression: expr,
                  aiGesture: gesture,
                }
              : item
          )
        );

        const exprGen = applyAiExpression(expr);
        onTriggerGestureRef.current(gesture);
        showCaption({
          id: `ai-${ev.id}`,
          label: `${p.hostName} (AI) · ${ev.user}`,
          text: reply,
          kind: 'ai',
        });

        // Pipeline optimization: pre-fetch next queued viewer interaction while current reply speaks
        scheduleNextPrefetch();

        await speakText(reply);
        if (activeProcessIdRef.current === procId && expr !== 'neutral') {
          scheduleExpressionReset(exprGen, 1200);
        }
      } catch (err) {
        prefetchMapRef.current.delete(ev.id);
        if (activeProcessIdRef.current !== procId) return;
        const msg = err instanceof Error ? err.message : 'Gagal memproses balasan AI.';
        setAiError(msg);
        setEvents((prev) =>
          prev.map((item) => (item.id === ev.id ? { ...item, status: 'error' } : item))
        );
      } finally {
        if (activeProcessIdRef.current === procId) {
          processingRef.current = false;
          setIsAiBusy(false);
        }
      }
    },
    [
      applyAiExpression,
      buildRespondRequestBody,
      fetchAiReplyForEvent,
      pickNextQueuedEvent,
      scheduleExpressionReset,
      showCaption,
      speakText,
      speakWithDeviceTts,
      stopSpeaking,
    ]
  );

  const enqueueEvent = useCallback(
    (input: IncomingEventInput) => {
      const repeat = input.repeatCount || 1;
      const coins = input.coins || 0;
      const ev: LiveEvent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: input.type,
        user: input.user.trim() || 'Penonton',
        text:
          input.text.trim() ||
          (input.type === 'gift'
            ? `Mengirim ${input.giftName || 'Gift'} x${repeat}`
            : input.type === 'follow'
              ? 'Mulai mengikuti host'
              : input.type === 'share'
                ? 'Membagikan live stream'
                : input.type === 'like'
                  ? 'Mengirim banyak like'
                  : 'Bergabung ke live stream'),
        giftName: input.giftName,
        coins: input.type === 'gift' ? coins : undefined,
        repeatCount: input.type === 'gift' ? repeat : undefined,
        timestamp: Date.now(),
        source: input.source || 'manual',
        status: liveModeRef.current === 'ai' ? 'queued' : 'done',
      };

      setEvents((prev) => [ev, ...prev].slice(0, 60));
      setStats((prev) => ({
        totalCoins: prev.totalCoins + (ev.type === 'gift' ? coins * repeat : 0),
        totalGifts: prev.totalGifts + (ev.type === 'gift' ? repeat : 0),
        totalComments: prev.totalComments + (ev.type === 'comment' ? 1 : 0),
        totalInteractions: prev.totalInteractions + 1,
      }));

      if (ev.type === 'gift') {
        showGiftAlert(ev);
        onTriggerGestureRef.current('bounce');
        if (liveModeRef.current === 'human') {
          onApplyExpressionRef.current('surprised');
        }
      }

      return ev;
    },
    [showGiftAlert]
  );

  // Automatic priority queue runner for Mode AI:
  // Gift > Comment > Follow/Share > Like/Join
  useEffect(() => {
    if (liveMode !== 'ai' || !persona.autoReply || isAiBusy || processingRef.current) {
      return;
    }
    const queued = events.filter((e) => e.status === 'queued');
    if (queued.length === 0) return;

    const getPriority = (type: LiveEventType): number => {
      if (type === 'gift') return 4;
      if (type === 'comment') return 3;
      if (type === 'follow' || type === 'share') return 2;
      return 1;
    };

    // Trim low-priority like/join bursts aggressively in fast mode so comments & gifts stay instant
    const burstLimit = persona.fastReplyMode !== false ? 2 : 4;
    if (queued.length > burstLimit) {
      const staleLowIds = new Set(
        queued
          .filter((e) => e.type === 'like' || e.type === 'join')
          .slice(0, queued.length - (persona.fastReplyMode !== false ? 1 : 3))
          .map((e) => e.id)
      );
      if (staleLowIds.size > 0) {
        setEvents((prev) =>
          prev.map((e) => (staleLowIds.has(e.id) ? { ...e, status: 'done' } : e))
        );
        return;
      }
    }

    // Pick highest priority; within same priority, pick oldest event first
    const sorted = [...queued].sort((a, b) => {
      const diff = getPriority(b.type) - getPriority(a.type);
      if (diff !== 0) return diff;
      return a.timestamp - b.timestamp;
    });
    processEventWithAi(sorted[0]);
  }, [events, liveMode, persona.autoReply, persona.fastReplyMode, isAiBusy, processEventWithAi]);

  // Stop AI TTS immediately when switching to Human mode; warm up AudioContext when entering AI mode
  useEffect(() => {
    if (liveMode === 'human') {
      stopSpeaking();
    } else {
      warmUpPcmAudio();
    }
  }, [liveMode, stopSpeaking]);

  // Subscribe to real-time SSE TikTok Live event bridge & direct username stream
  useEffect(() => {
    const key = persona.roomKey?.trim();
    if (!key || key.length < 8) return;

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const syncStatus = () => {
      setSseConnected(true);
      fetch(apiUrl(`/api/tiktok-live/status?roomKey=${encodeURIComponent(key)}`), {
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: TikTokConnectionStatus | null) => {
          if (!data) return;
          setTiktokStatus({
            state: data.state || 'disconnected',
            username: data.username || '',
            roomId: data.roomId,
            viewerCount: Number(data.viewerCount) || 0,
            totalLikes: Number(data.totalLikes) || 0,
            error: data.error,
            connectedAt: data.connectedAt,
          });
        })
        .catch(() => {
          // ignore transient status sync failure
        });
    };

    try {
      es = new EventSource(apiUrl(`/api/tiktok-live/stream?roomKey=${encodeURIComponent(key)}`));
      es.onopen = () => {
        syncStatus();
      };
      es.addEventListener('connected', () => {
        syncStatus();
      });
      es.addEventListener('status', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data) as TikTokConnectionStatus;
          setTiktokStatus({
            state: data.state || 'disconnected',
            username: data.username || '',
            roomId: data.roomId,
            viewerCount: Number(data.viewerCount) || 0,
            totalLikes: Number(data.totalLikes) || 0,
            error: data.error,
            connectedAt: data.connectedAt,
          });
        } catch {
          // ignore malformed status chunk
        }
      });
      es.addEventListener('metrics', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            viewerCount?: number;
            totalLikes?: number;
          };
          setTiktokStatus((prev) => ({
            ...prev,
            viewerCount:
              typeof data.viewerCount === 'number' ? data.viewerCount : prev.viewerCount,
            totalLikes: typeof data.totalLikes === 'number' ? data.totalLikes : prev.totalLikes,
          }));
        } catch {
          // ignore malformed metrics chunk
        }
      });
      es.addEventListener('live', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data);
          enqueueEvent({
            type: data.type,
            user: data.user,
            text: data.text,
            giftName: data.giftName,
            coins: data.coins,
            repeatCount: data.repeatCount,
            source: data.source === 'tiktok' ? 'tiktok' : 'webhook',
          });
        } catch {
          // ignore malformed SSE chunk
        }
      });
      es.onerror = () => {
        setSseConnected(false);
        // If EventSource enters closed state, schedule auto-reconnect attempt
        if (es?.readyState === 2) {
          if (reconnectTimer) window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(() => {
            setServerRevision((r) => r + 1);
          }, 3500);
        }
      };
    } catch {
      setSseConnected(false);
    }

    // Auto-reconnect when user returns to Chrome tab or regains internet
    const handleWakeup = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        setServerRevision((r) => r + 1);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleWakeup);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleWakeup);
    }

    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleWakeup);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleWakeup);
      }
      es?.close();
      setSseConnected(false);
    };
  }, [persona.roomKey, serverRevision, enqueueEvent]);

  const connectByUsername = useCallback(async (rawUsername: string) => {
    warmUpPcmAudio();
    const key = personaRef.current.roomKey?.trim();
    const cleaned = rawUsername.trim();
    if (!key || !cleaned) return;

    setTiktokStatus({
      state: 'connecting',
      username: cleaned.replace(/^@+/, '').toLowerCase(),
      viewerCount: 0,
      totalLikes: 0,
    });

    try {
      const res = await fetch(apiUrl('/api/tiktok-live/connect'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomKey: key, username: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTiktokStatus({
          state: 'error',
          username: cleaned.replace(/^@+/, '').toLowerCase(),
          viewerCount: 0,
          totalLikes: 0,
          error: data.error || 'Gagal menghubungkan ke TikTok Live.',
        });
        return;
      }
      if (data.status) {
        setTiktokStatus(data.status);
      }
    } catch {
      setTiktokStatus({
        state: 'error',
        username: cleaned.replace(/^@+/, '').toLowerCase(),
        viewerCount: 0,
        totalLikes: 0,
        error: formatServerConnectionError(),
      });
    }
  }, []);

  const disconnectTikTok = useCallback(async () => {
    const key = personaRef.current.roomKey?.trim();
    if (!key) return;
    setTiktokStatus(DEFAULT_TIKTOK_STATUS);
    try {
      await fetch(apiUrl('/api/tiktok-live/disconnect'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomKey: key }),
      });
    } catch {
      // ignore disconnect network failure
    }
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
      cancelAutoExpressionReset();
      if (giftAlertTimerRef.current) window.clearTimeout(giftAlertTimerRef.current);
      if (captionTimerRef.current) window.clearTimeout(captionTimerRef.current);
    };
  }, [cancelAutoExpressionReset, stopSpeaking]);

  const replyManuallyWithAi = useCallback(
    (ev: LiveEvent) => {
      warmUpPcmAudio();
      void processEventWithAi(ev, { interrupt: true });
    },
    [processEventWithAi]
  );

  const speakCustomMessage = useCallback(
    (
      rawText: string,
      options?: {
        targetUser?: string;
        expression?: ExpressionId;
        gesture?: LiveGesture;
      }
    ) => {
      warmUpPcmAudio();
      const cleaned = rawText.trim();
      if (!cleaned) return;
      const p = personaRef.current;
      const expr = options?.expression ?? 'happy';
      const gesture = options?.gesture ?? 'wave';
      const exprGen = applyAiExpression(expr);
      onTriggerGestureRef.current(gesture);
      showCaption({
        id: `host-${Date.now()}`,
        label: options?.targetUser
          ? `${p.hostName || 'Host'} → ${options.targetUser}`
          : `${p.hostName || 'Host'} · Live`,
        text: cleaned,
        kind: 'ai',
      });
      void speakText(cleaned, true).then(() => {
        if (expr !== 'neutral') {
          scheduleExpressionReset(exprGen, 1200);
        }
      });
    },
    [applyAiExpression, scheduleExpressionReset, showCaption, speakText]
  );

  const greetViewer = useCallback(
    (ev: LiveEvent) => {
      const p = personaRef.current;
      const sloganTail = p.slogan?.trim() ? ` ${p.slogan.trim()}` : '';
      const msg =
        ev.type === 'gift'
          ? `Terima kasih banyak ${ev.user} buat ${ev.giftName || 'gift'}-nya, semoga makin berkah!`
          : `Halo ${ev.user}, selamat datang di live, makasih udah mampir!${sloganTail}`;
      speakCustomMessage(msg, {
        targetUser: ev.user,
        expression: ev.type === 'gift' ? 'surprised' : 'happy',
        gesture: ev.type === 'gift' ? 'bounce' : 'wave',
      });
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, readByHuman: true } : item))
      );
    },
    [speakCustomMessage]
  );

  const pinCommentToStage = useCallback(
    (ev: LiveEvent) => {
      showCaption(
        {
          id: `pin-${ev.id}`,
          label: ev.type === 'gift' ? `Gift dari ${ev.user}` : `Komentar · ${ev.user}`,
          text: ev.text,
          kind: 'pinned',
        },
        0 // Stay pinned until dismissed or replaced
      );
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, readByHuman: true } : item))
      );
    },
    [showCaption]
  );

  const readEventAloud = useCallback(
    (ev: LiveEvent) => {
      const sentence =
        ev.type === 'gift'
          ? `Terima kasih ${ev.user} sudah mengirim ${ev.giftName || 'gift'} sebanyak ${ev.repeatCount || 1}.`
          : `${ev.user} berkata: ${ev.text}`;
      speakText(sentence, true);
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, readByHuman: true } : item))
      );
    },
    [speakText]
  );

  const markEventRead = useCallback((id: string) => {
    setEvents((prev) =>
      prev.map((item) => (item.id === id ? { ...item, readByHuman: !item.readByHuman } : item))
    );
  }, []);

  const clearCaption = useCallback(() => {
    if (captionTimerRef.current) window.clearTimeout(captionTimerRef.current);
    setStageCaption(null);
  }, []);

  const clearEvents = useCallback(() => {
    stopSpeaking();
    prefetchMapRef.current.clear();
    setEvents([]);
    setStageCaption(null);
    setActiveGiftAlert(null);
    setStats({ totalCoins: 0, totalGifts: 0, totalComments: 0, totalInteractions: 0 });
  }, [stopSpeaking]);

  const reconnectServer = useCallback(() => {
    setServerRevision((r) => r + 1);
  }, []);

  return {
    events,
    stats,
    isAiBusy,
    isSpeaking,
    aiError,
    sseConnected,
    availableVoices,
    tiktokStatus,
    activeGiftAlert,
    stageCaption,
    aiSpeakingRef,
    refreshVoices,
    previewVoice,
    connectByUsername,
    disconnectTikTok,
    reconnectServer,
    enqueueEvent,
    replyManuallyWithAi,
    speakCustomMessage,
    greetViewer,
    pinCommentToStage,
    readEventAloud,
    markEventRead,
    clearCaption,
    clearEvents,
    stopSpeaking,
    cancelAutoExpressionReset,
    clearAiError: () => setAiError(null),
  };
}
