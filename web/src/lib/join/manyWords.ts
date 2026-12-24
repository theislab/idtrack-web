// What the page says of more than two lists joined: the result in a sentence, what is set apart from it, the parts of the
// table, and the sentence for a methods section.
import type { VersionResponse } from "../../api/types";
import { releasesInMethods, weInMethods } from "../methods";
import { groupedInteger, inWords, plural } from "../numbers";
import { organismName } from "../organismNames";
import type { ReleaseDates } from "../releaseDates";
import { letterOf, type ManyJoined, type ManyRow } from "./many";
import { apartWords } from "./manyFiles";
import { listInMethods, listsInMethods, unpairedInMethods, type ReadAt } from "./methods";
import type { OwnList } from "./own";
import { calledUntoldWords } from "./atDate";
import { byExact } from "./words";

/** The result: the genes that every list holds, and those that two or more do. */
export function manyHead({ genes: { all, shared, tied } }: ManyJoined, lists: number): string {
  const every = `in all ${inWords(lists)} lists`;
  const some = shared > all;
  const others = `${groupedInteger(shared)}${all ? "" : shared === 1 ? " is" : " are"} in two or more`;
  if (!all) return some ? `No gene is ${every}; ${others}.` : "No gene is in two of the lists.";
  const ties = !tied
    ? ""
    : tied === all
      ? all === 1
        ? ", through a tie"
        : ", all of them through a tie"
      : `, ${groupedInteger(tied)} of them through a tie`;
  return `${plural(all, "gene is", "genes are")} ${every}${ties}${some ? `${ties ? ";" : ","} ${others}` : ""}.`;
}

/** What a join by equal names or IDs would lose of the genes that two lists or more hold (null: it has nothing to
 *  compare, or they hold none). */
export function manyLoses({ genes: { shared, compared, missed }, exact, mute }: ManyJoined): string | null {
  if (exact === null || !compared) return null;
  const by = byExact(exact);
  const these = shared === compared ? (shared === 1 ? "this one" : `these ${groupedInteger(shared)}`) : null;
  const of = these ?? `the ${groupedInteger(compared)} that lists with names share`;
  const said = !missed
    ? `A join ${by} finds ${these === null ? of : shared === 1 ? "it" : "them all"} too.`
    : missed === compared
      ? `A join ${by} would miss ${shared === 1 ? "it" : `every one of ${of}`} in a list that has it.`
      : `A join ${by} would miss ${groupedInteger(missed)} of ${of} in a list that has ${missed === 1 ? "it" : "them"}.`;
  if (!mute.length) return said;
  const names = mute.map(letterOf);
  const lists =
    names.length === 1
      ? `List ${names[0] ?? ""} has`
      : `Lists ${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""} have`;
  return `${said} ${lists} no gene names, so it leaves ${names.length === 1 ? "that one" : "those"} out.`;
}

/** What is to be known of it, quieter. */
export function manyQuiet({ exact, rows, apart }: ManyJoined, to: number, inDatabase: string): string {
  const ties = rows.filter(({ kind, lists }) => kind === "tie" && lists > 1).length;
  const set = apart.flatMap((own, at) => (own.length ? [`${apartWords(own)} of list ${letterOf(at)}`] : []));
  return [
    `Every list is converted to release ${String(to)}${inDatabase}.`,
    exact === null
      ? "Fewer than two of the lists have gene names, so a join without their history has nothing to compare."
      : null,
    ties ? `${plural(ties, "tie is", "ties are")} kept apart, because no list tells which gene is meant.` : null,
    set.length ? `Set apart, because they are no genes: ${set.join(" and ")}.` : null,
    "A gene absent from a list may have been left out of it, not lost.",
  ]
    .filter((part) => part !== null)
    .join(" ");
}

/** Of each list, that it could not be told what the genes of some names are called; empty where all was told. */
export const manyUntold = ({ nameless }: Pick<ManyJoined, "nameless">): string[] =>
  nameless.flatMap((count, at) => (count ? [calledUntoldWords(count, `list ${letterOf(at)}`)] : []));

/** A part of the table: the genes that so many lists hold, the ties, or the names without a gene. */
export type ManyPart = number | "tie" | "lost";
export const partOf = ({ kind, lists }: ManyRow): ManyPart => (kind === "gene" ? lists : kind);

export function partWords(part: ManyPart, n: number, lists: number): string {
  if (part === "tie") return n === 1 ? "tie" : "ties";
  if (part === "lost") return "without a gene";
  return part === lists ? `in all ${inWords(lists)}` : `in ${inWords(part)}`;
}

/** The parts that hold something, the genes of the most lists first. */
export function partsOf(rows: readonly ManyRow[], lists: number): [part: ManyPart, n: number][] {
  const counts = new Map<ManyPart, number>();
  for (const row of rows) counts.set(partOf(row), (counts.get(partOf(row)) ?? 0) + 1);
  const parts: ManyPart[] = [...Array.from({ length: lists }, (_, i) => lists - i), "tie", "lost"];
  return parts.flatMap((part): [ManyPart, number][] => {
    const n = counts.get(part);
    return n ? [[part, n]] : [];
  });
}

/** The sentences for a methods section: the lists joined, with the counts of the page's title, then each list. */
export function manyMethodsText(
  { genes, exact, led, mute }: ManyJoined,
  made: {
    own: readonly OwnList[];
    organism: string;
    read: readonly ReadAt[];
    to: number;
    version: VersionResponse | null;
    dates: ReleaseDates;
    site: string;
    digest: string | null;
    unpaired: number;
    at: string;
  },
): string {
  const { own, organism, read, to, dates } = made;
  const { all, shared, compared, missed } = genes;
  const every = `${all ? plural(all, "gene is", "genes are") : "no gene is"} in all of them`;
  const some = shared > all ? `${all ? " and " : ", "}${groupedInteger(shared)} in two or more` : "";
  const lost =
    exact === null || !compared
      ? ""
      : `; a join by equal ${exact === "id" ? "gene IDs" : "names"} alone would miss ${missed ? groupedInteger(missed) : "none"} of ${shared === compared ? "these" : `the ${groupedInteger(compared)} shared by lists that have names`}${missed ? " in one list or more" : ""}`;
  const without =
    mute.length && exact !== null ? ` (${mute.map((at) => `list ${letterOf(at)}`).join(" and ")} had none)` : "";
  return [
    `${weInMethods(made.version)} converted ${inWords(own.length)} lists of ${organismName(organism)} to Ensembl ${releasesInMethods(dates, { first: to, last: to })} and joined them by gene: ${every}${some}${lost}${without}${unpairedInMethods(made.unpaired)}.`,
    listsInMethods(
      own.map(({ cells }, at) =>
        listInMethods(
          at,
          cells,
          read[at] ?? { range: null, dated: false },
          led[at] ?? { one: 0, several: 0, none: 0 },
          made,
        ),
      ),
      made,
    ),
  ].join(" ");
}
