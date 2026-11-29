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
import { buildModel, type ModelCandidate, type ModelStep, type PathModel } from "../pathModel";
import type { Stage } from "./cases";
import { actsOf } from "./play";
import { windowOf } from "./stageFigure";

/** The glyphs of the plate's knots (components/figure/glyph.ts). */
type KnotGlyph = "version" | "event" | "loop" | "handoff" | "bridge" | "form" | "read" | "final";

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
  /** The answer in Ensembl's genes: its mark in ink (an id of another database takes the external hue). */
  ink?: boolean;
}

interface PlateLabel {
  key: string;
  act: Stage;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

/** A candidate at the target release: its rank (its place in the api's order, 1 the first) and where it stands. */
interface PlateRank {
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

/** What every part of the plate is laid on: the answer's model and lanes, its scale, its sides. */
interface Frame {
  result: ConversionResult;
  model: PathModel;
  best: ModelCandidate;
  layout: PathLayout;
  scale: ReleaseScale;
  window: number[];
  phone: boolean;
  backward: boolean;
  gutter: number;
  typedWidth: number;
  answerX: number;
  stepAct: Map<number, Stage>;
}

/** The plate's elements in the order walked, each with its act. */
class Drawing {
  threads: PlateThread[] = [];
  knots: PlateKnot[] = [];
  genes = new Set<string>();
  private order = 0;

  constructor(private readonly f: Frame) {}

  private place(id: string) {
    return this.f.layout.nodes.get(id);
  }

  thread(t: Omit<PlateThread, "order">): void {
    this.threads.push({ ...t, order: this.order++ });
  }

  gene(id: string | null, act: Stage): void {
    if (id === null || this.genes.has(id)) return;
    const p = this.place(id);
    if (p?.node.role !== "gene") return;
    this.genes.add(id);
    const gene = { id, x0: Math.min(p.t0, p.t1), x1: Math.max(p.t0, p.t1), y: p.s };
    this.thread({ key: `gene:${id}`, act, gene, dashed: false, step: null });
  }

  /** Read: the lead from the typed string, along the identifier's row, through each form read, down to its gene. */
  read(rowY: number): string | null {
    const { result, best, model, scale, phone, gutter, typedWidth } = this.f;
    const steps = model.steps;
    const read = best.steps.filter((i) => steps[i]?.api.kind === "entry");
    const entryGene = steps[read[read.length - 1] ?? -1]?.api.target ?? result.graph_id;
    const entryPlace = entryGene === null ? undefined : this.place(entryGene);
    if (!entryPlace || result.from_release === null) return entryGene;
    const xr = scale.x(result.from_release);
    const start = phone ? typedWidth + 8 : gutter - 12;
    const via = read
      .map((i) => steps[i]?.api.target)
      .filter((id): id is string => id !== undefined && id !== entryGene)
      .map((id) => this.place(id))
      .filter((p) => p !== undefined);
    let d = `M${start.toFixed(1)},${rowY.toFixed(1)}`;
    for (const p of via) d += `L${xr.toFixed(1)},${p.s.toFixed(1)}`;
    d += `L${xr.toFixed(1)},${rowY.toFixed(1)}L${xr.toFixed(1)},${(entryPlace.s - 6).toFixed(1)}`;
    // A read through an external database is a crossing (dashed, the external hue); an Ensembl form, ink.
    const external = read.some((i) => steps[i]?.kind === "entry_external");
    this.thread({ key: "lead", act: "read", d, dashed: true, step: read[0] ?? null, ink: !external });
    this.knots.push({
      key: "read",
      act: "read",
      glyph: external ? "read" : "form",
      x: xr,
      y: entryPlace.s,
      event: false,
      step: read[read.length - 1] ?? null,
      id: null,
    });
    return entryGene;
  }

