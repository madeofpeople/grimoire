// CSV-like text format for importing and exporting the people list.
//
// One person per line:
//
//   Name, MM/DD/YYYY HH:MM, City, Region, Country
//
// The first two commas separate the fields; everything after the second comma
// is the place label. That keeps "Jundiaí, São Paulo, Brasil" readable without
// escaping. A name that contains a comma may be wrapped in double quotes.
//
// This module is pure: it parses and formats text. Resolving the place label to
// a GeoNames city happens in `cities.ts`; writing to PocketBase happens in the
// import route.

export interface PeopleCsvRow {
  name: string;
  /** YYYY-MM-DD */
  birth_date: string;
  /** HH:MM, 24-hour */
  birth_time: string;
  /** Free-text place label, e.g. "Jundiaí, São Paulo, Brasil". */
  birth_city: string;
}

export interface ParsedCsvLine {
  /** 1-based line number in the submitted text. */
  line: number;
  /** The trimmed source line, kept so a failed line can be handed back. */
  raw: string;
  name: string;
  /** YYYY-MM-DD */
  birthDate: string;
  /** HH:MM, 24-hour */
  birthTime: string;
  place: string;
}

export interface CsvLineError {
  line: number;
  raw: string;
  error: string;
}

export interface ParsedCsv {
  rows: ParsedCsvLine[];
  errors: CsvLineError[];
}

const pad = (value: number) => String(value).padStart(2, '0');

/** `1979-11-07` → `11/07/1979`. Unparseable input is returned unchanged. */
export function formatBirthDate(iso: string): string {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso.trim());
  if (!match) return iso.trim();
  return `${pad(Number(match[2]))}/${pad(Number(match[3]))}/${match[1]}`;
}

/** `9:05` / `09:05:00` → `09:05`. Unparseable input is returned unchanged. */
export function formatBirthTime(time: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!match) return time.trim();
  return `${pad(Number(match[1]))}:${match[2]}`;
}

/** Accepts `MM/DD/YYYY` (the human format) and `YYYY-MM-DD` (round-trip). */
export function parseBirthDate(text: string): string | null {
  const trimmed = text.trim();
  let year: number;
  let month: number;
  let day: number;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
    if (!us) return null;
    month = Number(us[1]);
    day = Number(us[2]);
    year = Number(us[3]);
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Accepts `10:30am`, `10:30 am`, `10:30`, `22:30`. Returns `HH:MM` 24-hour. */
export function parseBirthTime(text: string): string | null {
  const trimmed = text.trim();

  const meridiem = /^(\d{1,2}):(\d{2})\s*([ap])\.?m\.?$/i.exec(trimmed);
  if (meridiem) {
    let hour = Number(meridiem[1]);
    const minute = Number(meridiem[2]);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    const pm = meridiem[3].toLowerCase() === 'p';
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
    return `${pad(hour)}:${pad(minute)}`;
  }

  const plain = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!plain) return null;
  const hour = Number(plain[1]);
  const minute = Number(plain[2]);
  if (hour > 23 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/** Split the name off the line, honouring a quoted name. */
function splitName(line: string): { name: string; rest: string } | null {
  if (line.startsWith('"')) {
    let name = '';
    let index = 1;
    for (; index < line.length; index++) {
      const char = line[index];
      if (char !== '"') {
        name += char;
        continue;
      }
      if (line[index + 1] === '"') {
        name += '"';
        index++;
        continue;
      }
      break;
    }
    if (index >= line.length) return null;
    const rest = line.slice(index + 1);
    if (!rest.startsWith(',')) return null;
    return { name: name.trim(), rest: rest.slice(1) };
  }

  const comma = line.indexOf(',');
  if (comma === -1) return null;
  return { name: line.slice(0, comma).trim(), rest: line.slice(comma + 1) };
}

/**
 * Parse the settings text field. Blank lines and `#` comments are skipped.
 * Invalid lines are reported, not thrown, so one bad line cannot block the rest.
 */
export function parsePeopleCsv(text: string): ParsedCsv {
  const rows: ParsedCsvLine[] = [];
  const errors: CsvLineError[] = [];

  text.split(/\r?\n/).forEach((source, index) => {
    const line = index + 1;
    const raw = source.trim();
    if (!raw || raw.startsWith('#')) return;

    const fail = (error: string) => errors.push({ line, raw, error });

    const fields = splitName(raw);
    if (!fields) {
      fail('Expected "Name, MM/DD/YYYY HH:MM, Place".');
      return;
    }
    if (!fields.name) {
      fail('Missing name.');
      return;
    }

    const comma = fields.rest.indexOf(',');
    if (comma === -1) {
      fail('Missing place after the birth date and time.');
      return;
    }

    const dateTime = fields.rest.slice(0, comma).trim();
    const place = fields.rest.slice(comma + 1).replace(/\s+/g, ' ').trim();
    const parts = dateTime.split(/\s+/);
    if (parts.length < 2) {
      fail('Expected a birth date and time.');
      return;
    }

    const birthDate = parseBirthDate(parts[0]);
    if (!birthDate) {
      fail(`Unreadable birth date "${parts[0]}" (use MM/DD/YYYY).`);
      return;
    }

    const timeText = parts.slice(1).join(' ');
    const birthTime = parseBirthTime(timeText);
    if (!birthTime) {
      fail(`Unreadable birth time "${timeText}" (use HH:MM or h:MMam).`);
      return;
    }

    if (!place) {
      fail('Missing place.');
      return;
    }

    rows.push({ line, raw, name: fields.name, birthDate, birthTime, place });
  });

  return { rows, errors };
}

/** Render rows as the settings text field content. */
export function formatPeopleCsv(rows: PeopleCsvRow[]): string {
  return rows
    .map((row) => {
      const name = /[",]/.test(row.name) ? `"${row.name.replace(/"/g, '""')}"` : row.name;
      const dateTime = `${formatBirthDate(row.birth_date)} ${formatBirthTime(row.birth_time)}`.trim();
      return `${name}, ${dateTime}, ${row.birth_city}`.trim();
    })
    .join('\n');
}
