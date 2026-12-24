// Whose a name was, release by release: the bar of a list's row is of the name, and a release that has it can have it of
// another gene than the answer's. The api tells it of every gene that had the name (`had_by`) or, of an answer that is
// settled, of the others alone (`other_meanings`). A gene is the answer's where the name was read as it, where it leads
// to the answer's gene, and where it leads to another ID of that gene, which has its symbol. At a release at which such
// a one had the name, as a synonym or otherwise, the name is the answer's.
import type { ConversionResult } from "../../api/types";
import { joinedRuns, without, type Run } from "../life/model";

/** A gene that had the name of a row. */
export interface Bearer {
  /** Its ID, without a version, and the genes it leads to; null where that is not known. */
  gene: string;
  leads: readonly string[] | null;
  /** What the gene is called that it leads to; its own ID where that has no name, or where it leads to no one gene. */
  called: string;
  /** It is the answer's gene, or another ID of it. */
  own: boolean;
  runs: readonly Run[];
}

const stable = (gene: string) => gene.replace(/\.\d+$/, "");

/** Every gene that had the name of an answer, where another than the answer's did; else none. `nameOf`: what a gene is
 *  called at the target release. */
export function bearersOf(result: ConversionResult, nameOf: (gene: string) => string | null): Bearer[] {
  const read = new Set(result.answer_read.map(stable));
  const symbols = new Set(result.answer_genes.flatMap((gene) => nameOf(gene) ?? []));
  /** The answer's gene, or another ID of it: a gene has one on each version of its place, all of one symbol. */
  const isOwn = (gene: string, leads: readonly string[] | null) =>
    read.has(gene) ||
    Boolean(leads?.some((one) => result.answer_genes.includes(one))) ||
    Boolean(leads?.length && leads.every((one) => symbols.has(nameOf(one) ?? "")));
  const called = (gene: string, leads: readonly string[] | null): string => {
    const [only, ...more] = leads ?? [];
    return only === undefined || more.length ? gene : (nameOf(only) ?? gene);
  };
  const all = result.had_by?.genes.length
    ? result.had_by.genes.map(({ gene, genes: leads, given_by: given }) => ({
        gene,
        leads,
        called: called(gene, leads),
        own: isOwn(gene, leads),
        // A number of a transcript is its gene's only through the transcript.
        runs: joinedRuns(given.flatMap((by) => (by.of === "gene" ? by.releases : []))),
      }))
    : result.other_meanings.flatMap(({ named, genes: leads, releases }) =>
        named.slice(0, 1).map((gene) => ({
          gene,
          leads,
          called: called(gene, leads),
          own: isOwn(gene, leads),
          runs: joinedRuns(releases.map((release): Run => [release, release])),
        })),
      );
  return all.some(({ own, runs }) => !own && runs.length) ? all.filter(({ runs }) => runs.length) : [];
}

/** The releases of a name that are another gene's than the row's, with that gene. */
export interface OfAnother {
  called: string;
  runs: readonly Run[];
}

/** The releases a name was found at, by whose it was: the answer's gene's, and other genes'. */
export interface Stretches {
  own: readonly Run[];
  others: readonly Run[];
  /** The others gene by gene, by their first release. */
  whose: readonly OfAnother[];
}

/** `taken`: the gene a person chose in place of the answer; null: the answer's own. */
export function stretchesOf(found: readonly Run[], bearers: readonly Bearer[], taken: string | null): Stretches {
  const leading = taken === null ? [] : bearers.filter(({ leads }) => leads?.includes(taken));
  const isOwn = (one: Bearer) => (leading.length ? leading.includes(one) : one.own);
  const mine = joinedRuns(bearers.filter(isOwn).flatMap(({ runs }) => runs));
  // IDs of one gene are told as one.
  const apart = new Map<string, Run[]>();
  for (const one of bearers)
    if (!isOwn(one))
      apart.set(one.called, [...(apart.get(one.called) ?? []), ...within(without(one.runs, mine), found)]);
  const whose = [...apart].flatMap(([called, runs]): OfAnother[] =>
    runs.length ? [{ called, runs: joinedRuns(runs) }] : [],
  );
  const others = joinedRuns(whose.flatMap(({ runs }) => runs));
  return {
    own: others.length ? without(found, others) : found,
    others,
    whose: whose.toSorted((a, b) => (a.runs[0]?.[0] ?? 0) - (b.runs[0]?.[0] ?? 0)),
  };
}

/** The releases of some runs that are in others too. */
const within = (runs: readonly Run[], of: readonly Run[]): Run[] =>
  runs.flatMap(([a, b]) =>
    of.flatMap(([from, to]): Run[] =>
      Math.max(a, from) <= Math.min(b, to) ? [[Math.max(a, from), Math.min(b, to)]] : [],
    ),
  );
