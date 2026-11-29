// Method's play: one real answer of the showcase of the graph in view, played through IDTrack's five stages as five
// acts on one plate (components/method/StagePlay.tsx). Which answer is played is one stated rule (`PLAY_RULE`,
// `playable`): of the showcase's answers whose best path takes a bridge, passes a split or merge and was ranked among
// two or more candidates, the most convoluted by the site's one measure (`byConvolution`, lib/path/steps.ts). Each act
// is a stretch of that answer's best path in the order walked (`actsOf`): Read, the steps that read the string as a
// gene; Walk, Ensembl's history from that gene until the history reaches no gene further; Bridge, from the first
// bridge to the end of the best path (the history walked after it included: the walk goes on from the gene it
// enters); Rank, no step: every candidate at the target release, in the api's order (IDTrack's ranking); Answer, the
// best answer's last steps into the database asked. Each act's one line of what happened is written from the api's
// fields alone (`actLine`), every number as the api sent it. A graph whose showcase holds no answer that fits plays
// each act on that act's own case (lib/method/cases.ts), and the page says so.
import type { ShowcaseQuery, ShowcaseResponse } from "../../api/client";
import type { ConversionResult, PathStep } from "../../api/types";
import { bestSteps } from "../home/caseKinds";
import { databaseLabel } from "../databases";
import { groupedInteger, noun, pythonFloat } from "../numbers";
import { byConvolution, CONVOLUTION_WORDS, ensemblSteps } from "../path/steps";
import { matchParts, spaced, type Vocabulary } from "../vocabulary";
import type { Stage } from "./cases";

/** The pause between two acts of a play (ms): act after act at the pen's pace, at most 14 s in all. */
export const ACT_GAP_MS = 600;

/** The five acts, in the order they play (the stages of an answer). */
export const ACTS: readonly Stage[] = ["read", "walk", "bridge", "rank", "answer"];

/** The words of each act's knot (its tab). */
export const ACT_NAMES: Record<Stage, string> = {
  read: "Read",
  walk: "Walk",
  bridge: "Bridge",
  rank: "Rank",
  answer: "Answer",
};

/** The rule that chooses the answer played, in words (the plate's "More" says it). */
export const PLAY_RULE = `of the showcase's answers whose best path takes a bridge, passes a split or merge and was ranked among two or more candidates, the most convoluted (${CONVOLUTION_WORDS})`;

const EVENTS = new Set(["split", "merge", "split_and_merge"]);
const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";

/** Whether an answer can be played through all five acts: its best path takes a bridge and passes a split or merge,
 *  and two or more candidates were ranked. */
export function playsEveryAct(result: ConversionResult): boolean {
  const steps = bestSteps(result);
  return (
    steps.some((s) => s.kind === "bridge_near") &&
    steps.some((s) => isHistory(s) && EVENTS.has(s.reason)) &&
    result.candidates.length >= 2
  );
}

export interface Played {
  query: ShowcaseQuery;
  result: ConversionResult;
}

/** Every answer of the showcase that can be played through all five acts, most convoluted first (its cases, then its
 *  journeys, each identifier once): the first is played; "Play another answer" goes to the next. */
export function playable(showcase: ShowcaseResponse): Played[] {
  const seen = new Set<string>();
  const found: Played[] = [];
  for (const item of [...showcase.cases, ...showcase.journeys]) {
    const result = item.result;
    if (!result || seen.has(result.query_id)) continue;
    seen.add(result.query_id);
    if (playsEveryAct(result)) found.push({ query: item.query, result });
  }
  return byConvolution(found, (p) => p.result);
}

/** The steps of each act on the best path, as indices of `path.steps`, in the order walked. */
export interface Acts {
  read: number[];
  walk: number[];
  bridge: number[];
  /** The candidates in the api's order (IDTrack's rank: the first is the best). */
  rank: number[];
  answer: number[];
}

