// The relatives of a path's splits and merges: the other ids of each event of Ensembl's history, read from the family
// of the ids the path passes (`GET /organisms/{organism}/lineages?id=`), each with the releases at which a version of
// it is active and its new versions. The api's answer counts them (`splits`, `merges`) without naming them; the family
// names them: the ids the earlier id's history edges at the event's releases lead to besides the later id (it passed
// to them too: a split), and the ids whose edges at those releases lead to the later id besides the earlier one (they
// passed to it too: a merge). An event is given relatives only where the family holds exactly as many as the api
// counts: what the drawing names is what the answer counts, or the event keeps its counted stubs.
import type { LineagesResponse } from "../api/types";
import { ensemblPair, type ModelStep, type PathModel } from "./pathModel";
import { stableId } from "./pathReading";

/** One other id of a split or a merge. */
export interface Relative {
  /** Its stable id. */
  id: string;
  /** "merged": it passed to the later id too (a merge, drawn above the lane); "passed": the earlier id passed to it too
   *  (a split, drawn below). */
  side: "merged" | "passed";
  /** The runs of releases at which a version of it is active, `[first, last]`, as the family gives them. */
  active: [number, number][];
  /** The releases at which it changed version. */
  versions: number[];
  /** Ensembl's score of its edge at the event, as the api sent it (null: none). */
  score: number | null;
}

/** The relatives of one event, in the family's order: those merged in, then those passed to. */
export interface EventRelatives {
  step: number;
  /** The event's releases, old then new (Ensembl's direction). */
  releases: [number, number];
  /** The earlier and the later id of the event, stable. */
  earlier: string;
  later: string;
  merged: Relative[];
  passed: Relative[];
}

/** The events of the path whose relatives are asked for: Ensembl's history steps with other ids, of every candidate. */
export function eventSteps(model: PathModel): ModelStep[] {
  return model.steps.filter(
    (s) =>
      (s.api.kind === "history" || s.api.kind === "self_loop") &&
      (s.api.splits > 0 || s.api.merges > 0) &&
      s.api.old_release !== null &&
      s.api.new_release !== null,
  );
}

/** The stable ids whose families hold the path's events (the earlier id of each event, in the path's order, once). */
export function familyIds(model: PathModel): string[] {
  const ids: string[] = [];
  for (const step of eventSteps(model)) {
    const { earlier } = ensemblPair(step.api, step.direction);
    const id = stableId(earlier);
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

const runOf = (run: number[]): [number, number] => [run[0] ?? 0, run[run.length - 1] ?? run[0] ?? 0];

/** The relatives of each event of the path whose family is among `families` and holds exactly as many other ids as
 *  the api counts (`splits` passed to, `merges` merged in). */
export function relativesOf(model: PathModel, families: readonly LineagesResponse[]): Map<number, EventRelatives> {
  const found = new Map<number, EventRelatives>();
  for (const step of eventSteps(model)) {
    const pair = ensemblPair(step.api, step.direction);
    const earlier = stableId(pair.earlier);
    const later = stableId(pair.later);
    const old = step.api.old_release;
    const next = step.api.new_release;
    if (earlier === null || later === null || old === null || next === null) continue;
    const family = families.find((f) => f.ids.includes(earlier) && f.ids.includes(later));
    if (!family) continue;
    const e = family.ids.indexOf(earlier);
    const l = family.ids.indexOf(later);
    const relative = (index: number, side: Relative["side"], score: number | null): Relative => ({
      id: family.ids[index] ?? "",
      side,
      active: (family.active[index] ?? []).map(runOf),
      versions: [...(family.versions[index] ?? [])],
      score,
    });
    const merged: Relative[] = [];
    const passed: Relative[] = [];
    for (const edge of family.edges) {
      const [from, to, r0, r1, score] = edge;
      if (r0 !== old || r1 !== next || typeof from !== "number" || typeof to !== "number") continue;
      const weight = typeof score === "number" ? score : null;
      if (from === e && to !== l && !passed.some((r) => r.id === family.ids[to]))
        passed.push(relative(to, "passed", weight));
      if (to === l && from !== e && !merged.some((r) => r.id === family.ids[from]))
        merged.push(relative(from, "merged", weight));
    }
    // What is drawn is what the answer counts: a family that names another number of ids than the api counts leaves
    // the event its counted stubs.
    if (passed.length !== step.api.splits || merged.length !== step.api.merges) continue;
    found.set(step.index, { step: step.index, releases: [old, next], earlier, later, merged, passed });
  }
  return found;
}

/** The releases a relative is active at, in words: "61", "51–60", "51–60 and 65–115". */
export function runsText(active: readonly [number, number][]): string {
  const runs = active.map(([a, b]) => (a === b ? String(a) : `${String(a)}–${String(b)}`));
  return runs.length > 1 ? `${runs.slice(0, -1).join(", ")} and ${runs[runs.length - 1] ?? ""}` : (runs[0] ?? "—");
}
