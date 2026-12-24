// The marks of print in a text that is typed with those of a keyboard: the documentation's texts, and the sentences that
// the api sends (lib/prose.ts). The pages' own words are typed with the marks of print (tests/hand.test.ts).
import { LONG_MONTHS } from "./months.ts";

/** A text with the quotation marks and apostrophes of print: a mark opens at the start, after a space, a bracket, an
 *  equals sign or a mark of emphasis, and closes everywhere else. Three dots are one mark, and a narrow no-break space (U+202F) parts the
 *  thousands of a number and holds its percent sign, as in every count of the pages (lib/numbers.ts). Code, an address
 *  and a directive keep the characters they have. */
export const typeset = (text: string): string =>
  text.replace(
    /(`[^`]*`|\]\([^)\s]*\)|\{[^}\s]*\})|((?<=^|[\s([*=])["'])|"|'|\.{3}|(?<=\d)(?: (?=%)|,(?=\d{3}(?!\d)))/g,
    (mark, code?: string, opens?: string) => {
      if (code !== undefined) return code;
      if (mark === " " || mark === ",") return "\u202f";
      if (mark === "...") return "…";
      if (mark === "'") return opens === undefined ? "’" : "‘";
      return opens === undefined ? "”" : "“";
    },
  );

const MONTHS = LONG_MONTHS.join("|");
const NUMBER = "\\d[\\d.\\u202f]*";
const RANGE = `${NUMBER}(?:–${NUMBER})?`;
/** A name with a hyphen in it, as MT-CO1 or 1-Mar: a letter or a digit on each side of it and a digit somewhere. */
const HYPHENED = "(?<![\\w./-])(?=[\\w-]*\\d)[A-Za-z0-9]{1,8}(?:-[A-Za-z0-9]{1,8}){1,2}(?![\\w/-])";
const NEXT = ` (?:to|of|and) (?:(?:its|the|their) )?${RANGE}`;
/** A number with the word that says which one ("release 84", "May 2016"), a range, or two numbers said together ("75 to
 *  116", "75 and 76", "3 of its 5"), or a name with a hyphen, and the mark that closes it. */
const TOGETHER = new RegExp(
  `((?:\\b(?:[Rr]eleases?|[Vv]ersion|Ensembl|${MONTHS}) ${RANGE}(?:${NEXT})?|(?<![\\w.–-])(?:${RANGE}${NEXT}|${NUMBER}–${NUMBER})|${HYPHENED})[.,;:)”]*)`,
);

/** A text in pieces, of which no end of a line parts each second one. */
export const inPieces = (text: string): string[] => text.split(TOGETHER);
