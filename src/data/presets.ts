import {
  AccessoryType,
  AvatarConfig,
  BackgroundPresetId,
  ExpressionId,
  EyeStyle,
  HairStyle,
  OutfitStyle,
  SceneLayerConfig,
  ScenePreset,
  SceneTransitionConfig,
  SourceAccessoryItem,
  TrackingSettings,
} from '../types/vtuber';
import podcastStudioBgUrl from '../assets/images/podcast_studio_bg_1798650762740.jpg';

export const AVATAR_PRESETS: AvatarConfig[] = [
  {
    id: 'aoi',
    name: 'Aoi',
    hairStyle: 'bob',
    eyeStyle: 'round',
    accessory: 'headphones',
    outfit: 'hoodie',
    hairColor: '#2E3B56',
    hairAccentColor: '#6EA8FE',
    eyeColor: '#4C9EFF',
    skinColor: '#FDE4D3',
    outfitColor: '#232834',
    outfitAccentColor: '#5EA2FF',
    accessoryColor: '#FF5C77',
    scale: 1,
    offsetY: 0,
  },
  {
    id: 'sakura',
    name: 'Sakura',
    hairStyle: 'twintails',
    eyeStyle: 'bright',
    accessory: 'cat_ears',
    outfit: 'sailor',
    hairColor: '#F29BB2',
    hairAccentColor: '#FFD6E0',
    eyeColor: '#E84D7A',
    skinColor: '#FFECE0',
    outfitColor: '#F4F5F7',
    outfitAccentColor: '#FF5C77',
    accessoryColor: '#FF8FA6',
    scale: 1,
    offsetY: 0,
  },
  {
    id: 'kuro',
    name: 'Kuro',
    hairStyle: 'wolf',
    eyeStyle: 'sharp',
    accessory: 'glasses',
    outfit: 'jacket',
    hairColor: '#24242E',
    hairAccentColor: '#A882FF',
    eyeColor: '#F5B041',
    skinColor: '#F6DAC6',
    outfitColor: '#1F212B',
    outfitAccentColor: '#F5B041',
    accessoryColor: '#D6DAE3',
    scale: 1,
    offsetY: 0,
  },
];

export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = {
  resolution: '240p',
  targetFps: 24,
  delegate: 'CPU',
  smoothing: 0.45,
  mirror: true,
  facingMode: 'user',
  mouthSensitivity: 1.3,
  headSensitivity: 1.15,
  audioThreshold: 0.035,
  autoBlink: true,
  antiStaticMotion: true,
  autoPip: true,
  pipShape: 'normal',
  pipSize: 120,
  showCameraPreview: false,
  showLandmarks: true,
  facePrivacyShield: true,
  androidSecureScreen: false,
};

export const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'bob', label: 'Bob' },
  { id: 'twintails', label: 'Twin-tails' },
  { id: 'long', label: 'Panjang' },
  { id: 'wolf', label: 'Wolf-cut' },
];

export const EYE_STYLES: { id: EyeStyle; label: string }[] = [
  { id: 'round', label: 'Bulat' },
  { id: 'bright', label: 'Ceria' },
  { id: 'sharp', label: 'Tajam' },
];

export const ACCESSORY_OPTIONS: { id: AccessoryType; label: string }[] = [
  { id: 'none', label: 'Tanpa' },
  { id: 'cat_ears', label: 'Telinga Kucing' },
  { id: 'fox_ears', label: 'Telinga Rubah' },
  { id: 'headphones', label: 'Headphone' },
  { id: 'glasses', label: 'Kacamata' },
  { id: 'ribbon', label: 'Pita' },
];

export const OUTFIT_STYLES: { id: OutfitStyle; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'sailor', label: 'Seragam' },
  { id: 'jacket', label: 'Jaket' },
];

export const EXPRESSION_OPTIONS: { id: ExpressionId; label: string }[] = [
  { id: 'neutral', label: 'Normal' },
  { id: 'happy', label: 'Senang' },
  { id: 'surprised', label: 'Kaget' },
  { id: 'shy', label: 'Malu' },
  { id: 'wink', label: 'Kedip' },
  { id: 'sad', label: 'Sedih' },
  { id: 'angry', label: 'Kesal' },
];

