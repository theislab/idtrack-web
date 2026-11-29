// The path view's layout: deterministic positions from the model (no force, no randomness: positions mean something).
//
// Two axes. Time (`t`) runs along the releases: a node is drawn over the releases the path holds it, a step from the
// release at its source side to the release at its target side. Stack (`s`) separates what happens at the same
// time: the identifier and the forms it is read through above, then one lane per stable gene id, the chosen answer's
// ids first in the order the walk meets them (a staircase), alternatives below.
// Horizontal on a wide screen (t = x), vertical on a phone (t = y): the same layout, the axes swapped.
import { eventCount } from "./answerWords";
import { journeyStepsText } from "./path/steps";
import type { ModelCandidate, ModelNode, ModelStep, PathModel } from "./pathModel";

export interface LayoutMetrics {
  /** Stack distance between the rows of the identifier and its forms. */
  rowGap: number;
  /** Stack height of a lane with one target. */
  laneGap: number;
  /** Stack height of a lane that holds none of the best answers' genes (one row of scores below it, not two). */
  weakLaneGap: number;
  /** Stack height added per further target of one gene. */
  subGap: number;
  /** Space before the first row. */
  pad: number;
  /** Time offset per row of the forms above the lanes (so a chain read at one release does not overlap itself). */
  indent: number;
  /** Stack distance added between the last row of forms and the first lane (room for the lane's labels). */
  lead: number;
  /** Time distance before the answer column of each id a final path passes through. */
  via: number;
}

// A lane of the wide drawing holds two rows of labels above its bars (the genes' ids), so its height does not change
// with the zoom and nothing below the drawing moves; the steps' scores are drawn on one track under every lane.
export const HORIZONTAL_METRICS: LayoutMetrics = {
  rowGap: 28,
  laneGap: 58,
  weakLaneGap: 48,
  subGap: 30,
  pad: 36,
  indent: 16,
  lead: 20,
  via: 26,
};
export interface Point {
  t: number;
  s: number;
}

export interface NodePlace {
  node: ModelNode;
  /** Gene lanes: the bar from t0 to t1; other nodes: a point (t0 = t1). */
  t0: number;
  t1: number;
  s: number;
  lane: number | null;
  /** On a best candidate's path. */
  best: boolean;
}

export interface EdgePlace {
  step: ModelStep;
  from: Point;
  to: Point;
  /** The SVG path, in (t, s) coordinates: the view maps them to (x, y) by orientation. */
  d: string;
  /** Where a label or marker of the step sits. */
  mid: Point;
}

interface AnswerRow {
  candidate: ModelCandidate;
  s: number;
  /** The node of the target when a final step reaches it; the gene itself when the gene is the target. */
  nodeId: string;
}

export interface PathLayout {
  nodes: Map<string, NodePlace>;
  edges: EdgePlace[];
  answers: AnswerRow[];
  /** The time coordinate of the answer column. */
  answerT: number;
  lanes: number;
  upperRows: number;
  /** The rows above the genes' lanes: the identifier and its forms, then the ids bridges pass through. */
  rows: { id: string; kind: "upper" | "bridge"; s: number }[];
  /** The stack position of each lane of genes. */
  laneS: number[];
  /** Whether each lane holds a gene of the best answers (its lane has two rows of scores below it). */
  laneBest: boolean[];
  /** The stack extent of the drawing. */
  stackSize: number;
  /** Candidates drawn, in the api's order; the others are hidden until asked for. */
  shown: ModelCandidate[];
  hidden: number;
  /** Per lane whose answers were folded (more than `rowsPerLane`): the row under its last drawn answer, and how many
   *  of its candidates are not drawn. */
  folded: { lane: number; s: number; count: number }[];
}

interface LayoutOptions {
  /** Release to time coordinate (the view's zoomed scale). */
  scale: (release: number) => number;
  answerT: number;
  metrics: LayoutMetrics;
  /** How many candidates to draw (the best ones always, up to `maxBest`). */
  limit: number;
  /** At most this many of the best candidates (in the api's order), where the drawing's width holds no more lanes. */
  maxBest?: number;
  /** At most this many answers drawn per lane (one gene with hundreds of targets); the rest are counted, not drawn. */
  rowsPerLane?: number;
}

/** The candidates drawn: every best one (the first `maxBest` of them), then the others in the api's order, up to
 *  `limit` in all. */
