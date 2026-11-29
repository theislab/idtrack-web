// The examples the Convert page offers: conversions of the server's showcase of the graph in view, the most
// convoluted first by the one stated measure (lib/path/steps.ts `convolution`, `CONVOLUTION_WORDS`), each labelled by
// what its answer shows, with a sketch of its path, one plain clause of what the path holds and the facts its answer's
// fields state (each with what it means). Nothing is typed here per organism: the cases are the api's data
// (api/idtrack_web_api/showcase_data/), each with the kind its answer shows, and the rules below pick among them.
import type { ConversionResult, ShowcaseResponse } from "../../api/types";
import { stableId } from "../pathReading";
import { lineageOf } from "../path/lineage";
import { convolution, journeySteps } from "../path/steps";
import { isCaseKind, type CaseKind } from "./caseKinds";
import { KIND_TEXT, type CaseQuery } from "./cases";
import { caseQueryOf } from "./links";

/** A fact an answer's fields state, in a few words, and what it means for a reader who does not know the term. */
export interface AnswerFact {
  text: string;
  meaning: string;
}

/** The identifiers a best path crosses its bridges through (the shared identifier of each bridge, as the path names
 *  it), in the order of the walk. */
function bridgeIds(result: ConversionResult): string[] {
  return journeySteps(result).flatMap((s) => (s.kind === "bridge_near" ? [s.target] : []));
}

/** What an answer's own fields say a reader should know before reading it as a plain line, each with its meaning:
 *  walked backward (an earlier release asked than read), across assemblies (its steps lie on more than one genome
 *  assembly), through a bridge (IDTrack's inference, no record of Ensembl),
 *  another gene (the best answer is another stable id than the one read), a tie of genes. */
export function answerFacts(result: ConversionResult): AnswerFact[] {
  const facts: AnswerFact[] = [];
  const best = result.candidates.find((c) => c.best);
  if (result.from_release !== null && result.to_release < result.from_release)
    facts.push({
      text: "walked backward",
      meaning: "an earlier release is asked than the one it is read at, so Ensembl's history is followed back in time",
    });
  const assemblies = assembliesOf(result);
  if (assemblies.length > 1)
    facts.push({
      text: `across ${counted(assemblies.length, "assembly", "assemblies")}`,
      meaning: "its path crosses a change of genome assembly, where Ensembl's history carries each gene to the new one",
    });
  if (best && best.bridges > 0) {
    const through = bridgeIds(result);
    facts.push({
      text: best.bridges === 1 ? "through a bridge" : `through ${String(best.bridges)} bridges`,
      meaning: `where Ensembl's history gives a gene no successor, IDTrack crosses to another gene through an identifier both share${through.length ? ` (${through.join(", ")})` : ""}: that is IDTrack's inference, and the answer marks it`,
    });
  }
  const read = stableId(best?.entry_gene ?? result.graph_id);
  const genes = new Set(result.candidates.filter((c) => c.best).map((c) => stableId(c.gene)));
  if (best && result.tie && genes.size > 1)
    facts.push({
      text: `a tie of ${String(genes.size)} genes`,
      meaning: "equally good answers in different genes, every one of them given",
    });
  else if (best && read !== null && !genes.has(read))
    facts.push({ text: "another gene", meaning: "the answer is another stable gene id than the one read" });
  return facts;
}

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

/** One plain clause of what an answer's best path holds, from its fields: the stable gene ids it passes through (the
 *  sketch's lanes) and Ensembl's splits and merges among its steps ("Six gene ids, three splits, two merges"). Counts
 *  are words; the releases stand at the sketch's ends, the way it runs in time and the rest in its card. */
export function plainClause(result: ConversionResult): string {
  const steps = journeySteps(result).filter((s) => s.kind === "history");
  const ids = lineageOf(result)?.lanes.length ?? 0;
  const splits = steps.filter((s) => s.splits > 0).length;
  const merges = steps.filter((s) => s.merges > 0).length;
  const parts = [
    ids > 0 ? counted(ids, "gene id") : null,
    splits ? counted(splits, "split") : null,
    merges ? counted(merges, "merge") : null,
  ].filter((p): p is string => p !== null);
  const clause = parts.join(", ");
  return clause.charAt(0).toUpperCase() + clause.slice(1);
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
  /** The facts its answer's fields state (`answerFacts`). */
  facts: AnswerFact[];
  /** What its best path holds, in one plain clause (`plainClause`). */
  clause: string;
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
    const from = result.from_release;
    if (from === null || from === result.to_release || !result.candidates.some((cd) => cd.best)) continue;
    pool.push({
      kind: c.kind,
      title: KIND_TEXT[c.kind].title,
      query: caseQueryOf(organism, c.query),
      from,
      to: result.to_release,
      turns: convolution(result).total,
      facts: answerFacts(result),
      clause: plainClause(result),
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
