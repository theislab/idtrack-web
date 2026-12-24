// What the page of two lists says of a join, in the site's words: how two rows meet, what became of a row that meets
// none, what each way of joining is, and the sentence of the result. IDTrack's own title of a class or a way stands
// beside each on the page (its codes are the API's).
import { statusOf } from "../answer/words";
import { noGenesIn } from "../list/noGenes";
import { alsoWords, noGeneWords } from "../list/words";
import { groupedInteger, plural } from "../numbers";
import type { ReleaseDates } from "../releaseDates";
import type { Takeover } from "./bridge";
import { listReading, rangeWithDates } from "./dates";
import {
  countedInRow,
  LIST,
  rowsOf,
  sharedGenes,
  SIDES,
  type Exact,
  type JoinFeature,
  type JoinPair,
  type JoinPairs,
  type JoinRead,
  type Side,
  type Tenure,
} from "./pairs";

/** What an exact join compares, in words. */
const BY: Record<Exact, string> = { name: "by name", id: "by gene ID", "id or name": "by gene ID or name" };
export const byExact = (exact: Exact | null): string => BY[exact ?? "name"];

/** The kinds of evidence a pair of the history rests on, where it is not Ensembl's own record. */
export const GROUND_WORDS = {
  recorded: "recorded link",
  transcripts: "by its transcripts",
  inferred: "inferred link",
} as const;

type Kind = Tenure["kind"];

/** What an identifier is to its gene, in a word or two beside it, and in a sentence. */
export const KIND_WORDS: Record<Kind, string> = {
  name: "name",
  gene_id: "gene ID",
  transcript_id: "transcript",
  protein_id: "protein",
  synonym: "synonym",
  identifier: "other ID",
};
const TO_ITS_GENE: Record<Kind, string> = {
  name: "the gene’s name",
  gene_id: "the gene’s ID",
  transcript_id: "a transcript of the gene",
  protein_id: "a protein of the gene",
  synonym: "a synonym of the gene",
  identifier: "an ID of the gene in another database",
};
const BOTH_TO_IT: Record<Kind, string> = {
  name: "names of the gene",
  gene_id: "IDs of the gene",
  transcript_id: "transcripts of the gene",
  protein_id: "proteins of the gene",
  synonym: "synonyms of the gene",
  identifier: "IDs of the gene in other databases",
};

/** That a pair is one of equal names or IDs only by the column beside, where its identifiers do not show it. */
function besideWords({ a, b }: JoinPair): string {
  const named = [a, b].find((f) => f.beside !== null);
  return named ? ` The table of ${LIST[named.side]} has ${named.beside ?? ""} beside ${named.query}.` : "";
}

/** How the two identifiers of a pair belong together, in a sentence: since when the later one is the gene's or, where
 *  neither took over from the other, what each is to it. Equal names of which one has no gene are not called wrong:
 *  nothing is known against them. */
export const pairWords = (pair: JoinPair, takeover: Takeover | null, to: number): string =>
  `${meetWords(pair, takeover, to)}${pair.meeting === "history" ? "" : besideWords(pair)}`;

