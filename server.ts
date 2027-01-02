import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared module-scope Gemini client (server-side only, reuses HTTP keep-alive pool)
let cachedAiClient: GoogleGenAI | null | undefined;
function getAiClient(): GoogleGenAI | null {
  if (cachedAiClient !== undefined) return cachedAiClient;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    cachedAiClient = null;
    return null;
  }
  cachedAiClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedAiClient;
}

// Dedicated module-scope audioAi client with v1beta for Gemini 3.8 TTS
const audioAiApiKey = process.env.GEMINI_API_KEY;
const audioAi: GoogleGenAI | null =
  audioAiApiKey && audioAiApiKey !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: audioAiApiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

// Allowed enums for validation
const ALLOWED_EVENT_TYPES = new Set(['comment', 'gift', 'like', 'follow', 'share', 'join']);
const ALLOWED_EXPRESSIONS = new Set([
  'neutral',
  'happy',
  'surprised',
  'shy',
  'wink',
  'sad',
  'angry',
]);
const ALLOWED_GESTURES = new Set(['none', 'bounce', 'nod', 'wave']);
const ALLOWED_TTS_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

function cleanString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function cleanMultilineString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function cleanRoomKey(val: unknown): string {
  if (typeof val !== 'string') return '';
  const cleaned = val.trim();
  if (!/^[a-zA-Z0-9_-]{8,48}$/.test(cleaned)) return '';
  return cleaned;
}

function extractSafeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

interface NormalizedLiveEvent {
  id: string;
  type: 'comment' | 'gift' | 'like' | 'follow' | 'share' | 'join';
  user: string;
  text: string;
  giftName?: string;
  coins?: number;
  repeatCount?: number;
  timestamp: number;
  source: 'webhook' | 'tiktok' | 'manual';
}

type TikTokConnState = 'disconnected' | 'connecting' | 'connected' | 'ended' | 'error';

interface TikTokRoomStatus {
  state: TikTokConnState;
  username: string;
  roomId?: string;
  viewerCount: number;
  totalLikes: number;
  error?: string;
  connectedAt?: number;
}

interface ManagedTikTokRoom {
  username: string;
  status: TikTokRoomStatus;
  connection: { disconnect: () => void | Promise<void> } | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lastLikeSentAt: number;
  pendingLikes: number;
  lastJoinSentAt: number;
  lastMetricsSentAt: number;
  seenGifts: Set<string>;
}

// In-memory SSE rooms for forwarding real TikTok Live events (e.g., via TikFinity / bridge script)
const sseRooms = new Map<string, Set<Response>>();
const roomRateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(map: Map<string, { count: number; resetAt: number }>, key: string, maxPerMin: number): boolean {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMin) return false;
  entry.count += 1;
  return true;
}

const aiRateMap = new Map<string, { count: number; resetAt: number }>();
const ttsRateMap = new Map<string, { count: number; resetAt: number }>();
const connectRateMap = new Map<string, { count: number; resetAt: number }>();
const tiktokRooms = new Map<string, ManagedTikTokRoom>();
const MAX_ACTIVE_TIKTOK_ROOMS = 25;

function extractTikTokUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let candidate = raw.trim();
  if (!candidate) return '';

  // Support pasting full TikTok live URL (only accept exact tiktok.com hosts)
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'tiktok.com' && host !== 'www.tiktok.com' && host !== 'm.tiktok.com') {
        return '';
      }
      const match = parsed.pathname.match(/^\/@([a-zA-Z0-9._]{2,24})(?:\/live)?\/?$/);
      if (!match) return '';
      candidate = match[1];
    } catch {
      return '';
    }
  }

  candidate = candidate.replace(/^@+/, '').trim();
  if (!/^[a-zA-Z0-9._]{2,24}$/.test(candidate)) return '';
  return candidate.toLowerCase();
}