export function shownCandidates(
  model: PathModel,
  limit: number,
  maxBest: number = Number.POSITIVE_INFINITY,
): ModelCandidate[] {
  const all = model.candidates.filter((c) => c.best);
  const bests = all.slice(0, maxBest);
  // Where not every best answer has room, no other candidate takes it.
  if (bests.length < all.length) return bests;
  const others = model.candidates.filter((c) => !c.best);
  return [...bests, ...others.slice(0, Math.max(0, limit - bests.length))].sort((a, b) => a.index - b.index);
}

function overlaps(intervals: [number, number][], interval: [number, number]): boolean {
  return intervals.some(([a, b]) => interval[0] <= b && a <= interval[1]);
}

/** A curve from one point to another whose tangents follow the time axis; a straight line when they nearly align. */
export function curve(from: Point, to: Point): string {
  const dt = to.t - from.t;
  const ds = to.s - from.s;
  if (Math.abs(ds) < 0.5 || Math.abs(dt) < 6) return `M${from.t},${from.s}L${to.t},${to.s}`;
  const bend = dt / 2;
  return `M${from.t},${from.s}C${from.t + bend},${from.s} ${to.t - bend},${to.s} ${to.t},${to.s}`;
}

/** A loop above a lane from one time to another (a gene re-mapped to itself). */
function loop(from: Point, to: Point, height: number): string {
  const t0 = Math.min(from.t, to.t);
  const t1 = Math.max(from.t, to.t, t0 + 10);
  return `M${t0},${from.s}C${t0},${from.s - height} ${t1},${from.s - height} ${t1},${from.s}`;
}

/** The visible nodes in the order of their first use along the walked candidates (the best first): the order rows and
 *  lanes are given in. */
function nodeOrder(model: PathModel, walk: readonly ModelCandidate[], visible: ReadonlySet<string>): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const takeNode = (id: string | null) => {
    if (id === null || seen.has(id) || !visible.has(id)) return;
    seen.add(id);
    order.push(id);
  };
  if (model.result.graph_id !== null) takeNode(model.result.graph_id);
  for (const candidate of walk) {
    for (const index of candidate.steps) {
      const step = model.steps[index];
      if (!step) continue;
      takeNode(step.api.source);
      takeNode(step.api.target);
    }
    takeNode(candidate.api.gene);
  }
  return order;
}

/** The genes of a candidate's path in the walk's order (the identifier first where it is a gene, its own gene last). */
function genesOf(model: PathModel, candidate: ModelCandidate): string[] {
  const isGene = (id: string | null): id is string => id !== null && model.nodeById.get(id)?.role === "gene";
  const genes: string[] = [];
  const add = (id: string | null) => {
    if (isGene(id) && !genes.includes(id)) genes.push(id);
  };
  add(model.result.graph_id);
  for (const index of candidate.steps) {
    const step = model.steps[index];
    if (step) for (const id of [step.api.source, step.api.target]) add(id);
  }
  add(candidate.api.gene);
  return genes;
}

/** The lane of each gene: one lane per stable id of the best candidates' paths, in the order the walk meets them (the
 *  versions of one id on its lane, an id the walk changes to on the next lane: a journey through six ids reads as a
 *  staircase of six lanes); an alternative's gene takes the lane of its stable id where that id has one and its
 *  releases are free there, else the first free lane below the best paths' lanes; genes alive at the same releases
 *  never share a lane. */
function assignLanes(
  model: PathModel,
  walk: readonly ModelCandidate[],
  visible: ReadonlySet<string>,
): { laneOf: Map<string, number>; laneIntervals: [number, number][][] } {
  const laneOf = new Map<string, number>();
  const laneIntervals: [number, number][][] = [];
  const laneOfStable = new Map<string, number>();
  const fits = (lane: number, interval: [number, number]) => !overlaps(laneIntervals[lane] ?? [], interval);
  const place = (id: string, minimum: number) => {
    const n = model.nodeById.get(id);
    if (!n || laneOf.has(id)) return;
    const interval: [number, number] = [n.first, n.last];
    const stable = baseOf(n.label);
    const own = laneOfStable.get(stable);
    let lane = own !== undefined && fits(own, interval) ? own : minimum;
    if (lane !== own) while (!fits(lane, interval) || [...laneOfStable.values()].includes(lane)) lane += 1;
    laneOf.set(id, lane);
    if (!laneOfStable.has(stable)) laneOfStable.set(stable, lane);
    (laneIntervals[lane] ??= []).push(interval);
  };
  for (const candidate of walk.filter((c) => c.best))
    for (const id of genesOf(model, candidate)) if (visible.has(id)) place(id, 0);
  const bestLanes = laneIntervals.length;
  for (const candidate of walk.filter((c) => !c.best))
    for (const id of genesOf(model, candidate)) if (visible.has(id)) place(id, Math.max(1, bestLanes));
  return { laneOf, laneIntervals };
}