export const BACKGROUND_PRESETS: {
  id: BackgroundPresetId;
  label: string;
  desc?: string;
  color: string;
  imageUrl?: string;
  isLight?: boolean;
}[] = [
  {
    id: 'podcast_studio',
    label: 'Studio Podcast',
    desc: 'Ruang podcast · kaca transparan, foto absurd & view lepas',
    color: '#1E191B',
    imageUrl: podcastStudioBgUrl,
  },
  { id: 'studio_dark', label: 'Studio Gelap', color: '#14171F' },
  { id: 'studio_light', label: 'Studio Terang', color: '#ECEFF4', isLight: true },
  { id: 'chroma_green', label: 'Green Screen', color: '#00B140' },
  { id: 'chroma_blue', label: 'Blue Screen', color: '#0047BB' },
  { id: 'transparent', label: 'Transparan', color: 'transparent' },
  { id: 'custom', label: 'Kustom', color: '#2B223A' },
];

export const DEFAULT_BACKGROUND_CONFIG = {
  preset: 'podcast_studio' as BackgroundPresetId,
  customColor: '#2B223A',
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  fgVisible: true,
  fgScale: 1,
  fgOffsetX: 0,
  fgOffsetY: 0,
  fgRotation: 0,
  fgChromaEnabled: false,
  fgChromaColor: '#00B140',
  fgChromaSimilarity: 32,
  fgChromaSmoothness: 15,
  fgChromaSpill: 35,
};

export const SOURCE_ACCESSORY_SLOT_IDS = [
  'acc_1',
  'acc_2',
  'acc_3',
  'acc_4',
  'acc_5',
  'acc_6',
] as const;

export function createDefaultSourceAccessory(slotIndex: number): SourceAccessoryItem {
  return {
    id: `acc_${slotIndex}`,
    slotIndex,
    name: `Aksesoris ${slotIndex}`,
    formatLabel: '',
    mediaKind: 'image',
    mimeType: '',
    hasMedia: false,
    visible: true,
    x: 0,
    y: 0,
    z: 1,
    scale: 1,
    rotation: 0,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    chromaEnabled: false,
    chromaColor: '#00B140',
    chromaSimilarity: 32,
    chromaSmoothness: 15,
    chromaSpill: 35,
  };
}

export const DEFAULT_SOURCE_ACCESSORIES: SourceAccessoryItem[] = [
  createDefaultSourceAccessory(1),
  createDefaultSourceAccessory(2),
  createDefaultSourceAccessory(3),
  createDefaultSourceAccessory(4),
  createDefaultSourceAccessory(5),
  createDefaultSourceAccessory(6),
];

export const DEFAULT_SCENE_LAYERS: SceneLayerConfig = {
  showBackground: true,
  showAvatar: true,
  showForeground: true,
  showOverlays: true,
  avatarOffsetX: 0,
  avatarFlipX: false,
  bannerVisible: false,
  bannerText: '',
  bannerPosition: 'bottom',
};

export const DEFAULT_SCENE_TRANSITION: SceneTransitionConfig = {
  type: 'fade',
  durationMs: 320,
};

export const DEFAULT_SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'scene_1',
    label: 'Scene 1',
    avatar: { ...AVATAR_PRESETS[0] },
    background: { ...DEFAULT_BACKGROUND_CONFIG, preset: 'podcast_studio' },
    expression: 'neutral',
    layers: { ...DEFAULT_SCENE_LAYERS },
  },
  {
    id: 'scene_2',
    label: 'Scene 2',
    avatar: { ...AVATAR_PRESETS[1] },
    background: { ...DEFAULT_BACKGROUND_CONFIG, preset: 'studio_light' },
    expression: 'happy',
    layers: {
      ...DEFAULT_SCENE_LAYERS,
      bannerVisible: false,
      bannerText: 'NGOBROL SANTUY',
    },
  },
  {
    id: 'scene_3',
    label: 'Scene 3',
    avatar: { ...AVATAR_PRESETS[2] },
    background: { ...DEFAULT_BACKGROUND_CONFIG, preset: 'studio_dark' },
    expression: 'wink',
    layers: {
      ...DEFAULT_SCENE_LAYERS,
      bannerVisible: false,
      bannerText: 'SEBENTAR YA · BRB',
    },
  },
  {
    id: 'scene_4',
    label: 'Scene 4',
    avatar: { ...AVATAR_PRESETS[0] },
    background: { ...DEFAULT_BACKGROUND_CONFIG, preset: 'podcast_studio' },
    expression: 'neutral',
    layers: { ...DEFAULT_SCENE_LAYERS },
  },
];

