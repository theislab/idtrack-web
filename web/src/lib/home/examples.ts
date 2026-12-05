// The examples the Convert page offers: conversions of the server's showcase of the graph in view, the most
// convoluted first by the one stated measure (lib/path/steps.ts `convolution`, `CONVOLUTION_WORDS`), each labelled by
// what its answer shows, with a sketch of its path, one plain clause of what the path holds and the facts its answer's
// fields state (each with what it means). Nothing is typed here per organism: the cases are the api's data
// (api/idtrack_web_api/showcase_data/), each with the kind its answer shows, and the rules below pick among them.
import type { ConversionResult, PathStep, ShowcaseResponse } from "../../api/types";
import { stableId } from "../pathReading";
import { lineageOf } from "../path/lineage";
import { convolution, journeySteps } from "../path/steps";
import { isCaseKind, type CaseKind } from "./caseKinds";
import { KIND_TEXT, type CaseQuery } from "./cases";
import { caseQueryOf } from "./links";
import { readRelease } from "../values";

const COUNT_WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

/** A count in words up to twelve (a clause of words, not of figures), else its digits. */
const countWords = (n: number) => COUNT_WORDS[n] ?? String(n);

/** `n` of a thing, in its plural but for one ("one split", "three splits"). */
const counted = (n: number, one: string, many = `${one}s`) => `${countWords(n)} ${n === 1 ? one : many}`;

/** The genome assemblies a best path's steps lie on, in the order the walk meets them. */
function assembliesOf(result: ConversionResult): number[] {
  const seen: number[] = [];
  for (const s of journeySteps(result))
    for (const a of [s.old_assembly, s.assembly]) if (a !== null && !seen.includes(a)) seen.push(a);
  return seen;
}

/** Ensembl's splits and merges among a path's steps (a step of either or both kinds, by the reason the api gives it),
 *  in words: "one split", "two merges", "four splits and merges" where the kinds are mixed. */
function forkWords(steps: readonly PathStep[]): string | null {
  const reasons = steps.map((s) => s.reason).filter((r) => r === "split" || r === "merge" || r === "split_and_merge");
  if (!reasons.length) return null;
  const kinds = new Set(reasons);
  if (kinds.size === 1 && kinds.has("split")) return counted(reasons.length, "split");
  if (kinds.size === 1 && kinds.has("merge")) return counted(reasons.length, "merge");
  return counted(reasons.length, "split and merge", "splits and merges");
}

/** An example's one claim, counted from its best path's steps (`journeySteps`, the count of the answer it opens): the
 *  stable gene ids it passes (the sketch's lanes), Ensembl's splits, merges and replacements among its steps, and what
 *  its fields say a reader should know: walked back in time, across an assembly change, through a shared id (IDTrack's
 *  inference), a tie of genes ("Four gene ids: two splits and merges and one replacement, across an assembly
 *  change"). Counts are words; the releases stand on the drawing and in the row's gutter. */
export function exampleClaim(result: ConversionResult): string {
  const steps = journeySteps(result);
  const ids = lineageOf(result)?.lanes.length ?? 0;
  const replaced = steps.filter((s) => s.reason === "replaced").length;
  const events = [forkWords(steps), replaced ? counted(replaced, "replacement") : null].filter(
    (w): w is string => w !== null,
  );
  // The links through a shared identifier the best path takes (IDTrack's inference), each left from its gene once.
  const links = steps.filter((s) => s.reason === "shared_identifier_out").length;
  const changes = assembliesOf(result).length - 1;
  const genes = new Set(result.candidates.filter((c) => c.best).map((c) => stableId(c.gene)));
  const extras = [
    (readRelease(result) ?? result.to_release) > result.to_release ? "back in time" : null,
    changes > 0
      ? changes === 1
        ? "across an assembly change"
        : `across ${counted(changes, "assembly change")}`
      : null,
    links > 0 ? (links === 1 ? "through a shared id" : `through ${counted(links, "shared id")}`) : null,
    result.tie && genes.size > 1 ? `a tie of ${counted(genes.size, "gene")}` : null,
  ].filter((w): w is string => w !== null);
  const head = `${counted(Math.max(1, ids), "gene id")}${events.length ? `: ${listed(events)}` : ""}`;
  const claim = [head, ...extras].join(", ");
  return claim.charAt(0).toUpperCase() + claim.slice(1);
}

/** Words in a list: "a, b and c". */
const listed = (words: readonly string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1] ?? ""}`;

/** Where an answer's entry gene lies at the release it is read, where that is off the reference sequence (a patch or
 *  a haplotype of an assembly), read from the path's own places of that gene: its assembly and region; else null. */
export function entryOffReference(result: ConversionResult): { assembly: number; region: string } | null {
  const entry = result.candidates.find((c) => c.best)?.entry_gene;
  const read = readRelease(result);
  if (!entry || read === null) return null;
  const node = result.path?.nodes.find((n) => n.id === entry);
  const place = node?.places.find((p) => !p.reference && p.releases.some(([a, b]) => a <= read && read <= b));
  return place ? { assembly: place.assembly, region: place.region } : null;
}

export interface Example {
  kind: CaseKind;
  /** What the answer shows, in the gallery's words ("A renamed gene"). */
  title: string;
  query: CaseQuery;
  /** The release the identifier is read at and the release answered, as the server's answer gives them. */
  from: number;
  to: number;
  /** How convoluted its answer is (lib/path/steps.ts `convolution`, the one measure of every page). */
  turns: number;
  /** What its path holds, in one claim (`exampleClaim`). */
  claim: string;
  /** Where its entry gene lies off the reference sequence at the release read (`entryOffReference`), or null. */
  offReference: { assembly: number; region: string } | null;
  /** The answer, for its sketch. */
  result: ConversionResult;
}

/** Up to `n` examples from the showcase's cases: answered cases that travel (read at another release than the one
 *  answered), the most convoluted first by the one measure (lib/path/steps.ts `convolution`; in the showcase's order
 *  where equal), one of each kind; so
 *  a kind's plain case is offered only where the graph holds no deeper case of another kind. */
export function examplesOf(showcase: ShowcaseResponse | null, organism: string, n = 3): Example[] {
  if (!showcase) return [];
  const pool: Example[] = [];
  for (const c of showcase.cases) {
    const result = c.result;
    if (!result || !isCaseKind(c.kind)) continue;
    const from = readRelease(result);
    if (from === null || from === result.to_release || !result.candidates.some((cd) => cd.best)) continue;
    pool.push({
      kind: c.kind,
      title: KIND_TEXT[c.kind].title,
      query: caseQueryOf(organism, c.query),
      from,
      to: result.to_release,
      turns: convolution(result).total,
      claim: exampleClaim(result),
      offReference: entryOffReference(result),
      result,
    });
  }
  const ranked = pool.map((e, i) => ({ e, i })).sort((a, b) => b.e.turns - a.e.turns || a.i - b.i);
  const found: Example[] = [];
  for (const { e } of ranked) {
    if (found.some((f) => f.kind === e.kind)) continue;
    found.push(e);
    if (found.length === n) break;
  }
  return found;
}

/** The identifier field's hint: the most convoluted example's identifier ("e.g. ENSG00000258574"), where it fits in
 *  `room` characters; a plain description where the server gives no example. */
export function placeholderOf(examples: readonly Example[], room = 24): string {
  const first = examples[0]?.query.identifier;
  return first && first.length + 5 <= room ? `e.g. ${first}` : "a gene id, symbol or accession";
}
