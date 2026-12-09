// Where each act of Method's play stands on the one drawing of the answer played (components/path/PathDrawing.tsx at
// the full scale): the knot of the walk at which the act ends (the pen holds there), and the knot the act is about (its
// step lit, so that it is ringed when the act stands finished). Read: the release read. Walk: Ensembl's history from
// the gene read to the last knot before the first link through a shared identifier (to the last before the answer where
// there is none). Link: to the last knot before the answer (the history walked after the link with it). Decide: no
// further step: the candidates, the runner-up drawn strong (none in a tie). Answer: the answer's square, the end of the walk. Read from the answer's own
// lineage (lib/path/lineage.ts), never from the identifier.
import type { ConversionResult } from "../../api/types";
import { lineageOf, type LineageKnot } from "../path/lineage";
import { journeySteps } from "../path/steps";
import type { Stage } from "./cases";

export interface ActPlace {
  /** The knot at which the act ends, or null where it ends at the walk's end (the answer). */
  until: string | null;
  /** The api's step the act is about (an index of `path.steps`), lit while the act stands; null where none. */
  step: number | null;
  /** The candidate drawn strong (its place in `candidates`): Decide's runner-up. */
  candidate: number | null;
}

const READS = new Set(["read", "read-external"]);
const HISTORY = new Set(["version", "replacement", "event", "loop"]);

/** The api's index of the first step a knot stands for. */
function stepOf(result: ConversionResult, knot: LineageKnot | undefined): number | null {
  const step = knot ? journeySteps(result)[knot.steps[0] ?? -1] : undefined;
  if (!step) return null;
  const at = result.path?.steps.indexOf(step) ?? -1;
  return at < 0 ? null : at;
}

/** Each act's place on the drawing (see the head of this file); null where the answer draws no walk. */
export function actPlaces(result: ConversionResult): Record<Stage, ActPlace> | null {
  const lineage = lineageOf(result);
  if (!lineage) return null;
  const knots = lineage.knots;
  const last = knots.length - 1;
  const readEnd = Math.max(
    0,
    knots.findIndex((k) => !READS.has(k.kind)),
  );
  const read = knots[Math.max(0, readEnd - 1)];
  const firstBridge = knots.findIndex((k) => k.kind === "bridge");
  const walkEnd = (firstBridge < 0 ? last : firstBridge) - 1;
  const walked = knots.slice(readEnd, walkEnd + 1);
  const event = walked.find((k) => k.kind === "event") ?? walked.find((k) => HISTORY.has(k.kind));
  const beforeAnswer = knots[last - 1];
  const runnerUp = result.candidates.findIndex((c) => !c.best);
  const place = (until: LineageKnot | undefined, about: LineageKnot | undefined): ActPlace => ({
    until: until?.key ?? null,
    step: stepOf(result, about),
    candidate: null,
  });
  return {
    read: place(read, read),
    walk: place(knots[Math.max(0, walkEnd)], event),
    link: place(beforeAnswer, firstBridge < 0 ? undefined : knots[firstBridge]),
    decide: { ...place(beforeAnswer, undefined), candidate: runnerUp < 0 ? null : runnerUp },
    answer: place(undefined, knots[last]),
  };
}

/** The share of the walk at which the pen passes a knot of a drawn path: the point of the pen's route nearest the
 *  knot's mark (the route is the drawing's `.pd-track`, from the release read to the answer). */
export function knotShare(svg: SVGSVGElement, key: string): number | null {
  const track = svg.querySelector<SVGPathElement>(".pd-track");
  const knot = svg.querySelector<SVGGraphicsElement>(`[data-knot="${key}"]`);
  if (!track || !knot || typeof track.getTotalLength !== "function") return null;
  const total = track.getTotalLength();
  if (!(total > 0)) return null;
  const box = knot.getBBox();
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  let best = 0;
  let distance = Infinity;
  const samples = 600;
  for (let i = 0; i <= samples; i += 1) {
    const p = track.getPointAtLength((total * i) / samples);
    const d = (p.x - cx) ** 2 + (p.y - cy) ** 2;
    if (d < distance) {
      distance = d;
      best = i / samples;
    }
  }
  return best;
}