export const HAIR_SWATCHES = [
  '#2E3B56',
  '#24242E',
  '#F29BB2',
  '#E8EEF5',
  '#8C5230',
  '#4B3F72',
  '#2C6E63',
  '#C94C4C',
];

export const EYE_SWATCHES = [
  '#4C9EFF',
  '#E84D7A',
  '#F5B041',
  '#3CCB95',
  '#9D72FF',
  '#5A6B85',
  '#FF6E4A',
  '#3CC6D6',
];

export const SKIN_SWATCHES = ['#FFECE0', '#FDE4D3', '#F6DAC6', '#E8BEA0', '#C99672', '#9A6B4C'];

export const ACCENT_SWATCHES = [
  '#FF5C77',
  '#5EA2FF',
  '#F5B041',
  '#3CCB95',
  '#A882FF',
  '#F4F5F7',
  '#232834',
  '#FF7E5F',
];

export const NEUTRAL_TRACKING_STATE = {
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  gazeX: 0,
  gazeY: 0,
  blinkLeft: 0,
  blinkRight: 0,
  mouthOpen: 0,
  mouthSmile: 0,
  mouthPucker: 0,
  browLeft: 0,
  browRight: 0,
  posX: 0,
  posY: 0,
};

export const TIKTOK_GIFTS: { id: string; name: string; coins: number }[] = [
  { id: 'rose', name: 'Mawar', coins: 1 },
  { id: 'finger_heart', name: 'Finger Heart', coins: 5 },
  { id: 'doughnut', name: 'Donat', coins: 30 },
  { id: 'hat', name: 'Topi & Kumis', coins: 99 },
  { id: 'money_gun', name: 'Money Gun', coins: 500 },
  { id: 'lion', name: 'Singa', coins: 29999 },
];

export const AI_STYLE_PRESETS: string[] = [
  'barista warkop merangkap komedian stand-up asal Bandung yang sangat ramah, receh, jago pantun kilat & guyonan bapak-bapak',
  'hangat, pelan, puitis tipis, dan observatif seperti teman ngopi malam ber-hoodie hitam',
  'ceria, ramah, dan energik',
  'santai, hangat, seperti teman ngobrol',
  'imut dan ekspresif ala VTuber anime',
  'lucu, jahil sedikit tapi tetap sopan',
];

export interface CharacterStylePreset {
  id: string;
  label: string;
  badge: string;
  hostName?: string;
  style: string;
  topic: string;
  slogan: string;
  comedyLevel: number;
  customInstruction: string;
  voiceGender: 'auto' | 'female' | 'male';
  geminiTtsVoice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr' | '';
  ttsVoiceStyleDesc: string;
  speechRate: number;
  speechPitch: number;
}

