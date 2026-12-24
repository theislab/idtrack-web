// The sentences for a methods section that say how lists were joined and what came of it, in the form of a list's
// (lib/list/export.ts); those of more than two are in ./manyWords.ts. IDTrack's own sentence, with every class of its rows, is in its report.
import type { VersionResponse } from "../../api/types";
import { readInMethods, releasesInMethods, sourceInMethods, weInMethods } from "../methods";
import { groupedInteger } from "../numbers";
import { organismName } from "../organismNames";
import type { ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";
import { withoutNoGenes } from "../list/noGenes";
import { kindOf } from "./kinds";
import { letterOf, type Led } from "./many";
import { SIDES, type JoinPairs, type Side } from "./pairs";

const n = groupedInteger;

/** Where a list was read: the release or range (null: each identifier where the data holds it), and whether its date was
 *  found from it; and the releases it fits, where these are not those it was read at. */
export interface ReadAt {
  range: ReleaseRange | null;
  dated: boolean;
  fits?: ReleaseRange | null;
}

/** One list in the sentences: what it is, when it was written and how it was read, and where its identifiers led. */
export function listInMethods(
  at: number,
  given: readonly string[],
  { range, dated, fits = null }: ReadAt,
  { one, several, none }: Led,
  { to, dates }: { to: number; dates: ReleaseDates },
): string {
  const own = withoutNoGenes(given);
  const kind = kindOf(own);
  const read = range
    ? `, read ${readInMethods(dates, range, dated)}`
    : `${fits ? `, which fit Ensembl ${releasesInMethods(dates, fits)} and were read` : ", read"} at release ${String(to)} or at the last one that had them`;
  const some = [
    one ? `${n(one)} led to one gene` : null,
    several ? `${n(several)}${one ? "" : " led"} to several` : null,
    none ? `${n(none)}${one || several ? "" : " led"} to none` : null,
  ].filter(Boolean);
  const led =
    one === own.length
      ? own.length === 1
        ? "it led to one gene"
        : "each led to one gene"
      : some.join(", ").replace(/, (?=[^,]*$)/, " and ");
  return `List ${letterOf(at)} has ${n(own.length)} ${own.length === 1 ? kind.one : kind.many}${read}; ${led}`;
}

/** What closes the sentences of a join: the lists, then the source. */
export const listsInMethods = (
  lists: readonly string[],
  made: { site: string; digest: string | null | undefined; at: string },
): string =>
  `${lists.join(". ")} ${sourceInMethods({ address: made.site, digest: made.digest, day: new Date(made.at) })}.`;

/** That the gene on the reference sequence of some identifiers could not be asked. */
export const unpairedInMethods = (unpaired: number): string =>
  unpaired
    ? `; the gene on the reference sequence of ${n(unpaired)} ${unpaired === 1 ? "identifier" : "identifiers"} could not be asked, so a gene can be missing`
    : "";

export function joinMethodsText(
  { features, genes, pairs, exact }: JoinPairs,
  made: {
    organism: string;
    read: Record<Side, ReadAt>;
    to: number;
    version: VersionResponse | null;
    dates: ReleaseDates;
    site: string;
    digest: string | null | undefined;
    /** The identifiers whose gene on the reference sequence could not be asked. */
    unpaired: number;
    at: string;
  },
): string {
  const { organism, read, to, dates } = made;
  const lists = SIDES.map((side, at) => {
    const given = features[side].flatMap((f) => f.rows.map(() => f.query));
    const count = (is: (genes: number) => boolean) =>
      features[side].reduce((sum, f) => sum + (is(f.genes.length) ? f.rows.length : 0), 0);
    const led = { one: count((g) => g === 1), several: count((g) => g > 1), none: count((g) => g === 0) };
    return listInMethods(at, given, read[side], led, made);
  });
  const met = pairs.filter((p) => p.meeting === "both" || p.meeting === "history");
  const history = met.filter((p) => p.meeting === "history").length;
  const both = genes.both
    ? `${n(genes.both)} ${genes.both === 1 ? "gene is" : "genes are"} in both lists`
    : "no gene is in both lists";
  const beside = SIDES.some((side) => features[side].some((f) => f.beside !== null));
  // Of names against IDs nothing else could find a pair, which is no finding of the history's.
  const only =
    history && exact !== null
      ? `, and ${n(history)} of ${n(met.length)} ${met.length === 1 ? "pair" : "pairs"} of identifiers ${history === 1 ? "was" : "were"} found only through identifier history${beside ? ` and not by the ${exact === "id" ? "gene IDs" : "names"} in the two tables` : ""}`
      : "";
  const copied = genes.copied
    ? `; for ${n(genes.copied)} of the genes an ID outside the reference sequence was paired by the gene of the same symbol on it`
    : "";
  return [
    `${weInMethods(made.version)} converted two lists of ${organismName(organism)} to Ensembl ${releasesInMethods(dates, { first: to, last: to })} and joined them by gene: ${both}${only}${copied}${unpairedInMethods(made.unpaired)}.`,
    listsInMethods(lists, made),
  ].join(" ");
}

/** What the sentence leaves to its author: the pairs that rest on a tie. */
export const joinAuthorsPart = ({ pairs }: JoinPairs): string | null =>
  pairs.some((p) => (p.meeting === "history" || p.meeting === "both") && (p.a.status === "tie" || p.b.status === "tie"))
    ? "Say what you did with the ties."
    : null;
