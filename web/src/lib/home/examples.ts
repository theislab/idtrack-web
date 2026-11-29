// The examples the Convert page offers: conversions of the server's showcase of the graph in view, the most
// convoluted first by the one stated measure (lib/path/steps.ts `convolution`, `CONVOLUTION_WORDS`), each labelled by
// what its answer shows, with a sketch of its path, one plain clause of what the path holds and the facts its answer's
// fields state (each with what it means). Nothing is typed here per organism: the cases are the api's data
// (api/idtrack_web_api/showcase_data/), each with the kind its answer shows, and the rules below pick among them.
import type { ConversionResult, PathStep, ShowcaseResponse } from "../../api/types";
import { stableId } from "../pathReading";
import { convolution } from "../path/steps";
import { bestSteps, isCaseKind, type CaseKind } from "./caseKinds";
import { KIND_TEXT, type CaseQuery } from "./cases";
import { caseQueryOf } from "./links";

/** A history step that is one of Ensembl's events with other ids (a split or a merge of the record). */
const isFan = (step: PathStep) => step.kind === "history" && (step.splits > 0 || step.merges > 0);

/** A fact an answer's fields state, in a few words, and what it means for a reader who does not know the term. */
export interface AnswerFact {
  text: string;
  meaning: string;
}

/** The identifiers a best path crosses its bridges through (the shared identifier of each bridge, as the path names
 *  it), in the order of the walk. */
function bridgeIds(result: ConversionResult): string[] {
  return bestSteps(result).flatMap((s) => (s.kind === "bridge_near" ? [s.target] : []));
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
  for (const s of bestSteps(result))
    for (const a of [s.old_assembly, s.assembly]) if (a !== null && !seen.includes(a)) seen.push(a);
  return seen;
}

/** One plain clause of what an answer's best path holds, from its fields: the stable gene ids it passes through (the
 *  sketch's lanes) and Ensembl's splits and merges among its steps ("Six gene ids, three splits, two merges"). Counts
 *  are words; the releases stand at the sketch's ends, the way it runs in time and the rest in its card. */
export function plainClause(result: ConversionResult, sketch: PathSketch | null): string {
  const steps = bestSteps(result).filter((s) => s.kind === "history");
  const ids = sketch?.lanes.length ?? 0;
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
      clause: plainClause(result, pathSketch(result)),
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

/** A sketch of an answer's best path in the grammar of the answer's drawing: each stable id of the path on a lane of
 *  its own over the releases it holds there, Ensembl's steps between ids as short diagonals (an event of other ids, a
 *  split or merge, marked), a bridge dashed; time runs left to right from the earliest release to the latest. */
export interface PathSketch {
  first: number;
  last: number;
  lanes: { id: string; from: number; to: number }[];
  steps: { from: number; to: number; laneFrom: number; laneTo: number; fan: boolean; bridge: boolean }[];
  /** The release read at and the release answered. */
  read: number;
  answered: number;
}

export function pathSketch(result: ConversionResult): PathSketch | null {
  const steps = bestSteps(result);
  if (result.from_release === null || !steps.length) return null;
  const read = result.from_release;
  const answered = result.to_release;
  const lanes: PathSketch["lanes"] = [];
  const laneOf = (id: string | null, release: number): number | null => {
    const stable = stableId(id);
    if (stable === null || !/^ENS[A-Z]*G\d+$/.test(stable)) return null;
    let lane = lanes.findIndex((l) => l.id === stable);
    if (lane < 0) {
      lanes.push({ id: stable, from: release, to: release });
      lane = lanes.length - 1;
    }
    const held = lanes[lane];
    if (held) {
      held.from = Math.min(held.from, release);
      held.to = Math.max(held.to, release);
    }
    return lane;
  };
  const drawn: PathSketch["steps"] = [];
  let bridgeFrom: { lane: number; release: number } | null = null;
  for (const step of steps) {
    if (step.kind === "history" || step.kind === "self_loop") {
      const old = step.old_release ?? step.release;
      const next = step.new_release ?? step.release;
      if (old === null || next === null) continue;
      // A walk back in time leaves each step from its later id: the step is drawn in Ensembl's direction.
      const [earlier, later] = answered < read ? [step.target, step.source] : [step.source, step.target];
      const a = laneOf(earlier, old);
      const b = laneOf(later, next);
      if (a === null || b === null) continue;
      drawn.push({ from: old, to: next, laneFrom: a, laneTo: b, fan: isFan(step), bridge: false });
    } else if (step.kind === "entry" || step.kind === "identity") {
      const at = step.release ?? read;
      laneOf(step.target, at);
    } else if (step.kind === "bridge_near") {
      const at = step.release ?? read;
      const lane = laneOf(step.source, at);
      if (lane !== null) bridgeFrom = { lane, release: at };
    } else if (step.kind === "bridge_far") {
      const at = step.release ?? answered;
      const lane = laneOf(step.target, at);
      // A bridge may pass through other ids (a protein, a transcript) before it reaches a gene: it is drawn from its
      // near end to the first gene it reaches.
      if (lane === null) continue;
      if (bridgeFrom) {
        const [x, y] =
          bridgeFrom.release <= at ? [bridgeFrom, { lane, release: at }] : [{ lane, release: at }, bridgeFrom];
        drawn.push({ from: x.release, to: y.release, laneFrom: x.lane, laneTo: y.lane, fan: false, bridge: true });
      }
      bridgeFrom = null;
    }
  }
  if (!lanes.length) return null;
  // Each lane runs to the release read or answered where its id is the first or the last of the walk.
  const firstLane = lanes[0];
  const lastLane = lanes[lanes.length - 1];
  if (firstLane) {
    firstLane.from = Math.min(firstLane.from, read);
    firstLane.to = Math.max(firstLane.to, read);
  }
  if (lastLane) {
    lastLane.from = Math.min(lastLane.from, answered);
    lastLane.to = Math.max(lastLane.to, answered);
  }
  const ends = [read, answered, ...lanes.flatMap((l) => [l.from, l.to])];
  return { first: Math.min(...ends), last: Math.max(...ends), lanes, steps: drawn, read, answered };
}