function meetWords(pair: JoinPair, takeover: Takeover | null, to: number): string {
  const { a, b, meeting } = pair;
  switch (meeting) {
    case "both":
      if (a.query === b.query && [a, b].some((f) => f.then !== null || (f.also !== null && isReadAt(f, to))))
        return `${a.query} is the same gene in both lists as it is used at release ${String(to)}.`;
      return a.query === b.query
        ? `${a.query} is the same gene in both lists.`
        : `${a.query} and ${b.query} are the same gene, and a join of equal names or IDs pairs them too.`;
    case "apart":
      return `${a.query} in list A and ${b.query} in list B are two genes: ${geneWords(a)} and ${geneWords(b)}.`;
    case "unsettled": {
      const [without, ...more] = [a, b].filter((f) => !f.genes.length);
      if (!without)
        return `${a.query} leads to ${geneWords(a)} in list A and to ${geneWords(b)} in list B. IDTrack finds no link between them, but that does not show that they are two genes.`;
      return !more.length
        ? `The names are equal, but IDTrack finds no gene for ${without.query} in ${LIST[without.side]}, so nothing shows that they are one gene.`
        : `The names are equal, but IDTrack finds no gene for either at release ${String(to)}, so nothing shows that they are one gene.`;
    }
    case "history": {
      const gene = sharedGeneOf(pair);
      if (pair.copy) return copyWords(pair, gene);
      const [ofA, ofB] = [a.tenures.get(gene), b.tenures.get(gene)];
      if (!ofA || !ofB) return `${a.query} and ${b.query} are one gene.`;
      if (takeover) {
        const [was, is] = takeover.side === "b" ? [a, b] : [b, a];
        return `${was.query} was ${TO_ITS_GENE[ofA.kind]} to release ${String(takeover.until)}, and ${is.query} from release ${String(takeover.since)}.`;
      }
      if (ofA.kind === ofB.kind) return `${a.query} and ${b.query} are both ${BOTH_TO_IT[ofA.kind]}.`;
      return `${a.query} is ${TO_ITS_GENE[ofA.kind]}, and ${b.query} is ${TO_ITS_GENE[ofB.kind]}.`;
    }
  }
}

/** Whether an identifier was read as it is used at a release, and not at the date of its list. */
const isReadAt = ({ readAt }: JoinFeature, to: number) => readAt === null || readAt === String(to);

const sharedGeneOf = ({ a, b }: JoinPair): string => sharedGenes(a, b)[0] ?? "";

/** Why the ID of a copy meets the gene on the reference sequence, or the ID of another copy. */
function copyWords({ a, b }: JoinPair, gene: string): string {
  const away = [a, b].filter((f) => !f.genes.includes(gene));
  // What one of the two is called could not be told where it has no symbol here.
  const called = [away[0], a, b].map((f) => f?.symbol).find(Boolean) ?? "a gene";
  const on = `${gene.replace(/\.\d+$/, "")}, the gene of that name on the reference sequence`;
  return away.length > 1
    ? `${a.query} and ${b.query} each lead to a copy of ${called} on a haplotype, a patch or an alternative locus, and both are paired by ${on}.`
    : `${away[0]?.query ?? ""} leads to a copy of ${called} on a haplotype, a patch or an alternative locus, and is paired by ${on}.`;
}

/** The genes of an identifier, each by its symbol where it has one. */
export function geneWords({ genes, symbol }: JoinFeature): string {
  const ids = genes.map((gene) => gene.replace(/\.\d+$/, "")).join(" or ");
  return symbol ? `${ids} (${symbol.replaceAll(";", ", ")})` : ids;
}

const OTHER: Record<Side, Side> = { a: "b", b: "a" };
/** Whose rows the other list's features are. */
export const otherList = (side: Side): string => LIST[OTHER[side]];

/** What became of a row that meets none of the other list: its status where it has no gene, in the words of every
 *  answer (lib/answer/words.ts). */
export function aloneWords(feature: JoinFeature, to: number): string {
  if (feature.genes.length) return `Not in ${otherList(feature.side)}`;
  return statusOf({
    status: feature.status,
    answers_requested_database: false,
    to_release: to,
    candidates: [],
    answer_genes: [],
    notes: [],
    symbols: {},
  });
}

/** What a list holds that stands for no gene, counted: "71 contaminants, 12 decoys"; empty where it holds none. */
export const apartWords = (apart: readonly JoinFeature[]): string =>
  noGeneWords(noGenesIn(apart.flatMap((f) => f.rows.map(() => f.query)))).join(", ");

/** The same of both lists, in a sentence (null: neither holds any). */
export function setApartWords({ apart }: JoinPairs): string | null {
  const said = SIDES.flatMap((side) => (apart[side].length ? [`${apartWords(apart[side])} of ${LIST[side]}`] : []));
  return said.length ? `Set apart, because they are no genes: ${said.join(" and ")}.` : null;
}

/** Whether an identifier has something to weigh (`cautionsOf`). */
export const isWeighed = (f: JoinFeature): boolean => f.status === "tie" || f.reportClass === "merged_in_list";

