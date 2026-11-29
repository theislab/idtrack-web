// The miniature of one answer's best path (components/figure/PathSketch.tsx), in the grammar of the answer's drawing:
// each stable gene id the best path passes through is a lane over the releases the path holds it, in the order the
// walk meets them; every step of the best path (`journeySteps`, the steps every page counts) is a knot, its glyph of
// the figure grammar at its place; Ensembl's steps between two ids join their lanes, a bridge dashed. The release read
// at and the release answered are the two ends. Nothing is drawn that the answer does not hold.
import type { ConversionResult, PathStep } from "../../api/types";
import { glyphOf, type Glyph } from "../../components/figure/glyph";
import { stableId } from "../pathReading";
import { journeySteps } from "./steps";

interface SketchLane {
  /** The stable gene id (no version). */
  id: string;
  /** The first and the last release the path holds it at. */
  from: number;
  to: number;
}

interface SketchKnot {
  /** The step's place in `journeySteps`. */
  index: number;
  step: PathStep;
  glyph: Glyph;
  /** Where it stands: a release (between two for a step of Ensembl's history) and a lane (between two likewise). */
  release: number;
  lane: number;
}

interface SketchLink {
  from: number;
  to: number;
  laneFrom: number;
  laneTo: number;
  bridge: boolean;
}

export interface SketchModel {
  /** The earliest and the latest release the sketch spans. */
  first: number;
  last: number;
  read: number;
  answered: number;
  /** Whether the walk runs back in time (answered before read). */
  back: boolean;
  lanes: SketchLane[];
  knots: SketchKnot[];
  links: SketchLink[];
}

const ENSEMBL_GENE = /^ENS[A-Z]*G\d+$/;

/** The kind of the node an id names (the api's `path.nodes`). */
function kindsOf(result: ConversionResult): Map<string, string> {
  return new Map((result.path?.nodes ?? []).map((n) => [n.id, n.kind]));
}

/** The best path's sketch, or null where there is none to draw (no best answer, no release read, no gene). */
export function sketchOf(result: ConversionResult): SketchModel | null {
  const steps = journeySteps(result);
  if (result.from_release === null || !steps.length) return null;
  const read = result.from_release;
  const answered = result.to_release;
  const back = answered < read;
  const kinds = kindsOf(result);
  const lanes: SketchLane[] = [];
  const laneOf = (id: string | null, release: number | null): number | null => {
    if (id === null) return null;
    const kind = kinds.get(id);
    const stable = stableId(id) ?? id;
    if (kind !== undefined ? kind !== "ensembl_gene" : !ENSEMBL_GENE.test(stable)) return null;
    let lane = lanes.findIndex((l) => l.id === stable);
    if (lane < 0) {
      lanes.push({ id: stable, from: release ?? read, to: release ?? read });
      lane = lanes.length - 1;
    }
    const held = lanes[lane];
    if (held && release !== null) {
      held.from = Math.min(held.from, release);
      held.to = Math.max(held.to, release);
    }
    return lane;
  };
  const knots: SketchKnot[] = [];
  const links: SketchLink[] = [];
  let bridgeFrom: { lane: number; release: number } | null = null;
  let lastLane = 0;
  steps.forEach((step, index) => {
    const glyph = glyphOf(step, step.source === null ? undefined : kinds.get(step.source));
    if (step.kind === "history" || step.kind === "self_loop") {
      const old = step.old_release ?? step.release ?? read;
      const next = step.new_release ?? step.release ?? old;
      // The walk meets the step's source first; a walk back in time takes the step from its later id, so the step
      // stands in Ensembl's direction (the earlier id at the old release, the later at the new).
      const source = laneOf(step.source, back ? next : old) ?? lastLane;
      const target = laneOf(step.target, back ? old : next) ?? source;
      const [a, b] = back ? [target, source] : [source, target];
      if (a !== b) links.push({ from: old, to: next, laneFrom: a, laneTo: b, bridge: false });
      knots.push({ index, step, glyph, release: (old + next) / 2, lane: (a + b) / 2 });
      lastLane = target;
      return;
    }
    const at = step.release ?? (step.kind === "final" ? answered : read);
    const lane =
      step.kind === "bridge_near" || step.kind === "final"
        ? (laneOf(step.source, at) ?? lastLane)
        : (laneOf(step.target, at) ?? laneOf(step.source, at) ?? lastLane);
    if (step.kind === "bridge_near") bridgeFrom = { lane, release: at };
    if (step.kind === "bridge_far" && bridgeFrom) {
      const [x, y] =
        bridgeFrom.release <= at ? [bridgeFrom, { lane, release: at }] : [{ lane, release: at }, bridgeFrom];
      links.push({ from: x.release, to: y.release, laneFrom: x.lane, laneTo: y.lane, bridge: true });
      bridgeFrom = null;
    }
    knots.push({ index, step, glyph, release: at, lane });
    lastLane = lane;
  });
  if (!lanes.length) return null;
  // The first lane holds the release read, the last the release answered.
  const first = lanes[0];
  const last = lanes[lanes.length - 1];
  if (first) {
    first.from = Math.min(first.from, read);
    first.to = Math.max(first.to, read);
  }
  if (last) {
    last.from = Math.min(last.from, answered);
    last.to = Math.max(last.to, answered);
  }
  const ends = [read, answered, ...lanes.flatMap((l) => [l.from, l.to])];
  return { first: Math.min(...ends), last: Math.max(...ends), read, answered, back, lanes, knots, links };
}
