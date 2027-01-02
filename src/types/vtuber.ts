export type HairStyle = 'bob' | 'twintails' | 'long' | 'wolf';
export type EyeStyle = 'round' | 'sharp' | 'bright';
export type AccessoryType = 'none' | 'cat_ears' | 'fox_ears' | 'headphones' | 'glasses' | 'ribbon';
export type OutfitStyle = 'hoodie' | 'sailor' | 'jacket';
export type ExpressionId = 'neutral' | 'happy' | 'surprised' | 'shy' | 'wink' | 'sad' | 'angry';

export interface AvatarConfig {
  id: string;
  name: string;
  hairStyle: HairStyle;
  eyeStyle: EyeStyle;
  accessory: AccessoryType;
  outfit: OutfitStyle;
  hairColor: string;
  hairAccentColor: string;
  eyeColor: string;
  skinColor: string;
  outfitColor: string;
  outfitAccentColor: string;
  accessoryColor: string;
  scale: number;
  offsetY: number;
}

export interface TrackingState {
  // Normalized -1..1 head rotation
  headYaw: number;
  headPitch: number;
  headRoll: number;
  // Normalized -1..1 eye gaze
  gazeX: number;
  gazeY: number;
  // 0 = open, 1 = closed
  blinkLeft: number;
  blinkRight: number;
  // 0 = closed, 1 = wide open
  mouthOpen: number;
  // -1 = frown, 0 = neutral, 1 = wide smile
  mouthSmile: number;
  // 0..1 rounded "O/U" mouth
  mouthPucker: number;
  // -1 = furrowed, 0 = neutral, 1 = raised
  browLeft: number;
  browRight: number;
  // Optional head shift for subtle parallax
  posX: number;
  posY: number;
}

export type TrackingResolution = '240p' | '360p' | '480p';
export type TrackingDelegate = 'CPU' | 'GPU';
export type TrackingSource = 'manual' | 'camera' | 'audio' | 'camera_audio';
export type PipShape = 'normal' | 'square' | 'circle';

export interface TrackingSettings {
  resolution: TrackingResolution;
  targetFps: 15 | 24 | 30 | 60;
  delegate: TrackingDelegate;
  smoothing: number; // 0.1 (snappy) to 0.85 (very smooth)
  mirror: boolean;
  facingMode: 'user' | 'environment';
  mouthSensitivity: number; // 0.5 to 2.5
  headSensitivity: number; // 0.5 to 2.0
  audioThreshold: number; // 0.01 to 0.2
  autoBlink: boolean;
  antiStaticMotion: boolean;
  autoPip: boolean;
  pipShape: PipShape;
  pipSize: number; // 56 to 240 px (supports shrinking below previous 96/116px min)
  showCameraPreview: boolean;
  showLandmarks: boolean;
  facePrivacyShield: boolean;
  androidSecureScreen: boolean;
}

export type BackgroundPresetId =
  | 'podcast_studio'
  | 'studio_dark'
  | 'studio_light'
  | 'chroma_green'
  | 'chroma_blue'
  | 'transparent'
  | 'custom'
  | 'custom_image';

export interface BackgroundConfig {
  preset: BackgroundPresetId;
  customColor: string;
  scale: number; // 0.5 to 3.0 (background image)
  offsetX: number; // -100 to 100 (% of stage width)
  offsetY: number; // -100 to 100 (% of stage height)
  rotation: number; // -180 to 180 (degrees)
  fgVisible: boolean; // foreground accessory layer visibility
  fgScale: number; // 0.1 to 3.0
  fgOffsetX: number; // -100 to 100 (% of stage width)
  fgOffsetY: number; // -100 to 100 (% of stage height)
  fgRotation: number; // -180 to 180 (degrees)
  fgChromaEnabled: boolean; // chroma key cutout for foreground accessory
  fgChromaColor: string; // hex key color (#00B140, #0047BB, etc.)
  fgChromaSimilarity: number; // 5 to 90 (%)
  fgChromaSmoothness: number; // 0 to 50 (%)
  fgChromaSpill: number; // 0 to 100 (%)
}

export type SourceAccessoryMediaKind = 'image' | 'gif' | 'video';

export interface SourceAccessoryCrop {
  top: number; // 0 to 45 (%)
  right: number; // 0 to 45 (%)
  bottom: number; // 0 to 45 (%)
  left: number; // 0 to 45 (%)
}

