// Calendar-month chunking for the transits window.
//
// The window starts at the observation day and runs for a number of months.
// Each chunk is one calendar month, expressed as a local date range; the
// caller converts it to UTC with buildPaddedUtcRange. Keeping this pure makes
// the month and leap-year boundaries testable.

import { daysInMonth } from './observation-time';

export interface WallDate {
  year: number;
  month: number;
  day: number;
}

export interface LocalMonthChunk {
  /** Local start date, YYYY-MM-DD. */
  localStart: string;
  /** Number of local days in the chunk, inclusive of the start. */
  localDays: number;
}

export function monthChunks(start: WallDate, months: number): LocalMonthChunk[] {
  const chunks: LocalMonthChunk[] = [];
  let year = start.year;
  let month = start.month;

  for (let index = 0; index < months; index++) {
    const firstDay = index === 0 ? start.day : 1;
    const days = daysInMonth(year, month) - firstDay + 1;
    chunks.push({
      localStart: `${year}-${String(month).padStart(2, '0')}-${String(firstDay).padStart(2, '0')}`,
      localDays: days,
    });
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }

  return chunks;
}