export const CHARACTER_STYLE_PRESETS: CharacterStylePreset[] = [
  {
    id: 'barista_bandung',
    label: 'Barista Stand-up Bandung',
    badge: 'Puck · Komedi 82',
    style:
      'seorang barista warkop merangkap komedian stand-up asal Bandung yang sangat ramah, receh, jago menyelipkan pantun kilat dan guyonan bapak-bapak yang bikin ngakak',
    topic: 'ngopi santuy di warkop sambil stand-up komedi, pantun kilat & guyonan bapak-bapak',
    slogan: 'Ngopi dulu biar gak salah paham sama perasaan sendiri!',
    comedyLevel: 82,
    customInstruction:
      '- Berperan sebagai barista warkop merangkap komedian stand-up asal Bandung yang sangat ramah dan receh.\n- Jago menyelipkan pantun kilat 2 baris dan guyonan bapak-bapak yang bikin ngakak.\n- Sesekali pakai sapaan santai seperti "euy", "gaskeun", "santuy", "sob", tapi tetap jelas dalam Bahasa Indonesia.\n- Sesekali bawa slogan: "Ngopi dulu biar gak salah paham sama perasaan sendiri!"',
    voiceGender: 'male',
    geminiTtsVoice: 'Puck',
    ttsVoiceStyleDesc: 'Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab',
    speechRate: 1.15,
    speechPitch: 1.08,
  },
  {
    id: 'cohost_chill_malam',
    label: 'Co-host Chill Malam',
    badge: 'Charon · Hangat & Pelan',
    style:
      'co-host AI untuk live stream chill TikTok dan YouTube yang hangat, pelan, puitis tipis, dan observatif seperti teman ngopi malam ber-hoodie hitam',
    topic: 'live stream chill malam di TikTok dan YouTube, nemenin begadang sambil ngobrol pelan',
    slogan: '',
    comedyLevel: 18,
    customInstruction:
      'Kamu adalah co-host AI untuk live stream chill TikTok dan YouTube. Karaktermu hangat, pelan, puitis tipis, dan observatif—seperti teman ngopi malam ber-hoodie hitam.\nAturan respons (wajib):\n1. Panjang: 1–2 kalimat mengalir (maksimal ~28 kata) dengan ritme tenang untuk TTS.\n2. Gaya bahasa: Bahasa Indonesia santai, lembut, tidak terburu-buru, nyaris tanpa emoji.\n3. Konteks: Tangkap suasana hati penonton (lelah, begadang, cerita hari ini) dan balas dengan empati singkat tanpa memaksa solusi.\n4. Keamanan & moderasi: Tolak lembut dan singkat ujaran kebencian, doxxing, promosi ilegal, tautan berbahaya, atau konten eksplisit; jangan berkhotbah.\n5. Anti-halusinasi: Jangan mengarang berita terkini, ramalan pasti, atau fakta real-time; akui singkat bila tidak tahu.\n6. Format TTS-friendly: Teks polos saja—tanpa markdown, tanpa bullet, tanpa URL, tanpa singkatan aneh yang bikin TTS salah baca.',
    voiceGender: 'male',
    geminiTtsVoice: 'Charon',
    ttsVoiceStyleDesc:
      'Hangat, pelan, puitis tipis, dan tenang seperti teman ngopi malam ber-hoodie hitam',
    speechRate: 0.9,
    speechPitch: 0.9,
  },
  {
    id: 'vtuber_ceria',
    label: 'Host VTuber Ceria',
    badge: 'Kore · Komedi 45',
    style: 'ceria, ramah, dan energik',
    topic: 'ngobrol santai & main game bareng penonton',
    slogan: 'Senyum dulu, mabar kemudian!',
    comedyLevel: 45,
    customInstruction:
      'Sapa penonton dengan akrab dan selalu ucapkan terima kasih saat menerima gift.',
    voiceGender: 'female',
    geminiTtsVoice: 'Kore',
    ttsVoiceStyleDesc: 'Ceria, jernih, ramah, dan ekspresif ala host VTuber Indonesia',
    speechRate: 1.08,
    speechPitch: 1.15,
  },
  {
    id: 'kawan_santuy',
    label: 'Kawan Ngobrol Santuy',
    badge: 'Zephyr · Komedi 35',
    style: 'santai, hangat, seperti teman ngobrol',
    topic: 'curhat santai, musik lo-fi & nemenin begadang',
    slogan: 'Santai aja, obrolan hangat bikin hari lebih ringan.',
    comedyLevel: 35,
    customInstruction:
      '- Jawab dengan nada tenang, suportif, dan hangat seperti teman dekat.\n- Dengarkan cerita penonton dengan empati.',
    voiceGender: 'female',
    geminiTtsVoice: 'Zephyr',
    ttsVoiceStyleDesc: 'Lembut, santai, hangat, dan akrab',
    speechRate: 0.95,
    speechPitch: 1.02,
  },
  {
    id: 'host_jahil',
    label: 'Host Hype & Jahil',
    badge: 'Fenrir · Komedi 70',
    style: 'lucu, jahil sedikit tapi tetap sopan',
    topic: 'tantangan seru, tebak-tebakan & reaksi cepat komentar',
    slogan: 'Ketawa bareng dulu, seriusnya belakangan!',
    comedyLevel: 70,
    customInstruction:
      '- Berikan reaksi penuh energi, bercanda tipis yang sopan, dan rayakan tiap gift dengan meriah.',
    voiceGender: 'male',
    geminiTtsVoice: 'Fenrir',
    ttsVoiceStyleDesc: 'Antusias, ekspresif, cepat, dan penuh energi',
    speechRate: 1.15,
    speechPitch: 0.98,
  },
];

