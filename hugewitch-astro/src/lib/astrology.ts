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

/** Planetary aspect angles, for astrochart's drawing geometry. Orbs come from Starluck. */
export const ASPECT_ANGLE: Record<string, number> = {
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

/** Stroke for an aspect with no color token. */
const ASPECT_COLOR_FALLBACK = '#5b6470';

/**
 * The color of an aspect, as a CSS custom-property reference. The chart lines,
 * the filter dots and the filter symbols all read this token, so an aspect's
 * color is defined once, in styles/tokens/_colors.scss.
 */
export function aspectColor(aspect: string): string {
  return `var(--color-aspect-${aspect}, ${ASPECT_COLOR_FALLBACK})`;
}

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
  'North Node': '☊',
  'South Node': '☋',
  'Part of Fortune': '⊕',
  Ascendant: 'AC',
  Midheaven: 'MC',
  Descendant: 'DC',
  'Imum Coeli': 'IC',
};

/** Starluck point names to astrochart symbol keys. */
export const ASTRO_SYMBOL_NAMES: Record<string, string> = {
  TrueNode: 'NNode',
  SouthNode: 'SNode',
  PartOfFortune: 'Fortune',
};

/** Starluck and astrochart point keys to astrology-talk labels. */
const POINT_LABELS: Record<string, string> = {
  TrueNode: 'North Node',
  SouthNode: 'South Node',
  PartOfFortune: 'Part of Fortune',
  ASC: 'Ascendant',
  MC: 'Midheaven',
  DS: 'Descendant',
  IC: 'Imum Coeli',
  NNode: 'North Node',
  SNode: 'South Node',
  Fortune: 'Part of Fortune',
  As: 'Ascendant',
  Mc: 'Midheaven',
  Ds: 'Descendant',
  Ic: 'Imum Coeli',
};

export function pointLabel(name: string): string {
  return POINT_LABELS[name] ?? name;
}