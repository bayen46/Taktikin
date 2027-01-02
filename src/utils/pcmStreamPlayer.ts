// Ultra-low-latency 24 kHz mono PCM streaming audio player using AudioWorklet + Web Audio fallback

const TARGET_SAMPLE_RATE = 24000;
const PREBUFFER_MS = 22; // ~22ms jitter buffer (528 samples @ 24kHz) before starting playback
const REBUFFER_MS = 18;
const MAX_CACHED_TEXT_LEN = 180;
const MAX_CACHED_CLIPS = 24;
const MAX_CACHED_SAMPLES = TARGET_SAMPLE_RATE * 14; // Up to 14s per cached clip

const WORKLET_PROCESSOR_NAME = 'taktikin-pcm-stream-processor';

const WORKLET_CODE = `
class TaktikinPcmStreamProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunks = [];
    this.queuedSamples = 0;
    this.playing = false;
    this.streamEnded = false;
    this.startedNotified = false;
    this.drainedNotified = false;
    this.readFrac = 0;
    this.step = 24000 / sampleRate;
    this.prebufferSamples = Math.round(24000 * ${PREBUFFER_MS / 1000});
    this.rebufferSamples = Math.round(24000 * ${REBUFFER_MS / 1000});

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'push' && msg.samples instanceof Float32Array) {
        if (msg.samples.length === 0) return;
        this.chunks.push({ data: msg.samples, offset: 0 });
        this.queuedSamples += msg.samples.length;
        this.drainedNotified = false;
        if (!this.playing && (this.queuedSamples >= this.prebufferSamples || this.streamEnded)) {
          this.playing = true;
          if (!this.startedNotified) {
            this.startedNotified = true;
            this.port.postMessage({ type: 'started' });
          }
        }
      } else if (msg.type === 'finish') {
        this.streamEnded = true;
        if (!this.playing && this.queuedSamples > 0) {
          this.playing = true;
          if (!this.startedNotified) {
            this.startedNotified = true;
            this.port.postMessage({ type: 'started' });
          }
        } else if (this.queuedSamples <= 0 && !this.drainedNotified) {
          this.playing = false;
          this.drainedNotified = true;
          this.port.postMessage({ type: 'drained' });
        }
      } else if (msg.type === 'clear') {
        this.chunks = [];
        this.queuedSamples = 0;
        this.playing = false;
        this.streamEnded = false;
        this.startedNotified = false;
        this.drainedNotified = false;
        this.readFrac = 0;
      }
    };
  }

  consumeSampleFast() {
    if (this.chunks.length === 0) return null;
    const head = this.chunks[0];
    const sample = head.data[head.offset++];
    this.queuedSamples--;
    if (head.offset >= head.data.length) {
      this.chunks.shift();
    }
    return sample;
  }

  peekTwoSamples() {
    if (this.chunks.length === 0) return null;
    const head = this.chunks[0];
    const s0 = head.data[head.offset];
    let s1 = s0;
    if (head.offset + 1 < head.data.length) {
      s1 = head.data[head.offset + 1];
    } else if (this.chunks.length > 1) {
      s1 = this.chunks[1].data[this.chunks[1].offset];
    }
    return [s0, s1];
  }

  advanceBy(intSteps) {
    let left = intSteps;
    while (left > 0 && this.chunks.length > 0) {
      const head = this.chunks[0];
      const avail = head.data.length - head.offset;
      if (left < avail) {
        head.offset += left;
        this.queuedSamples -= left;
        left = 0;
      } else {
        this.chunks.shift();
        this.queuedSamples -= avail;
        left -= avail;
      }
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const ch0 = output[0];
    const frameCount = ch0.length;

    if (!this.playing) {
      ch0.fill(0);
    } else if (Math.abs(this.step - 1) < 1e-6) {
      let i = 0;
      while (i < frameCount) {
        const s = this.consumeSampleFast();
        if (s === null) break;
        ch0[i++] = s;
      }
      if (i < frameCount) {
        ch0.fill(0, i);
        if (this.streamEnded) {
          this.playing = false;
          if (!this.drainedNotified) {
            this.drainedNotified = true;
            this.port.postMessage({ type: 'drained' });
          }
        } else {
          // Wait briefly for next network chunk to refill jitter buffer
          this.playing = false;
          this.prebufferSamples = this.rebufferSamples;
        }
      }
    } else {
      let i = 0;
      while (i < frameCount) {
        const pair = this.peekTwoSamples();
        if (!pair) break;
        ch0[i++] = pair[0] + (pair[1] - pair[0]) * this.readFrac;
        this.readFrac += this.step;
        if (this.readFrac >= 1) {
          const adv = Math.floor(this.readFrac);
          this.readFrac -= adv;
          this.advanceBy(adv);
        }
      }
      if (i < frameCount) {
        ch0.fill(0, i);
        if (this.streamEnded) {
          this.playing = false;
          if (!this.drainedNotified) {
            this.drainedNotified = true;
            this.port.postMessage({ type: 'drained' });
          }
        } else {
          this.playing = false;
          this.prebufferSamples = this.rebufferSamples;
        }
      }
    }

    for (let c = 1; c < output.length; c++) {
      output[c].set(ch0);
    }
    return true;
  }
}

registerProcessor('${WORKLET_PROCESSOR_NAME}', TaktikinPcmStreamProcessor);
`;

