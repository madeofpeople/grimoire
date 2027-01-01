import { describe, expect, it } from 'vitest';
import {
  formatBirthDate,
  formatBirthTime,
  formatPeopleCsv,
  parseBirthDate,
  parseBirthTime,
  parsePeopleCsv,
} from './people-csv';

describe('parseBirthDate', () => {
  it('reads MM/DD/YYYY', () => {
    expect(parseBirthDate('07/11/1979')).toBe('1979-07-11');
    expect(parseBirthDate('12/31/2000')).toBe('2000-12-31');
  });

  it('reads ISO dates for round-trip', () => {
    expect(parseBirthDate('1979-11-07')).toBe('1979-11-07');
  });

  it('rejects impossible dates', () => {
    expect(parseBirthDate('02/30/1979')).toBeNull();
    expect(parseBirthDate('13/01/1979')).toBeNull();
    expect(parseBirthDate('1979-02-29')).toBeNull();
    expect(parseBirthDate('yesterday')).toBeNull();
  });
});

describe('parseBirthTime', () => {
  it('reads 12-hour times with a meridiem', () => {
    expect(parseBirthTime('10:30am')).toBe('10:30');
    expect(parseBirthTime('10:30 am')).toBe('10:30');
    expect(parseBirthTime('10:30PM')).toBe('22:30');
    expect(parseBirthTime('12:00am')).toBe('00:00');
    expect(parseBirthTime('12:15pm')).toBe('12:15');
  });

  it('reads 24-hour times', () => {
    expect(parseBirthTime('22:30')).toBe('22:30');
    expect(parseBirthTime('9:05')).toBe('09:05');
  });

  it('rejects impossible times', () => {
    expect(parseBirthTime('25:00')).toBeNull();
    expect(parseBirthTime('10:75')).toBeNull();
    expect(parseBirthTime('13:00pm')).toBeNull();
    expect(parseBirthTime('noon')).toBeNull();
  });
});

describe('formatBirthDate / formatBirthTime', () => {
  it('renders the human format', () => {
    expect(formatBirthDate('1979-07-11')).toBe('07/11/1979');
    expect(formatBirthTime('9:05')).toBe('09:05');
    expect(formatBirthTime('09:05:00')).toBe('09:05');
  });
});

describe('parsePeopleCsv', () => {
  it('parses the documented line format', () => {
    const { rows, errors } = parsePeopleCsv('Thiago, 07/11/1979 10:30am, Jundiaí São Paulo Brasil');
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      line: 1,
      name: 'Thiago',
      birthDate: '1979-07-11',
      birthTime: '10:30',
      place: 'Jundiaí São Paulo Brasil',
    });
  });

  it('keeps commas in the place label', () => {
    const { rows } = parsePeopleCsv('Thiago, 07/11/1979 10:30, Jundiaí, São Paulo, Brasil');
    expect(rows[0].place).toBe('Jundiaí, São Paulo, Brasil');
  });

  it('accepts a quoted name that contains a comma', () => {
    const { rows } = parsePeopleCsv('"Silva, Ana", 07/11/1979 10:30, London, England, United Kingdom');
    expect(rows[0].name).toBe('Silva, Ana');
    expect(rows[0].place).toBe('London, England, United Kingdom');
  });

  it('skips blank lines and comments', () => {
    const { rows, errors } = parsePeopleCsv('\n# a note\nThiago, 07/11/1979 10:30, London\n\n');
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].line).toBe(3);
  });

  it('reports bad lines without dropping the good ones', () => {
    const { rows, errors } = parsePeopleCsv([
      'Thiago, 07/11/1979 10:30, London',
      'No commas here',
      'Ana, 31/31/1979 10:30, London',
      'Ana, 07/11/1979 10:30',
    ].join('\n'));

    expect(rows).toHaveLength(1);
    expect(errors.map((error) => error.line)).toEqual([2, 3, 4]);
    expect(errors[0].raw).toBe('No commas here');
  });
});

describe('formatPeopleCsv', () => {
  it('renders one person per line in the human format', () => {
    const text = formatPeopleCsv([
      { name: 'Thiago', birth_date: '1979-07-11', birth_time: '10:30', birth_city: 'Jundiaí, São Paulo, Brasil' },
    ]);
    expect(text).toBe('Thiago, 07/11/1979 10:30, Jundiaí, São Paulo, Brasil');
  });

  it('quotes names that contain a comma', () => {
    const text = formatPeopleCsv([
      { name: 'Silva, Ana', birth_date: '1979-07-11', birth_time: '10:30', birth_city: 'London' },
    ]);
    expect(text).toBe('"Silva, Ana", 07/11/1979 10:30, London');
  });

  it('round-trips through the parser', () => {
    const rows = [
      { name: 'Thiago', birth_date: '1979-07-11', birth_time: '10:30', birth_city: 'Jundiaí, São Paulo, Brasil' },
      { name: 'Silva, Ana', birth_date: '2001-01-02', birth_time: '00:05', birth_city: 'London, England, United Kingdom' },
    ];
    const parsed = parsePeopleCsv(formatPeopleCsv(rows));
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows.map(({ name, birthDate, birthTime, place }) => ({ name, birthDate, birthTime, place })))
      .toEqual(rows.map(({ name, birth_date, birth_time, birth_city }) => ({
        name,
        birthDate: birth_date,
        birthTime: birth_time,
        place: birth_city,
      })));
  });
});
