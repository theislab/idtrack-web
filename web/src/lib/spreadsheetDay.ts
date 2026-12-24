// A gene's name that a spreadsheet took for a date can come back as the number it keeps that day under: MARCH1, typed in
// 2019, as 43525. Which names a day stands for is IDTrack's to say, asked with the day as a spreadsheet shows it.
import { longMonthYear } from "./releaseDates.ts";

const DAY = 86_400_000;
/** Day 0 of a spreadsheet's count. */
const ZERO = Date.UTC(1899, 11, 30);
/** A name becomes a day of the year in which it is typed, and gene lists are of this century. */
const FIRST = Date.UTC(2000, 0, 1);

export interface SpreadsheetDay {
  /** As a spreadsheet shows it: "1-Mar". */
  shown: string;
  /** "1 March 2019". */
  words: string;
}

/** The day a bare number is in a spreadsheet, where a gene list could hold it. */
export function spreadsheetDay(text: string, now: Date = new Date()): SpreadsheetDay | null {
  if (!/^\d{5}$/.test(text)) return null;
  const time = ZERO + Number(text) * DAY;
  if (time < FIRST || time > now.getTime()) return null;
  const date = new Date(time);
  const day = String(date.getUTCDate());
  const month = longMonthYear({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
  return { shown: `${day}-${month.slice(0, 3)}`, words: `${day} ${month}` };
}