let sharedAudioCtx: AudioContext | null = null;
const workletLoadMap = new WeakMap<AudioContext, Promise<boolean>>();
const clientPcmCache = new Map<string, Float32Array>();

export function makeClientPcmCacheKey(voice: string, styleDesc: string, text: string): string {
  return `${voice}|${styleDesc}|${text.trim().toLowerCase()}`;
}

export function getCachedClientPcm(
  voice: string,
  styleDesc: string,
  text: string
): Float32Array | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_CACHED_TEXT_LEN) return null;
  const key = makeClientPcmCacheKey(voice, styleDesc, trimmed);
  const hit = clientPcmCache.get(key);
  if (!hit) return null;
  // Refresh LRU order
  clientPcmCache.delete(key);
  clientPcmCache.set(key, hit);
  return hit;
}

export function setCachedClientPcm(
  voice: string,
  styleDesc: string,
  text: string,
  samples: Float32Array
): void {
  const trimmed = text.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_CACHED_TEXT_LEN ||
    samples.length === 0 ||
    samples.length > MAX_CACHED_SAMPLES
  ) {
    return;
  }
  const key = makeClientPcmCacheKey(voice, styleDesc, trimmed);
  if (clientPcmCache.size >= MAX_CACHED_CLIPS) {
    const oldest = clientPcmCache.keys().next().value;
    if (oldest) clientPcmCache.delete(oldest);
  }
  clientPcmCache.set(key, samples);
}

export function mergeFloat32Chunks(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

export function getSharedPcmAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  try {
    sharedAudioCtx = new AudioCtx({
      sampleRate: TARGET_SAMPLE_RATE,
      latencyHint: 'interactive',
    });
  } catch {
    try {
      sharedAudioCtx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      try {
        sharedAudioCtx = new AudioCtx();
      } catch {
        sharedAudioCtx = null;
      }
    }
  }
  return sharedAudioCtx;
}

function ensureWorkletLoaded(ctx: AudioContext): Promise<boolean> {
  const existing = workletLoadMap.get(ctx);
  if (existing) return existing;

  const task = (async () => {
    if (!ctx.audioWorklet || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return false;
    }
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }
    }
  })();

  workletLoadMap.set(ctx, task);
  return task;
}

/**
 * Call inside any user gesture (button tap, toggle, send) so Android WebView / mobile Chrome
 * unlocks the 24 kHz AudioContext and compiles the AudioWorklet module ahead of time.
 */
export function warmUpPcmAudio(): void {
  const ctx = getSharedPcmAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    // 1-sample silent unlock buffer for stricter mobile WebViews
    const buf = ctx.createBuffer(1, 1, ctx.sampleRate || TARGET_SAMPLE_RATE);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(0);
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore unlock failure outside gesture
  }

  void ensureWorkletLoaded(ctx);
}

export function decodePcm16Base64(
  b64: string,
  carryRef: { value: number | null }
): Float32Array {
  const bin = window.atob(b64);
  const totalLen = bin.length + (carryRef.value !== null ? 1 : 0);
  const usableBytes = totalLen - (totalLen % 2);
  if (usableBytes <= 0) {
    if (bin.length === 1 && carryRef.value === null) {
      carryRef.value = bin.charCodeAt(0);
    }
    return new Float32Array(0);
  }

  const byteBuf = new Uint8Array(usableBytes);
  let offset = 0;
  if (carryRef.value !== null) {
    byteBuf[0] = carryRef.value;
    offset = 1;
    carryRef.value = null;
  }
  const copyCount = usableBytes - offset;
  for (let i = 0; i < copyCount; i++) {
    byteBuf[offset + i] = bin.charCodeAt(i);
  }
  if (copyCount < bin.length) {
    carryRef.value = bin.charCodeAt(copyCount);
  }

  const sampleCount = usableBytes / 2;
  const view = new DataView(byteBuf.buffer);
  const floatSamples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floatSamples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floatSamples;
}

export interface PcmStreamSession {
  pushBase64: (b64: string) => Float32Array;
  pushSamples: (samples: Float32Array) => void;
  finish: () => Promise<boolean>;
  abort: () => void;
}