/** What a reader weighs in a row before it is used: several genes the evidence cannot rank, a name that was another
 *  gene's at the date of its list, or several rows of one list for one gene. */
export function cautionsOf(features: readonly JoinFeature[]): string[] {
  const said: string[] = [];
  for (const f of features) {
    if (f.status === "tie")
      said.push(`a tie of ${plural(f.genes.length, countedInRow(f.symbol, f.untold.name))} in ${LIST[f.side]}`);
    if (f.then !== null)
      said.push(`at the date of ${LIST[f.side]}, ${f.query} was the name of ${f.then}, so it may mean that gene`);
    if (f.untold.date)
      said.push(`whether ${f.query} was another gene’s at the date of ${LIST[f.side]} could not be told`);
    if (f.untold.name) said.push(`what the gene of ${f.query} is called could not be told`);
    if (f.reportClass === "merged_in_list") said.push(`its gene has several rows in ${LIST[f.side]}`);
  }
  return said;
}

/** The other genes that the names of a line had, or have too: "NAA38: also once the symbol of LSM8", each once. It is
 *  good to know, and nothing to weigh. */
export const alsoSaid = (features: readonly JoinFeature[]): string[] => [
  ...new Set(features.flatMap((f) => (f.also ? [`${f.query}: ${alsoWords(f)}`] : []))),
];

/** The same words of both identifiers of a line are said once, beside the first. */
export const saysAlso = (feature: JoinFeature, first: JoinFeature | null): boolean =>
  feature.also !== null && !(first?.also && first.query === feature.query && first.also.lead === feature.also.lead);

/** What a list holds, where all that has a gene is of one kind; null: names and IDs, or nothing known. */
export function kindOfList(features: readonly JoinFeature[]): Kind | null {
  const kinds = new Set(features.flatMap((f) => [...f.tenures.values()].map((tenure) => tenure.kind)));
  const [only] = kinds;
  return kinds.size === 1 && only ? only : null;
}

/** A list by what it holds ("21 names"), and by its rows where it repeats some: "1,000 rows of 3 names". */
export function sizeWords(features: readonly JoinFeature[]): string {
  const kind = kindOfList(features);
  const noun = kind === "name" ? "name" : kind === "gene_id" ? "gene ID" : "identifier";
  const own = plural(features.length, noun);
  return rowsOf(features) === features.length ? own : `${plural(rowsOf(features), "row")} of ${own}`;
}

/** The words of the line that stands for the pairs whose identifiers are equal in both lists. */
export function equalWords(n: number, exact: Exact | null): { left: string; right: string } {
  const noun = exact === "name" ? "name" : exact === "id" ? "gene ID" : "identifier";
  return { left: plural(n, noun), right: "in both lists" };
}

/** What stands for the lines that are not drawn. */
export const moreWords = (more: number): string => `and ${plural(more, "line")} more, in the file of pairs`;

/** Where the lists were read, in one line: "list A read at 75 (Feb 2014), list B read at 98 (Sep 2019)". */
export function readingWords(summary: JoinRead, dates: ReleaseDates): string {
  return SIDES.map((side) => {
    const { range } = listReading(summary, side);
    return `${LIST[side]} read ${range ? `at ${rangeWithDates(range, dates)}` : "where the data has each identifier"}`;
  }).join(", ");
}

/** Why there are more pairs than identifiers, where there are: those of one gene pair each with each. */
export function manyPairsWords({ features, pairs }: JoinPairs): string | null {
  if (pairs.length <= features.a.length + features.b.length) return null;
  return `Several identifiers of one gene pair each with each, so there are ${groupedInteger(pairs.length)} pairs.`;
}

/** The pairs of two ties, which the count of genes leaves out (null: there are none). */
export function tiedWords({ genes: { open } }: JoinPairs): string | null {
  if (!open) return null;
  return `${plural(open, "more pair is a tie", "more pairs are ties")} in both lists, so nothing shows which gene is meant.`;
}

