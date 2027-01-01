export type UiThemeId =
  | 'sakura'
  | 'cyber_aqua'
  | 'violet_dusk'
  | 'emerald'
  | 'sunset_amber'
  | 'nordic_frost';

export interface UiThemeDefinition {
  id: UiThemeId;
  name: string;
  tagline: string;
  canvas: string;
  surface: string;
  surfaceCard: string;
  surfaceElevated: string;
  surfaceDeep: string;
  surfaceHover: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentPale: string;
  accentInk: string;
}

export const UI_THEME_STORAGE_KEY = 'taktikin_ui_theme_v1';

export const UI_THEMES: UiThemeDefinition[] = [
  {
    id: 'sakura',
    name: 'Sakura Neon',
    tagline: 'Gelap klasik · aksen coral pink',
    canvas: '#0F1115',
    surface: '#161920',
    surfaceCard: '#1B1F27',
    surfaceElevated: '#1E222B',
    surfaceDeep: '#14171F',
    surfaceHover: '#2A2F3A',
    accent: '#FF5C77',
    accentHover: '#FF4262',
    accentSoft: '#FF8FA3',
    accentPale: '#FFB0BF',
    accentInk: '#FFFFFF',
  },
  {
    id: 'cyber_aqua',
    name: 'Cyber Aqua',
    tagline: 'Studio futuristik · cyan elektrik',
    canvas: '#081118',
    surface: '#0D1923',
    surfaceCard: '#122230',
    surfaceElevated: '#172A3A',
    surfaceDeep: '#0B161F',
    surfaceHover: '#20374A',
    accent: '#22D3EE',
    accentHover: '#06B6D4',
    accentSoft: '#67E8F9',
    accentPale: '#A5F3FC',
    accentInk: '#06151C',
  },
  {
    id: 'violet_dusk',
    name: 'Violet Dusk',
    tagline: 'Malam chill · ungu lavender',
    canvas: '#0E0C17',
    surface: '#151223',
    surfaceCard: '#1C1830',
    surfaceElevated: '#231E3B',
    surfaceDeep: '#120F1E',
    surfaceHover: '#2F294D',
    accent: '#A78BFA',
    accentHover: '#8B5CF6',
    accentSoft: '#C4B5FD',
    accentPale: '#DDD6FE',
    accentInk: '#FFFFFF',
  },
  {
    id: 'emerald',
    name: 'Emerald Mint',
    tagline: 'Nyaman di mata · hijau zamrud',
    canvas: '#091310',
    surface: '#0E1C18',
    surfaceCard: '#132621',
    surfaceElevated: '#183029',
    surfaceDeep: '#0C1815',
    surfaceHover: '#224038',
    accent: '#10B981',
    accentHover: '#059669',
    accentSoft: '#6EE7B7',
    accentPale: '#A7F3D0',
    accentInk: '#051A13',
  },
  {
    id: 'sunset_amber',
    name: 'Sunset Amber',
    tagline: 'Hangat podcast · emas senja',
    canvas: '#14100B',
    surface: '#1C1610',
    surfaceCard: '#251D15',
    surfaceElevated: '#2F251B',
    surfaceDeep: '#18130E',
    surfaceHover: '#3F3224',
    accent: '#F59E0B',
    accentHover: '#D97706',
    accentSoft: '#FCD34D',
    accentPale: '#FDE68A',
    accentInk: '#1A1103',
  },
  {
    id: 'nordic_frost',
    name: 'Nordic Frost',
    tagline: 'Bersih modern · biru es',
    canvas: '#0B111A',
    surface: '#111A26',
    surfaceCard: '#172334',
    surfaceElevated: '#1D2C40',
    surfaceDeep: '#0E1520',
    surfaceHover: '#273A54',
    accent: '#60A5FA',
    accentHover: '#3B82F6',
    accentSoft: '#93C5FD',
    accentPale: '#BFDBFE',
    accentInk: '#061221',
  },
];

const THEME_MAP = new Map<UiThemeId, UiThemeDefinition>(
  UI_THEMES.map((t) => [t.id, t])
);

export function getUiTheme(id: string | null | undefined): UiThemeDefinition {
  if (id && THEME_MAP.has(id as UiThemeId)) {
    return THEME_MAP.get(id as UiThemeId)!;
  }
  return UI_THEMES[0];
}

export function loadStoredUiTheme(): UiThemeId {
  try {
    const raw = localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (raw && THEME_MAP.has(raw as UiThemeId)) {
      return raw as UiThemeId;
    }
  } catch {
    // ignore storage read errors
  }
  return 'sakura';
}

export function applyUiTheme(themeId: UiThemeId, persist = true): UiThemeDefinition {
  const theme = getUiTheme(themeId);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme.id);
    root.style.setProperty('--canvas', theme.canvas);
    root.style.setProperty('--surface', theme.surface);
    root.style.setProperty('--surface-card', theme.surfaceCard);
    root.style.setProperty('--surface-elevated', theme.surfaceElevated);
    root.style.setProperty('--surface-deep', theme.surfaceDeep);
    root.style.setProperty('--surface-hover', theme.surfaceHover);
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-hover', theme.accentHover);
    root.style.setProperty('--accent-soft', theme.accentSoft);
    root.style.setProperty('--accent-pale', theme.accentPale);
    root.style.setProperty('--accent-ink', theme.accentInk);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme.canvas);
    }
  }

  try {
    (
      window as Window & {
        TaktikinNativeBridge?: {
          setSystemBarColor?: (hex: string) => void;
        };
      }
    ).TaktikinNativeBridge?.setSystemBarColor?.(theme.canvas);
  } catch {
    // ignore native bridge unavailability
  }

  if (persist) {
    try {
      localStorage.setItem(UI_THEME_STORAGE_KEY, theme.id);
    } catch {
      // ignore storage write errors
    }
  }

  return theme;
}
