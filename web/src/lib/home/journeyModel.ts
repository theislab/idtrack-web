// One journey of the Convert page's first figure: a conversion's best answer as IDTrack's explained path gives it,
// placed on the release axis. The steps are the api's objects, in the order of the best candidate's path; the model
// adds only where each sits (a history step between the two releases it joins, a cross-reference step at its release)
// and which crossings leave Ensembl for an external database (the databases the identifier was read through, the
// databases a bridge passes through, the database the answer is given in).
import type { Candidate, ConversionResult, PathStep } from "../../api/types";
import { glyphOf } from "../../components/figure/glyph";
import { isEnsembl } from "../databases";
import { journeySteps, stableId } from "../path/steps";
import { readRelease } from "../values";

type MarkKind = "version" | "event" | "loop" | "handoff" | "entry" | "bridge" | "final" | "identity";

export interface JourneyMark {
  step: PathStep;
  /** Its number among the best candidate's steps (1 for the first). */
  number: number;
  kind: MarkKind;
  /** Where it sits on the axis, in releases (a history step halfway between its two releases). */
  at: number;
}

interface Crossing {
  at: number;
  databases: string[];
  role: "read" | "bridge" | "answer";
}

export interface JourneyModel {
  result: ConversionResult;
  best: Candidate[];
  marks: JourneyMark[];
  crossings: Crossing[];
  /** The releases the drawn line spans. */
  lo: number;
  hi: number;
  backward: boolean;
}

/** The mark of a step: the figure grammar's glyph for Ensembl's history (a version, a split or merge, a re-mapping, a
 *  handoff), the crossing it is for the other kinds. */
function kindOf(step: PathStep): MarkKind {
  if (step.kind === "history" || step.kind === "self_loop") {
    const glyph = glyphOf(step);
    return glyph === "handoff" || glyph === "event" || glyph === "loop" ? glyph : "version";
  }
  if (step.kind === "shared_identifier") return "bridge";
  if (step.kind === "final") return "final";
  if (step.kind === "identity") return "identity";
  return "entry";
}

/** The marks of a list of steps on the release axis (a history step halfway between its two releases). */
function marksOf(steps: readonly PathStep[], to: number): JourneyMark[] {
  return steps.map((step, i) => {
    const at =
      step.old_release !== null && step.new_release !== null
        ? (step.old_release + step.new_release) / 2
        : (step.release ?? to);
    return { step, number: i + 1, kind: kindOf(step), at };
  });
}

export function journeyModel(result: ConversionResult): JourneyModel | null {
  const best = result.candidates.filter((c) => c.best);
  const from = readRelease(result);
  if (!best.length || from === null || !result.path) return null;
  const to = result.to_release;
  const marks = marksOf(journeySteps(result), to);
  const crossings: Crossing[] = [];
  const read = result.from_databases.filter((d) => !isEnsembl(d));
  if (read.length) crossings.push({ at: from, databases: read, role: "read" });
  for (const m of marks) {
    if (m.step.reason === "shared_identifier_out") {
      const databases = m.step.databases.filter((d) => !isEnsembl(d));
      if (databases.length) crossings.push({ at: m.at, databases, role: "bridge" });
    }
  }
  const asked = result.final_database;
  if (asked !== null && !isEnsembl(asked) && marks.some((m) => m.kind === "final")) {
    crossings.push({ at: to, databases: [asked], role: "answer" });
  }
  const releases = [from, to, ...marks.map((m) => m.at)];
  return {
    result,
    best,
    marks,
    crossings,
    lo: Math.min(...releases),
    hi: Math.max(...releases),
    backward: to < from,
  };
}

/** The stable gene ids a journey's best path holds, in the walk's order, each with the mark at which the path enters
 *  it (null for the first: the identifier's own gene, where the walk starts from an Ensembl gene, or else the first
 *  gene a step reaches). A new id begins where a step enters a gene of another stable id (a history step between two
 *  ids, the far side of a bridge). */
export function stableRuns(m: JourneyModel): { id: string; from: JourneyMark | null }[] {
  const genes = new Set((m.result.path?.nodes ?? []).filter((n) => n.kind === "ensembl_gene").map((n) => n.id));
  const source = m.marks[0]?.step.source ?? null;
  const first =
    (source !== null && genes.has(source) ? source : null) ??
    m.marks.map((mk) => mk.step.target).find((t) => genes.has(t)) ??
    m.best[0]?.gene ??
    m.result.query_id;
  const runs: { id: string; from: JourneyMark | null }[] = [{ id: stableId(first), from: null }];
  for (const mk of m.marks) {
    if (!genes.has(mk.step.target)) continue;
    const id = stableId(mk.step.target);
    if (id !== runs[runs.length - 1]?.id) runs.push({ id, from: mk });
  }
  return runs;
}

/** The best answer's targets in words: one target, or a tie and its number of targets. */
export function answerText(model: JourneyModel): string {
  const targets = [...new Set(model.best.map((c) => c.target))];
  if (targets.length === 1) return targets[0] ?? "";
  return `${targets[0] ?? ""} +${targets.length - 1}`;
}