export interface SourceAccessoryItem {
  id: string; // 'acc_1' .. 'acc_6'
  slotIndex: number; // 1..6
  name: string;
  formatLabel: string; // 'JPG' | 'PNG' | 'GIF' | 'WEBM' | 'MP4' | ''
  mediaKind: SourceAccessoryMediaKind;
  mimeType: string;
  hasMedia: boolean;
  visible: boolean;
  x: number; // -100 to 100 (% of stage width)
  y: number; // -100 to 100 (% of stage height)
  z: number; // -5 to 5 (< 0 behind avatar, >= 0 in front of avatar)
  scale: number; // 0.1 to 3.0
  rotation: number; // -180 to 180 (degrees)
  crop: SourceAccessoryCrop;
  chromaEnabled: boolean;
  chromaColor: string;
  chromaSimilarity: number; // 5 to 90 (%)
  chromaSmoothness: number; // 0 to 50 (%)
  chromaSpill: number; // 0 to 100 (%)
}

export type StudioTab = 'stage' | 'live' | 'avatar' | 'tracking' | 'background' | 'scene';

export type SceneId = 'scene_1' | 'scene_2' | 'scene_3' | 'scene_4';
export type SceneTransitionType = 'cut' | 'fade' | 'zoom' | 'slide';
export type SceneBannerPosition = 'top' | 'bottom';

export interface SceneLayerConfig {
  showBackground: boolean;
  showAvatar: boolean;
  showForeground: boolean;
  showOverlays: boolean;
  avatarOffsetX: number; // -0.6 to 0.6
  avatarFlipX: boolean;
  bannerVisible: boolean;
  bannerText: string;
  bannerPosition: SceneBannerPosition;
}

export interface SceneTransitionConfig {
  type: SceneTransitionType;
  durationMs: number; // 100 to 800
}

export interface ScenePreset {
  id: SceneId;
  label: string;
  avatar: AvatarConfig;
  background: BackgroundConfig;
  expression: ExpressionId;
  layers: SceneLayerConfig;
}

export type LiveMode = 'ai' | 'human';
export type LiveEventType = 'comment' | 'gift' | 'like' | 'follow' | 'share' | 'join';
export type LiveGesture = 'none' | 'bounce' | 'nod' | 'wave';

export interface GiftItem {
  id: string;
  name: string;
  coins: number;
}

export interface LiveEvent {
  id: string;
  type: LiveEventType;
  user: string;
  text: string;
  giftName?: string;
  coins?: number;
  repeatCount?: number;
  timestamp: number;
  source: 'webhook' | 'tiktok' | 'manual';
  aiReply?: string;
  aiExpression?: ExpressionId;
  aiGesture?: LiveGesture;
  status: 'queued' | 'processing' | 'done' | 'error';
  readByHuman?: boolean;
}

export type VoiceGender = 'auto' | 'female' | 'male';

export type GeminiTtsVoice = '' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export interface LivePersona {
  hostName: string;
  style: string;
  topic: string;
  slogan: string;
  comedyLevel: number;
  customInstruction: string;
  autoReply: boolean;
  fastReplyMode: boolean;
  ttsEnabled: boolean;
  voiceGender: VoiceGender;
  geminiTtsVoice: GeminiTtsVoice;
  ttsVoiceStyleDesc: string;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  speechVoiceURI: string;
  showOverlays: boolean;
  roomKey: string;
  tiktokUsername: string;
}

export type TikTokConnectionPhase =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'ended'
  | 'error';

export interface TikTokConnectionStatus {
  state: TikTokConnectionPhase;
  username: string;
  roomId?: string;
  viewerCount: number;
  totalLikes: number;
  error?: string;
  connectedAt?: number;
}

export interface GiftAlertBanner {
  id: string;
  user: string;
  giftName: string;
  repeatCount: number;
  totalCoins: number;
}

export interface StageCaption {
  id: string;
  label: string;
  text: string;
  kind: 'ai' | 'pinned';
}

export type CalibrationStatus =
  | 'idle'
  | 'sampling_neutral'
  | 'sampling_mouth_open'
  | 'ready';

export interface TrackingCalibration {
  yawOffset: number;
  pitchOffset: number;
  rollOffset: number;
  posXOffset: number;
  posYOffset: number;
  gazeXOffset: number;
  gazeYOffset: number;
  smileOffset: number;
  jawOpenOffset: number;
  lipGapOffset: number;
  mouthRangeScale: number;
  isCalibrated: boolean;
  isMouthRangeCalibrated: boolean;
}
