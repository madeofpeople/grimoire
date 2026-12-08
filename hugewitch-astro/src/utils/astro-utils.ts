import { formatDegree } from '../lib/format';

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

/**
 * Returns the astrological sign and degree for a given longitude.
 * @param longitude - The longitude in degrees (0-360).
 */
export function signOf(longitude: number): [string, string] {
  const lon = ((longitude % 360) + 360) % 360;
  return [SIGNS[Math.floor(lon / 30)], formatDegree(lon % 30)];
}

/**
 * Fills a table with rows of data.
 * @param id - The ID of the table element to fill.
 * @param rows - A list of row data, where each row is an array of cells.
 */
export function fillRows(id: string, rows: string[][]): void {
  const table = document.getElementById(id);
  if (!table) return;

  // Clear existing content
  table.replaceChildren();

  // Populate with new data
  rows.forEach((cells) => {
    const row = document.createElement(cells[0] === cells[cells.length - 1] ? 'tr' : 'tbody' ? 'tr' : 'tr');
    cells.forEach((text, index) => {
      const cell = document.createElement(index ===