import { formatDegree } from '../../lib/format';

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

function signOf(longitude: number): [string, string] {
  const lon = ((longitude % 360) + 360) % 360;
  return [SIGNS[Math.floor(lon / 30)], formatDegree(lon % 30)];
}

function fillRows(id: string, rows: string[][]) {
  document.getElementById(id)!.replaceChildren(...rows.map((cells) => {
    const row = document.createElement('tr');
    cells.forEach((text, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.scope = 'row';
      cell.textContent = text;
      row.append(cell);
    });
    return row;
  }));
}

export { signOf, fillRows };