const AWAY = "on a haplotype, a patch or an alternative locus";

/** The genes that a list holds only as a copy outside the reference sequence, which are paired with the gene on it (null:
 *  there are none). */
export function copiedWords({ genes: { copied } }: JoinPairs): string | null {
  if (!copied) return null;
  return `For ${plural(copied, "gene")} a list has the ID of a copy ${AWAY}; ${copied === 1 ? "it is" : "they are"} paired by the gene on the reference sequence.`;
}

/** How many identifiers of two lists lead to such a copy alone, where the gene on the reference sequence could not be
 *  asked. */
export const unpairedIn = ({ alone }: JoinPairs, asked: boolean): number =>
  asked ? 0 : [...alone.a, ...alone.b].filter((f) => f.outside && f.symbol).length;

/** That the gene on the reference sequence of so many identifiers could not be asked (null: of none). */
export const unpairedWords = (left: number): string | null =>
  left
    ? `${plural(left, "identifier leads", "identifiers lead")} to a gene ${AWAY}. Which gene it is on the reference sequence could not be asked, so a pair can be missing.`
    : null;

/** The ways of joining (`JOIN_METHODS`) as the site calls them. */
export const WAY_WORDS: Record<string, string> = {
  by_id: "By gene ID",
  by_symbol: "By name",
  by_id_then_symbol: "By gene ID, then by name",
  release_aware: "By Ensembl’s own record",
  history: "By history, with IDTrack",
};

const named = (pairs: readonly JoinPair[], shown: number): string => {
  const names = [...new Set(pairs.map((p) => p.a.query))].slice(0, shown);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}` : (names[0] ?? "");
};

/** The result in one sentence, and what is to be said of the other pairs an exact join makes: those of two genes, and
 *  those that nothing shows to be one (null: it makes no such pair). */
export function resultWords({ genes, exact, pairs }: JoinPairs): { head: string; wrong: string | null } {
  const { both, exact: found, tied } = genes;
  const ties = !tied
    ? ""
    : both === 1
      ? ", through a tie"
      : tied === both
        ? ", all of them through a tie"
        : `, ${groupedInteger(tied)} of them through a tie`;
  const shared =
    both === 0 ? "No gene is in both lists" : `${plural(both, "gene is", "genes are")} in both lists${ties}`;
  const head = (() => {
    if (both === 0) return `${shared}.`;
    if (exact === null)
      return `${shared}. One list gives names and the other gene IDs, which a plain join cannot compare.`;
    // The first letter of the second sentence is never left alone at the end of a line.
    const by = `A\u00a0join ${byExact(exact)}`;
    if (found === both) return `${shared}. ${by} finds ${both === 1 ? "it" : both === 2 ? "both" : "them all"} too.`;
    if (found === 0) return `${shared}. ${by} ${both === 1 ? "does not find it" : "finds none of them"}.`;
    return `${shared}. ${by} finds ${groupedInteger(found)}.`;
  })();
  if (exact === null) return { head, wrong: null };
  const [apart, unsettled] = [
    pairs.filter((p) => p.meeting === "apart"),
    pairs.filter((p) => p.meeting === "unsettled").length,
  ];
  const what = exact === "id" ? "gene ID" : exact === "name" ? "name" : "name or gene ID";
  const said: string[] = [];
  if (apart.length) {
    const names = new Set(apart.map((p) => p.a.query)).size;
    const it = both === 0 ? `A\u00a0join ${byExact(exact)}` : "It also";
    said.push(
      names === 1
        ? `${it} joins two different genes that share the ${what} ${named(apart, 1)}.`
        : `${it} joins two different genes under each of ${plural(names, `shared ${what}`)}${names <= 3 ? `: ${named(apart, 3)}` : ""}.`,
    );
  }
  if (unsettled)
    said.push(
      `Of ${plural(unsettled, `${apart.length ? "other " : ""}pair`)} with an equal ${what}, nothing shows whether ${unsettled === 1 ? "it is" : "each is"} one gene or two.`,
    );
  return { head, wrong: said.length ? said.join(" ") : null };
}