/** The drawn steps, each from its source's point to its target's (a re-mapping a loop above its lane; a final step
 *  stopping short of the answer's mark). */
function edgesOf(
  visibleSteps: readonly ModelStep[],
  drawn: ReadonlySet<number>,
  pointOf: (id: string | null, release: number) => Point | null,
  scale: (release: number) => number,
): EdgePlace[] {
  const edges: EdgePlace[] = [];
  for (const step of visibleSteps) {
    if (!step.candidates.some((c) => drawn.has(c))) continue;
    const to = pointOf(step.api.target, step.targetRelease);
    if (!to) continue;
    if (step.api.kind === "identity" || step.api.source === null) {
      edges.push({ step, from: to, to, d: "", mid: to });
      continue;
    }
    const from = pointOf(step.api.source, step.sourceRelease);
    if (!from) continue;
    if (step.api.kind === "self_loop") {
      const end = { t: scale(step.targetRelease), s: from.s };
      edges.push({ step, from, to: end, d: loop(from, end, 14), mid: { t: (from.t + end.t) / 2, s: from.s - 11 } });
      continue;
    }
    const target = step.api.kind === "final" ? { t: to.t - 5, s: to.s } : to;
    edges.push({
      step,
      from,
      to: target,
      d: curve(from, target),
      mid: { t: (from.t + target.t) / 2, s: (from.s + target.s) / 2 },
    });
  }
  return edges;
}

/** The drawn candidates by the lane of their gene, at most `rows` a lane (the rest counted). */
function answersByLane(
  shown: readonly ModelCandidate[],
  laneOf: ReadonlyMap<string, number>,
  rows: number,
): { answersPerLane: Map<number, ModelCandidate[]>; foldedCount: Map<number, number> } {
  const answersPerLane = new Map<number, ModelCandidate[]>();
  const foldedCount = new Map<number, number>();
  for (const candidate of shown) {
    const lane = laneOf.get(candidate.api.gene) ?? 0;
    const list = answersPerLane.get(lane) ?? [];
    if (list.length >= rows) {
      foldedCount.set(lane, (foldedCount.get(lane) ?? 0) + 1);
      continue;
    }
    list.push(candidate);
    answersPerLane.set(lane, list);
  }
  return { answersPerLane, foldedCount };
}

/** Each lane's place across time from `start`: a lane of the chosen path keeps a wider gap than an alternative's, and
 *  a lane of several answers makes room for them. */
function lanePlaces(
  lanes: number,
  answers: (lane: number) => number,
  best: (lane: number) => boolean,
  metrics: LayoutMetrics,
  start: number,
): { laneS: number[]; laneBest: boolean[]; stackSize: number } {
  const laneS: number[] = [];
  const laneBest: boolean[] = [];
  let lastGap = metrics.laneGap;
  let cursor = start;
  for (let lane = 0; lane < lanes; lane += 1) {
    laneS[lane] = cursor;
    laneBest[lane] = best(lane);
    lastGap = laneBest[lane] ? metrics.laneGap : metrics.weakLaneGap;
    cursor += lastGap + Math.max(0, answers(lane) - 1) * metrics.subGap;
  }
  return { laneS, laneBest, stackSize: cursor - lastGap + metrics.pad + metrics.lead };
}

