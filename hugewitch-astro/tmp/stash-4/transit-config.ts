// Default on/off state for the calendars' checkboxes. A transit is shown when
// its transiting planet, natal point, and aspect are all on. The Calendar tab
// uses natal points and aspects only.

export const transitingPlanets = [
  { name: 'Sun', on: false },
  { name: 'Moon', on: false },
  { name: 'Mercury', on: false },
  { name: 'Venus', on: false },
  { name: 'Mars', on: false },
  { name: 'Jupiter', on: false },
  { name: 'Saturn', on: false },
  { name: 'Uranus', on: false },
  { name: 'Neptune', on: false },
  { name: 'Pluto', on: false },
  { name: 'TrueNode', on: false },
  { name: 'Chiron', on: false },
];

export const natalPoints = [
  { name: 'Sun', on: false },
  { name: 'Moon', on: false },
  { name: 'Mercury', on: false },
  { name: 'Venus', on: false },
  { name: 'Mars', on: false },
  { name: 'Jupiter', on: false },
  { name: 'Saturn', on: false },
  { name: 'Uranus', on: false },
  { name: 'Neptune', on: false },
  { name: 'Pluto', on: false },
  { name: 'TrueNode', on: false },
  { name: 'Chiron', on: false },
  { name: 'PartOfFortune', on: false },
];

export const majorAspects = [
  { name: 'conjunction', on: true },
  { name: 'opposition', on: true },
  { name: 'trine', on: true },
  { name: 'square', on: true },
  { name: 'sextile', on: true },
];

export const minorAspects = [
  { name: 'quincunx', on: false },
  { name: 'semisextile', on: false },
  { name: 'semisquare', on: false },
  { name: 'sesquiquadrate', on: false },
  { name: 'quintile', on: false },
  { name: 'biquintile', on: false },
  { name: 'decile', on: false },
  { name: 'tredecile', on: false },
];