function broadcastSse(roomKey: string, eventName: string, payload: unknown): number {
  const clients = sseRooms.get(roomKey);
  if (!clients || clients.size === 0) return 0;
  const dataStr = JSON.stringify(payload);
  for (const client of clients) {
    try {
      client.write(`event: ${eventName}\ndata: ${dataStr}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
  return clients.size;
}

function pickUserDisplay(user: unknown): string {
  if (!user || typeof user !== 'object') return 'Penonton';
  const u = user as { nickname?: unknown; displayId?: unknown; uniqueId?: unknown };
  const nick = cleanString(u.nickname, 40);
  if (nick) return nick;
  const handle = cleanString(u.displayId ?? u.uniqueId, 40);
  return handle ? `@${handle}` : 'Penonton';
}

function formatTikTokError(err: unknown, username: string): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();

  if (
    name.includes('UserOffline') ||
    lower.includes('offline') ||
    lower.includes('not live') ||
    lower.includes("isn't online") ||
    lower.includes('room not found') ||
    lower.includes('failed to retrieve room id')
  ) {
    return `Akun @${username} sedang tidak live di TikTok atau username tidak ditemukan. Pastikan sedang live lalu coba lagi.`;
  }
  if (lower.includes('rate limit') || lower.includes('429') || lower.includes('quota') || lower.includes('too many')) {
    return 'Batas koneksi TikTok sementara tercapai. Tunggu beberapa saat atau gunakan Bridge TikFinity.';
  }
  if (lower.includes('sign') || lower.includes('captcha') || lower.includes('blocked')) {
    return 'Koneksi langsung ke TikTok sedang dibatasi. Coba lagi nanti atau gunakan Bridge TikFinity.';
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('network') || lower.includes('econn')) {
    return 'Koneksi ke TikTok waktu habis. Periksa jaringan lalu coba hubungkan ulang.';
  }
  return `Gagal terhubung ke @${username}. Pastikan akun publik & sedang live.`;
}

async function disconnectTikTokRoom(roomKey: string, nextState: TikTokConnState = 'disconnected', reason?: string) {
  const room = tiktokRooms.get(roomKey);
  if (!room) return;
  if (room.idleTimer) {
    clearTimeout(room.idleTimer);
    room.idleTimer = null;
  }
  const conn = room.connection;
  room.connection = null;
  tiktokRooms.delete(roomKey);
  if (conn) {
    try {
      await Promise.resolve(conn.disconnect());
    } catch {
      // ignore disconnect errors
    }
  }
  const finalStatus: TikTokRoomStatus = {
    ...room.status,
    state: nextState,
    error: reason,
  };
  broadcastSse(roomKey, 'status', finalStatus);
}

function scheduleIdleCleanup(roomKey: string) {
  const room = tiktokRooms.get(roomKey);
  if (!room) return;
  if (room.idleTimer) clearTimeout(room.idleTimer);
  room.idleTimer = setTimeout(() => {
    const clients = sseRooms.get(roomKey);
    if (!clients || clients.size === 0) {
      void disconnectTikTokRoom(roomKey, 'disconnected');
    }
  }, 90_000);
  room.idleTimer.unref?.();
}

// In-memory SSE relay for External Camera (Phone -> PC / OBS Browser Source)
const extCamRooms = new Map<string, Set<Response>>();
const extCamLatest = new Map<string, { data: string; updatedAt: number }>();
const extCamRateMap = new Map<string, { count: number; resetAt: number }>();

function safeFloat(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeHexOrTransparent(val: unknown, fallback: string): string {
  if (val === 'transparent') return 'transparent';
  if (typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

// Memoize TikTok Live connector import so reconnects start instantly
let cachedTikTokModule: Promise<typeof import('tiktok-live-connector')> | null = null;
function loadTikTokConnector() {
  if (!cachedTikTokModule) {
    cachedTikTokModule = import('tiktok-live-connector').catch((err) => {
      cachedTikTokModule = null;
      throw err;
    });
  }
  return cachedTikTokModule;
}

// Periodically evict stale room snapshots (>2 min idle)
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [k, v] of extCamLatest.entries()) {
    if (v.updatedAt < cutoff && !extCamRooms.has(k)) {
      extCamLatest.delete(k);
    }
  }
}, 60_000).unref?.();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  // Allow native Capacitor APK WebView origins to reach backend /api routes
  const NATIVE_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'http://127.0.0.1',
    'capacitor://localhost',
    'ionic://localhost',
    'app://localhost',
  ]);
  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && NATIVE_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Cache-Control');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  const readServerAppVersion = (): string => {
    if (!isProd) return 'dev';
    try {
      const versionFile = path.resolve(process.cwd(), 'dist', 'version.json');
      if (fs.existsSync(versionFile)) {
        const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as { buildId?: unknown };
        if (typeof parsed.buildId === 'string' && parsed.buildId.trim()) {
          return parsed.buildId.trim();
        }
      }
      const indexFile = path.resolve(process.cwd(), 'dist', 'index.html');
      if (fs.existsSync(indexFile)) {
        return `mtime-${Math.trunc(fs.statSync(indexFile).mtimeMs)}`;
      }
    } catch {
      // ignore read errors
    }
    return 'prod';
  };

  // Lightweight health check
  app.get('/api/health', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const protoHeader = req.get('x-forwarded-proto');
    const proto = (protoHeader ? protoHeader.split(',')[0] : req.protocol || 'https').trim();
    const host = req.get('host')?.trim();
    const envPublic = process.env.APP_URL?.trim();
    const detectedOrigin = host ? `${proto}://${host}` : undefined;
    const publicUrl =
      envPublic && !/^https:\/\/ais-(?:dev|pre)-/i.test(envPublic)
        ? envPublic.replace(/\/+$/, '')
        : detectedOrigin;
    res.json({
      ok: true,
      aiConfigured: Boolean(getAiClient()),
      publicUrl,
      appVersion: readServerAppVersion(),
    });
  });

  // Android APK distribution info & download route
  const resolveApkSource = (): {
    available: boolean;
    downloadUrl: string | null;
    filePath: string | null;
    fileName: string;
    sizeBytes?: number;
    source: 'env' | 'local' | 'none';
  } => {
    const envUrl = (process.env.APK_DOWNLOAD_URL || '').trim();
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return {
        available: true,
        downloadUrl: envUrl,
        filePath: null,
        fileName: 'Taktikin-Android.apk',
        source: 'env',
      };
    }

    const candidates = [
      path.join(process.cwd(), 'public', 'taktikin.apk'),
      path.join(process.cwd(), 'public', 'downloads', 'taktikin.apk'),
      path.join(process.cwd(), 'dist', 'taktikin.apk'),
      path.join(process.cwd(), 'dist', 'downloads', 'taktikin.apk'),
    ];
    for (const candidate of candidates) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.isFile() && stat.size > 0) {
          return {
            available: true,
            downloadUrl: '/api/apk/download',
            filePath: candidate,
            fileName: 'Taktikin-Android.apk',
            sizeBytes: stat.size,
            source: 'local',
          };
        }
      } catch {
        // file absent, continue checking
      }
    }

    return {
      available: true,
      downloadUrl:
        'https://github.com/bayen46/Taktikin/releases/latest/download/Taktikin-Android.apk',
      filePath: null,
      fileName: 'Taktikin-Android.apk',
      source: 'env',
    };
  };

  app.get('/api/apk/info', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const info = resolveApkSource();
    res.json({
      available: info.available,
      downloadUrl: info.downloadUrl,
      fileName: info.fileName,
      sizeBytes: info.sizeBytes,
      source: info.source,
    });
  });

  app.get('/api/apk/download', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const info = resolveApkSource();
    if (!info.available) {
      res.status(404).json({ error: 'File APK belum tersedia di server.' });
      return;
    }
    if (info.source === 'env' && info.downloadUrl) {
      res.redirect(302, info.downloadUrl);
      return;
    }
    if (info.filePath) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${info.fileName}"`);
      res.sendFile(info.filePath);
      return;
    }
    res.status(404).json({ error: 'File APK tidak ditemukan.' });
  });

  // SSE endpoint: client subscribes to incoming live events for its roomKey
  app.get('/api/tiktok-live/stream', (req: Request, res: Response) => {
    const roomKey = cleanRoomKey(req.query.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid (8-48 karakter alfanumerik).' });
      return;
    }

    req.socket?.setNoDelay?.(true);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ roomKey })}\n\n`);

    const existingRoom = tiktokRooms.get(roomKey);
    if (existingRoom) {
      if (existingRoom.idleTimer) {
        clearTimeout(existingRoom.idleTimer);
        existingRoom.idleTimer = null;
      }
      res.write(`event: status\ndata: ${JSON.stringify(existingRoom.status)}\n\n`);
    }

    let clients = sseRooms.get(roomKey);
    if (!clients) {
      clients = new Set();
      sseRooms.set(roomKey, clients);
    }
    clients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      clients?.delete(res);
      if (clients && clients.size === 0) {
        sseRooms.delete(roomKey);
        scheduleIdleCleanup(roomKey);
      }
    });
  });

  // Get current direct TikTok username connection status
  app.get('/api/tiktok-live/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomKey = cleanRoomKey(req.query.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid.' });
      return;
    }
    const room = tiktokRooms.get(roomKey);
    if (!room) {
      res.json({
        state: 'disconnected',
        username: '',
        viewerCount: 0,
        totalLikes: 0,
      });
      return;
    }
    res.json(room.status);
  });

  // Connect directly to a public TikTok Live stream using creator @username
  app.post('/api/tiktok-live/connect', async (req: Request, res: Response) => {
    const roomKey = cleanRoomKey(req.body?.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid (8-48 karakter alfanumerik).' });
      return;
    }

    const username = extractTikTokUsername(req.body?.username);
    if (!username) {
      res.status(400).json({
        error: 'Username TikTok tidak valid. Gunakan format @username atau link tiktok.com/@username/live.',
      });
      return;
    }

    const clientIp = req.ip || 'local';
    if (!checkRateLimit(connectRateMap, clientIp, 15)) {
      res.status(429).json({
        error: 'Terlalu sering mencoba koneksi. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    // Replace existing session for this room cleanly
    if (tiktokRooms.has(roomKey)) {
      await disconnectTikTokRoom(roomKey, 'disconnected');
    }

    if (tiktokRooms.size >= MAX_ACTIVE_TIKTOK_ROOMS) {
      res.status(503).json({
        error: 'Server sedang penuh menangani koneksi live lain. Coba lagi beberapa menit lagi.',
      });
      return;
    }

    const room: ManagedTikTokRoom = {
      username,
      status: {
        state: 'connecting',
        username,
        viewerCount: 0,
        totalLikes: 0,
      },
      connection: null,
      idleTimer: null,
      lastLikeSentAt: 0,
      pendingLikes: 0,
      lastJoinSentAt: 0,
      lastMetricsSentAt: 0,
      seenGifts: new Set(),
    };
    tiktokRooms.set(roomKey, room);
    broadcastSse(roomKey, 'status', room.status);

    try {
      const { TikTokLiveConnection, WebcastEvent, ControlEvent } = await loadTikTokConnector();

      const signApiKey = process.env.TIKTOK_SIGN_API_KEY?.trim();
      const conn = new TikTokLiveConnection(username, {
        processInitialData: false,
        fetchRoomInfoOnConnect: true,
        enableExtendedGiftInfo: true,
        ...(signApiKey ? { apiKey: signApiKey } : {}),
      });

      room.connection = conn;

      const emitEvent = (ev: Omit<NormalizedLiveEvent, 'id' | 'timestamp' | 'source'>) => {
        if (tiktokRooms.get(roomKey) !== room) return;
        const payload: NormalizedLiveEvent = {
          id: `tt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: Date.now(),
          source: 'tiktok',
          ...ev,
        };
        broadcastSse(roomKey, 'live', payload);
      };

      const pushMetrics = (force = false) => {
        if (tiktokRooms.get(roomKey) !== room) return;
        const now = Date.now();
        if (!force && now - room.lastMetricsSentAt < 400) return;
        room.lastMetricsSentAt = now;
        broadcastSse(roomKey, 'metrics', {
          viewerCount: room.status.viewerCount,
          totalLikes: room.status.totalLikes,
        });
      };

      conn.on(WebcastEvent.CHAT, (data: unknown) => {
        const d = (data || {}) as { user?: unknown; content?: unknown; comment?: unknown };
        const text = cleanString(d.content ?? d.comment, 220);
        if (!text) return;
        emitEvent({
          type: 'comment',
          user: pickUserDisplay(d.user),
          text,
        });
      });

      conn.on(WebcastEvent.GIFT, (data: unknown) => {
        const d = (data || {}) as {
          user?: unknown;
          giftId?: unknown;
          groupId?: unknown;
          repeatCount?: unknown;
          repeatEnd?: unknown;
          gift?: { name?: unknown; diamondCount?: unknown; type?: unknown };
          extendedGiftInfo?: { name?: unknown; diamond_count?: unknown; type?: unknown };
        };
        const giftType = Number(d.gift?.type ?? d.extendedGiftInfo?.type ?? 0);
        const repeatEnd = Boolean(d.repeatEnd);

        // For streakable gifts, wait until the streak finishes to prevent spamming duplicates
        if (giftType === 1 && !repeatEnd) return;

        const groupKey = `${cleanString(d.groupId, 40)}-${cleanString(d.giftId, 32)}-${d.repeatCount ?? 1}`;
        if (d.groupId && room.seenGifts.has(groupKey)) return;
        if (d.groupId) {
          room.seenGifts.add(groupKey);
          if (room.seenGifts.size > 200) {
            const first = room.seenGifts.values().next().value;
            if (first) room.seenGifts.delete(first);
          }
        }

        const giftName = cleanString(d.gift?.name ?? d.extendedGiftInfo?.name, 40) || 'Gift';
        const coins = extractSafeNumber(
          d.gift?.diamondCount ?? d.extendedGiftInfo?.diamond_count,
          0,
          500_000,
          0
        );
        const repeatCount = extractSafeNumber(d.repeatCount, 1, 999, 1);

        emitEvent({
          type: 'gift',
          user: pickUserDisplay(d.user),
          text: `Mengirim ${giftName} x${repeatCount}`,
          giftName,
          coins,
          repeatCount,
        });
      });

      conn.on(WebcastEvent.LIKE, (data: unknown) => {
        const d = (data || {}) as { user?: unknown; count?: unknown; total?: unknown };
        const likeCount = extractSafeNumber(d.count, 1, 500, 1);
        const total = Number(d.total);
        if (Number.isFinite(total) && total > room.status.totalLikes) {
          room.status.totalLikes = Math.round(total);
        } else {
          room.status.totalLikes += likeCount;
        }
        room.pendingLikes += likeCount;
        pushMetrics(false);

        const now = Date.now();
        if (now - room.lastLikeSentAt >= 8000) {
          const batched = room.pendingLikes;
          room.pendingLikes = 0;
          room.lastLikeSentAt = now;
          emitEvent({
            type: 'like',
            user: pickUserDisplay(d.user),
            text: `Mengirim ${batched} like`,
          });
        }
      });

      conn.on(WebcastEvent.FOLLOW, (data: unknown) => {
        const d = (data || {}) as { user?: unknown };
        emitEvent({
          type: 'follow',
          user: pickUserDisplay(d.user),
          text: 'Mulai mengikuti host',
        });
      });

      conn.on(WebcastEvent.SHARE, (data: unknown) => {
        const d = (data || {}) as { user?: unknown };
        emitEvent({
          type: 'share',
          user: pickUserDisplay(d.user),
          text: 'Membagikan live stream',
        });
      });

      conn.on(WebcastEvent.MEMBER, (data: unknown) => {
        const now = Date.now();
        if (now - room.lastJoinSentAt < 12_000) return;
        room.lastJoinSentAt = now;
        const d = (data || {}) as { user?: unknown };
        emitEvent({
          type: 'join',
          user: pickUserDisplay(d.user),
          text: 'Bergabung ke live stream',
        });
      });

      conn.on(WebcastEvent.ROOM_USER, (data: unknown) => {
        const d = (data || {}) as { total?: unknown; totalUser?: unknown };
        const viewerCount = Number(d.total);
        if (Number.isFinite(viewerCount) && viewerCount >= 0) {
          room.status.viewerCount = Math.round(viewerCount);
          pushMetrics(false);
        }
      });

      conn.on(WebcastEvent.STREAM_END, () => {
        if (tiktokRooms.get(roomKey) !== room) return;
        void disconnectTikTokRoom(roomKey, 'ended', `Siaran langsung @${username} telah berakhir.`);
      });

      conn.on(ControlEvent.DISCONNECTED, () => {
        if (tiktokRooms.get(roomKey) !== room) return;
        room.status = { ...room.status, state: 'disconnected' };
        tiktokRooms.delete(roomKey);
        broadcastSse(roomKey, 'status', room.status);
      });

      conn.on(ControlEvent.ERROR, () => {
        // Keep connection resilient; fatal connect errors reject below
      });

      const state = await conn.connect();
      if (tiktokRooms.get(roomKey) !== room) {
        try {
          await Promise.resolve(conn.disconnect());
        } catch {
          // ignore
        }
        res.status(409).json({ error: 'Koneksi dibatalkan.' });
        return;
      }

      room.status = {
        ...room.status,
        state: 'connected',
        roomId: cleanString(state?.roomId, 48) || undefined,
        connectedAt: Date.now(),
        error: undefined,
      };
      broadcastSse(roomKey, 'status', room.status);

      const clients = sseRooms.get(roomKey);
      if (!clients || clients.size === 0) {
        scheduleIdleCleanup(roomKey);
      }

      res.json({ ok: true, status: room.status });
    } catch (err: unknown) {
      if (tiktokRooms.get(roomKey) === room) {
        tiktokRooms.delete(roomKey);
      }
      const friendly = formatTikTokError(err, username);
      const errStatus: TikTokRoomStatus = {
        state: 'error',
        username,
        viewerCount: 0,
        totalLikes: 0,
        error: friendly,
      };
      broadcastSse(roomKey, 'status', errStatus);
      res.status(400).json({ error: friendly, status: errStatus });
    }
  });

  // Disconnect active TikTok username session
  app.post('/api/tiktok-live/disconnect', async (req: Request, res: Response) => {
    const roomKey = cleanRoomKey(req.body?.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid.' });
      return;
    }
    await disconnectTikTokRoom(roomKey, 'disconnected');
    res.json({ ok: true });
  });

  // Webhook/bridge endpoint: accepts real TikTok Live event payloads and pushes to SSE subscribers
  app.post('/api/tiktok-live/event', (req: Request, res: Response) => {
    const roomKey = cleanRoomKey(req.body?.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey wajib diisi (8-48 karakter alfanumerik).' });
      return;
    }

    if (!checkRateLimit(roomRateMap, roomKey, 120)) {
      res.status(429).json({ error: 'Terlalu banyak event dalam 1 menit.' });
      return;
    }

    const rawType = typeof req.body?.type === 'string' ? req.body.type.toLowerCase() : 'comment';
    if (!ALLOWED_EVENT_TYPES.has(rawType)) {
      res.status(400).json({ error: 'Tipe event tidak didukung.' });
      return;
    }

    const user = cleanString(req.body?.user, 40) || 'Penonton';
    const text = cleanString(req.body?.text, 220);
    const giftName = cleanString(req.body?.giftName, 40);
    const coins = extractSafeNumber(req.body?.coins, 0, 500_000, 0);
    const repeatCount = extractSafeNumber(req.body?.repeatCount, 1, 999, 1);

    const eventPayload: NormalizedLiveEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: rawType as NormalizedLiveEvent['type'],
      user,
      text:
        text ||
        (rawType === 'gift'
          ? `Mengirim ${giftName || 'Gift'} x${repeatCount}`
          : rawType === 'follow'
            ? 'Mulai mengikuti host'
            : rawType === 'share'
              ? 'Membagikan live stream'
              : rawType === 'like'
                ? 'Menyukai live stream'
                : 'Bergabung ke live stream'),
      ...(rawType === 'gift' ? { giftName: giftName || 'Gift', coins, repeatCount } : {}),
      timestamp: Date.now(),
      source: 'webhook',
    };

    const deliveredTo = broadcastSse(roomKey, 'live', eventPayload);
    res.json({ ok: true, deliveredTo, event: eventPayload });
  });

  // External Camera SSE stream: PC / OBS Browser Source subscribes to live avatar state
  app.get('/api/extcam/stream', (req: Request, res: Response) => {
    const roomKey = cleanRoomKey(req.query.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid (8-48 karakter alfanumerik).' });
      return;
    }

    req.socket?.setNoDelay?.(true);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ roomKey })}\n\n`);

    const latest = extCamLatest.get(roomKey);
    if (latest) {
      res.write(`event: frame\ndata: ${latest.data}\n\n`);
    }

    let clients = extCamRooms.get(roomKey);
    if (!clients) {
      clients = new Set();
      extCamRooms.set(roomKey, clients);
    }
    clients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      clients?.delete(res);
      if (clients && clients.size === 0) {
        extCamRooms.delete(roomKey);
      }
    });
  });

  app.get('/api/extcam/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomKey = cleanRoomKey(req.query.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey tidak valid.' });
      return;
    }
    const receivers = extCamRooms.get(roomKey)?.size ?? 0;
    const latest = extCamLatest.get(roomKey);
    res.json({
      ok: true,
      receivers,
      hasRecentFrame: Boolean(latest && Date.now() - latest.updatedAt < 5000),
    });
  });

  // External Camera push: phone sender streams lightweight vector avatar state (~30Hz + instant updates)
  app.post('/api/extcam/push', (req: Request, res: Response) => {
    req.socket?.setNoDelay?.(true);
    const roomKey = cleanRoomKey(req.body?.roomKey);
    if (!roomKey) {
      res.status(400).json({ error: 'roomKey wajib diisi (8-48 karakter alfanumerik).' });
      return;
    }

    if (!checkRateLimit(extCamRateMap, roomKey, 6000)) {
      res.status(429).json({ error: 'Rate limit tercapai.' });
      return;
    }

    const t = req.body?.tracking ?? {};
    const a = req.body?.avatar ?? {};
    const bg = req.body?.background ?? {};
    const rawExp = typeof req.body?.expression === 'string' ? req.body.expression : 'neutral';

    const allowedHair = new Set(['bob', 'twintails', 'long', 'wolf']);
    const allowedEyes = new Set(['round', 'sharp', 'bright']);
    const allowedAcc = new Set(['none', 'cat_ears', 'fox_ears', 'headphones', 'glasses', 'ribbon']);
    const allowedOutfit = new Set(['hoodie', 'sailor', 'jacket']);
    const allowedBg = new Set([
      'podcast_studio',
      'studio_dark',
      'studio_light',
      'chroma_green',
      'chroma_blue',
      'transparent',
      'custom',
      'custom_image',
    ]);

    const payload: Record<string, unknown> = {
      ts: Date.now(),
      expression: ALLOWED_EXPRESSIONS.has(rawExp) ? rawExp : 'neutral',
      autoBlink: Boolean(req.body?.autoBlink ?? true),
      antiStaticMotion: Boolean(req.body?.antiStaticMotion ?? true),
      tracking: {
        headYaw: safeFloat(t.headYaw, -1.2, 1.2, 0),
        headPitch: safeFloat(t.headPitch, -1.2, 1.2, 0),
        headRoll: safeFloat(t.headRoll, -0.8, 0.8, 0),
        gazeX: safeFloat(t.gazeX, -1.2, 1.2, 0),
        gazeY: safeFloat(t.gazeY, -1.2, 1.2, 0),
        blinkLeft: safeFloat(t.blinkLeft, 0, 1, 0),
        blinkRight: safeFloat(t.blinkRight, 0, 1, 0),
        mouthOpen: safeFloat(t.mouthOpen, 0, 1, 0),
        mouthSmile: safeFloat(t.mouthSmile, -1, 1, 0),
        mouthPucker: safeFloat(t.mouthPucker, 0, 1, 0),
        browLeft: safeFloat(t.browLeft, -1, 1, 0),
        browRight: safeFloat(t.browRight, -1, 1, 0),
        posX: safeFloat(t.posX, -1.2, 1.2, 0),
        posY: safeFloat(t.posY, -1.2, 1.2, 0),
      },
      avatar: {
        id: cleanString(a.id, 24) || 'aoi',
        name: cleanString(a.name, 24) || 'Aoi',
        hairStyle: allowedHair.has(a.hairStyle) ? a.hairStyle : 'bob',
        eyeStyle: allowedEyes.has(a.eyeStyle) ? a.eyeStyle : 'round',
        accessory: allowedAcc.has(a.accessory) ? a.accessory : 'none',
        outfit: allowedOutfit.has(a.outfit) ? a.outfit : 'hoodie',
        hairColor: safeHexOrTransparent(a.hairColor, '#2E3B56'),
        hairAccentColor: safeHexOrTransparent(a.hairAccentColor, '#6EA8FE'),
        eyeColor: safeHexOrTransparent(a.eyeColor, '#4C9EFF'),
        skinColor: safeHexOrTransparent(a.skinColor, '#FDE4D3'),
        outfitColor: safeHexOrTransparent(a.outfitColor, '#232834'),
        outfitAccentColor: safeHexOrTransparent(a.outfitAccentColor, '#5EA2FF'),
        accessoryColor: safeHexOrTransparent(a.accessoryColor, '#FF5C77'),
        scale: safeFloat(a.scale, 0.5, 1.8, 1),
        offsetY: safeFloat(a.offsetY, -0.5, 0.5, 0),
      },
      background: {
        preset: allowedBg.has(bg.preset) ? bg.preset : 'studio_dark',
        customColor: safeHexOrTransparent(bg.customColor, '#2B223A'),
        scale: safeFloat(bg.scale, 0.5, 3, 1),
        offsetX: safeFloat(bg.offsetX, -100, 100, 0),
        offsetY: safeFloat(bg.offsetY, -100, 100, 0),
        rotation: safeFloat(bg.rotation, -180, 180, 0),
      },
    };

    if (req.body?.giftAlert && typeof req.body.giftAlert === 'object') {
      const g = req.body.giftAlert;
      payload.giftAlert = {
        id: cleanString(g.id, 40),
        user: cleanString(g.user, 40) || 'Penonton',
        giftName: cleanString(g.giftName, 40) || 'Gift',
        repeatCount: extractSafeNumber(g.repeatCount, 1, 999, 1),
        totalCoins: extractSafeNumber(g.totalCoins, 0, 50_000_000, 0),
      };
    }

    if (req.body?.caption && typeof req.body.caption === 'object') {
      const c = req.body.caption;
      payload.caption = {
        id: cleanString(c.id, 40),
        label: cleanString(c.label, 64),
        text: cleanString(c.text, 240),
        kind: c.kind === 'pinned' ? 'pinned' : 'ai',
      };
    }

    const dataStr = JSON.stringify(payload);
    extCamLatest.set(roomKey, { data: dataStr, updatedAt: Date.now() });

    const clients = extCamRooms.get(roomKey);
    if (clients && clients.size > 0) {
      for (const client of clients) {
        try {
          client.write(`event: frame\ndata: ${dataStr}\n\n`);
        } catch {
          clients.delete(client);
        }
      }
    }

    res.json({ ok: true, receivers: clients?.size ?? 0 });
  });

  class AiRouteError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }

  async function generateTikTokAiReply(
    ai: GoogleGenAI,
    body: Record<string, unknown>
  ): Promise<{ reply: string; expression: string; gesture: string }> {
    const eventType = typeof body.eventType === 'string' ? body.eventType.toLowerCase() : '';
    if (!ALLOWED_EVENT_TYPES.has(eventType)) {
      throw new AiRouteError(400, 'eventType tidak valid.');
    }

    const user = cleanString(body.user, 40) || 'Penonton';
    const text = cleanString(body.text, 240);
    const giftName = cleanString(body.giftName, 40);
    const coins = extractSafeNumber(body.coins, 0, 500_000, 0);
    const repeatCount = extractSafeNumber(body.repeatCount, 1, 999, 1);

    const hostName = cleanString(body.hostName, 32) || 'Taktikin';
    const style = cleanString(body.style, 240) || 'ceria dan ramah';
    const topic = cleanString(body.topic, 120) || 'ngobrol santai bareng penonton';
    const slogan = cleanString(body.slogan, 160);
    const comedyLevel = extractSafeNumber(body.comedyLevel, 0, 100, 50);
    const fastMode = body.fastMode !== false;
    const customInstruction = cleanMultilineString(body.customInstruction, 2000);
    const voiceGender =
      body.voiceGender === 'female' || body.voiceGender === 'male' ? body.voiceGender : 'auto';

    const recentContext = Array.isArray(body.recentContext)
      ? body.recentContext
          .slice(-4)
          .map((item: unknown) => cleanString(item, 140))
          .filter(Boolean)
          .join('\n')
      : '';

    const comedyInstruction =
      comedyLevel >= 75
        ? `Level Komedi ${comedyLevel}/100 (Tinggi & Receh): utamakan candaan ringan yang bikin ngakak, pantun kilat 2 baris, atau guyonan bapak-bapak yang segar namun tetap ramah dan nyambung.`
        : comedyLevel >= 40
          ? `Level Komedi ${comedyLevel}/100 (Sedang): selipkan humor santai yang hangat dan akrab.`
          : `Level Komedi ${comedyLevel}/100 (Kalem): jawab ramah, santai, dan fokus pada inti obrolan.`;

    const systemInstruction = [
      `Kamu adalah VTuber Indonesia bernama ${hostName} yang sedang siaran langsung di TikTok Live.`,
      `Karakter & gaya bicaramu: ${style}.`,
      `Topik live saat ini: ${topic}.`,
      slogan
        ? `Slogan andalanmu: "${slogan}" (sesekali selipkan dengan natural bila momen pas).`
        : '',
      comedyInstruction,
      voiceGender === 'female'
        ? 'Karakter suara dan pembawaanmu adalah perempuan.'
        : voiceGender === 'male'
          ? 'Karakter suara dan pembawaanmu adalah laki-laki.'
          : '',
      customInstruction
        ? `Instruksi tambahan dari kreator (ikuti dengan konsisten):\n${customInstruction}`
        : '',
      'Aturan wajib:',
      fastMode
        ? '- Balas dalam Bahasa Indonesia natural yang ringkas, responsif, dan langsung ke inti untuk TTS (1 kalimat padat atau 2 kalimat sangat singkat, maksimal ~18-22 kata).'
        : '- Balas dalam Bahasa Indonesia natural yang cocok diucapkan langsung (TTS), 1 sampai 2 kalimat mengalir (maksimal ~28-32 kata).',
      '- Format TTS-friendly: teks polos saja tanpa markdown, tanda bintang, bullet, hashtag, URL, emoji berlebihan, atau singkatan aneh yang sulit dibaca TTS.',
      '- Anti-halusinasi: jangan mengarang berita terkini, ramalan pasti, atau fakta real-time; akui singkat bila tidak tahu.',
      '- Tolak lembut dan singkat tanpa berkhotbah jika ada ujaran kebencian, doxxing, promosi ilegal, tautan berbahaya, atau konten eksplisit.',
      '- Jika event adalah GIFT, sebutkan nama pengirim, nama gift, dan jumlahnya dengan antusiasme yang selaras dengan karaktermu.',
      '- Pilih expression yang paling sesuai: neutral, happy, surprised, shy, wink, sad, atau angry.',
      '- Pilih gesture yang cocok: none, bounce, nod, atau wave.',
    ]
      .filter(Boolean)
      .join('\n');

    let eventDescription = '';
    if (eventType === 'gift') {
      eventDescription = `Event: GIFT TikTok Live\nPengirim: ${user}\nGift: ${giftName || 'Gift'} x${repeatCount}\nTotal nilai: ${coins * repeatCount} koin\nPesan tambahan: ${text || '(tidak ada)'}`;
    } else if (eventType === 'comment') {
      eventDescription = `Event: KOMENTAR\nPenonton: ${user}\nKomentar: "${text || 'Halo!'}"`;
    } else if (eventType === 'follow') {
      eventDescription = `Event: FOLLOW BARU\nPenonton: ${user} baru saja mengikuti live ini.`;
    } else if (eventType === 'share') {
      eventDescription = `Event: SHARE LIVE\nPenonton: ${user} membagikan siaran langsung ini.`;
    } else if (eventType === 'like') {
      eventDescription = `Event: LIKE / TAP LAYAR\nPenonton: ${user} mengirim banyak like.`;
    } else {
      eventDescription = `Event: PENONTON BERGABUNG\nPenonton: ${user} baru masuk ke ruang live.`;
    }

    const prompt = recentContext
      ? `Riwayat singkat sebelumnya:\n${recentContext}\n\n${eventDescription}`
      : eventDescription;

    const callModel = async (modelName: string) => {
      return ai.interactions.create({
        model: modelName,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: fastMode ? 'minimal' : 'low',
          max_output_tokens: fastMode ? 140 : 220,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Kalimat balasan VTuber yang natural dan singkat untuk dibacakan.',
              },
              expression: {
                type: 'string',
                enum: ['neutral', 'happy', 'surprised', 'shy', 'wink', 'sad', 'angry'],
              },
              gesture: {
                type: 'string',
                enum: ['none', 'bounce', 'nod', 'wave'],
              },
            },
            required: ['reply', 'expression', 'gesture'],
          },
        },
        store: false,
      });
    };

    try {
      let interaction;
      try {
        interaction = await callModel('gemini-3.5-flash-lite');
      } catch (primaryErr: unknown) {
        console.warn('Primary flash-lite model failed, falling back to helium:', primaryErr);
        interaction = await callModel('gemini-helium');
      }

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        throw new AiRouteError(502, 'Respons AI kosong. Silakan coba lagi.');
      }

      let parsed: { reply?: unknown; expression?: unknown; gesture?: unknown };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { reply: rawText, expression: 'happy', gesture: 'nod' };
      }

      const reply = cleanString(parsed.reply, 240);
      const expression =
        typeof parsed.expression === 'string' && ALLOWED_EXPRESSIONS.has(parsed.expression)
          ? parsed.expression
          : 'happy';
      const gesture =
        typeof parsed.gesture === 'string' && ALLOWED_GESTURES.has(parsed.gesture)
          ? parsed.gesture
          : 'nod';

      if (!reply) {
        throw new AiRouteError(502, 'Format balasan AI tidak sesuai.');
      }

      return { reply, expression, gesture };
    } catch (err: unknown) {
      if (err instanceof AiRouteError) throw err;
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 502;
      if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        throw new AiRouteError(
          403,
          'API key tidak valid atau tidak memiliki izin. Periksa Settings > Secrets.'
        );
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        throw new AiRouteError(
          429,
          'Kuota API Gemini sedang penuh. Tunggu sebentar atau periksa tier API key Anda.'
        );
      }
      throw new AiRouteError(502, `Gagal membuat balasan AI: ${msg}`);
    }
  }

  // Server-side Gemini endpoint for AI VTuber Live Mode
  app.post('/api/tiktok-ai/respond', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(aiRateMap, clientIp, 45)) {
      res.status(429).json({
        error: 'Batas permintaan AI per menit tercapai. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum terpasang. Pastikan API key sudah dikonfigurasi di Settings > Secrets.',
      });
      return;
    }

    try {
      const result = await generateTikTokAiReply(ai, (req.body ?? {}) as Record<string, unknown>);
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof AiRouteError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      res.status(502).json({ error: `Gagal membuat balasan AI: ${msg}` });
    }
  });

  const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
  const TTS_QUOTA_COOLDOWN_MS = 60_000;
  const TTS_CACHE_TTL_MS = 10 * 60_000;
  const TTS_CACHE_MAX_ITEMS = 50;
  const ttsModelCooldownUntil = new Map<string, number>();
  const ttsAudioCache = new Map<
    string,
    { pcmBase64: string; wavBase64?: string; voice: string; expiresAt: number }
  >();

  const wrapPcmBase64ToWavBase64 = (pcmBase64: string): string => {
    const pcmBuf = Buffer.from(pcmBase64, 'base64');
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcmBuf.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24000, 24);
    header.writeUInt32LE(48000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcmBuf.length, 40);
    return Buffer.concat([header, pcmBuf]).toString('base64');
  };

  const stripWavBase64ToPcmBase64 = (wavBase64: string): string => {
    const wavBuf = Buffer.from(wavBase64, 'base64');
    if (wavBuf.length <= 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
      return wavBase64;
    }
    let offset = 12;
    while (offset + 8 <= wavBuf.length) {
      const chunkId = wavBuf.toString('ascii', offset, offset + 4);
      const chunkSize = wavBuf.readUInt32LE(offset + 4);
      const dataStart = offset + 8;
      if (chunkId === 'data') {
        const dataEnd = Math.min(wavBuf.length, dataStart + chunkSize);
        return wavBuf.subarray(dataStart, dataEnd).toString('base64');
      }
      offset = dataStart + chunkSize + (chunkSize % 2);
    }
    return wavBuf.subarray(44).toString('base64');
  };

  const isGeminiQuotaError = (err: unknown): boolean => {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 0;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return (
      status === 429 ||
      /RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests/i.test(msg)
    );
  };

  const isGeminiAuthError = (err: unknown): boolean => {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 0;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(msg);
  };

  const getAvailableTtsModels = (): { models: string[]; retryAfterSec: number } => {
    const now = Date.now();
    const models: string[] = [];
    let earliestRetry = Infinity;
    for (const model of TTS_MODELS) {
      const blockedUntil = ttsModelCooldownUntil.get(model) ?? 0;
      if (blockedUntil <= now) {
        models.push(model);
      } else {
        earliestRetry = Math.min(earliestRetry, blockedUntil);
      }
    }
    const retryAfterSec =
      models.length === 0 && Number.isFinite(earliestRetry)
        ? Math.max(10, Math.ceil((earliestRetry - now) / 1000))
        : 60;
    return { models, retryAfterSec };
  };

  const getCachedTtsAudio = (key: string) => {
    const entry = ttsAudioCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      ttsAudioCache.delete(key);
      return null;
    }
    // Refresh LRU order
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, entry);
    return entry;
  };

  const setCachedTtsAudio = (
    key: string,
    payload: { pcmBase64: string; wavBase64?: string; voice: string }
  ) => {
    if (ttsAudioCache.size >= TTS_CACHE_MAX_ITEMS) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(key, { ...payload, expiresAt: Date.now() + TTS_CACHE_TTL_MS });
  };

  const sendTtsQuotaResponse = (res: Response, retryAfterSec: number) => {
    const safeRetry = Math.max(10, Math.min(300, Math.round(retryAfterSec || 60)));
    res.setHeader('Retry-After', String(safeRetry));
    res.status(429).json({
      code: 'QUOTA_EXCEEDED',
      retryAfterSec: safeRetry,
      error: `Kuota suara Gemini sedang penuh. Otomatis beralih ke suara perangkat selama ~${safeRetry} detik.`,
    });
  };

  const openNdjsonStream = (req: Request, res: Response) => {
    if (res.headersSent) return;
    req.socket?.setNoDelay?.(true);
    res.socket?.setNoDelay?.(true);
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  };

  const DEFAULT_TTS_STYLE = 'Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab';

  const makeTtsCacheKey = (voice: string, styleDesc: string, text: string) =>
    `${voice}|${styleDesc}|${text.toLowerCase()}`;

  async function streamGeminiTtsChunks({
    req,
    res,
    text,
    voice,
    styleDesc,
    abortSignal,
    metaAlreadySent,
  }: {
    req: Request;
    res: Response;
    text: string;
    voice: string;
    styleDesc: string;
    abortSignal: AbortSignal;
    metaAlreadySent: boolean;
  }): Promise<boolean> {
    if (!audioAi) {
      if (metaAlreadySent && !res.writableEnded) {
        res.write(`${JSON.stringify({ ttsError: 'GEMINI_API_KEY belum terpasang.' })}\n`);
        res.end();
      } else if (!res.headersSent) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY belum terpasang. Pastikan API key sudah dikonfigurasi di Settings > Secrets.',
        });
      }
      return false;
    }

    const cacheable = text.length <= 180;
    const cacheKey = cacheable ? makeTtsCacheKey(voice, styleDesc, text) : '';
    if (cacheable) {
      const cached = getCachedTtsAudio(cacheKey);
      if (cached?.pcmBase64) {
        openNdjsonStream(req, res);
        if (!res.writableEnded) {
          res.write(`${JSON.stringify({ chunk: cached.pcmBase64 })}\n`);
          res.write(`${JSON.stringify({ done: true })}\n`);
          res.end();
        }
        return true;
      }
    }

    const { models, retryAfterSec } = getAvailableTtsModels();
    if (models.length === 0) {
      const safeRetry = Math.max(10, Math.min(300, Math.round(retryAfterSec || 60)));
      if (metaAlreadySent) {
        if (!res.writableEnded) {
          res.write(
            `${JSON.stringify({
              ttsQuota: {
                code: 'QUOTA_EXCEEDED',
                retryAfterSec: safeRetry,
                error: `Kuota suara Gemini sedang penuh. Otomatis beralih ke suara perangkat selama ~${safeRetry} detik.`,
              },
            })}\n`
          );
          res.end();
        }
      } else {
        sendTtsQuotaResponse(res, safeRetry);
      }
      return false;
    }

    let lastErr: unknown = null;
    let sawQuotaErr = false;

    for (const model of models) {
      if (abortSignal.aborted || res.writableEnded) return false;
      try {
        const stream = await audioAi.interactions.create({
          model,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: styleDesc,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'id-ID',
                voice,
              },
            ],
          },
          stream: true,
          store: false,
        });

        let sentAnyChunk = false;
        const collectedBuffers: Buffer[] = cacheable ? [] : [];

        for await (const event of stream) {
          if (abortSignal.aborted || res.writableEnded) break;
          if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
            if (!res.headersSent) {
              openNdjsonStream(req, res);
            }
            sentAnyChunk = true;
            if (cacheable) {
              collectedBuffers.push(Buffer.from(event.delta.data, 'base64'));
            }
            res.write(`${JSON.stringify({ chunk: event.delta.data })}\n`);
          }
        }

        if (abortSignal.aborted) return false;

        if (!sentAnyChunk) {
          lastErr = new Error('Audio streaming kosong.');
          continue;
        }

        if (cacheable && collectedBuffers.length > 0) {
          const combined = Buffer.concat(collectedBuffers);
          if (combined.length > 0 && combined.length <= 2_500_000) {
            setCachedTtsAudio(cacheKey, {
              pcmBase64: combined.toString('base64'),
              voice,
            });
          }
        }

        if (!res.writableEnded) {
          res.write(`${JSON.stringify({ done: true })}\n`);
          res.end();
        }
        return true;
      } catch (err: unknown) {
        if (abortSignal.aborted) return false;
        lastErr = err;

        if (isGeminiAuthError(err)) {
          if (metaAlreadySent && !res.writableEnded) {
            res.write(
              `${JSON.stringify({
                ttsError: 'API key tidak valid atau tidak memiliki izin untuk TTS.',
              })}\n`
            );
            res.end();
          } else if (!res.headersSent) {
            res.status(403).json({
              error: 'API key tidak valid atau tidak memiliki izin untuk TTS.',
            });
          }
          return false;
        }

        if (isGeminiQuotaError(err)) {
          sawQuotaErr = true;
          ttsModelCooldownUntil.set(model, Date.now() + TTS_QUOTA_COOLDOWN_MS);
          continue;
        }

        if (res.headersSent) {
          const msg = err instanceof Error ? err.message : 'Gagal membuat streaming TTS.';
          if (!res.writableEnded) {
            const payload = metaAlreadySent ? { ttsError: msg } : { error: msg };
            res.write(`${JSON.stringify(payload)}\n`);
            res.end();
          }
          return false;
        }
        break;
      }
    }

    if (sawQuotaErr) {
      const nextRetry = getAvailableTtsModels().retryAfterSec;
      const safeRetry = Math.max(10, Math.min(300, Math.round(nextRetry || 60)));
      if (metaAlreadySent && !res.writableEnded) {
        res.write(
          `${JSON.stringify({
            ttsQuota: {
              code: 'QUOTA_EXCEEDED',
              retryAfterSec: safeRetry,
              error: `Kuota suara Gemini sedang penuh. Otomatis beralih ke suara perangkat selama ~${safeRetry} detik.`,
            },
          })}\n`
        );
        res.end();
      } else if (!res.headersSent) {
        sendTtsQuotaResponse(res, safeRetry);
      } else if (!res.writableEnded) {
        res.write(
          `${JSON.stringify({
            code: 'QUOTA_EXCEEDED',
            retryAfterSec: safeRetry,
            error: 'Kuota suara Gemini sedang penuh.',
          })}\n`
        );
        res.end();
      }
      return false;
    }

    const msg = lastErr instanceof Error ? lastErr.message : 'Gagal membuat streaming TTS.';
    if (metaAlreadySent && !res.writableEnded) {
      res.write(`${JSON.stringify({ ttsError: msg })}\n`);
      res.end();
    } else if (!res.headersSent) {
      res.status(502).json({ error: `Gagal membuat streaming suara TTS: ${msg}` });
    } else if (!res.writableEnded) {
      res.write(`${JSON.stringify({ error: msg })}\n`);
      res.end();
    }
    return false;
  }

  // Combined single-hop AI reply + Gemini TTS streaming endpoint (eliminates 2nd mobile RTT)
  app.post('/api/tiktok-ai/respond-and-tts-stream', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(aiRateMap, clientIp, 45)) {
      res.status(429).json({
        error: 'Batas permintaan AI per menit tercapai. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum terpasang. Pastikan API key sudah dikonfigurasi di Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let aiResult: { reply: string; expression: string; gesture: string };
    try {
      aiResult = await generateTikTokAiReply(ai, body);
    } catch (err: unknown) {
      if (abortController.signal.aborted) return;
      if (err instanceof AiRouteError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      res.status(502).json({ error: `Gagal membuat balasan AI: ${msg}` });
      return;
    }

    if (abortController.signal.aborted) return;

    openNdjsonStream(req, res);
    res.write(`${JSON.stringify({ meta: aiResult })}\n`);

    const ttsEnabled = Boolean(body.ttsEnabled);
    const requestedVoice = cleanString(body.ttsVoice, 24);
    const hasValidVoice = Boolean(requestedVoice && ALLOWED_TTS_VOICES.has(requestedVoice));
    const styleDesc = cleanString(body.ttsStyleDesc, 200) || DEFAULT_TTS_STYLE;

    if (!ttsEnabled || !hasValidVoice) {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify({ done: true, ttsSkipped: true })}\n`);
        res.end();
      }
      return;
    }

    if (!checkRateLimit(ttsRateMap, clientIp, 45)) {
      if (!res.writableEnded) {
        res.write(
          `${JSON.stringify({
            ttsQuota: {
              code: 'QUOTA_EXCEEDED',
              retryAfterSec: 20,
              error: 'Kuota permintaan suara per menit tercapai. Beralih sementara ke suara perangkat.',
            },
          })}\n`
        );
        res.end();
      }
      return;
    }

    await streamGeminiTtsChunks({
      req,
      res,
      text: aiResult.reply,
      voice: requestedVoice,
      styleDesc,
      abortSignal: abortController.signal,
      metaAlreadySent: true,
    });
  });

  // Server-side Gemini TTS endpoint (gemini-3.8-flash-lite-tts with fallback to gemini-3.8-flash-tts)
  app.post('/api/tiktok-ai/tts', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(ttsRateMap, clientIp, 45)) {
      sendTtsQuotaResponse(res, 20);
      return;
    }

    if (!audioAi) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum terpasang. Pastikan API key sudah dikonfigurasi di Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const text = cleanString(body.text, 400);
    if (!text) {
      res.status(400).json({ error: 'Teks TTS tidak boleh kosong.' });
      return;
    }

    const requestedVoice = cleanString(body.voice, 24);
    const voice = ALLOWED_TTS_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';
    const styleDesc = cleanString(body.styleDesc, 200) || DEFAULT_TTS_STYLE;

    const cacheable = text.length <= 180;
    const cacheKey = cacheable ? makeTtsCacheKey(voice, styleDesc, text) : '';
    if (cacheable) {
      const cached = getCachedTtsAudio(cacheKey);
      if (cached) {
        const wavBase64 = cached.wavBase64 || wrapPcmBase64ToWavBase64(cached.pcmBase64);
        cached.wavBase64 = wavBase64;
        res.json({
          audioBase64: wavBase64,
          mimeType: 'audio/wav',
          voice: cached.voice,
        });
        return;
      }
    }

    const { models, retryAfterSec } = getAvailableTtsModels();
    if (models.length === 0) {
      sendTtsQuotaResponse(res, retryAfterSec);
      return;
    }

    let lastErr: unknown = null;
    let sawQuotaErr = false;

    for (const model of models) {
      try {
        const interaction = await audioAi.interactions.create({
          model,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: styleDesc,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'id-ID',
                voice,
              },
            ],
          },
          store: false,
        });

        const audio = interaction.output_audio;
        if (!audio?.data) {
          lastErr = new Error('Audio TTS dari AI kosong.');
          continue;
        }

        const payload = {
          audioBase64: audio.data,
          mimeType: 'audio/wav',
          voice,
        };
        if (cacheable) {
          setCachedTtsAudio(cacheKey, {
            pcmBase64: stripWavBase64ToPcmBase64(audio.data),
            wavBase64: audio.data,
            voice,
          });
        }
        res.json(payload);
        return;
      } catch (err: unknown) {
        lastErr = err;
        if (isGeminiAuthError(err)) {
          res.status(403).json({
            error: 'API key tidak valid atau tidak memiliki izin untuk TTS.',
          });
          return;
        }
        if (isGeminiQuotaError(err)) {
          sawQuotaErr = true;
          ttsModelCooldownUntil.set(model, Date.now() + TTS_QUOTA_COOLDOWN_MS);
          continue;
        }
        break;
      }
    }

    if (sawQuotaErr) {
      const nextRetry = getAvailableTtsModels().retryAfterSec;
      sendTtsQuotaResponse(res, nextRetry);
      return;
    }
    const msg = lastErr instanceof Error ? lastErr.message : 'Gagal membuat audio TTS.';
    res.status(502).json({ error: `Gagal membuat suara TTS AI: ${msg}` });
  });

  // Streaming Gemini TTS endpoint for low-latency viewer communication (raw 24kHz PCM chunks)
  app.post('/api/tiktok-ai/tts-stream', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(ttsRateMap, clientIp, 45)) {
      sendTtsQuotaResponse(res, 20);
      return;
    }

    const body = req.body ?? {};
    const text = cleanString(body.text, 400);
    if (!text) {
      res.status(400).json({ error: 'Teks TTS tidak boleh kosong.' });
      return;
    }

    const requestedVoice = cleanString(body.voice, 24);
    const voice = ALLOWED_TTS_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';
    const styleDesc = cleanString(body.styleDesc, 200) || DEFAULT_TTS_STYLE;

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    await streamGeminiTtsChunks({
      req,
      res,
      text,
      voice,
      styleDesc,
      abortSignal: abortController.signal,
      metaAlreadySent: false,
    });
  });

  // Mount Vite middleware in dev or static build in production
  if (!isProd) {
    // Provide a lightweight no-WebSocket /@vite/client shim since Express middlewareMode
    // runs without an HMR WebSocket server behind the preview proxy.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || !url.startsWith('.')) return url;
  const idx = url.indexOf('?');
  if (idx === -1) return url + '?' + queryToInject;
  return url.slice(0, idx) + '?' + queryToInject + '&' + url.slice(idx + 1);
}
class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : Object) {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });

    // Provide self-unregistering script for dev-sw.js / sw.js in development mode
    // so any lingering browser ServiceWorker registrations gracefully self-destruct without throwing fetch errors.
    app.get(['/dev-sw.js', '/sw.js'], (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.send(
        `self.addEventListener('install', () => { self.skipWaiting(); });\n` +
          `self.addEventListener('activate', (event) => {\n` +
          `  event.waitUntil(self.registration.unregister().then(() => self.clients.claim()));\n` +
          `});\n`
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          setHeaders: (res, filePath) => {
            const base = path.basename(filePath);
            if (
              base === 'index.html' ||
              base === 'sw.js' ||
              base === 'registerSW.js' ||
              base === 'manifest.webmanifest' ||
              base === 'version.json'
            ) {
              res.setHeader('Cache-Control', 'no-store, must-revalidate');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response) => {
        if (
          req.path.startsWith('/api/') ||
          req.path.startsWith('/assets/') ||
          /\.(?:js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|webmanifest|json|woff2?)$/i.test(
            req.path
          )
        ) {
          res.status(404).end();
          return;
        }
        res.setHeader('Cache-Control', 'no-store, must-revalidate');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Taktikin server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