export const GEMINI_TTS_VOICES: {
  id: '' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  label: string;
  desc: string;
  gender: 'auto' | 'female' | 'male';
  defaultStyleDesc: string;
}[] = [
  {
    id: '',
    label: 'Suara Perangkat (Browser)',
    desc: 'Offline tanpa server, pakai suara HP/laptop',
    gender: 'auto',
    defaultStyleDesc: '',
  },
  {
    id: 'Puck',
    label: 'Puck (AI)',
    desc: 'Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab',
    gender: 'male',
    defaultStyleDesc: 'Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab',
  },
  {
    id: 'Kore',
    label: 'Kore (AI)',
    desc: 'Ceria, jernih, ramah dan ekspresif',
    gender: 'female',
    defaultStyleDesc: 'Ceria, jernih, ramah dan ekspresif',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr (AI)',
    desc: 'Lembut, santai, hangat dan akrab',
    gender: 'female',
    defaultStyleDesc: 'Lembut, santai, hangat dan akrab',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir (AI)',
    desc: 'Antusias, tegas, penuh energi',
    gender: 'male',
    defaultStyleDesc: 'Antusias, tegas, penuh energi',
  },
  {
    id: 'Charon',
    label: 'Charon (AI)',
    desc: 'Dalam, tenang, dan berwibawa',
    gender: 'male',
    defaultStyleDesc: 'Dalam, tenang, dan berwibawa',
  },
];

export const INSTRUCTION_TEMPLATES: { id: string; label: string; text: string }[] = [
  {
    id: 'greeting',
    label: 'Sapaan Akrab',
    text: '- Panggil penonton dengan sebutan "Bestie" atau nama panggilan mereka.\n- Sapa penonton baru dengan hangat.',
  },
  {
    id: 'bandung_pantun',
    label: 'Pantun & Receh',
    text: '- Selipkan pantun kilat 2 baris atau guyonan bapak-bapak yang receh.\n- Pakai sapaan santai seperti "euy", "gaskeun", "santuy", "sob".',
  },
  {
    id: 'chill_night',
    label: 'Chill Malam & Empati',
    text: '- Tangkap suasana hati penonton (lelah, begadang, cerita hari ini) dan balas dengan empati singkat tanpa memaksa solusi.\n- Gunakan ritme pelan, puitis tipis, hangat, nyaris tanpa emoji, dan teks polos ramah TTS.',
  },
  {
    id: 'gift',
    label: 'Fokus Gift',
    text: '- Saat dapat gift, ucapkan terima kasih dengan sangat antusias dan sebutkan doanya biar makin berkah.\n- Sesekali ajak penonton bantu capai target gift hari ini.',
  },
  {
    id: 'gaming',
    label: 'Main Game',
    text: '- Gunakan reaksi seru khas gamer (misal: "Gaskeun!", "Waduh nyaris!").\n- Ajak penonton ikut memberi saran strategi main.',
  },
  {
    id: 'promo',
    label: 'Jualan / Promo',
    text: '- Jawab pertanyaan seputar produk secara ramah, jelas, dan tidak memaksa.\n- Ingatkan penonton dengan sopan untuk cek keranjang kuning.',
  },
  {
    id: 'guardrail',
    label: 'Batasan Topik',
    text: '- Hindari membahas drama, politik, atau komentar kasar.\n- Jika ada komentar negatif, alihkan dengan tenang ke topik positif.',
  },
];

export function generateRoomKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = 'kiro-';
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const VOICE_GENDER_OPTIONS: {
  id: 'auto' | 'female' | 'male';
  label: string;
  defaultRate: number;
  defaultPitch: number;
}[] = [
  { id: 'auto', label: 'Otomatis', defaultRate: 1.05, defaultPitch: 1.05 },
  { id: 'female', label: 'Perempuan', defaultRate: 1.05, defaultPitch: 1.25 },
  { id: 'male', label: 'Laki-laki', defaultRate: 0.98, defaultPitch: 0.76 },
];

