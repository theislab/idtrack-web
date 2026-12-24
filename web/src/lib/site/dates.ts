// The day each of the site's own pages last changed what it says, and the one way the site writes a day.
import { LONG_MONTHS } from "../months.ts";

/** The day each document's text last changed, in either language (its "Updated"): a test holds each beside a hash of
 *  the text it renders (tests/documents.test.tsx), so that the text cannot change without its date. */
export const UPDATED = {
  legal: "2026-12-23",
  privacy: "2026-12-24",
  licences: "2026-12-24",
  accessibility: "2026-12-24",
} as const;

/** A date as the page writes it: "28 November 2026" in English, "28. November 2026" in German. */
export function writtenDate(iso: string, lang: "en" | "de"): string {
  const [year, month, day] = iso.split("-").map(Number);
  const months = {
    en: LONG_MONTHS,
    de: [
      "Januar",
      "Februar",
      "März",
      "April",
      "Mai",
      "Juni",
      "Juli",
      "August",
      "September",
      "Oktober",
      "November",
      "Dezember",
    ],
  }[lang];
  const name = months[(month ?? 1) - 1] ?? "";
  return lang === "de" ? `${String(day)}. ${name} ${String(year)}` : `${String(day)} ${name} ${String(year)}`;
}

/** The day where the reader is: "23 December 2026". */
export function dayWords(day: Date): string {
  return writtenDate([day.getFullYear(), day.getMonth() + 1, day.getDate()].join("-"), "en");
}