  /** One step of the walk: its line in its family's hue, its knot, the gene it enters. */
  step(index: number): void {
    const step = this.f.model.steps[index];
    const edge = this.f.layout.edges.find((e) => e.step.index === index);
    const act = this.f.stepAct.get(index) ?? "walk";
    if (!step || !edge) return;
    const hue = step.handoff
      ? "handoff"
      : step.kind === "split_merge"
        ? "event"
        : step.hue === "external"
          ? "external"
          : "history";
    if (edge.d)
      this.thread({ key: `step:${index}`, act, d: edge.d, dashed: dashedKinds.has(step.kind), step: index, hue });
    if (step.api.kind === "history" || step.api.kind === "self_loop")
      this.knots.push({
        key: `knot:${index}`,
        act,
        glyph: glyphOf(step),
        x: edge.mid.t,
        y: edge.mid.s,
        event: step.handoff !== null && step.kind === "split_merge",
        step: index,
        id: null,
      });
    const p = step.api.kind === "bridge_near" ? this.place(step.api.target) : undefined;
    if (p)
      this.knots.push({
        key: `bridge:${index}`,
        act,
        glyph: "bridge",
        x: p.t0,
        y: p.s,
        event: false,
        step: index,
        id: step.api.target,
      });
    this.gene(step.api.target, act);
  }