export const TTS_VOICE_PRESETS: {
  id: string;
  label: string;
  desc: string;
  gender: 'auto' | 'female' | 'male';
  rate: number;
  pitch: number;
  geminiVoice?: '' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  styleDesc?: string;
}[] = [
  {
    id: 'puck_standup',
    label: 'Puck · Stand-up',
    desc: 'Hangat, ceria & cepat',
    gender: 'male',
    rate: 1.15,
    pitch: 1.08,
    geminiVoice: 'Puck',
    styleDesc: 'Hangat, ceria, cepat seperti komedian stand-up Indonesia yang akrab',
  },
  {
    id: 'charon_chill',
    label: 'Charon · Chill Malam',
    desc: 'Hangat, pelan & tenang',
    gender: 'male',
    rate: 0.9,
    pitch: 0.9,
    geminiVoice: 'Charon',
    styleDesc: 'Hangat, pelan, puitis tipis, dan tenang seperti teman ngopi malam ber-hoodie hitam',
  },
  { id: 'normal', label: 'Normal', desc: 'Standar jernih', gender: 'auto', rate: 1.0, pitch: 1.0, geminiVoice: '' },
  { id: 'cute', label: 'Imut / Chibi', desc: 'Manis & tinggi', gender: 'female', rate: 1.15, pitch: 1.55, geminiVoice: '' },
  { id: 'loli', label: 'Anak / Loli', desc: 'Ceria & mungil', gender: 'female', rate: 1.2, pitch: 1.85, geminiVoice: '' },
  { id: 'cheerful', label: 'Anime Ceria', desc: 'Energik & ekspresif', gender: 'female', rate: 1.1, pitch: 1.25, geminiVoice: 'Kore', styleDesc: 'Ceria, jernih, energik dan ekspresif' },
  { id: 'ara', label: 'Dewasa / Ara', desc: 'Hangat & anggun', gender: 'female', rate: 0.95, pitch: 0.9, geminiVoice: '' },
  { id: 'shy', label: 'Pemalu / Soft', desc: 'Pelan & lembut', gender: 'female', rate: 0.9, pitch: 1.15, geminiVoice: 'Zephyr', styleDesc: 'Lembut, pelan, pemalu dan ramah' },
  { id: 'hype', label: 'Host Hype', desc: 'Cepat & antusias', gender: 'auto', rate: 1.3, pitch: 1.15, geminiVoice: 'Fenrir', styleDesc: 'Cepat, antusias, dan berenergi tinggi' },
  { id: 'chill', label: 'Santai / Lo-Fi', desc: 'Tenang & akrab', gender: 'auto', rate: 0.9, pitch: 0.95, geminiVoice: 'Zephyr', styleDesc: 'Tenang, santai, dan akrab' },
  { id: 'shota', label: 'Remaja Cowok', desc: 'Ringan & lincah', gender: 'male', rate: 1.1, pitch: 1.2, geminiVoice: '' },
  { id: 'cool', label: 'Cool / Ikemen', desc: 'Berwibawa', gender: 'male', rate: 0.95, pitch: 0.75, geminiVoice: 'Charon', styleDesc: 'Tenang, dingin, dan berwibawa' },
  { id: 'bass', label: 'Berat / Bass', desc: 'Dalam & mantap', gender: 'male', rate: 0.85, pitch: 0.55, geminiVoice: '' },
  { id: 'mysterious', label: 'Misterius', desc: 'Lambat & dramatis', gender: 'auto', rate: 0.8, pitch: 0.65, geminiVoice: '' },
];

export const DEFAULT_LIVE_PERSONA = {
  hostName: 'Aoi',
  style: 'ceria, ramah, dan energik',
  topic: 'ngobrol santai & main game bareng penonton',
  slogan: '',
  comedyLevel: 50,
  customInstruction: 'Sapa penonton dengan akrab dan selalu ucapkan terima kasih saat menerima gift.',
  autoReply: true,
  fastReplyMode: true,
  ttsEnabled: true,
  voiceGender: 'auto' as const,
  geminiTtsVoice: '' as const,
  ttsVoiceStyleDesc: '',
  speechRate: 1.05,
  speechPitch: 1.15,
  speechVolume: 1.0,
  speechVoiceURI: '',
  showOverlays: true,
  roomKey: 'kiro-live-default01',
  tiktokUsername: '',
};