export async function createPcmStreamSession({
  volume,
  onStart,
  onEnd,
}: {
  volume: number;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<PcmStreamSession | null> {
  const ctx = getSharedPcmAudioContext();
  if (!ctx) return null;

  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  const useWorklet = await ensureWorkletLoaded(ctx);
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.05, Math.min(1.0, volume));
  gain.connect(ctx.destination);

  const carryRef: { value: number | null } = { value: null };
  let aborted = false;
  let pushedAny = false;
  let totalSamplesPushed = 0;
  let playbackStartedAt = 0;
  let startNotified = false;
  let endNotified = false;

  const notifyStart = () => {
    if (aborted || startNotified) return;
    startNotified = true;
    playbackStartedAt = performance.now();
    onStart?.();
  };

  const notifyEnd = () => {
    if (endNotified) return;
    endNotified = true;
    onEnd?.();
  };

  if (useWorklet) {
    try {
      const workletNode = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      workletNode.connect(gain);

      let resolveDrain: ((played: boolean) => void) | null = null;
      let drainTimer: number | null = null;

      const cleanupWorklet = (played: boolean) => {
        if (drainTimer !== null) {
          window.clearTimeout(drainTimer);
          drainTimer = null;
        }
        try {
          workletNode.port.onmessage = null;
          workletNode.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
        notifyEnd();
        if (resolveDrain) {
          const r = resolveDrain;
          resolveDrain = null;
          r(played);
        }
      };

      workletNode.port.onmessage = (event) => {
        if (aborted) return;
        const msg = event.data as { type?: string } | null;
        if (!msg) return;
        if (msg.type === 'started') {
          notifyStart();
        } else if (msg.type === 'drained') {
          cleanupWorklet(pushedAny);
        }
      };

      const pushSamples = (samples: Float32Array) => {
        if (aborted || samples.length === 0) return;
        pushedAny = true;
        totalSamplesPushed += samples.length;
        // Clone before transferring buffer so caller can still cache original samples if needed
        const copy = new Float32Array(samples);
        workletNode.port.postMessage({ type: 'push', samples: copy }, [copy.buffer]);
      };

      return {
        pushBase64(b64: string): Float32Array {
          if (aborted) return new Float32Array(0);
          const samples = decodePcm16Base64(b64, carryRef);
          pushSamples(samples);
          return samples;
        },
        pushSamples,
        finish(): Promise<boolean> {
          if (aborted) {
            cleanupWorklet(false);
            return Promise.resolve(false);
          }
          if (!pushedAny) {
            cleanupWorklet(false);
            return Promise.resolve(false);
          }
          return new Promise<boolean>((resolve) => {
            resolveDrain = resolve;
            const totalDurationMs = (totalSamplesPushed / TARGET_SAMPLE_RATE) * 1000;
            const elapsedMs = playbackStartedAt > 0 ? performance.now() - playbackStartedAt : 0;
            const remainingMs = Math.max(250, totalDurationMs - elapsedMs + 650);
            drainTimer = window.setTimeout(() => {
              cleanupWorklet(pushedAny);
            }, remainingMs);
            workletNode.port.postMessage({ type: 'finish' });
          });
        },
        abort() {
          if (aborted) return;
          aborted = true;
          try {
            workletNode.port.postMessage({ type: 'clear' });
          } catch {
            // ignore
          }
          cleanupWorklet(false);
        },
      };
    } catch {
      // Fall through to AudioBufferSourceNode scheduler if AudioWorkletNode fails at runtime
    }
  }

  // Fallback low-latency AudioBufferSourceNode ring scheduler (for older Android 8 WebViews)
  const activeSources = new Set<AudioBufferSourceNode>();
  let scheduledEnd = ctx.currentTime + 0.02;
  let lastSource: AudioBufferSourceNode | null = null;
  let fallbackTimer: number | null = null;

  const cleanupFallback = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    for (const src of activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    activeSources.clear();
    try {
      gain.disconnect();
    } catch {
      // ignore
    }
    notifyEnd();
  };

  const pushSamples = (samples: Float32Array) => {
    if (aborted || samples.length === 0) return;
    pushedAny = true;
    totalSamplesPushed += samples.length;

    const audioBuf = ctx.createBuffer(1, samples.length, TARGET_SAMPLE_RATE);
    audioBuf.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = audioBuf;
    source.connect(gain);

    const startAt = Math.max(ctx.currentTime + 0.018, scheduledEnd);
    scheduledEnd = startAt + audioBuf.duration;
    activeSources.add(source);
    lastSource = source;

    source.onended = () => {
      activeSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // ignore
      }
    };

    notifyStart();
    source.start(startAt);
  };

  return {
    pushBase64(b64: string): Float32Array {
      if (aborted) return new Float32Array(0);
      const samples = decodePcm16Base64(b64, carryRef);
      pushSamples(samples);
      return samples;
    },
    pushSamples,
    finish(): Promise<boolean> {
      if (aborted || !pushedAny) {
        cleanupFallback();
        return Promise.resolve(false);
      }
      const remainingMs = Math.max(0, (scheduledEnd - ctx.currentTime) * 1000);
      return new Promise<boolean>((resolve) => {
        let done = false;
        const finishNow = () => {
          if (done) return;
          done = true;
          cleanupFallback();
          resolve(true);
        };
        if (lastSource) {
          const prevEnded = lastSource.onended;
          const capturedLast = lastSource;
          lastSource.onended = (ev) => {
            if (typeof prevEnded === 'function') prevEnded.call(capturedLast, ev);
            finishNow();
          };
        }
        fallbackTimer = window.setTimeout(finishNow, remainingMs + 250);
      });
    },
    abort() {
      if (aborted) return;
      aborted = true;
      cleanupFallback();
    },
  };
}
