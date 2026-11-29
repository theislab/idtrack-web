// The day each of the site's own pages last changed what it says, and how each language writes a date.

/** The day each document's text last changed, in either language (its "Updated"): a test holds each beside a hash of
 *  the text it renders (tests/documents.test.tsx), so that the text cannot change without its date. */
export const UPDATED = {
  legal: "2026-11-29",
  privacy: "2026-11-29",
  licences: "2026-11-29",
  accessibility: "2026-11-29",
} as const;

/** A date as the page writes it: "28 November 2026" in English, "28. November 2026" in German. */
export function writtenDate(iso: string, lang: "en" | "de"): string {
  const [year, month, day] = iso.split("-").map(Number);
  const months = {
    en: [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ],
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