/** The best path cut into its acts (see the head of this file). */
export function actsOf(result: ConversionResult): Acts {
  const best = result.candidates.find((c) => c.best);
  const steps = result.path?.steps ?? [];
  const acts: Acts = { read: [], walk: [], bridge: [], rank: result.candidates.map((_, i) => i), answer: [] };
  if (!best) return acts;
  let act: "read" | "walk" | "bridge" = "read";
  for (const index of best.path) {
    const step = steps[index];
    if (!step) continue;
    if (act === "read" && step.kind !== "entry") act = "walk";
    if (act === "walk" && (step.kind === "bridge_near" || step.kind === "bridge_far")) act = "bridge";
    acts[act].push(index);
  }
  acts.answer = best.final_path.filter((i) => steps[i] !== undefined);
  return acts;
}

/** A piece of an act's line: words, or a value as the api sent it (an identifier, a release, a score, a count). */
export interface Piece {
  text: string;
  value?: boolean;
}

const v = (text: string | number): Piece => ({ text: String(text), value: true });
const t = (text: string): Piece => ({ text });

/** The releases of a history step in Ensembl's direction ("54→55"). */
function releasesOf(step: PathStep): Piece {
  return v(`${String(step.old_release ?? "")}→${String(step.new_release ?? "")}`);
}

/** A history step's kind in words ("a split", "a merge", "a split and merge", "a new version"). */
function kindWords(step: PathStep): string {
  return `a ${spaced(step.reason)}`;
}

function readLine(result: ConversionResult, acts: Acts, vocabulary: Vocabulary): Piece[] {
  const steps = result.path?.steps ?? [];
  const last = steps[acts.read[acts.read.length - 1] ?? -1];
  const gene = last?.target ?? result.graph_id ?? "";
  const match = result.match ? matchParts(vocabulary, result.match) : [];
  const step = match.find((p) => p.role === "step")?.code;
  // The prefixes of the match that applied, in IDTrack's words for them (their codes spaced).
  const prefixes = match.filter((p) => p.role === "prefix").map((p) => spaced(p.code));
  const after = prefixes.length
    ? `, after the ${noun(prefixes.length, "prefix", "prefixes")} ${prefixes.join(" and ")}`
    : "";
  const given = result.from_release_inferred ? ", inferred" : result.from_release_given !== null ? ", as given" : "";
  return [
    t("Read at release "),
    v(result.from_release ?? "—"),
    t(`${given}, as `),
    v(gene),
    t(step ? `: ${step === "exact" ? "an exact match" : `a match by ${spaced(step)}`}${after}.` : "."),
  ];
}

function walkLine(result: ConversionResult, acts: Acts): Piece[] {
  const walked = ensemblSteps(result).filter((e) => acts.walk.includes(result.path?.steps.indexOf(e.step) ?? -1));
  if (!walked.length) return [t("No step of Ensembl's history before the bridge.")];
  const pieces: Piece[] = [v(walked.length), t(` ${noun(walked.length, "step")} of Ensembl's history: `)];
  // Each step by its kind, releases and score while the line holds them (three); beyond, their count.
  walked.slice(0, 3).forEach((e, i) => {
    if (i) pieces.push(t(i === walked.length - 1 ? " and " : ", "));
    pieces.push(t(`${kindWords(e.step)} at `), releasesOf(e.step));
    pieces.push(...(e.step.weight === null ? [t(", no score")] : [t(", score "), v(pythonFloat(e.step.weight))]));
    if (e.backward) pieces.push(t(", walked back"));
  });
  if (walked.length > 3) pieces.push(t(", and "), v(walked.length - 3), t(" more"));
  pieces.push(t("."));
  return pieces;
}

