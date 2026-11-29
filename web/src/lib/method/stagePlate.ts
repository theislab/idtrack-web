// The geometry of Method's stage plate: one answer's explained path in the path view's grammar (lib/pathModel.ts and
// lib/pathLayout.ts, the answer page's own model and lane layout), laid on a window of releases fitted to it
// (`windowOf`), every element tagged with the act that draws it (lib/method/play.ts, `actsOf`):
//
// - Read: the string as typed at the plate's left, on the identifier's row, and a dashed lead along that row to the
//   release it is read at, then down to the gene it is read as, an open circle there.
// - Walk and Bridge: the best answer's genes (one lane per stable id, the walk's order a staircase) and its steps in
//   the order walked, each knot the glyph of its kind; a bridge through the id it passes (its own row above the lanes,
//   dashed, in the external hue).
// - Rank: every other candidate drawn (their genes, steps and bridges, in the context's ink), and each candidate's rank
//   (its place in the api's order) as a numeral at the target release.
// - Answer: the best answer's last steps into the database asked and its mark, a filled square.
//
// Nothing is placed that the api did not send: every gene is a node of `path.nodes`, every line a step of
// `path.steps`, every numeral a candidate's place in `candidates`. tests/methodPlay.test.ts holds each act's elements
// to the api's answer.
import type { ConversionResult, GraphDescription } from "../../api/types";
import { releaseScale, type ReleaseScale } from "../../components/figure/releases";
import { textWidth } from "../../components/figure/labels";
import { HORIZONTAL_METRICS, layoutPath, type LayoutMetrics, type PathLayout } from "../pathLayout";
import { buildModel, type ModelStep, type PathModel } from "../pathModel";
import type { Stage } from "./cases";
import { actsOf } from "./play";
import { windowOf } from "./stageFigure";

/** The glyphs of the plate's knots (components/figure/glyph.ts). */
export type KnotGlyph = "version" | "event" | "loop" | "handoff" | "bridge" | "form" | "read" | "final";

/** A thread of the best path: a gene over the releases the path holds it, or a step between two places. */
export interface PlateThread {
  key: string;
  act: Stage;
  /** Its place in the order walked (the pen's order). */
  order: number;
  /** A gene's bar (`x0`…`x1` at `y`) or a step's line (`d`). */
  gene?: { id: string; x0: number; x1: number; y: number };
  d?: string;
  /** A step drawn dashed: a crossing through another database (a bridge, a read through an external id). */
  dashed: boolean;
  /** The api's index of the step it draws (none for a gene). */
  step: number | null;
  /** A dashed lead in ink (an Ensembl form read as its gene), not in the external hue. */
  ink?: boolean;
  /** A step's hue: its family's (a split or merge, the event's; a step between assemblies, the handoff's). */
  hue?: "history" | "event" | "handoff" | "external";
}

export interface PlateKnot {
  key: string;
  act: Stage;
  glyph: KnotGlyph;
  x: number;
  y: number;
  /** A step that is a split or merge and crosses an assembly: the diamond with the dot. */
  event: boolean;
  /** The api's index of the step it marks, or null for the mark of the read release. */
  step: number | null;
  /** The id it names (a bridge's id, the answer's id). */
  id: string | null;
}