export function layoutPath(model: PathModel, options: LayoutOptions): PathLayout {
  const { scale, metrics, answerT } = options;
  const shown = shownCandidates(model, options.limit, options.maxBest);
  const shownSteps = new Set(shown.flatMap((c) => c.steps));
  const visibleSteps = model.steps.filter((s) => shownSteps.has(s.index));
  const visibleNodeIds = new Set<string>();
  for (const step of visibleSteps) {
    if (step.api.source !== null) visibleNodeIds.add(step.api.source);
    visibleNodeIds.add(step.api.target);
  }
  for (const candidate of shown) visibleNodeIds.add(candidate.api.gene);
  const bestNodes = new Set<string>();
  for (const candidate of shown.filter((c) => c.best)) {
    bestNodes.add(candidate.api.gene);
    for (const index of candidate.steps) {
      const step = model.steps[index];
      if (!step) continue;
      if (step.api.source !== null) bestNodes.add(step.api.source);
      bestNodes.add(step.api.target);
    }
  }

  // Order of first use, best candidates first: the order rows and lanes are given in.
  const walk = [...shown.filter((c) => c.best), ...shown.filter((c) => !c.best)];
  const order = nodeOrder(model, walk, visibleNodeIds);
  const node = (id: string) => model.nodeById.get(id);
  const upper = order.filter((id) => node(id)?.role === "upper");
  // Ids a bridge passes through: each on a row of its own between the forms and the genes, so that leaving Ensembl
  // through an external id and entering another gene is drawn as a move out of the genes' lanes and back.
  const bridgeRows = order.filter(
    (id) =>
      node(id)?.role === "bridge" &&
      visibleSteps.some((step) => step.api.kind === "bridge_near" && step.api.target === id),
  );

  // Lanes of genes: one per stable id of the best paths, in the walk's order; alternatives below them.
  const { laneOf, laneIntervals } = assignLanes(model, walk, visibleNodeIds);
  const lanes = laneIntervals.length;

  // Targets per lane (the answer column holds one row per drawn candidate, at its gene's lane), and the lanes' places.
  const { answersPerLane, foldedCount } = answersByLane(shown, laneOf, options.rowsPerLane ?? Number.POSITIVE_INFINITY);
  const rowsAbove = upper.length + bridgeRows.length;
  const { laneS, laneBest, stackSize } = lanePlaces(
    Math.max(lanes, 1),
    (lane) => (answersPerLane.get(lane)?.length ?? 1) + (foldedCount.has(lane) ? 1 : 0),
    (lane) => [...laneOf].some(([id, l]) => l === lane && bestNodes.has(id)),
    metrics,
    metrics.pad + rowsAbove * metrics.rowGap + (rowsAbove ? metrics.lead : 0),
  );

  const places = new Map<string, NodePlace>();
  upper.forEach((id, row) => {
    const n = node(id);
    if (!n) return;
    // A staircase of at most four steps before the release the forms are read at (the view reserves that room).
    const t = scale(n.first) - Math.min(4, upper.length - row) * metrics.indent;
    places.set(id, {
      node: n,
      t0: t,
      t1: t,
      s: metrics.pad + row * metrics.rowGap,
      lane: null,
      best: bestNodes.has(id),
    });
  });
  for (const [id, lane] of laneOf) {
    const n = node(id);
    if (!n) continue;
    places.set(id, {
      node: n,
      t0: scale(n.first),
      t1: scale(n.last),
      s: laneS[lane] ?? 0,
      lane,
      best: bestNodes.has(id),
    });
  }
  // Ids a bridge passes through: on their own row, at the bridge's release.
  for (const step of visibleSteps) {
    if (step.api.kind !== "bridge_near" || node(step.api.target)?.role !== "bridge") continue;
    if (places.has(step.api.target)) continue;
    const n = node(step.api.target);
    const row = bridgeRows.indexOf(step.api.target);
    if (!n || row < 0) continue;
    const t = scale(step.targetRelease);
    places.set(step.api.target, {
      node: n,
      t0: t,
      t1: t,
      s: metrics.pad + (upper.length + row) * metrics.rowGap,
      lane: null,
      best: bestNodes.has(n.id),
    });
  }

  const answers: AnswerRow[] = [];
  for (const [lane, candidates] of answersPerLane) {
    candidates.forEach((candidate, i) => {
      const finalStep = candidate.api.final_path.length
        ? model.steps[candidate.api.final_path[candidate.api.final_path.length - 1] ?? -1]
        : undefined;
      const s = (laneS[lane] ?? 0) + i * metrics.subGap;
      const nodeId = finalStep ? finalStep.api.target : candidate.api.gene;
      answers.push({ candidate, s, nodeId });
      // The transcripts or translations a final path passes through, between the genes and the answer column.
      const finals = candidate.api.final_path.map((index) => model.steps[index]).filter((x) => x !== undefined);
      finals.slice(0, -1).forEach((through, k) => {
        const n = node(through.api.target);
        if (!n || places.has(n.id)) return;
        const t = answerT - metrics.via * (finals.length - 1 - k);
        places.set(n.id, { node: n, t0: t, t1: t, s, lane, best: bestNodes.has(n.id) });
      });
      if (finalStep) {
        const n = node(finalStep.api.target);
        if (n && !places.has(n.id)) {
          places.set(n.id, { node: n, t0: answerT, t1: answerT, s, lane, best: bestNodes.has(n.id) });
        }
      }
    });
  }
  answers.sort((a, b) => a.candidate.index - b.candidate.index);

  // Any node still without a place (a kind this page does not know): above the lanes, at its first release.
  // (An id of a final path that is not drawn, a folded answer's, has no place: its steps are not drawn.)
  for (const id of order) {
    const n = node(id);
    if (!n || places.has(id) || n.role === "target") continue;
    places.set(id, {
      node: n,
      t0: scale(n.first),
      t1: scale(n.first),
      s: metrics.pad,
      lane: null,
      best: bestNodes.has(id),
    });
  }

  const pointOf = (id: string | null, release: number): Point | null => {
    if (id === null) return null;
    const p = places.get(id);
    if (!p) return null;
    if (p.node.role === "gene") return { t: scale(release), s: p.s };
    return { t: p.t0, s: p.s };
  };

  const drawnCandidates = new Set([...answersPerLane.values()].flat().map((c) => c.index));
  const edges = edgesOf(visibleSteps, drawnCandidates, pointOf, scale);

  return {
    nodes: places,
    edges,
    answers,
    answerT,
    lanes,
    upperRows: upper.length,
    rows: [
      ...upper.map((id, row) => ({ id, kind: "upper" as const, s: metrics.pad + row * metrics.rowGap })),
      ...bridgeRows.map((id, row) => ({
        id,
        kind: "bridge" as const,
        s: metrics.pad + (upper.length + row) * metrics.rowGap,
      })),
    ],
    laneS: laneS.slice(0, lanes),
    laneBest: laneBest.slice(0, lanes),
    stackSize,
    shown: shown.filter((c) => drawnCandidates.has(c.index)),
    hidden: model.candidates.length - drawnCandidates.size,
    folded: [...foldedCount].map(([lane, count]) => ({
      lane,
      s: (laneS[lane] ?? 0) + (answersPerLane.get(lane)?.length ?? 0) * metrics.subGap,
      count,
    })),
  };
}

