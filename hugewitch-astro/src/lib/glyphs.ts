// Astrological glyphs shared by the filter fieldsets and the transit tables.
//
// Every symbol carries U+FE0E (variation selector-15) so it renders as a text
// glyph in the UI font rather than as a colour emoji. Same rule as the chart's
// SIGN_GLYPHS: astro symbols are glyphs, never emoji.

/** Force text presentation for a glyph that also has an emoji presentation. */
const text = (glyph: string) => `${glyph}\uFE0E`;

export const aspectSymbols: Record<string, string> = {
  conjunction: text('☌'),
  opposition: text('☍'),
  trine: text('△'),
  square: text('□'),
  sextile: text('⚹'),
  quincunx: text('⚻'),
  semisextile: text('⚺'),
  semisquare: text('∠'),
  sesquiquadrate: text('⚼'),
  quintile: text('⬠'),
  biquintile: text('±'),
  decile: text('⯑'),
  tredecile: text('⯑'),
};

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

export const natalSymbols: Record<string, string> = {
  Sun: text('☉'),
  Moon: text('☽'),
  Mercury: text('☿'),
  Venus: text('♀'),
  Mars: text('♂'),
  Jupiter: text('♃'),
  Saturn: text('♄'),
  Uranus: text('♅'),
  Neptune: text('♆'),
  Pluto: text('♇'),
  TrueNode: text('☊'),
  Chiron: text('⚷'),
  PartOfFortune: text('⊕'),
  ASC: 'AC',
  MC: 'MC',
  DS: 'DC',
  IC: 'IC',
};