export interface PlateLabel {
  key: string;
  act: Stage;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

/** A candidate at the target release: its rank (its place in the api's order, 1 the first) and where it stands. */
export interface PlateRank {
  candidate: number;
  rank: number;
  best: boolean;
  gene: string;
  target: string;
  x: number;
  y: number;
  /** Its numeral is written (one stands at least 11 px from the next; the rank of any is on focus). */
  written: boolean;
}

export interface PlateGeometry {
  width: number;
  height: number;
  scale: ReleaseScale;
  window: number[];
  /** Where the assembly bands begin (their names stand above). */
  bandsTop: number;
  typed: { text: string; x: number; y: number };
  threads: PlateThread[];
  knots: PlateKnot[];
  labels: PlateLabel[];
  /** The other candidates drawn, in the context's ink (Rank): genes, steps (dashed where a crossing), ids a bridge
   *  passes through. */
  context: {
    genes: { key: string; x0: number; x1: number; y: number }[];
    steps: { key: string; d: string; dashed: boolean }[];
    bridges: { key: string; x: number; y: number }[];
  };
  ranks: PlateRank[];
  /** Candidates the api ranked, and of them drawn (the plate draws at most `PLATE_CANDIDATES`). */
  candidates: { total: number; drawn: number };
  /** The time coordinate of the answers' column (left of the target release where the walk went back in time). */
  answerX: number;
  backward: boolean;
}

/** At most this many candidates are drawn on the plate; the line of Rank says how many there are. */
export const PLATE_CANDIDATES = 16;

/** The height of the band names' row over the bands. */
const NAMES = 30;
/** The typed string's size (the figures' larger text, monospaced). */
const TYPED_SIZE = 13;

/** The lanes' metrics for a plate of a given height: the path view's, shrunk until the stack fits. */
function fitted(model: PathModel, scale: (r: number) => number, answerX: number, height: number): PathLayout {
  const base: LayoutMetrics = {
    ...HORIZONTAL_METRICS,
    rowGap: 22,
    laneGap: 36,
    weakLaneGap: 20,
    subGap: 16,
    pad: NAMES + 22,
    indent: 0,
    lead: 12,
    via: 26,
  };
  const options = { scale, answerT: answerX, limit: PLATE_CANDIDATES, rowsPerLane: 3 };
  const room = height - 14;
  // Shrunk in turn, least telling first, each to a floor that keeps a numeral or a label readable: the other
  // candidates' lanes, then the rows of the ids read and bridged, then the best answer's lanes, then all of them.
  const steps: ((m: LayoutMetrics, f: number) => LayoutMetrics)[] = [
    (m, f) => ({ ...m, weakLaneGap: Math.max(13, m.weakLaneGap * f), subGap: Math.max(12, m.subGap * f) }),
    (m, f) => ({ ...m, rowGap: Math.max(15, m.rowGap * f), lead: Math.max(6, m.lead * f) }),
    (m, f) => ({ ...m, laneGap: Math.max(24, m.laneGap * f) }),
    (m, f) => ({
      ...m,
      weakLaneGap: Math.max(7, m.weakLaneGap * f),
      subGap: Math.max(7, m.subGap * f),
      rowGap: Math.max(11, m.rowGap * f),
      laneGap: Math.max(14, m.laneGap * f),
    }),
  ];
  // The drawing's extent: its lowest lane (with the answers a lane holds) or row, and a margin under it.
  const extent = (l: PathLayout) => Math.max(...l.laneS, ...l.rows.map((r) => r.s), ...l.answers.map((a) => a.s)) + 12;
  let metrics = base;
  let layout = layoutPath(model, { ...options, metrics });
  for (const shrink of steps)
    for (let k = 0; k < 24 && extent(layout) > room; k += 1) {
      const next = shrink(metrics, 0.95);
      if (JSON.stringify(next) === JSON.stringify(metrics)) break;
      metrics = next;
      layout = layoutPath(model, { ...options, metrics });
    }
  return layout;
}

const dashedKinds = new Set(["bridge_near", "bridge_far", "entry_external", "final"]);

function glyphOf(step: ModelStep): KnotGlyph {
  if (step.handoff) return "handoff";
  if (step.kind === "self_loop") return "loop";
  if (step.kind === "split_merge") return "event";
  return "version";
}

/** The act each step of the best path is drawn in. */
function actOfStep(result: ConversionResult): Map<number, Stage> {
  const acts = actsOf(result);
  const of = new Map<number, Stage>();
  for (const stage of ["read", "walk", "bridge", "answer"] as const) for (const i of acts[stage]) of.set(i, stage);
  return of;
}

/** Labels placed in two dimensions: each, in the order given, on the side of its anchor the walk reads first, else on
 *  the other, where its box (11 px text, 4 px apart) meets no label already placed; else it is left out (its id is on
 *  focus and in the plate's sentence). */
function placeBoxes(
  requests: readonly { act: Stage; key: string; y: number; anchor: number; text: string }[],
  backward: boolean,
  [lo, hi]: [number, number],
): PlateLabel[] {
  const boxes: [number, number, number, number][] = [];
  const out: PlateLabel[] = [];
  for (const r of requests) {
    const w = textWidth(r.text);
    const sides: ("start" | "end")[] = backward ? ["end", "start"] : ["start", "end"];
    for (const side of sides) {
      const x0 = side === "start" ? r.anchor : r.anchor - w;
      const box: [number, number, number, number] = [x0 - 2, r.y - 10, x0 + w + 2, r.y + 3];
      if (box[0] < lo || box[2] > hi) continue;
      if (boxes.some((b) => box[0] < b[2] + 4 && b[0] < box[2] + 4 && box[1] < b[3] && b[1] < box[3])) continue;
      boxes.push(box);
      out.push({ key: r.key, act: r.act, text: r.text, x: r.anchor, y: r.y, anchor: side });
      break;
    }
  }
  return out;
}

/** The plate's geometry for one answer at a width and a height (see the head of this file). */
export function plateGeometry(
  result: ConversionResult,
  graph: Pick<GraphDescription, "releases">,
  width: number,
  height: number,
): PlateGeometry | null {
  const model = buildModel(result);
  if (!model.span) return null;
  const best = model.candidates.find((c) => c.best);
  if (!best) return null;
  const phone = width < 640;
  const window = windowOf(model.span, graph.releases);
  const backward = result.from_release !== null && result.to_release < result.from_release;
  const typedWidth = textWidth(result.query_id, TYPED_SIZE);
  const gutter = phone ? 8 : Math.max(120, typedWidth + 28);
  // Room for the answers' column and the ranks on the side the walk ends.
  const x0 = gutter + (backward ? 44 : 0);
  const x1 = width - (backward ? 12 : 44);
  const scale = releaseScale(window, x0, x1);
  const answerX = scale.x(result.to_release) + (backward ? -1 : 1) * Math.max(16, scale.step);
  const layout = fitted(model, (r) => scale.x(r), answerX, height);
  const steps = model.steps;
  const stepAct = actOfStep(result);
  const bestSteps = new Set(best.steps);

  const threads: PlateThread[] = [];
  const knots: PlateKnot[] = [];
  let order = 0;
  const genesDrawn = new Set<string>();
  const edgeOf = new Map(layout.edges.map((e) => [e.step.index, e]));
  const placeOf = (id: string) => layout.nodes.get(id);

  // The identifier's row: the typed string at the left; the lead along it to the release read, then down to its gene.
  const rowY = layout.rows[0]?.s ?? NAMES + 22;
  const typed = { text: result.query_id, x: phone ? 0 : 4, y: rowY };
  const read = best.steps.filter((i) => steps[i]?.api.kind === "entry");
  const entryGene = steps[read[read.length - 1] ?? -1]?.api.target ?? result.graph_id;
  const entryPlace = entryGene ? placeOf(entryGene) : undefined;
  if (entryPlace && result.from_release !== null) {
    const xr = scale.x(result.from_release);
    const start = phone ? typedWidth + 8 : gutter - 12;
    // Through each form the string is read as (an external id, a transcript: the layout's upper rows), in order.
    const via = read
      .map((i) => steps[i]?.api.target)
      .filter((id): id is string => !!id && id !== entryGene)
      .map((id) => placeOf(id))
      .filter((p) => p !== undefined);
    let d = `M${start.toFixed(1)},${rowY.toFixed(1)}`;
    for (const p of via) d += `L${xr.toFixed(1)},${p.s.toFixed(1)}`;
    d += `L${xr.toFixed(1)},${rowY.toFixed(1)}L${xr.toFixed(1)},${(entryPlace.s - 6).toFixed(1)}`;
    // A read through an external database is a crossing (dashed, the external hue); an Ensembl form, ink.
    const external = read.some((i) => steps[i]?.kind === "entry_external");
    threads.push({ key: "lead", act: "read", order: order++, d, dashed: true, step: read[0] ?? null, ink: !external });
    knots.push({
      key: "read",
      act: "read",
      glyph: read.some((i) => steps[i]?.kind === "entry_external") ? "read" : "form",
      x: xr,
      y: entryPlace.s,
      event: false,
      step: read[read.length - 1] ?? null,
      id: null,
    });
  }

  const pushGene = (id: string | null, act: Stage) => {
    if (!id || genesDrawn.has(id)) return;
    const p = placeOf(id);
    if (p?.node.role !== "gene") return;
    genesDrawn.add(id);
    threads.push({
      key: `gene:${id}`,
      act,
      order: order++,
      gene: { id, x0: Math.min(p.t0, p.t1), x1: Math.max(p.t0, p.t1), y: p.s },
      dashed: false,
      step: null,
    });
  };

  // The walk, in its order: the entry gene, then each step and the gene it enters.
  const walked = best.api.path.filter((i) => steps[i]?.api.kind !== "entry");
  pushGene(entryGene, stepAct.get(walked[0] ?? -1) ?? "walk");
  for (const index of walked) {
    const step = steps[index];
    const edge = edgeOf.get(index);
    const act = stepAct.get(index) ?? "walk";
    if (!step || !edge) continue;
    if (edge.d)
      threads.push({
        key: `step:${index}`,
        act,
        order: order++,
        d: edge.d,
        dashed: dashedKinds.has(step.kind),
        step: index,
      });
    if (step.api.kind === "history" || step.api.kind === "self_loop")
      knots.push({
        key: `knot:${index}`,
        act,
        glyph: glyphOf(step),
        x: edge.mid.t,
        y: edge.mid.s,
        event: !!step.handoff && step.kind === "split_merge",
        step: index,
        id: null,
      });
    if (step.api.kind === "bridge_near") {
      const p = placeOf(step.api.target);
      if (p)
        knots.push({
          key: `bridge:${index}`,
          act,
          glyph: "bridge",
          x: p.t0,
          y: p.s,
          event: false,
          step: index,
          id: step.api.target,
        });
    }
    pushGene(step.api.target, act);
  }

  // The answer: the best answer's last steps into the database asked, and its mark; a gene that is its own answer is
  // joined to its mark by a short line.
  const answerRow = layout.answers.find((a) => a.candidate.index === best.index);
  const finals = best.api.final_path.filter((i) => steps[i] !== undefined);
  for (const index of finals) {
    const edge = edgeOf.get(index);
    if (edge?.d)
      threads.push({ key: `step:${index}`, act: "answer", order: order++, d: edge.d, dashed: false, step: index });
  }
  const gene = placeOf(best.api.gene);
  if (answerRow && gene) {
    if (!finals.length) {
      const xg = scale.x(result.to_release);
      const xe = answerX + (backward ? 5 : -5);
      threads.push({
        key: "answer-lead",
        act: "answer",
        order: order++,
        d: `M${xg.toFixed(1)},${gene.s.toFixed(1)}L${xe.toFixed(1)},${answerRow.s.toFixed(1)}`,
        dashed: false,
        step: null,
      });
    }
    const mark = placeOf(answerRow.nodeId);
    knots.push({
      key: "answer",
      act: "answer",
      glyph: "final",
      x: mark && mark.node.role !== "gene" ? mark.t0 : answerX,
      y: answerRow.s,
      event: false,
      step: finals[finals.length - 1] ?? null,
      id: best.api.target,
    });
  }

  // The other candidates: every gene, step and bridge's id of a drawn candidate that the best path does not hold.
  const context: PlateGeometry["context"] = { genes: [], steps: [], bridges: [] };
  for (const [id, p] of layout.nodes) {
    if (genesDrawn.has(id)) continue;
    if (p.node.role === "gene")
      context.genes.push({ key: id, x0: Math.min(p.t0, p.t1), x1: Math.max(p.t0, p.t1), y: p.s });
    else if (p.node.role === "bridge") context.bridges.push({ key: id, x: p.t0, y: p.s });
  }
  for (const edge of layout.edges)
    if (!bestSteps.has(edge.step.index) && edge.d)
      context.steps.push({ key: `step:${edge.step.index}`, d: edge.d, dashed: dashedKinds.has(edge.step.kind) });

  const ranks: PlateRank[] = layout.answers.map((a) => ({
    candidate: a.candidate.index,
    rank: a.candidate.index + 1,
    best: a.candidate.best,
    gene: a.candidate.api.gene,
    target: a.candidate.api.target,
    x: answerX + (backward ? -12 : 12),
    y: a.s,
    written: true,
  }));
  // A numeral stands where it is 11 px or more from the last written, in rank order, so none touches another.
  const written: number[] = [];
  for (const r of [...ranks].sort((p, q) => p.rank - q.rank)) {
    r.written = written.every((y) => Math.abs(y - r.y) >= 11);
    if (r.written) written.push(r.y);
  }

  // Labels: the best path's genes by their ids, the id a bridge passes through, the answer's id where it is not its
  // gene's; each placed by the one label placer on its own row, left out where it has no room.
  const requests: { act: Stage; key: string; y: number; anchor: number; text: string }[] = [];
  for (const th of threads)
    if (th.gene)
      requests.push({
        act: th.act,
        key: th.key,
        y: th.gene.y - 7,
        anchor: backward ? th.gene.x1 : th.gene.x0,
        text: th.gene.id,
      });
  for (const k of knots)
    if (k.glyph === "bridge" && k.id)
      requests.push({ act: k.act, key: k.key, y: k.y + 4, anchor: k.x + 9, text: k.id });
  for (const k of knots)
    if (k.glyph === "final" && k.id && k.id !== best.api.gene)
      requests.push({ act: k.act, key: k.key, y: k.y - 9, anchor: k.x, text: k.id });
  // On a phone the ids are left to focus and the plate's sentence: a column of ids would cover the drawing.
  const labels = phone ? [] : placeBoxes(requests, backward, [gutter, width - 2]);

  return {
    width,
    height,
    scale,
    window,
    bandsTop: NAMES,
    typed,
    threads,
    knots,
    labels,
    context,
    ranks,
    candidates: { total: result.candidates.length, drawn: layout.shown.length },
    answerX,
    backward,
  };
}
