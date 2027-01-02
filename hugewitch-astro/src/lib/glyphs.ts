// Astrological glyphs shared by the filter fieldsets and the transit tables.
//
// Every symbol carries U+FE0E (variation selector-15) so it renders as a text
// glyph in the UI font rather than as a colour emoji. Same rule as the chart's
// SIGN_GLYPHS: astro symbols are glyphs, never emoji.

import { ASPECTS, SYMBOLS } from './astrology';

/** Force text presentation for a glyph that also has an emoji presentation. */
const text = (glyph: string) => `${glyph}\uFE0E`;

/** ASCII angle labels stay plain; astrological glyphs get the text selector. */
const glyph = (value: string) => (/^[A-Z]+$/.test(value) ? value : text(value));

export const aspectSymbols: Record<string, string> = Object.fromEntries(
  Object.entries(ASPECTS).map(([name, meta]) => [name, text(meta.symbol)]),
);

export const signSymbols: Record<string, string> = {
  Aries: text('♈'),
  Taurus: text('♉'),
  Gemini: text('♊'),
  Cancer: text('♋'),
  Leo: text('♌'),
  Virgo: text('♍'),
  Libra: text('♎'),
  Scorpio: text('♏'),
  Sagittarius: text('♐'),
  Capricorn: text('♑'),
  Aquarius: text('♒'),
  Pisces: text('♓'),
};

/** "♌ Leo" — the glyph and the name, or '' when the sign is unknown. */
export function signLabel(sign: string | undefined): string {
  if (!sign) return '';
  return `${signSymbols[sign] ?? ''} ${sign}`.trim();
}

export const natalSymbols: Record<string, string> = Object.fromEntries(
  Object.entries(SYMBOLS).map(([name, value]) => [name, glyph(value)]),
);