/** The bridge an act takes: its two genes, the id it passes through, and IDTrack's verdict by that id's rule. */
export function bridgeOf(
  result: ConversionResult,
  acts: Acts,
): { near: PathStep; far: PathStep; rule: string | null; taken: boolean | null; places: string | null } | null {
  const steps = result.path?.steps ?? [];
  const near = acts.bridge.map((i) => steps[i]).find((s) => s?.kind === "bridge_near");
  if (!near) return null;
  const far = acts.bridge.map((i) => steps[i]).find((s) => s?.kind === "bridge_far" && s.source === near.target);
  if (!far) return null;
  const checked = (result.path?.bridges ?? []).find((b) => b.source === near.source && b.target === far.target);
  const rule = checked?.through.find(([id]) => id === near.target)?.[1] ?? null;
  return { near, far, rule, taken: checked?.taken ?? null, places: checked?.places ?? null };
}

function bridgeLine(result: ConversionResult, acts: Acts): Piece[] {
  const bridge = bridgeOf(result, acts);
  if (!bridge) return [t("No bridge on the best path.")];
  const { near, far, rule, taken } = bridge;
  const after = ensemblSteps(result).filter((e) => acts.bridge.includes(result.path?.steps.indexOf(e.step) ?? -1));
  const pieces: Piece[] = [
    t("At "),
    v(`${String(near.release ?? "")}→${String(far.release ?? "")}`),
    t(" the walk leaves "),
    v(near.source ?? ""),
    t(" through "),
    v(near.target),
    t(" for "),
    v(far.target),
  ];
  if (taken !== null) pieces.push(t(`: ${taken ? "allowed" : "refused"}${rule ? `, ${spaced(rule)}` : ""}`));
  if (after.length)
    pieces.push(t("; then "), v(after.length), t(` ${noun(after.length, "step")} of Ensembl's history`));
  pieces.push(t("."));
  return pieces;
}

function rankLine(result: ConversionResult, vocabulary: Vocabulary): Piece[] {
  const n = result.candidates.length;
  const best = result.candidates.filter((c) => c.best).length;
  // The target release is the rule's end, under the answers' column: the line does not write it again.
  const pieces: Piece[] = [v(groupedInteger(n)), t(` ${noun(n, "candidate")} reach the target release`)];
  if (best > 1) pieces.push(t("; "), v(best), t(" are equal best: a tie."));
  else if (result.decided_by) {
    const criterion = vocabulary.criteria.find((c) => c.code === result.decided_by);
    pieces.push(t(`; ${spaced(criterion?.code ?? result.decided_by)} decides between the first two.`));
  } else pieces.push(t("."));
  return pieces;
}

function answerLine(result: ConversionResult): Piece[] {
  const targets = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
  const ensembl = (result.final_database ?? "ensembl_gene") === "ensembl_gene";
  const database = databaseLabel(result.final_database ?? "ensembl_gene");
  if (!targets.length) return [t(`No answer: ${spaced(result.status)}.`)];
  const pieces: Piece[] = [t("Answered by ")];
  targets.slice(0, 2).forEach((id, i) => {
    if (i) pieces.push(t(" and "));
    pieces.push(v(id));
  });
  if (targets.length > 2) pieces.push(t(" and "), v(targets.length - 2), t(" more"));
  pieces.push(
    t(`${ensembl ? ", the Ensembl gene" : ` in ${database}`}${targets.length > 1 ? "s" : ""} at release `),
    v(result.to_release),
  );
  pieces.push(t(targets.length > 1 ? ", a tie." : result.status === "converted" ? "." : `: ${spaced(result.status)}.`));
  return pieces;
}

/** The one line of what happened in this answer at an act, from the api's fields. */
export function actLine(act: Stage, result: ConversionResult, vocabulary: Vocabulary): Piece[] {
  const acts = actsOf(result);
  switch (act) {
    case "read":
      return readLine(result, acts, vocabulary);
    case "walk":
      return walkLine(result, acts);
    case "bridge":
      return bridgeLine(result, acts);
    case "rank":
      return rankLine(result, vocabulary);
    case "answer":
      return answerLine(result);
  }
}

/** An act's line as one string (for a screen reader's announcement and for tests). */
export const lineText = (pieces: readonly Piece[]): string => pieces.map((p) => p.text).join("");
