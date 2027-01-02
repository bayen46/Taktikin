import {
  AvatarConfig,
  ExpressionId,
  SourceAccessoryCrop,
  SourceAccessoryMediaKind,
  TrackingState,
} from '../types/vtuber';

export interface PhysicsState {
  hairX: number;
  hairVx: number;
  hairY: number;
  hairVy: number;
  earLeftAngle: number;
  earLeftV: number;
  earRightAngle: number;
  earRightV: number;
  breathPhase: number;
  idleTime: number;
  idleWeight: number;
  prevPoseSig: number;
  saccadeTimer: number;
  saccadeX: number;
  saccadeY: number;
  saccadeTargetX: number;
  saccadeTargetY: number;
  microGestureTimer: number;
  microGestureType: 'none' | 'tilt' | 'nod' | 'glance';
  microGestureAge: number;
  microGestureDir: number;
  prevYaw: number;
  prevPitch: number;
  prevRoll: number;
  blinkTimer: number;
  autoBlinkValue: number;
}

export function createPhysicsState(): PhysicsState {
  return {
    hairX: 0,
    hairVx: 0,
    hairY: 0,
    hairVy: 0,
    earLeftAngle: 0,
    earLeftV: 0,
    earRightAngle: 0,
    earRightV: 0,
    breathPhase: 0,
    idleTime: 0,
    idleWeight: 1,
    prevPoseSig: 0,
    saccadeTimer: 1.6 + Math.random() * 1.8,
    saccadeX: 0,
    saccadeY: 0,
    saccadeTargetX: 0,
    saccadeTargetY: 0,
    microGestureTimer: 3.5 + Math.random() * 3.0,
    microGestureType: 'none',
    microGestureAge: 0,
    microGestureDir: 1,
    prevYaw: 0,
    prevPitch: 0,
    prevRoll: 0,
    blinkTimer: 2.6 + Math.random() * 2.5,
    autoBlinkValue: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hexToRgb(hex: string): [number, number, number] {
  const safeHex = typeof hex === 'string' && hex.trim() ? hex.trim() : '#2E3B56';
  const clean = safeHex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [46, 59, 86];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const adjust = (c: number) =>
    amount >= 0
      ? Math.round(c + (255 - c) * amount)
      : Math.round(c * (1 + amount));
  const rr = clamp(adjust(r), 0, 255);
  const gg = clamp(adjust(g), 0, 255);
  const bb = clamp(adjust(b), 0, 255);
  return `rgb(${rr}, ${gg}, ${bb})`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function stepPhysics(
  physics: PhysicsState,
  tracking: TrackingState,
  dt: number,
  autoBlink: boolean,
  antiStatic: boolean = true
) {
  const safeDt = clamp(dt, 0.001, 0.05);
  physics.breathPhase += safeDt * 1.9;
  physics.idleTime += safeDt;

  // Measure incoming pose activity so idle micro-motion eases down when user moves actively
  // and gently takes over whenever the host pauses or stays still
  const poseSig =
    tracking.headYaw * 1.4 +
    tracking.headPitch * 1.4 +
    tracking.headRoll * 1.2 +
    tracking.mouthOpen * 1.8 +
    tracking.gazeX * 0.7;
  const poseVelocity = Math.abs(poseSig - physics.prevPoseSig) / safeDt;
  physics.prevPoseSig = poseSig;

  if (antiStatic) {
    const targetWeight = poseVelocity > 0.35 ? 0.2 : 1.0;
    const rate = targetWeight < physics.idleWeight ? safeDt * 3.2 : safeDt * 0.9;
    physics.idleWeight += (targetWeight - physics.idleWeight) * clamp(rate, 0, 1);

    // Subtle human eye saccades (tiny natural focus shifts, never robotic)
    physics.saccadeTimer -= safeDt;
    if (physics.saccadeTimer <= 0) {
      physics.saccadeTimer = 1.6 + Math.random() * 2.6;
      physics.saccadeTargetX = (Math.random() - 0.5) * 0.34;
      physics.saccadeTargetY = (Math.random() - 0.5) * 0.18;
    }
    const sacFollow = clamp(safeDt * 10, 0, 1);
    physics.saccadeX += (physics.saccadeTargetX - physics.saccadeX) * sacFollow;
    physics.saccadeY += (physics.saccadeTargetY - physics.saccadeY) * sacFollow;

    // Periodic gentle idle micro-gestures when quiet so stream never appears frozen
    if (physics.microGestureType === 'none') {
      physics.microGestureTimer -= safeDt * (0.45 + physics.idleWeight * 0.55);
      if (physics.microGestureTimer <= 0) {
        const types: ('tilt' | 'nod' | 'glance')[] = ['tilt', 'nod', 'glance'];
        physics.microGestureType = types[Math.floor(Math.random() * types.length)];
        physics.microGestureAge = 0;
        physics.microGestureDir = Math.random() < 0.5 ? -1 : 1;
        physics.microGestureTimer = 4.2 + Math.random() * 4.0;
      }
    } else {
      physics.microGestureAge += safeDt;
      if (physics.microGestureAge >= 2.2) {
        physics.microGestureType = 'none';
        physics.microGestureAge = 0;
      }
    }
  } else {
    physics.idleWeight = 0;
    physics.saccadeX = 0;
    physics.saccadeY = 0;
    physics.microGestureType = 'none';
  }

  // Head velocity drives secondary spring motion
  const dyaw = (tracking.headYaw - physics.prevYaw) / safeDt;
  const dpitch = (tracking.headPitch - physics.prevPitch) / safeDt;
  const droll = (tracking.headRoll - physics.prevRoll) / safeDt;

  physics.prevYaw = tracking.headYaw;
  physics.prevPitch = tracking.headPitch;
  physics.prevRoll = tracking.headRoll;

  // Hair spring + gentle ambient breeze ripple when antiStatic is active
  const hairBreezeX = antiStatic
    ? (Math.sin(physics.idleTime * 1.17) * 0.09 + Math.cos(physics.idleTime * 0.63) * 0.06) *
      (0.45 + physics.idleWeight * 0.55)
    : 0;
  const hairBreezeY = antiStatic
    ? Math.sin(physics.idleTime * 1.41 + 0.7) * 0.05 * (0.45 + physics.idleWeight * 0.55)
    : 0;
  const targetHairX = clamp(-tracking.headYaw * 0.45 - droll * 0.04 + hairBreezeX, -1.2, 1.2);
  const targetHairY = clamp(-tracking.headPitch * 0.25 + hairBreezeY, -0.8, 0.8);
  const hairK = 52;
  const hairDamp = 6.2;

  const ax = (targetHairX - physics.hairX) * hairK - physics.hairVx * hairDamp - dyaw * 1.2;
  const ay = (targetHairY - physics.hairY) * hairK - physics.hairVy * hairDamp - dpitch * 0.8;

  physics.hairVx += ax * safeDt;
  physics.hairX = clamp(physics.hairX + physics.hairVx * safeDt, -1.35, 1.35);
  physics.hairVy += ay * safeDt;
  physics.hairY = clamp(physics.hairY + physics.hairVy * safeDt, -1.0, 1.0);

  // Ear spring + subtle ear twitch
  const earIdleTwitch = antiStatic
    ? Math.sin(physics.idleTime * 0.87) * 0.03 * physics.idleWeight
    : 0;
  const earTarget = clamp(-droll * 0.06 - dyaw * 0.03 + earIdleTwitch, -0.45, 0.45);
  const earK = 80;
  const earDamp = 7.5;
  physics.earLeftV += ((earTarget - physics.earLeftAngle) * earK - physics.earLeftV * earDamp) * safeDt;
  physics.earLeftAngle += physics.earLeftV * safeDt;
  physics.earRightV += ((-earTarget * 0.8 - physics.earRightAngle) * earK - physics.earRightV * earDamp) * safeDt;
  physics.earRightAngle += physics.earRightV * safeDt;

  // Auto-blink when natural idle blinking is enabled
  if (autoBlink) {
    physics.blinkTimer -= safeDt;
    if (physics.blinkTimer <= 0) {
      // Quick close and open cycle lasting ~0.18s
      const p = -physics.blinkTimer / 0.18;
      if (p < 0.45) {
        physics.autoBlinkValue = p / 0.45;
      } else if (p < 1.0) {
        physics.autoBlinkValue = 1 - (p - 0.45) / 0.55;
      } else {
        physics.autoBlinkValue = 0;
        physics.blinkTimer = 2.4 + Math.random() * 3.4;
      }
    } else {
      physics.autoBlinkValue = 0;
    }
  } else {
    physics.autoBlinkValue = 0;
  }
}

const bgImageCache = new Map<string, HTMLImageElement>();

function getCachedBgImage(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = bgImageCache.get(url);
  if (!img) {
    // Prevent unbounded memory growth when users replace uploaded data URLs
    if (bgImageCache.size >= 10) {
      for (const key of bgImageCache.keys()) {
        if (key.startsWith('data:')) {
          bgImageCache.delete(key);
          if (bgImageCache.size < 8) break;
        }
      }
    }
    img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = url;
    bgImageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const gifDomHostId = 'taktikin-gif-host';
const gifDomCache = new Map<string, HTMLImageElement>();
const sourceVideoCache = new Map<string, HTMLVideoElement>();

function ensureGifHost(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  let host = document.getElementById(gifDomHostId);
  if (!host) {
    host = document.createElement('div');
    host.id = gifDomHostId;
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;overflow:hidden;';
    document.body.appendChild(host);
  }
  return host;
}

function getCachedAnimatedGif(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = gifDomCache.get(url);
  if (!img) {
    if (gifDomCache.size >= 10) {
      const oldestKey = gifDomCache.keys().next().value;
      if (oldestKey) {
        const oldEl = gifDomCache.get(oldestKey);
        oldEl?.remove();
        gifDomCache.delete(oldestKey);
      }
    }
    img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = url;
    const host = ensureGifHost();
    if (host) {
      host.appendChild(img);
    }
    gifDomCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function getCachedSourceVideo(url: string): HTMLVideoElement | null {
  if (typeof document === 'undefined') return null;
  let video = sourceVideoCache.get(url);
  if (!video) {
    if (sourceVideoCache.size >= 8) {
      const oldestKey = sourceVideoCache.keys().next().value;
      if (oldestKey) {
        const oldVid = sourceVideoCache.get(oldestKey);
        if (oldVid) {
          oldVid.pause();
          oldVid.removeAttribute('src');
          oldVid.load();
        }
        sourceVideoCache.delete(oldestKey);
      }
    }
    video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.src = url;
    video.play().catch(() => {});
    sourceVideoCache.set(url, video);
  } else if (video.paused && video.readyState >= 2) {
    video.play().catch(() => {});
  }
  return video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 ? video : null;
}

export interface BackgroundTransform {
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  rotation?: number;
}

export interface ForegroundOverlay {
  imageUrl?: string | null;
  visible?: boolean;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  rotation?: number;
  chromaEnabled?: boolean;
  chromaColor?: string;
  chromaSimilarity?: number;
  chromaSmoothness?: number;
  chromaSpill?: number;
}

export interface SourceAccessoryRenderLayer {
  id: string;
  mediaUrl: string | null;
  mediaKind: SourceAccessoryMediaKind;
  visible: boolean;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  crop: SourceAccessoryCrop;
  chromaEnabled: boolean;
  chromaColor: string;
  chromaSimilarity: number;
  chromaSmoothness: number;
  chromaSpill: number;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '').trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0, 177, 64];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

const slotChromaCache = new Map<string, { key: string; canvas: HTMLCanvasElement }>();

function applyChromaKeyToCanvas(
  canvas: HTMLCanvasElement,
  hexColor: string,
  similarity: number,
  smoothness: number,
  spill: number
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return;

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;

  const [kr, kg, kb] = parseHexRgb(hexColor);
  const kMax = Math.max(kr, kg, kb);
  const kMin = Math.min(kr, kg, kb);
  const isNeutralKey = kMax - kMin < 40;

  const ky = 0.299 * kr + 0.587 * kg + 0.114 * kb;
  const kcb = -0.168736 * kr - 0.331264 * kg + 0.5 * kb;
  const kcr = 0.5 * kr - 0.418688 * kg - 0.081312 * kb;

  const threshold = clamp(Number.isFinite(similarity) ? similarity : 32, 5, 90);
  const feather = Math.max(0.5, clamp(Number.isFinite(smoothness) ? smoothness : 15, 0, 50));
  const spillStrength = clamp(Number.isFinite(spill) ? spill : 35, 0, 100) / 100;
  const isGreenDominant = !isNeutralKey && kg > kr + 12 && kg > kb + 12;
  const isBlueDominant = !isNeutralKey && kb > kr + 12 && kb > kg + 12;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    let dist: number;
    if (isNeutralKey) {
      dist = Math.hypot(r - kr, g - kg, b - kb) / 4.4167;
    } else {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
      dist = Math.hypot((cb - kcb) * 1.15, (cr - kcr) * 1.15, (y - ky) * 0.32) / 1.85;
    }

    if (dist <= threshold) {
      data[i + 3] = 0;
      continue;
    }

    if (dist < threshold + feather) {
      const t = (dist - threshold) / feather;
      const smooth = t * t * (3 - 2 * t);
      data[i + 3] = Math.round(a * smooth);

      if (spillStrength > 0) {
        const edgeMix = spillStrength * (1 - smooth * 0.65);
        if (isGreenDominant) {
          const limit = Math.max(r, b);
          if (g > limit) g = Math.round(g - (g - limit) * edgeMix);
        } else if (isBlueDominant) {
          const limit = Math.max(r, g);
          if (b > limit) b = Math.round(b - (b - limit) * edgeMix);
        }
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
      }
    } else if (spillStrength > 0) {
      if (isGreenDominant) {
        const limit = (r + b) * 0.5 + 14;
        if (g > limit) {
          data[i + 1] = Math.round(g - (g - limit) * spillStrength * 0.55);
        }
      } else if (isBlueDominant) {
        const limit = (r + g) * 0.5 + 14;
        if (b > limit) {
          data[i + 2] = Math.round(b - (b - limit) * spillStrength * 0.55);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function getChromaKeyedCanvas(
  img: HTMLImageElement,
  imageUrl: string,
  hexColor: string,
  similarity: number,
  smoothness: number,
  spill: number
): HTMLCanvasElement {
  return getCroppedChromaKeyedCanvas(
    'fg_legacy',
    img,
    imageUrl,
    0,
    0,
    img.naturalWidth,
    img.naturalHeight,
    'static',
    1024,
    hexColor,
    similarity,
    smoothness,
    spill
  );
}

function getCroppedChromaKeyedCanvas(
  slotKey: string,
  sourceEl: HTMLImageElement | HTMLVideoElement,
  mediaUrl: string,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  frameSig: string,
  maxDim: number,
  hexColor: string,
  similarity: number,
  smoothness: number,
  spill: number
): HTMLCanvasElement {
  const sim = Math.round(clamp(Number.isFinite(similarity) ? similarity : 32, 5, 90));
  const soft = Math.round(clamp(Number.isFinite(smoothness) ? smoothness : 15, 0, 50));
  const sp = Math.round(clamp(Number.isFinite(spill) ? spill : 35, 0, 100));
  const color = (hexColor || '#00B140').toUpperCase();
  const ratio = Math.min(1, maxDim / Math.max(1, sw, sh));
  const targetW = Math.max(1, Math.round(sw * ratio));
  const targetH = Math.max(1, Math.round(sh * ratio));
  const key = `${targetW}x${targetH}|${Math.round(sx)},${Math.round(sy)},${Math.round(sw)},${Math.round(sh)}|${color}|${sim}|${soft}|${sp}|${frameSig}|${mediaUrl.slice(-36)}`;

  const existing = slotChromaCache.get(slotKey);
  if (existing && existing.key === key) {
    return existing.canvas;
  }

  const canvas = existing?.canvas || document.createElement('canvas');
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, targetW, targetH);
  applyChromaKeyToCanvas(canvas, color, sim, soft, sp);

  slotChromaCache.set(slotKey, { key, canvas });
  return canvas;
}

function drawSourceAccessoryLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layer: SourceAccessoryRenderLayer
): void {
  if (!layer.visible || !layer.mediaUrl) return;

  let sourceEl: HTMLImageElement | HTMLVideoElement | null = null;
  let natW = 0;
  let natH = 0;
  let frameSig = 'static';

  if (layer.mediaKind === 'video') {
    const vid = getCachedSourceVideo(layer.mediaUrl);
    if (!vid) return;
    sourceEl = vid;
    natW = vid.videoWidth;
    natH = vid.videoHeight;
    frameSig = String(Math.floor(vid.currentTime * 30));
  } else if (layer.mediaKind === 'gif') {
    const gifImg = getCachedAnimatedGif(layer.mediaUrl);
    if (!gifImg) return;
    sourceEl = gifImg;
    natW = gifImg.naturalWidth;
    natH = gifImg.naturalHeight;
    frameSig = String(Math.floor(performance.now() / 50));
  } else {
    const img = getCachedBgImage(layer.mediaUrl);
    if (!img) return;
    sourceEl = img;
    natW = img.naturalWidth;
    natH = img.naturalHeight;
  }

  if (!sourceEl || natW <= 0 || natH <= 0) return;

  const cropTop = clamp(Number(layer.crop?.top) || 0, 0, 45);
  const cropBottom = clamp(Number(layer.crop?.bottom) || 0, 0, Math.min(45, 90 - cropTop));
  const cropLeft = clamp(Number(layer.crop?.left) || 0, 0, 45);
  const cropRight = clamp(Number(layer.crop?.right) || 0, 0, Math.min(45, 90 - cropLeft));

  const sx = (cropLeft / 100) * natW;
  const sy = (cropTop / 100) * natH;
  const sw = Math.max(2, natW * (1 - (cropLeft + cropRight) / 100));
  const sh = Math.max(2, natH * (1 - (cropTop + cropBottom) / 100));

  const containScale = Math.min(width / sw, height / sh);
  const drawW = sw * containScale;
  const drawH = sh * containScale;

  const userScale = clamp(Number.isFinite(layer.scale) ? Number(layer.scale) : 1, 0.1, 3);
  const ox = clamp(Number.isFinite(layer.x) ? Number(layer.x) : 0, -100, 100) / 100;
  const oy = clamp(Number.isFinite(layer.y) ? Number(layer.y) : 0, -100, 100) / 100;
  const rotDeg = clamp(Number.isFinite(layer.rotation) ? Number(layer.rotation) : 0, -180, 180);

  ctx.save();
  ctx.translate(width * 0.5 + ox * width, height * 0.5 + oy * height);
  if (rotDeg !== 0) {
    ctx.rotate((rotDeg * Math.PI) / 180);
  }
  if (userScale !== 1) {
    ctx.scale(userScale, userScale);
  }

  if (layer.chromaEnabled) {
    const maxChromaDim = layer.mediaKind === 'image' ? 960 : 520;
    const keyed = getCroppedChromaKeyedCanvas(
      layer.id,
      sourceEl,
      layer.mediaUrl,
      sx,
      sy,
      sw,
      sh,
      frameSig,
      maxChromaDim,
      layer.chromaColor || '#00B140',
      layer.chromaSimilarity ?? 32,
      layer.chromaSmoothness ?? 15,
      layer.chromaSpill ?? 35
    );
    ctx.drawImage(keyed, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  } else {
    ctx.drawImage(sourceEl, sx, sy, sw, sh, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  }
  ctx.restore();
}

export interface SceneRenderOptions {
  showBackground?: boolean;
  showAvatar?: boolean;
  avatarOffsetX?: number;
  avatarFlipX?: boolean;
  bannerVisible?: boolean;
  bannerText?: string;
  bannerPosition?: 'top' | 'bottom';
  bannerAccentColor?: string;
}

export function renderAvatarFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: AvatarConfig,
  tracking: TrackingState,
  physics: PhysicsState,
  expression: ExpressionId,
  backgroundColor: string | null,
  backgroundImageUrl?: string | null,
  backgroundTransform?: BackgroundTransform,
  foregroundOverlay?: ForegroundOverlay,
  antiStatic: boolean = true,
  sceneOptions?: SceneRenderOptions,
  sourceAccessories?: SourceAccessoryRenderLayer[]
) {
  ctx.clearRect(0, 0, width, height);

  const sortedSources =
    sourceAccessories && sourceAccessories.length > 0
      ? [...sourceAccessories]
          .filter((item) => item.visible && item.mediaUrl)
          .sort((a, b) => (a.z ?? 1) - (b.z ?? 1))
      : [];

  const showBackground = sceneOptions?.showBackground !== false;
  const showAvatar = sceneOptions?.showAvatar !== false;

  if (showBackground && backgroundColor && backgroundColor !== 'transparent') {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);

    const bgImg = backgroundImageUrl ? getCachedBgImage(backgroundImageUrl) : null;
    if (bgImg) {
      // Cover-crop background image cleanly across portrait & landscape stages
      const coverScale = Math.max(width / bgImg.naturalWidth, height / bgImg.naturalHeight);
      const drawW = bgImg.naturalWidth * coverScale;
      const drawH = bgImg.naturalHeight * coverScale;

      const userScale = clamp(
        Number.isFinite(backgroundTransform?.scale) ? Number(backgroundTransform!.scale) : 1,
        0.5,
        3
      );
      const ox =
        clamp(
          Number.isFinite(backgroundTransform?.offsetX) ? Number(backgroundTransform!.offsetX) : 0,
          -100,
          100
        ) / 100;
      const oy =
        clamp(
          Number.isFinite(backgroundTransform?.offsetY) ? Number(backgroundTransform!.offsetY) : 0,
          -100,
          100
        ) / 100;
      const rotDeg = clamp(
        Number.isFinite(backgroundTransform?.rotation) ? Number(backgroundTransform!.rotation) : 0,
        -180,
        180
      );

      ctx.save();
      ctx.translate(width * 0.5 + ox * width, height * 0.5 + oy * height);
      if (rotDeg !== 0) {
        ctx.rotate((rotDeg * Math.PI) / 180);
      }
      if (userScale !== 1) {
        ctx.scale(userScale, userScale);
      }
      ctx.drawImage(bgImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();

      // Subtle studio depth vignette so the foreground VTuber character stays crisp
      const vignette = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        Math.min(width, height) * 0.18,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78
      );
      vignette.addColorStop(0, 'rgba(12, 12, 16, 0.04)');
      vignette.addColorStop(1, 'rgba(10, 10, 14, 0.34)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    } else if (backgroundColor === '#14171F') {
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.44,
        Math.min(width, height) * 0.08,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, 'rgba(62, 74, 108, 0.28)');
      grad.addColorStop(1, 'rgba(8, 9, 13, 0.48)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (backgroundColor === '#ECEFF4') {
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.4,
        Math.min(width, height) * 0.08,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
      grad.addColorStop(1, 'rgba(180, 190, 210, 0.3)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle non-repeating ambient studio bokeh on non-chroma backgrounds so large areas never stay pixel-frozen
    const normalizedBgHex = backgroundColor.trim().toUpperCase();
    const isChromaBg = normalizedBgHex === '#00B140' || normalizedBgHex === '#0047BB';
    if (antiStatic && !isChromaBg) {
      const t = physics.idleTime;
      const isLightBg = normalizedBgHex === '#ECEFF4';
      const minDim = Math.min(width, height);
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const speed = 0.14 + i * 0.047;
        const bx = width * (0.5 + 0.42 * Math.sin(t * speed + i * 1.37));
        const by = height * (0.48 + 0.38 * Math.cos(t * (speed * 0.83) + i * 2.11));
        const br = minDim * (0.045 + (i % 3) * 0.028);
        const alpha = (isLightBg ? 0.075 : 0.065) * (0.65 + 0.35 * Math.sin(t * 0.9 + i));
        const orb = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        if (isLightBg) {
          orb.addColorStop(0, `rgba(255, 92, 119, ${alpha.toFixed(3)})`);
          orb.addColorStop(1, 'rgba(255, 92, 119, 0)');
        } else {
          const tint = i % 2 === 0 ? '255, 92, 119' : '110, 168, 254';
          orb.addColorStop(0, `rgba(${tint}, ${alpha.toFixed(3)})`);
          orb.addColorStop(1, `rgba(${tint}, 0)`);
        }
        ctx.fillStyle = orb;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  const baseUnit = Math.min(width, height) / 480;
  const s = baseUnit * (config.scale || 1);
  const breath = Math.sin(physics.breathPhase);

  // Organic non-repeating anti-static motion (irrational frequency ratios avoid GIF-loop flags)
  let idleYaw = 0;
  let idlePitch = 0;
  let idleRoll = 0;
  let idlePosX = 0;
  let idlePosY = 0;
  let idleGazeX = 0;
  let idleGazeY = 0;
  let idleSmile = 0;

  if (antiStatic) {
    const t = physics.idleTime;
    const w = physics.idleWeight;
    idleYaw =
      (Math.sin(t * 0.43) * 0.055 + Math.cos(t * 0.71 + 0.8) * 0.035) * w;
    idlePitch =
      (Math.sin(t * 0.59 + 0.4) * 0.04 + Math.cos(t * 0.29) * 0.022) * w;
    idleRoll =
      (Math.sin(t * 0.37 + 1.2) * 0.032 + Math.sin(t * 0.83) * 0.016) * w;
    idlePosX = Math.sin(t * 0.31 + 0.5) * 0.05 * w;
    idlePosY = Math.sin(t * 0.53) * 0.04 * w;
    idleGazeX = physics.saccadeX * (0.45 + 0.55 * w);
    idleGazeY = physics.saccadeY * (0.45 + 0.55 * w);
    idleSmile = Math.max(0, Math.sin(t * 0.33 + 0.4)) * 0.14 * w;

    if (physics.microGestureType !== 'none') {
      const env = Math.sin((physics.microGestureAge / 2.2) * Math.PI);
      if (physics.microGestureType === 'tilt') {
        idleRoll += physics.microGestureDir * 0.08 * env * w;
        idleYaw += physics.microGestureDir * 0.05 * env * w;
      } else if (physics.microGestureType === 'nod') {
        idlePitch += Math.sin(physics.microGestureAge * 5.2) * 0.065 * env * w;
      } else if (physics.microGestureType === 'glance') {
        idleGazeX += physics.microGestureDir * 0.26 * env * w;
        idleSmile += 0.16 * env * w;
      }
    }
  }

  const yaw = clamp(tracking.headYaw + idleYaw, -1, 1);
  const pitch = clamp(tracking.headPitch + idlePitch, -1, 1);
  const roll = clamp(tracking.headRoll + idleRoll, -0.6, 0.6);
  const liveGazeX = clamp(tracking.gazeX + idleGazeX, -1, 1);
  const liveGazeY = clamp(tracking.gazeY + idleGazeY, -1, 1);

  // Derived color palette
  const hairDark = shadeHex(config.hairColor, -0.26);
  const hairDeep = shadeHex(config.hairColor, -0.42);
  const hairLight = shadeHex(config.hairColor, 0.16);
  const skinShadow = shadeHex(config.skinColor, -0.14);
  const skinOutline = shadeHex(config.skinColor, -0.48);
  const outfitDark = shadeHex(config.outfitColor, -0.22);
  const outfitLight = shadeHex(config.outfitColor, 0.12);
  const eyeDark = shadeHex(config.eyeColor, -0.42);
  const eyeBright = shadeHex(config.eyeColor, 0.38);
  const outlineColor = '#1E1A24';

  // Root anchor centered slightly low so head + ears fit comfortably
  const sceneOffsetX = clamp(
    Number.isFinite(sceneOptions?.avatarOffsetX) ? Number(sceneOptions!.avatarOffsetX) : 0,
    -0.8,
    0.8
  );
  const avatarFlipX = Boolean(sceneOptions?.avatarFlipX);
  const centerX =
    width * 0.5 + sceneOffsetX * width * 0.5 + (tracking.posX + idlePosX) * 36 * s;
  const centerY =
    height * 0.53 +
    config.offsetY * height * 0.22 +
    (tracking.posY + idlePosY) * 24 * s +
    breath * (antiStatic ? 3.8 : 2.4) * s;

  // --- Back Source Accessories (Z < 0 renders behind avatar, above background) ---
  for (const acc of sortedSources) {
    if (acc.z < 0) {
      drawSourceAccessoryLayer(ctx, width, height, acc);
    }
  }

  if (showAvatar) {
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.scale(avatarFlipX ? -s : s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // =========================================================================
  // 1. BACK HAIR (behind shoulders, strongest parallax shift)
  // =========================================================================
  const backHairShiftX = -yaw * 18 + physics.hairX * 14;
  const backHairShiftY = -pitch * 10 + physics.hairY * 8 + breath * 1.6;
  ctx.save();
  ctx.translate(backHairShiftX, backHairShiftY);
  ctx.rotate(roll * 0.35 + physics.hairX * 0.04);

  if (config.hairStyle === 'long') {
    const grad = ctx.createLinearGradient(0, -140, 0, 220);
    grad.addColorStop(0, hairDark);
    grad.addColorStop(1, hairDeep);
    ctx.fillStyle = grad;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-104, -30);
    ctx.bezierCurveTo(-136, 40, -142, 130, -126, 225);
    ctx.quadraticCurveTo(-90, 210, -76, 232);
    ctx.quadraticCurveTo(0, 240, 76, 232);
    ctx.quadraticCurveTo(90, 210, 126, 225);
    ctx.bezierCurveTo(142, 130, 136, 40, 104, -30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle vertical strand accents
    ctx.strokeStyle = rgba(config.hairAccentColor, 0.22);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-98, 55);
    ctx.quadraticCurveTo(-104, 125, -92, 195);
    ctx.moveTo(98, 55);
    ctx.quadraticCurveTo(104, 125, 92, 195);
    ctx.stroke();
  } else if (config.hairStyle === 'twintails') {
    const sway = physics.hairX * 22;
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(side * 96, -54);
      ctx.rotate(side * (0.14 - yaw * 0.08) + physics.hairX * 0.14);

      const grad = ctx.createLinearGradient(0, 0, side * 30, 210);
      grad.addColorStop(0, config.hairColor);
      grad.addColorStop(0.65, hairDark);
      grad.addColorStop(1, config.hairAccentColor);

      ctx.fillStyle = grad;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * 58, 22, side * 78 + sway * 0.4, 120, side * 52 + sway, 220);
      ctx.quadraticCurveTo(side * 26 + sway * 0.7, 196, side * 12 + sway * 0.6, 226);
      ctx.bezierCurveTo(-side * 12, 145, -side * 10, 56, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hair tie ribbon
      ctx.fillStyle = config.accessoryColor;
      ctx.beginPath();
      ctx.ellipse(side * 4, 2, 15, 10, side * -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  } else if (config.hairStyle === 'bob') {
    ctx.fillStyle = hairDark;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-106, -34);
    ctx.bezierCurveTo(-128, 30, -124, 96, -94, 118);
    ctx.quadraticCurveTo(0, 128, 94, 118);
    ctx.bezierCurveTo(124, 96, 128, 30, 106, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (config.hairStyle === 'wolf') {
    ctx.fillStyle = hairDark;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-102, -32);
    ctx.lineTo(-128, 38);
    ctx.lineTo(-108, 60);
    ctx.lineTo(-122, 128);
    ctx.lineTo(-82, 116);
    ctx.lineTo(-68, 154);
    ctx.lineTo(-22, 128);
    ctx.lineTo(22, 128);
    ctx.lineTo(68, 154);
    ctx.lineTo(82, 116);
    ctx.lineTo(122, 128);
    ctx.lineTo(108, 60);
    ctx.lineTo(128, 38);
    ctx.lineTo(102, -32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // =========================================================================
  // 2. BODY, SHOULDERS & OUTFIT
  // =========================================================================
  ctx.save();
  ctx.translate(yaw * 5, 112 + breath * 2.2);
  ctx.rotate(roll * 0.12);

  // Shoulders base silhouette
  const bodyGrad = ctx.createLinearGradient(0, -10, 0, 175);
  bodyGrad.addColorStop(0, outfitLight);
  bodyGrad.addColorStop(0.6, config.outfitColor);
  bodyGrad.addColorStop(1, outfitDark);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(-136, 170);
  ctx.bezierCurveTo(-134, 82, -110, 26, -54, 14);
  ctx.lineTo(54, 14);
  ctx.bezierCurveTo(110, 26, 134, 82, 136, 170);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (config.outfit === 'hoodie') {
    // Hood rim behind neck
    ctx.fillStyle = shadeHex(config.outfitColor, -0.14);
    ctx.beginPath();
    ctx.ellipse(0, 14, 62, 26, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Accent hood trim
    ctx.strokeStyle = config.outfitAccentColor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-48, 18);
    ctx.quadraticCurveTo(0, 56, 48, 18);
    ctx.stroke();

    // Front V seam
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-50, 16);
    ctx.quadraticCurveTo(0, 52, 50, 16);
    ctx.stroke();

    // Drawstrings
    ctx.strokeStyle = '#F4F5F7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-22, 34);
    ctx.quadraticCurveTo(-24, 68, -20, 92);
    ctx.moveTo(22, 34);
    ctx.quadraticCurveTo(24, 68, 20, 92);
    ctx.stroke();

    // Drawstring tips
    ctx.fillStyle = config.outfitAccentColor;
    ctx.beginPath();
    ctx.arc(-20, 95, 4.5, 0, Math.PI * 2);
    ctx.arc(20, 95, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (config.outfit === 'sailor') {
    // Sailor collar flap
    ctx.fillStyle = shadeHex(config.outfitAccentColor, -0.18);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-64, 14);
    ctx.lineTo(-92, 54);
    ctx.quadraticCurveTo(-48, 72, 0, 80);
    ctx.quadraticCurveTo(48, 72, 92, 54);
    ctx.lineTo(64, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp white collar stripe
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-78, 48);
    ctx.quadraticCurveTo(-42, 64, 0, 71);
    ctx.quadraticCurveTo(42, 64, 78, 48);
    ctx.stroke();

    // Inner V
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-30, 12);
    ctx.lineTo(0, 66);
    ctx.lineTo(30, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bow ribbon
    ctx.fillStyle = config.outfitAccentColor;
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.lineTo(-28, 40);
    ctx.lineTo(-24, 74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.lineTo(28, 40);
    ctx.lineTo(24, 74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ribbon knot
    ctx.beginPath();
    ctx.arc(0, 56, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Streetwear Jacket with inner tee & lapels
    ctx.fillStyle = '#F4F5F7';
    ctx.beginPath();
    ctx.moveTo(-34, 12);
    ctx.lineTo(34, 12);
    ctx.lineTo(28, 170);
    ctx.lineTo(-28, 170);
    ctx.closePath();
    ctx.fill();

    // Jacket zipper/accent lapels
    ctx.fillStyle = shadeHex(config.outfitColor, 0.08);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-58, 12);
    ctx.lineTo(-26, 12);
    ctx.lineTo(-34, 78);
    ctx.lineTo(-68, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(58, 12);
    ctx.lineTo(26, 12);
    ctx.lineTo(34, 78);
    ctx.lineTo(68, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle accent stripe on shoulders
    ctx.fillStyle = config.outfitAccentColor;
    ctx.beginPath();
    drawRoundRect(ctx, -108, 46, 22, 6, 3);
    drawRoundRect(ctx, 86, 46, 22, 6, 3);
    ctx.fill();
  }

  // Neck + chin shadow
  ctx.fillStyle = config.skinColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-25, -24);
  ctx.lineTo(-23, 22);
  ctx.quadraticCurveTo(0, 34, 23, 22);
  ctx.lineTo(25, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(yaw * 3, -6, 23, 18, 0, 0, Math.PI);
  ctx.fill();
  ctx.restore();

  // =========================================================================
  // 3. HEAD GROUP (rotates & translates cleanly)
  // =========================================================================
  ctx.save();
  ctx.translate(yaw * 10, -14 + pitch * 10);
  ctx.rotate(roll * 0.85);

  // Subtle horizontal perspective squeeze for yaw
  const headCenterX = yaw * 14;
  const headCenterY = pitch * 10;

  // --- Back Accessories: Cat Ears / Fox Ears ---
  if (config.accessory === 'cat_ears' || config.accessory === 'fox_ears') {
    const isFox = config.accessory === 'fox_ears';
    const earH = isFox ? 96 : 74;
    const earSpread = isFox ? 78 : 74;
    [-1, 1].forEach((side) => {
      const twitch =
        (side < 0 ? physics.earLeftAngle : physics.earRightAngle) +
        (expression === 'surprised' ? side * 0.14 : 0) +
        (expression === 'happy' ? Math.sin(physics.breathPhase * 3.5) * 0.04 * side : 0);
      ctx.save();
      ctx.translate(side * earSpread - yaw * 6, -86);
      ctx.rotate(side * (isFox ? 0.36 : 0.42) + twitch);

      ctx.fillStyle = config.hairColor;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-30, 14);
      ctx.quadraticCurveTo(-22, -earH * 0.55, 0, -earH);
      ctx.quadraticCurveTo(22, -earH * 0.55, 30, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner ear color
      ctx.fillStyle = isFox ? '#FDE4D3' : rgba(config.accessoryColor, 0.82);
      ctx.beginPath();
      ctx.moveTo(-16, 4);
      ctx.quadraticCurveTo(-11, -earH * 0.38, 0, -earH * 0.68);
      ctx.quadraticCurveTo(11, -earH * 0.38, 16, 4);
      ctx.closePath();
      ctx.fill();

      if (isFox) {
        // Fox ear cream tip
        ctx.fillStyle = '#FFF7EE';
        ctx.beginPath();
        ctx.moveTo(-10, -earH * 0.7);
        ctx.quadraticCurveTo(0, -earH * 0.98, 10, -earH * 0.7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    });
  }

  // --- Side Ears ---
  [-1, 1].forEach((side) => {
    const earVis = side < 0 ? clamp(1 - yaw * 0.6, 0.35, 1.1) : clamp(1 + yaw * 0.6, 0.35, 1.1);
    ctx.save();
    ctx.translate(side * 98 - yaw * 4, 24);
    ctx.scale(earVis, 1);
    ctx.fillStyle = skinShadow;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 22, side * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // --- Hair Dome (under face top) ---
  ctx.fillStyle = config.hairColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.ellipse(-yaw * 4, -22, 112, 106, 0, Math.PI * 0.82, Math.PI * 2.18);
  ctx.fill();
  ctx.stroke();

  // --- Face Base ---
  const faceGrad = ctx.createLinearGradient(0, -90, 0, 112);
  faceGrad.addColorStop(0, shadeHex(config.skinColor, 0.04));
  faceGrad.addColorStop(0.76, config.skinColor);
  faceGrad.addColorStop(1, skinShadow);

  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = skinOutline;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-94 + yaw * 4, -14);
  ctx.bezierCurveTo(-96 + yaw * 4, 48, -68 + headCenterX * 0.7, 94, headCenterX * 0.9, 108 + pitch * 8);
  ctx.bezierCurveTo(68 + headCenterX * 0.7, 94, 96 + yaw * 4, 48, 94 + yaw * 4, -14);
  ctx.bezierCurveTo(92, -88, -92, -88, -94 + yaw * 4, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle forehead bang shadow
  ctx.fillStyle = rgba('#7B4E44', 0.12);
  ctx.beginPath();
  ctx.ellipse(headCenterX * 0.3, -24 + pitch * 6, 86, 42, 0, 0, Math.PI);
  ctx.fill();

  // --- Facial Features Group ---
  ctx.save();
  ctx.translate(headCenterX * 0.85, headCenterY * 0.75);

  // Blush cheeks (stronger on happy / shy)
  const blushAlpha =
    expression === 'shy' ? 0.58 : expression === 'happy' ? 0.44 : 0.24;
  [-48, 48].forEach((bx) => {
    const bGrad = ctx.createRadialGradient(bx, 42, 2, bx, 42, 26);
    bGrad.addColorStop(0, `rgba(255, 118, 138, ${blushAlpha})`);
    bGrad.addColorStop(1, 'rgba(255, 118, 138, 0)');
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.ellipse(bx, 42, 26, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  if (expression === 'shy') {
    ctx.strokeStyle = 'rgba(255, 92, 119, 0.55)';
    ctx.lineWidth = 2;
    [-54, -46, -38, 38, 46, 54].forEach((lx) => {
      ctx.beginPath();
      ctx.moveTo(lx + 2, 37);
      ctx.lineTo(lx - 2, 46);
      ctx.stroke();
    });
  }

  // --- Eyes ---
  const baseBlinkL = Math.max(tracking.blinkLeft, physics.autoBlinkValue);
  const baseBlinkR = Math.max(tracking.blinkRight, physics.autoBlinkValue);

  const eyeConfigs = [
    {
      side: -1,
      x: -41,
      blink: expression === 'wink' ? 1 : baseBlinkL,
      brow: tracking.browLeft,
    },
    {
      side: 1,
      x: 41,
      blink: baseBlinkR,
      brow: tracking.browRight,
    },
  ];

  const eyeHeightBase =
    config.eyeStyle === 'bright' ? 28 : config.eyeStyle === 'sharp' ? 20 : 25;
  const eyeWidthBase =
    config.eyeStyle === 'sharp' ? 26 : 23;

  eyeConfigs.forEach(({ side, x, blink, brow }) => {
    const ey = 14;
    const perspX = side < 0 ? clamp(1 + yaw * 0.14, 0.78, 1.1) : clamp(1 - yaw * 0.14, 0.78, 1.1);

    ctx.save();
    ctx.translate(x, ey);
    ctx.scale(perspX, 1);

    // Effective open amount (0 = closed, 1 = wide open)
    let open = clamp(1 - blink, 0, 1);
    if (expression === 'surprised') open = 1.16;

    if (expression === 'happy' || (expression === 'wink' && side < 0)) {
      // Joyful curved crescent eye
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(0, -16, 22, 4);
      ctx.stroke();

      ctx.strokeStyle = hairLight;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -1);
      ctx.quadraticCurveTo(0, -18, 18, -1);
      ctx.stroke();
    } else if (open < 0.22) {
      // Closed blink line
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(-22, 6);
      ctx.quadraticCurveTo(0, 12, 22, 4);
      ctx.stroke();
    } else {
      const eh = eyeHeightBase * open;
      const ew = eyeWidthBase;

      // Sclera clip path
      ctx.save();
      ctx.beginPath();
      if (config.eyeStyle === 'sharp') {
        ctx.moveTo(-ew, -eh * 0.1 + side * 4);
        ctx.quadraticCurveTo(0, -eh * 1.1, ew, -eh * 0.15 - side * 4);
        ctx.quadraticCurveTo(0, eh * 0.96, -ew, -eh * 0.1 + side * 4);
      } else {
        ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
      }
      ctx.closePath();

      // White sclera fill
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.clip();

      // Subtle top lid shadow inside sclera
      ctx.fillStyle = 'rgba(40, 35, 65, 0.12)';
      ctx.fillRect(-ew - 4, -eh - 4, ew * 2 + 8, eh * 0.42);

      // Iris with gaze tracking
      const gazeScale = expression === 'surprised' ? 0.78 : 1;
      const ix = clamp(liveGazeX * 8, -9, 9);
      const iy = clamp(liveGazeY * 6, -6, 6);
      const irx = 15.5 * gazeScale;
      const iry = Math.min(20, eyeHeightBase * 0.8) * gazeScale;

      const irisGrad = ctx.createLinearGradient(ix, iy - iry, ix, iy + iry);
      irisGrad.addColorStop(0, eyeDark);
      irisGrad.addColorStop(0.48, config.eyeColor);
      irisGrad.addColorStop(1, eyeBright);

      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ix, iy + 2, irx, iry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lower glowing crescent in iris
      ctx.fillStyle = rgba('#FFFFFF', 0.36);
      ctx.beginPath();
      ctx.ellipse(ix, iy + iry * 0.56, irx * 0.68, iry * 0.32, 0, 0, Math.PI);
      ctx.fill();

      // Pupil
      ctx.fillStyle = '#181422';
      ctx.beginPath();
      ctx.ellipse(ix, iy + 1, irx * 0.42, iry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Primary crisp specular catchlight
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ix - 6, iy - 6, 5.2, 6.2, -0.25, 0, Math.PI * 2);
      ctx.fill();

      // Secondary tiny sparkle
      ctx.beginPath();
      ctx.arc(ix + 7, iy + 7, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Thick expressive upper eyelash
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      if (config.eyeStyle === 'sharp') {
        ctx.moveTo(-ew - 3, -eh * 0.05 + side * 4);
        ctx.quadraticCurveTo(0, -eh * 1.15, ew + 3, -eh * 0.1 - side * 5);
      } else {
        ctx.moveTo(-ew - 2, -eh * 0.15);
        ctx.quadraticCurveTo(0, -eh * 1.18, ew + 2, -eh * 0.18);
      }
      ctx.stroke();

      // Lower delicate eyelash line
      ctx.strokeStyle = rgba(outlineColor, 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-ew * 0.5, eh * 0.85);
      ctx.quadraticCurveTo(0, eh * 0.96, ew * 0.5, eh * 0.85);
      ctx.stroke();
    }

    // --- Eyebrow ---
    let browLift = brow * 10;
    let browTilt = 0;
    if (expression === 'happy') browLift -= 5;
    if (expression === 'surprised') browLift -= 11;
    if (expression === 'sad') {
      browLift -= 3;
      browTilt = side * -0.26;
    }
    if (expression === 'angry') {
      browLift += 7;
      browTilt = side * 0.34;
    }
    if (expression === 'shy') {
      browLift -= 2;
      browTilt = side * -0.18;
    }

    ctx.save();
    ctx.translate(0, -34 + browLift);
    ctx.rotate(browTilt);
    ctx.strokeStyle = hairDark;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-18, 2);
    ctx.quadraticCurveTo(0, -5, 18, 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  });

  // --- Nose ---
  ctx.fillStyle = rgba(skinOutline, 0.55);
  ctx.beginPath();
  ctx.moveTo(-1, 36);
  ctx.lineTo(2, 41);
  ctx.lineTo(-1.5, 42);
  ctx.closePath();
  ctx.fill();

  // --- Mouth (Full Lip-Sync & Expression) ---
  let mouthOpen = clamp(tracking.mouthOpen, 0, 1);
  let smile = clamp(tracking.mouthSmile + idleSmile, -1, 1);
  const pucker = clamp(tracking.mouthPucker, 0, 1);

  if (expression === 'happy') {
    smile = Math.max(smile, 0.85);
    mouthOpen = Math.max(mouthOpen, 0.32);
  } else if (expression === 'surprised') {
    mouthOpen = Math.max(mouthOpen, 0.72);
    smile = 0;
  } else if (expression === 'sad') {
    smile = Math.min(smile, -0.7);
  } else if (expression === 'angry') {
    smile = Math.min(smile, -0.55);
  } else if (expression === 'shy') {
    smile = 0.25;
    mouthOpen = Math.min(mouthOpen, 0.2);
  }

  ctx.save();
  ctx.translate(0, 66);

  const mw = (18 + smile * 10) * (1 - pucker * 0.42);
  const mh = mouthOpen * 22;

  if (mouthOpen < 0.08) {
    ctx.strokeStyle = '#6B3E44';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-mw, -smile * 4);
    ctx.quadraticCurveTo(0, 5 + smile * 8, mw, -smile * 4);
    ctx.stroke();
  } else {
    // Open anime mouth
    ctx.save();
    ctx.beginPath();
    if (pucker > 0.45 || expression === 'surprised') {
      ctx.ellipse(0, mh * 0.15, Math.max(9, mw * 0.52), Math.max(10, mh * 0.78), 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(-mw, -smile * 2);
      ctx.quadraticCurveTo(0, 2 - smile * 3, mw, -smile * 2);
      ctx.bezierCurveTo(mw * 0.9, mh * 1.15, -mw * 0.9, mh * 1.15, -mw, -smile * 2);
    }
    ctx.closePath();

    ctx.fillStyle = '#592331';
    ctx.fill();
    ctx.clip();

    // Tongue
    ctx.fillStyle = '#E8728A';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.85, mw * 0.72, Math.max(8, mh * 0.55), 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper teeth highlight when smiling wide
    if (smile > 0.15 && pucker < 0.4) {
      ctx.fillStyle = '#FFF9FA';
      ctx.fillRect(-mw, -6, mw * 2, 7.5);
    }
    ctx.restore();

    // Mouth outline
    ctx.strokeStyle = '#5A2B36';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (pucker > 0.45 || expression === 'surprised') {
      ctx.ellipse(0, mh * 0.15, Math.max(9, mw * 0.52), Math.max(10, mh * 0.78), 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(-mw, -smile * 2);
      ctx.quadraticCurveTo(0, 2 - smile * 3, mw, -smile * 2);
      ctx.bezierCurveTo(mw * 0.9, mh * 1.15, -mw * 0.9, mh * 1.15, -mw, -smile * 2);
    }
    ctx.stroke();
  }
  ctx.restore();

  // --- Glasses (optional, sits on nose bridge) ---
  if (config.accessory === 'glasses') {
    ctx.strokeStyle = config.accessoryColor;
    ctx.lineWidth = 3.2;
    ctx.fillStyle = 'rgba(200, 228, 255, 0.12)';
    [-41, 41].forEach((gx) => {
      ctx.beginPath();
      drawRoundRect(ctx, gx - 28, -9, 56, 44, 14);
      ctx.fill();
      ctx.stroke();
    });
    // Bridge
    ctx.beginPath();
    ctx.moveTo(-13, 12);
    ctx.quadraticCurveTo(0, 7, 13, 12);
    ctx.stroke();
  }

  ctx.restore(); // End facial features group

  // =========================================================================
  // 4. FRONT BANGS & SIDE STRANDS (hair physics + angel-ring highlight)
  // =========================================================================
  ctx.save();
  ctx.translate(yaw * 10 + physics.hairX * 8, pitch * 5 + physics.hairY * 5);

  const hairGrad = ctx.createLinearGradient(0, -134, 0, 42);
  hairGrad.addColorStop(0, hairLight);
  hairGrad.addColorStop(0.55, config.hairColor);
  hairGrad.addColorStop(1, hairDark);

  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3;

  // Sweeping bangs
  ctx.beginPath();
  ctx.moveTo(-110, -28);
  ctx.bezierCurveTo(-116, -110, -56, -134, 0, -134);
  ctx.bezierCurveTo(56, -134, 116, -110, 110, -28);
  // Bang tips
  ctx.quadraticCurveTo(96, -12, 84, -4);
  ctx.quadraticCurveTo(78, -28, 62, -16);
  ctx.quadraticCurveTo(52, 10, 38, 12);
  ctx.quadraticCurveTo(32, -18, 18, -16);
  ctx.quadraticCurveTo(8, 14, -4, 16);
  ctx.quadraticCurveTo(-16, -16, -30, -12);
  ctx.quadraticCurveTo(-40, 12, -54, 10);
  ctx.quadraticCurveTo(-66, -16, -78, -26);
  ctx.quadraticCurveTo(-92, -8, -110, -28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Side face-framing strands
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.moveTo(side * 96, -36);
    ctx.bezierCurveTo(
      side * 114,
      14,
      side * 108 + physics.hairX * 9,
      68,
      side * 78 + physics.hairX * 14,
      118
    );
    ctx.bezierCurveTo(
      side * 86 + physics.hairX * 7,
      64,
      side * 82,
      20,
      side * 76,
      -26
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // Glossy anime angel-ring hair highlight
  ctx.fillStyle = rgba(config.hairAccentColor, 0.42);
  ctx.beginPath();
  ctx.moveTo(-72, -62);
  ctx.quadraticCurveTo(0, -82, 72, -62);
  ctx.quadraticCurveTo(64, -46, 26, -54);
  ctx.quadraticCurveTo(0, -60, -26, -54);
  ctx.quadraticCurveTo(-64, -46, -72, -62);
  ctx.closePath();
  ctx.fill();

  ctx.restore(); // End front bangs

  // --- Front Accessories: Headphones / Hair Ribbon ---
  if (config.accessory === 'headphones') {
    // Headband arc
    ctx.strokeStyle = '#252934';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, -18, 114, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();

    ctx.strokeStyle = config.accessoryColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -18, 118, Math.PI * 1.24, Math.PI * 1.76);
    ctx.stroke();

    // Ear cups
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(side * 108 - yaw * 6, 16);
      ctx.fillStyle = '#252934';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      drawRoundRect(ctx, -16, -34, 32, 68, 14);
      ctx.fill();
      ctx.stroke();

      // Glowing accent ring
      ctx.fillStyle = config.accessoryColor;
      ctx.beginPath();
      drawRoundRect(ctx, -5, -18, 10, 36, 5);
      ctx.fill();
      ctx.restore();
    });
  } else if (config.accessory === 'ribbon') {
    ctx.save();
    ctx.translate(64 - yaw * 5, -96);
    ctx.rotate(0.32 + physics.hairX * 0.08);
    ctx.fillStyle = config.accessoryColor;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-28, -16);
    ctx.lineTo(-22, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(28, -16);
    ctx.lineTo(22, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore(); // End head group
  ctx.restore(); // End root transform
  } // End showAvatar

  // --- Foreground Overlay Layer (uploaded accessories: mic, desk, frame, sticker, etc.) ---
  if (foregroundOverlay?.imageUrl && foregroundOverlay.visible !== false) {
    const fgImg = getCachedBgImage(foregroundOverlay.imageUrl);
    if (fgImg) {
      // Contain-fit so full accessory stays visible before user scales/pans/rotates it
      const containScale = Math.min(width / fgImg.naturalWidth, height / fgImg.naturalHeight);
      const drawW = fgImg.naturalWidth * containScale;
      const drawH = fgImg.naturalHeight * containScale;

      const userScale = clamp(
        Number.isFinite(foregroundOverlay.scale) ? Number(foregroundOverlay.scale) : 1,
        0.1,
        3
      );
      const ox =
        clamp(
          Number.isFinite(foregroundOverlay.offsetX) ? Number(foregroundOverlay.offsetX) : 0,
          -100,
          100
        ) / 100;
      const oy =
        clamp(
          Number.isFinite(foregroundOverlay.offsetY) ? Number(foregroundOverlay.offsetY) : 0,
          -100,
          100
        ) / 100;
      const rotDeg = clamp(
        Number.isFinite(foregroundOverlay.rotation) ? Number(foregroundOverlay.rotation) : 0,
        -180,
        180
      );

      ctx.save();
      ctx.translate(width * 0.5 + ox * width, height * 0.5 + oy * height);
      if (rotDeg !== 0) {
        ctx.rotate((rotDeg * Math.PI) / 180);
      }
      if (userScale !== 1) {
        ctx.scale(userScale, userScale);
      }
      const fgSource = foregroundOverlay.chromaEnabled
        ? getChromaKeyedCanvas(
            fgImg,
            foregroundOverlay.imageUrl,
            foregroundOverlay.chromaColor || '#00B140',
            foregroundOverlay.chromaSimilarity ?? 32,
            foregroundOverlay.chromaSmoothness ?? 15,
            foregroundOverlay.chromaSpill ?? 35
          )
        : fgImg;
      ctx.drawImage(fgSource, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }
  }

  // --- Front Source Accessories (Z >= 0 renders in front of avatar) ---
  for (const acc of sortedSources) {
    if (acc.z >= 0) {
      drawSourceAccessoryLayer(ctx, width, height, acc);
    }
  }

  // --- Optional Scene Lower-Third / Title Banner (OBS-style Text Source) ---
  const bannerText = sceneOptions?.bannerVisible ? (sceneOptions.bannerText || '').trim() : '';
  if (bannerText) {
    const scaleFactor = clamp(Math.min(width, height) / 480, 0.55, 2.2);
    const fontSize = Math.round(15 * scaleFactor);
    const padX = Math.round(18 * scaleFactor);
    const padY = Math.round(9 * scaleFactor);
    const radius = Math.round(12 * scaleFactor);
    const accentColor = sceneOptions?.bannerAccentColor || config.accessoryColor || '#FF5C77';
    ctx.save();
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const maxTextWidth = width * 0.84;
    let display = bannerText;
    while (display.length > 3 && ctx.measureText(display).width > maxTextWidth - padX * 2) {
      display = `${display.slice(0, -2)}…`;
    }
    const textWidth = ctx.measureText(display).width;
    const boxW = Math.min(maxTextWidth, textWidth + padX * 2 + Math.round(12 * scaleFactor));
    const boxH = fontSize + padY * 2;
    const boxX = (width - boxW) * 0.5;
    const margin = Math.round(Math.max(18, height * 0.045));
    const boxY = sceneOptions?.bannerPosition === 'top' ? margin : height - boxH - margin;

    ctx.fillStyle = 'rgba(12, 14, 20, 0.82)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
    ctx.beginPath();
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.fill();
    ctx.stroke();

    // Accent bar on left edge (OBS lower-third style)
    ctx.fillStyle = accentColor;
    const barW = Math.round(4.5 * scaleFactor);
    ctx.beginPath();
    drawRoundRect(ctx, boxX + Math.round(6 * scaleFactor), boxY + padY * 0.55, barW, boxH - padY * 1.1, barW * 0.5);
    ctx.fill();

    ctx.fillStyle = '#F4F5F7';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(display, boxX + padX + Math.round(4 * scaleFactor), boxY + boxH * 0.52);
    ctx.restore();
  }
}
