// Pure zodiac, aspect, and astrological symbol helpers.

export const SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
] as const;

/**
 * Sun sign by month/day using a complete lookup table.
 * Fixes the inline x-data version which was missing Leo, Virgo, Capricorn, Aquarius.
 * The Capricorn range spans the year boundary (Dec 22 – Jan 19), so it appears
 * twice in the table.
 */
const SUN_SIGN_RANGES: Array<{ start: number; end: number; sign: string }> = [
  { start: 321, end: 419, sign: 'Aries' },
  { start: 420, end: 520, sign: 'Taurus' },
  { start: 521, end: 620, sign: 'Gemini' },
  { start: 621, end: 722, sign: 'Cancer' },
  { start: 723, end: 822, sign: 'Leo' },
  { start: 823, end: 922, sign: 'Virgo' },
  { start: 923, end: 1022, sign: 'Libra' },
  { start: 1023, end: 1121, sign: 'Scorpio' },
  { start: 1122, end: 1221, sign: 'Sagittarius' },
  { start: 1222, end: 1231, sign: 'Capricorn' },
  { start: 101, end: 119, sign: 'Capricorn' },
  { start: 120, end: 218, sign: 'Aquarius' },
  { start: 219, end: 320, sign: 'Pisces' },
];

/**
 * Returns the Sun sign for a given month/day, or null if invalid.
 */
export function getSunSign(month: number, day: number): string | null {
  if (!month || !day) return null;
  const md = month * 100 + day;
  for (const { start, end, sign } of SUN_SIGN_RANGES) {
    if (md >= start && md <= end) return sign;
  }
  return null;
}

/**
 * Returns the zodiac sign name for a given ecliptic longitude.
 */
export function signOf(lon: number): string {
  const idx = Math.floor(((lon % 360) + 360) % 360 / 30);
  return SIGNS[idx];
}

/** Planetary aspect degrees (server-side orbs are defined in Starluck). */
export const ASPECT_DEGREES: Record<string, number> = {
  conjunction: 0,
  opposition: 180,
  trine: 120,
  square: 90,
  sextile: 60,
  semisextile: 30,
  semisquare: 45,
  sesquiquadrate: 135,
  quincunx: 150,
  decile: 36,
  tredecile: 108,
  quintile: 72,
  biquintile: 144,
};

/** Aspect colors for transit lines in astrochart. */
export const ASPECT_COLORS: Record<string, string> = {
  conjunction: '#facc15',
  opposition: '#f87171',
  trine: '#4ade80',
  square: '#fb923c',
  sextile: '#60a5fa',
  quincunx: '#c084fc',
  semisextile: '#94a3b8',
  semisquare: '#fdba74',
  sesquiquadrate: '#fb7185',
  quintile: '#f472b6',
  biquintile: '#f472b6',
  decile: '#94a3b8',
  tredecile: '#94a3b8',
};

/** Glyphs for astrological bodies. */
export const SYMBOLS: Record<string, string> = {
  Sun: '☉',
  Moon: '☽',
  Mercury: '☿',
  Venus: '♀',
  Mars: '♂',
  Jupiter: '♃',
  Saturn: '♄',
  Uranus: '♅',
  Neptune: '♆',
  Pluto: '♇',
  TrueNode: '☊',
  SouthNode: '☋',
  Chiron: '⚷',
  PartOfFortune: '⊕',
};

/** Starluck point names to astrochart symbol keys. */
export const ASTRO_SYMBOL_NAMES: Record<string, string> = {
  TrueNode: 'NNode',
  SouthNode: 'SNode',
  PartOfFortune: 'Fortune',
};

/** Astrochart keys to Starluck display names. */
export const DISPLAY_NAMES: Record<string, string> = {
  NNode: 'TrueNode',
  SNode: 'SouthNode',
  Fortune: 'PartOfFortune',
};