  /** Answer: the best answer's last steps into the database asked and its mark; a gene that is its own answer is
   *  joined to its mark by a short line. */
  answer(): void {
    const { result, best, layout, scale, answerX, backward, model } = this.f;
    const row = layout.answers.find((a) => a.candidate.index === best.index);
    const finals = best.api.final_path.filter((i) => model.steps[i] !== undefined);
    for (const index of finals) {
      const edge = layout.edges.find((e) => e.step.index === index);
      if (edge?.d) this.thread({ key: `step:${index}`, act: "answer", d: edge.d, dashed: false, step: index });
    }
    const gene = this.place(best.api.gene);
    if (!row || !gene) return;
    if (!finals.length) {
      const xg = scale.x(result.to_release);
      const xe = answerX + (backward ? 5 : -5);
      const d = `M${xg.toFixed(1)},${gene.s.toFixed(1)}L${xe.toFixed(1)},${row.s.toFixed(1)}`;
      this.thread({ key: "answer-lead", act: "answer", d, dashed: false, step: null });
    }
    const mark = this.place(row.nodeId);
    this.knots.push({
      key: "answer",
      act: "answer",
      glyph: "final",
      x: mark && mark.node.role !== "gene" ? mark.t0 : answerX,
      y: row.s,
      event: false,
      step: finals[finals.length - 1] ?? null,
      id: best.api.target,
      ink: (result.final_database ?? "ensembl_gene") === "ensembl_gene",
    });
  }
}

/** The other candidates: every gene, step and bridge's id of a drawn candidate that the best path does not hold. */
function contextOf(f: Frame, drawn: ReadonlySet<string>): PlateGeometry["context"] {
  const context: PlateGeometry["context"] = { genes: [], steps: [], bridges: [] };
  const own = new Set(f.best.steps);
  for (const [id, p] of f.layout.nodes) {
    if (drawn.has(id)) continue;
    if (p.node.role === "gene")
      context.genes.push({ key: id, x0: Math.min(p.t0, p.t1), x1: Math.max(p.t0, p.t1), y: p.s });
    else if (p.node.role === "bridge") context.bridges.push({ key: id, x: p.t0, y: p.s });
  }
  for (const edge of f.layout.edges)
    if (!own.has(edge.step.index) && edge.d)
      context.steps.push({
        key: `step:${String(edge.step.index)}`,
        d: edge.d,
        dashed: dashedKinds.has(edge.step.kind),
      });
  return context;
}

/** Each candidate drawn at the answers' column with its rank; a numeral stands where it is 11 px or more from the
 *  last written, in rank order, so none touches another. */
function ranksOf(f: Frame): PlateRank[] {
  const ranks: PlateRank[] = f.layout.answers.map((a) => ({
    candidate: a.candidate.index,
    rank: a.candidate.index + 1,
    best: a.candidate.best,
    gene: a.candidate.api.gene,
    target: a.candidate.api.target,
    x: f.answerX + (f.backward ? -12 : 12),
    y: a.s,
    written: true,
  }));
  const written: number[] = [];
  for (const r of [...ranks].sort((p, q) => p.rank - q.rank)) {
    r.written = written.every((y) => Math.abs(y - r.y) >= 11);
    if (r.written) written.push(r.y);
  }
  return ranks;
}

/** The labels: the best path's genes by their ids, the id a bridge passes through, the answer's id where it is not its
 *  gene's; none on a phone, where a column of ids would cover the drawing (they are on focus and in its sentence). */
function labelsOf(f: Frame, d: Drawing): PlateLabel[] {
  if (f.phone) return [];
  const requests: { act: Stage; key: string; y: number; anchor: number; text: string }[] = [];
  for (const th of d.threads)
    if (th.gene)
      requests.push({
        act: th.act,
        key: th.key,
        y: th.gene.y - 7,
        anchor: f.backward ? th.gene.x1 : th.gene.x0,
        text: th.gene.id,
      });
  for (const k of d.knots) {
    if (k.glyph === "bridge" && k.id)
      requests.push({ act: k.act, key: k.key, y: k.y + 4, anchor: k.x + 9, text: k.id });
    if (k.glyph === "final" && k.id && k.id !== f.best.api.gene)
      requests.push({ act: k.act, key: k.key, y: k.y - 9, anchor: k.x, text: k.id });
  }
  return placeBoxes(requests, f.backward, [f.gutter, f.scale.x1 + 44]);
}

/** The frame of an answer's plate at a width and a height, or null where the answer holds no path or no best answer. */
function frameOf(
  result: ConversionResult,
  graph: Pick<GraphDescription, "releases">,
  width: number,
  height: number,
): Frame | null {
  const model = buildModel(result);
  const best = model.candidates.find((c) => c.best);
  if (!model.span || !best) return null;
  const phone = width < 640;
  const window = windowOf(model.span, graph.releases);
  const backward = result.from_release !== null && result.to_release < result.from_release;
  const typedWidth = textWidth(result.query_id, TYPED_SIZE);
  const gutter = phone ? 8 : Math.max(120, typedWidth + 28);
  // Room for the answers' column and the ranks on the side the walk ends.
  const scale = releaseScale(window, gutter + (backward ? 44 : 0), width - (backward ? 12 : 44));
  const answerX = scale.x(result.to_release) + (backward ? -1 : 1) * Math.max(16, scale.step);
  const layout = fitted(model, (r) => scale.x(r), answerX, height);
  const stepAct = actOfStep(result);
  return { result, model, best, layout, scale, window, phone, backward, gutter, typedWidth, answerX, stepAct };
}

/** The plate's geometry for one answer at a width and a height (see the head of this file). */
export function plateGeometry(
  result: ConversionResult,
  graph: Pick<GraphDescription, "releases">,
  width: number,
  height: number,
): PlateGeometry | null {
  const f = frameOf(result, graph, width, height);
  if (!f) return null;
  const d = new Drawing(f);
  // The identifier's row: the typed string at the left; the lead along it to the release read, then down to its gene.
  const rowY = f.layout.rows[0]?.s ?? NAMES + 22;
  const entryGene = d.read(rowY);
  // The walk, in its order: the entry gene, then each step and the gene it enters.
  const walked = f.best.api.path.filter((i) => f.model.steps[i]?.api.kind !== "entry");
  d.gene(entryGene, f.stepAct.get(walked[0] ?? -1) ?? "walk");
  for (const index of walked) d.step(index);
  d.answer();
  return {
    width,
    height,
    scale: f.scale,
    window: f.window,
    bandsTop: NAMES,
    typed: { text: result.query_id, x: f.phone ? 0 : 4, y: rowY },
    threads: d.threads,
    knots: d.knots,
    labels: labelsOf(f, d),
    context: contextOf(f, d.genes),
    ranks: ranksOf(f),
    candidates: { total: result.candidates.length, drawn: f.layout.shown.length },
    answerX: f.answerX,
    backward: f.backward,
  };
}