/** The part of an Ensembl id after its version's dot (".20"), or null for an id without a version. */
function versionPart(id: string): string | null {
  const dot = id.lastIndexOf(".");
  return dot > 0 && /^\.\d+$/.test(id.slice(dot)) ? id.slice(dot) : null;
}

/** An Ensembl id without its version ("ENSG00000141510"), or the id itself when it has none. */
function baseOf(id: string): string {
  const version = versionPart(id);
  return version === null ? id : id.slice(0, id.length - version.length);
}

/** The drawing in one sentence, for a screen reader while the drawing is shown (its accessible description): the
 *  identifier, its releases, the journey's steps counted as every page counts them, the events of Ensembl's history and
 *  the bridges on the best answer's path, and the answer. */
export function pathSummary(model: PathModel): string {
  const r = model.result;
  const best = model.candidates.filter((c) => c.best);
  let bridges = 0;
  for (const index of new Set(best.flatMap((c) => c.steps))) {
    if (model.steps[index]?.kind === "bridge_near") bridges++;
  }
  // Ensembl's events counted in the verdict's words (lib/answerWords.ts, `eventCount`).
  const events = eventCount(model);
  const along = [
    events ? (events.count === 1 ? events.kinds : `${String(events.count)} of ${events.kinds}`) : "",
    bridges ? `${bridges} ${bridges === 1 ? "bridge" : "bridges"}` : "",
  ].filter(Boolean);
  const from = r.from_release === null ? "" : ` from release ${r.from_release}`;
  const answers = best.map((c) => c.api.target);
  const to = answers.length
    ? `, to ${answers.length === 1 ? answers[0] : `${answers.length} best answers, ${answers.slice(0, 3).join(", ")}${answers.length > 3 ? " and more" : ""}`}`
    : ", to no answer";
  return `The path of ${r.query_id}${from} to release ${r.to_release}: ${journeyStepsText(r)}${along.length ? `, with ${along.join(" and ")}` : ""}${to}.`;
}
