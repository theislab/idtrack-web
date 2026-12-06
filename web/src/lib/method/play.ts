// Method's play: one real answer of the showcase of the graph in view, played through IDTrack's five stages as five
// acts on one plate (components/method/StagePlate.tsx). Which answer is played is one stated rule (`PLAY_RULE`,
// the first of `playOrder`): of the showcase's answers whose best path passes a split or merge in its walk, then takes a
// link through a shared identifier, and was decided among two or more candidates, the most convoluted by the site's one
// measure (`byConvolution`, lib/path/steps.ts). Each act is a stretch of that answer's best path in the order walked
// (`actsOf`): Read, the steps that read the string as a gene; Walk, Ensembl's history from that gene up to the first
// link through a shared identifier; Link, from that link to the end of the best path (the history walked after it
// included: the walk goes on from the gene it enters); Decide, no step: every candidate at the target release, in the
// api's order, and the kind of statement that decided; Answer, the best answer's last steps into the database asked. Each act's one line of what happened is written from the api's
// fields alone (`actLine`), every number as the api sent it. "Play another journey" plays the next answer of one
// stated order (`playOrder`): those that pass every act, then those that lack the fewest, each saying what it lacks. A
// graph whose showcase holds no answer that passes every act plays each act on that act's own case of the same graph
// (lib/method/cases.ts), and the page says so.
import type { ShowcaseQuery, ShowcaseResponse } from "../../api/client";
import type { ConversionResult, PathStep } from "../../api/types";
import { databaseLabel } from "../databases";
import { timesOf, warningKinds } from "../warnings";
import { groupedInteger, noun, pythonFloat } from "../numbers";
import { byConvolution, CONVOLUTION_WORDS, ensemblSteps, journeySteps } from "../path/steps";
import { capitalized, matchParts, titleOf, type Vocabulary } from "../vocabulary";
import { travels, type Stage } from "./cases";
import { rangeText } from "../values";

/** The pause between two acts of a play (ms): act after act at the pen's pace, at most 14 s in all. */
export const ACT_GAP_MS = 600;

/** The five acts, in the order they play (the stages of an answer). */
export const ACTS: readonly Stage[] = ["read", "walk", "link", "decide", "answer"];

/** The words of each act's knot (its tab). */
export const ACT_NAMES: Record<Stage, string> = {
  read: "Read",
  walk: "Walk",
  link: "Link",
  decide: "Decide",
  answer: "Answer",
};

/** The rule that chooses the answer played, in words (the plate's "More" says it). */
export const PLAY_RULE = `of the showcase's answers whose best path passes a split or merge, then takes a link through a shared identifier, and was decided among two or more candidates, the most convoluted (${CONVOLUTION_WORDS})`;

/** What "Play another journey" plays, in words: the next answer of the order `playOrder` states. */
export const ANOTHER_RULE =
  "the next of the showcase's answers that travel, those that pass every act first, then those that lack the fewest, each the most convoluted first";

const EVENTS = new Set(["split", "merge", "split_and_merge"]);
const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";

/** The acts of the play an answer lacks, read from its own fields: Walk where the walk of its best path (the steps
 *  before any link, `actsOf`) passes no split or merge, Link where it takes no link through a shared identifier, Decide
 *  where it was not decided among two or more candidates. */
export function lacking(result: ConversionResult): Stage[] {
  const steps = journeySteps(result);
  const all = result.path?.steps ?? [];
  const walked = actsOf(result).walk.map((i) => all[i]);
  return [
    ...(walked.some((s) => s !== undefined && isHistory(s) && EVENTS.has(s.reason)) ? [] : (["walk"] as const)),
    ...(steps.some((s) => s.kind === "shared_identifier") ? [] : (["link"] as const)),
    ...(result.candidates.length >= 2 ? [] : (["decide"] as const)),
  ];
}

/** What a journey that lacks acts lacks, in one short sentence ("This journey takes no bridge."). */
export function lackingLine(acts: readonly Stage[]): string | null {
  const words: Partial<Record<Stage, string>> = {
    walk: "passes no split or merge in its walk",
    link: "takes no link through a shared identifier",
    decide: "has one candidate",
  };
  const said = acts.map((a) => words[a]).filter((w): w is string => w !== undefined);
  if (!said.length) return null;
  const last = said.pop() ?? "";
  return `This journey ${said.length ? `${said.join(", ")} and ${last}` : last}.`;
}

export interface Played {
  query: ShowcaseQuery;
  result: ConversionResult;
  /** The acts it lacks (none for an answer the rule plays). */
  lacks: Stage[];
}

/** The journeys of a showcase in the order a play offers them (its cases, then its journeys, each identifier once,
 *  only answers that travel): those that pass every act, most convoluted first (the first is the one played), then the
 *  others, those that lack the fewest acts first and each the most convoluted first. */
