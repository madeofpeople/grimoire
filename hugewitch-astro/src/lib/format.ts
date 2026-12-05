// Shared display formatting for transit data (client and server).

export function formatDegree(value: number) {
  const totalMinutes = Math.round(value * 60);
  return `${Math.floor(totalMinutes / 60)}°${String(totalMinutes % 60).padStart(2, '0')}′`;
}

// "Saturn ℞ trine Sun" — retrograde is marked, direct is implied.
export function transitLabel(transit: string, aspect: string, natal: string, retrograde: boolean) {
  return `${transit}${retrograde ? ' ℞' : ''} ${aspect} ${natal}`;
}