export function playOrder(showcase: ShowcaseResponse): Played[] {
  const seen = new Set<string>();
  const found: Played[] = [];
  for (const item of [...showcase.cases, ...showcase.journeys]) {
    const result = item.result;
    if (!result || seen.has(result.query_id)) continue;
    seen.add(result.query_id);
    if (travels(result)) found.push({ query: item.query, result, lacks: lacking(result) });
  }
  const most = Math.max(0, ...found.map((p) => p.lacks.length));
  return Array.from({ length: most + 1 }, (_, n) =>
    byConvolution(
      found.filter((p) => p.lacks.length === n),
      (p) => p.result,
    ),
  ).flat();
}

/** The steps of each act on the best path, as indices of `path.steps`, in the order walked. */
export interface Acts {
  read: number[];
  walk: number[];
  link: number[];
  /** The candidates in the api's order (the best first, as IDTrack lists them). */
  decide: number[];
  answer: number[];
}

/** The best path cut into its acts (see the head of this file). */
export function actsOf(result: ConversionResult): Acts {
  const best = result.candidates.find((c) => c.best);
  const steps = result.path?.steps ?? [];
  const acts: Acts = { read: [], walk: [], link: [], decide: result.candidates.map((_, i) => i), answer: [] };
  if (!best) return acts;
  let act: "read" | "walk" | "link" = "read";
  for (const index of best.path) {
    const step = steps[index];
    if (!step) continue;
    if (act === "read" && step.kind !== "entry") act = "walk";
    if (act === "walk" && step.kind === "shared_identifier") act = "link";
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

/** A history step by its reason's title ("a split", "a new version"). */
function kindWords(step: PathStep, vocabulary: Vocabulary): string {
  return `a ${titleOf(vocabulary, "stepReasons", step.reason)}`;
}

/** Where an identifier was read, as a page writes it: its release, or the range of them ("74–75"); "—" where it was
 *  read at none. */
export function readAtText(result: ConversionResult): string {
  return result.read_at ? rangeText(result.read_at) : "—";
}

const readAt = (result: ConversionResult): Piece => v(readAtText(result));

function readLine(result: ConversionResult, acts: Acts, vocabulary: Vocabulary): Piece[] {
  const steps = result.path?.steps ?? [];
  const last = steps[acts.read[acts.read.length - 1] ?? -1];
  const gene = last?.target ?? result.graph_id ?? "";
  const match = result.match ? matchParts(vocabulary, result.match) : [];
  const step = match.find((p) => p.role === "step")?.code;
  // The prefixes of the match that applied, by their titles.
  const prefixes = match.filter((p) => p.role === "prefix").map((p) => titleOf(vocabulary, "matchPrefixes", p.code));
  const after = prefixes.length
    ? `, after the ${noun(prefixes.length, "prefix", "prefixes")} ${prefixes.join(" and ")}`
    : "";
  const range = result.read_at !== null && result.read_at.first !== result.read_at.last;
  const given =
    result.read_at_given === null
      ? ", by the default reading"
      : result.read_at_fallback
        ? ", not where given"
        : ", as given";
  return [
    t(range ? "Read at releases " : "Read at release "),
    readAt(result),
    t(`${given}, as `),
    v(gene),
    t(
      step
        ? `: ${step === "exact" ? "an exact match" : `a match by ${titleOf(vocabulary, "matchSteps", step)}`}${after}.`
        : ".",
    ),
  ];
}

function walkLine(result: ConversionResult, acts: Acts, vocabulary: Vocabulary): Piece[] {
  const walked = ensemblSteps(result).filter((e) => acts.walk.includes(result.path?.steps.indexOf(e.step) ?? -1));
  if (!walked.length) return [t(`No step of Ensembl's history${acts.link.length ? " before the link" : ""}.`)];
  const pieces: Piece[] = [v(walked.length), t(` ${noun(walked.length, "step")} of Ensembl's history: `)];
  // Each step by its kind, releases and score while the line holds them (three); beyond, their count.
  walked.slice(0, 3).forEach((e, i) => {
    if (i) pieces.push(t(i === walked.length - 1 ? " and " : ", "));
    pieces.push(t(`${kindWords(e.step, vocabulary)} at `), releasesOf(e.step));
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
  const near = acts.link.map((i) => steps[i]).find((s) => s?.reason === "shared_identifier_out");
  if (!near) return null;
  const far = acts.link
    .map((i) => steps[i])
    .find((s) => s?.reason === "shared_identifier_in" && s.source === near.target);
  if (!far) return null;
  const checked = (result.path?.shared_identifiers ?? []).find(
    (b) => b.source === near.source && b.target === far.target,
  );
  const rule = checked?.through.find(([id]) => id === near.target)?.[1] ?? null;
  return { near, far, rule, taken: checked?.taken ?? null, places: checked?.places ?? null };
}

/** The steps of Ensembl's history the best path walks after a bridge's far gene: a bridge's own two steps are
 *  IDTrack's inference, never a record of Ensembl, so they are never among them. */
function historyAfterBridge(result: ConversionResult, acts: Acts, far: PathStep): number {
  const steps = result.path?.steps ?? [];
  const at = acts.link.findIndex((i) => steps[i] === far);
  return acts.link.slice(at + 1).filter((i) => {
    const step = steps[i];
    return step !== undefined && isHistory(step);
  }).length;
}

function bridgeLine(result: ConversionResult, acts: Acts, vocabulary: Vocabulary): Piece[] {
  const bridge = bridgeOf(result, acts);
  if (!bridge) return [t("No link through a shared identifier on the best path.")];
  const { near, far, rule, taken } = bridge;
  const after = historyAfterBridge(result, acts, far);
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
  if (taken !== null)
    pieces.push(
      t(`: ${taken ? "allowed" : "refused"}${rule ? `, ${titleOf(vocabulary, "sharedIdentifierRules", rule)}` : ""}`),
    );
  if (after) pieces.push(t("; then "), v(after), t(` ${noun(after, "step")} of Ensembl's history`));
  pieces.push(t("."));
  return pieces;
}

function decideLine(result: ConversionResult, vocabulary: Vocabulary): Piece[] {
  const n = result.candidates.length;
  const best = result.candidates.filter((c) => c.best).length;
  // The target release is the rule's end, under the answers' column: the line does not write it again.
  const pieces: Piece[] = [
    v(groupedInteger(n)),
    t(` ${noun(n, "candidate")} ${n === 1 ? "reaches" : "reach"} the target release`),
  ];
  if (best > 1) pieces.push(t("; "), v(best), t(" are the answer: a tie."));
  else if (result.decided_by) {
    const agreement = result.agreement ? `, ${titleOf(vocabulary, "agreements", result.agreement)}` : "";
    pieces.push(t(`; decided by ${titleOf(vocabulary, "decidedBy", result.decided_by)}${agreement}.`));
  } else pieces.push(t("."));
  return pieces;
}

function answerLine(result: ConversionResult, vocabulary: Vocabulary): Piece[] {
  const targets = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
  const ensembl = (result.final_database ?? "ensembl_gene") === "ensembl_gene";
  const database = databaseLabel(result.final_database ?? "ensembl_gene");
  if (!targets.length) return [t(`No answer: ${titleOf(vocabulary, "statuses", result.status)}.`)];
  const pieces: Piece[] = [t("Answered by ")];
  targets.slice(0, 2).forEach((id, i) => {
    if (i) pieces.push(t(" and "));
    pieces.push(v(id));
  });
  if (targets.length > 2) pieces.push(t(" and "), v(targets.length - 2), t(" more"));
  pieces.push(
    // A database's name is never made plural ("in VGNC Symbol"); an Ensembl gene is ("the Ensembl genes").
    t(`${ensembl ? `, the Ensembl gene${targets.length > 1 ? "s" : ""}` : ` in ${database}`} at release `),
    v(result.to_release),
  );
  pieces.push(
    t(
      targets.length > 1
        ? ", a tie."
        : result.status === "converted"
          ? "."
          : `: ${titleOf(vocabulary, "statuses", result.status)}.`,
    ),
  );
  return pieces;
}

/** The warnings of an answer as an act says them (IDTrack's notes of tone `warning`): each kind once, by its title in
 *  IDTrack's vocabulary, with its count where IDTrack writes it more than once ("Tie × 9", `warningKinds`, as a
 *  batch's row says them); the answer's page writes every one of them out. */
export function actCautions(result: ConversionResult, vocabulary: Vocabulary): string[] {
  return warningKinds(result.notes).map(
    ({ code, count }) => `${capitalized(titleOf(vocabulary, "notes", code))}${timesOf(count)}`,
  );
}

/** The one line of what happened in this answer at an act, from the api's fields. */
export function actLine(act: Stage, result: ConversionResult, vocabulary: Vocabulary): Piece[] {
  const acts = actsOf(result);
  switch (act) {
    case "read":
      return readLine(result, acts, vocabulary);
    case "walk":
      return walkLine(result, acts, vocabulary);
    case "link":
      return bridgeLine(result, acts, vocabulary);
    case "decide":
      return decideLine(result, vocabulary);
    case "answer":
      return answerLine(result, vocabulary);
  }
}

/** An act's line as one string (for a screen reader's announcement and for tests). */
export const lineText = (pieces: readonly Piece[]): string => pieces.map((p) => p.text).join("");
