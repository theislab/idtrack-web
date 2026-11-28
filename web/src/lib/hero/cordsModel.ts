// The model of the home's third picture: the showcase's most convoluted answers (`GET /organisms/{organism}/showcase`)
// as knotted cords hanging from one line, in the form of a quipu (a record kept in knots on hanging cords), and the
// layout both renderers and the pointer share.
//
// Time runs down: the graph's first release at the top, its last at the foot. Each answer is one pendant cord over the
// releases it spans (from the release it is read at to the release it is answered at). Along the cord runs one ply for
// each stable id (an Ensembl gene id without its version) of its best path, over the releases at which the versions
// the path passes are active, so that the cord changes ply where the path changes id and is twisted of two or three
// where the path's ids live at once. Every step of the best path (the steps every page counts, `journeySteps`) is a
// mark at the release it is taken: a knot in the hue of its kind where the path moves to another id, splits, merges or
// crosses a change of assembly; a grain where Ensembl gave the same id a new version; a length of the external hue
// where the path enters from, passes through or ends in another database. A knot where Ensembl's mapping splits or
// merges carries one short thread for each other id it passed to or took from (`splits`, `merges`: those it passed to
// hang below it, toward later releases; those merged into it above, toward earlier ones), at most six, then a tuft. A
// ring marks the id asked for and each answer. Where each cord hangs along the line, how it twists, sways and leans,
// is layout; everything else is the answer's.
import type { ConversionResult, PathStep, ShowcaseResponse } from "../../api/types";
import { isHandoff } from "../home/caseKinds";
import { byConvolution, journeySteps, journeyStepsText, stableId } from "../path/steps";

/** What a knot on a cord is: its hue in the renderers. */
export const KNOT = {
  /** A step from one stable id to another, one to one (the history hue). */
  change: 0,
  /** A step where Ensembl's mapping splits or merges (the event hue), with a thread for each other id. */
  fan: 1,
  /** A step from one genome assembly to the next (the assembly hue). */
  handoff: 2,
  /** A new version of the same id: a grain, not a knot (the history hue). */
  version: 3,
} as const;
export type KnotKind = (typeof KNOT)[keyof typeof KNOT];

/** The most threads, or answer rings, drawn at one place before the rest are a tuft. */
export const MOST_THREADS = 6;

/** A ply: one stable id of the best path, over the releases at which the versions the path passes are active (in
 *  release units, its ends half a release out so that a step between two releases meets it), and its place in the
 *  cord's twist: its slot among `slots` plies that run at once, and its tone (the plies alternate two inks in the
 *  order the walk meets them). */
export interface Ply {
  id: string;
  from: number;
  to: number;
  slot: number;
  slots: number;
  tone: 0 | 1;
}

/** A knot (or grain) at a release: between the two releases of a step of the history, its kind, and the other ids
 *  Ensembl's mapping passed the earlier id to (`splits`) and merged into the later one (`merges`). */
export interface Knot {
  at: number;
  kind: KnotKind;
  splits: number;
  merges: number;
}

/** A length of the external hue: releases `from` to `to`; `end`: anchored at the cord's end read (`query`) or
 *  answered (`answer`), where it runs inward from it, else centred on its releases. */
export interface Sleeve {
  from: number;
  to: number;
  end: "query" | "answer" | null;
}

export interface Cord {
  /** The id asked for, and the answer's best candidates. */
  identifier: string;
  answers: string[];
  /** The releases read and answered at; the cord runs from the earlier (`lo`) to the later (`hi`). */
  from: number;
  to: number;
  lo: number;
  hi: number;
  /** The journey's steps, counted and in words as on every page. */
  steps: number;
  stepsText: string;
  plies: Ply[];
  knots: Knot[];
  sleeves: Sleeve[];
  /** Steps into, through or out of another database (an entry from an id that is not an Ensembl gene id, each step of
   *  a bridge, a final step to the database asked), and bridges taken. */
  external: number;
  bridges: number;
}

export interface Cords {
  cords: Cord[];
  first: number;
  last: number;
  /** The first release of each later assembly. */
  changes: number[];
  /** Every tenth release between the first and the last. */
  ticks: number[];
}

/** The answers of a showcase whose paths are the most convoluted (lib/path/steps.ts, `convolution`: the one measure
 *  of every page), at most `most`, each once. */
export function convolutedAnswers(showcase: ShowcaseResponse, most: number): ConversionResult[] {
  const unique = new Map<string, ConversionResult>();
  for (const item of [...showcase.cases, ...showcase.journeys]) {
    const r = item.result;
    if (r?.path?.steps.length && !unique.has(r.query_id)) unique.set(r.query_id, r);
  }
  return byConvolution([...unique.values()], (r) => r).slice(0, most);
}

/** The release a step is taken at: between the two releases of a step of the history, else its own. */
function stepAt(s: PathStep): number | null {
  if (s.old_release !== null && s.new_release !== null) return (s.old_release + s.new_release) / 2;
  return s.release ?? s.new_release ?? s.old_release;
}

/** The releases at which an answer's path takes its steps, each once, in order (whole releases: a step of the
 *  history at its new release). */
export function stepReleases(r: ConversionResult): number[] {
  const out = new Set<number>();
  for (const s of r.path?.steps ?? []) {
    const release = s.new_release ?? s.release ?? s.old_release;
    if (release !== null && s.source !== null) out.add(release);
  }
  return [...out].sort((a, b) => a - b);
}

/** An Ensembl gene id, with its version or without. */
const geneKind = (kind: string | undefined) => kind === "ensembl_gene" || kind === "base_ensembl_gene";

/** The gene ids (without their versions) an answer's path passes. */
export function pathGenes(r: ConversionResult): Set<string> {
  return new Set((r.path?.nodes ?? []).filter((n) => geneKind(n.kind)).map((n) => stableId(n.id)));
}

const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";

/** A step of the history's knot: a split or merge first, then a change of assembly, then a change of id; a new version
 *  of the same id (or Ensembl's mapping of a gene to itself) is a grain. */
export function knotKind(s: PathStep): KnotKind {
  if (s.splits > 0 || s.merges > 0) return KNOT.fan;
  if (isHandoff(s)) return KNOT.handoff;
  if (s.source !== null && stableId(s.source) !== stableId(s.target)) return KNOT.change;
  return KNOT.version;
}

/** Runs of whole releases joined where they touch. */
function joined(runs: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...runs].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The plies of a best path: per stable id, in the order the walk meets it, the releases at which the versions it
 *  passes are active, clipped to the cord; then each given a slot so that plies that run at once never share one. */
export function pliesOf(r: ConversionResult, steps: readonly PathStep[], lo: number, hi: number): Ply[] {
  const nodes = new Map((r.path?.nodes ?? []).map((n) => [n.id, n]));
  const order: string[] = [];
  const runs = new Map<string, [number, number][]>();
  for (const id of steps.flatMap((s) => [s.source, s.target])) {
    const node = id === null ? undefined : nodes.get(id);
    if (!node || !geneKind(node.kind)) continue;
    const key = stableId(node.id);
    if (!runs.has(key)) {
      order.push(key);
      runs.set(key, []);
    }
    // A version-less id names the gene, not a version the path passes: it adds no releases.
    if (node.kind === "ensembl_gene") for (const [a, b] of node.active) runs.get(key)?.push([a, b ?? hi]);
  }
  const plies: Ply[] = [];
  order.forEach((id, i) => {
    for (const [a, b] of joined(runs.get(id) ?? [])) {
      const from = Math.max(lo, a - 0.5);
      const to = Math.min(hi, b + 0.5);
      if (to > from) plies.push({ id, from, to, slot: 0, slots: 1, tone: (i % 2) as 0 | 1 });
    }
  });
  return slotted(plies);
}

/** Plies that run at once take different slots (the first free one, by where they begin); every ply of a cord twists
 *  among as many slots as the most that run at once. */
function slotted(plies: Ply[]): Ply[] {
  const ends: number[] = [];
  for (const p of [...plies].sort((a, b) => a.from - b.from)) {
    const free = ends.findIndex((end) => end <= p.from);
    p.slot = free < 0 ? ends.length : free;
    ends[p.slot] = p.to;
  }
  const slots = Math.max(1, ends.length);
  for (const p of plies) p.slots = slots;
  return plies;
}

/** The lengths of the external hue of a best path, and the steps into, through or out of another database: an entry
 *  from an id that is not an Ensembl gene id (an entry from a gene id without its version continues its ply), each
 *  bridge (its step out of Ensembl and its steps back in, one length over their releases), a final step to the
 *  database asked. */
export function sleevesOf(r: ConversionResult, steps: readonly PathStep[]): { sleeves: Sleeve[]; external: number } {
  const kinds = new Map((r.path?.nodes ?? []).map((n) => [n.id, n.kind]));
  const sleeves: Sleeve[] = [];
  let external = 0;
  let bridge: Sleeve | null = null;
  for (const s of steps) {
    const at = s.release ?? s.new_release ?? s.old_release;
    if (s.kind === "bridge_near" || (s.kind === "bridge_far" && bridge)) {
      external++;
      if (at === null) continue;
      if (!bridge) {
        bridge = { from: at, to: at, end: null };
        sleeves.push(bridge);
      }
      bridge.from = Math.min(bridge.from, at);
      bridge.to = Math.max(bridge.to, at);
      continue;
    }
    bridge = null;
    if (s.kind === "bridge_far") external++;
    else if (s.kind === "entry" && !geneKind(kinds.get(s.source ?? ""))) {
      external++;
      if (at !== null) sleeves.push({ from: at, to: at, end: "query" });
    } else if (s.kind === "final") {
      external++;
      if (at !== null) sleeves.push({ from: at, to: at, end: "answer" });
    }
  }
  return { sleeves, external };
}

/** One answer as a cord over the graph's releases `first` to `last`. */
export function cordOf(r: ConversionResult, first: number, last: number): Cord {
  const steps = journeySteps(r);
  const clip = (v: number) => Math.min(last, Math.max(first, v));
  const at = steps.map(stepAt).filter((v): v is number => v !== null);
  const from = clip(r.from_release ?? at[0] ?? first);
  const to = clip(r.to_release);
  const lo = Math.min(from, to, ...at.map(clip));
  const hi = Math.max(from, to, ...at.map(clip));
  const knots: Knot[] = [];
  for (const s of steps) {
    const place = stepAt(s);
    if (!isHistory(s) || place === null) continue;
    knots.push({ at: clip(place), kind: knotKind(s), splits: s.splits, merges: s.merges });
  }
  const { sleeves, external } = sleevesOf(r, steps);
  return {
    identifier: r.query_id,
    answers: r.candidates.filter((c) => c.best).map((c) => c.target),
    from,
    to,
    lo,
    hi,
    steps: steps.length,
    stepsText: journeyStepsText(r),
    plies: pliesOf(r, steps, lo, hi),
    knots,
    sleeves,
    external,
    bridges: steps.filter((s) => s.kind === "bridge_near").length,
  };
}

/** The `most` most convoluted answers of a showcase as cords over the graph's releases (`span`: its first and last
 *  release and the first release of each later assembly), most convoluted first. */
export function cordsOf(
  showcase: ShowcaseResponse,
  most: number,
  span: { first: number; last: number; changes: readonly number[] },
): Cords {
  const { first, last } = span;
  const ticks: number[] = [];
  for (let r = Math.ceil((first + 1) / 10) * 10; r < last; r += 10) ticks.push(r);
  return {
    cords: convolutedAnswers(showcase, most).map((r) => cordOf(r, first, last)),
    first,
    last,
    changes: span.changes.filter((c) => c > first && c <= last),
    ticks,
  };
}

/** What the cords add up to, for the sentence a screen reader reads: knots by kind, grains, the other ids of splits and
 *  merges, the steps into or through another database. */
export function cordCounts(model: Cords) {
  const knots = model.cords.flatMap((c) => c.knots);
  const count = (kind: KnotKind) => knots.filter((k) => k.kind === kind).length;
  return {
    fans: count(KNOT.fan),
    handoffs: count(KNOT.handoff),
    changes: count(KNOT.change),
    versions: count(KNOT.version),
    others: knots.reduce((n, k) => n + (k.kind === KNOT.fan ? k.splits + k.merges : 0), 0),
    external: model.cords.reduce((n, c) => n + c.external, 0),
  };
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far the cords keep from the words, and the least room they are drawn in (CSS px). */
const GAP = 48;
const BESIDE = 280;
const LEAST = { width: 200, height: 150 } as const;

/** The room the cords hang in (CSS px of the hero), inside the content column `column` and above the caption: right of
 *  every block of the words where that leaves at least 280 px, from the hero's top; else under the words, across the
 *  column. Null where neither leaves room for cords worth drawing. */
export function cordsRoom(
  width: number,
  height: number,
  words: readonly Rect[],
  caption: Rect | null,
  column: { left: number; right: number },
): Rect | null {
  const foot = Math.min(height, caption?.top ?? height) - 12;
  const top = Math.max(16, height * 0.04);
  const right = Math.min(width - 16, column.right);
  const besideLeft = Math.max(column.left, ...words.map((w) => w.right + GAP));
  if (right - besideLeft >= BESIDE && foot - top >= LEAST.height) return { left: besideLeft, top, right, bottom: foot };
  const under = Math.max(top, ...words.map((w) => w.bottom + 8));
  const left = Math.max(16, column.left);
  if (right - left >= LEAST.width && foot - under >= LEAST.height) return { left, top: under, right, bottom: foot };
  return null;
}

/** Where everything stands (CSS px): the line the cords hang from (`line`, from `scale` to `end`); the release scale
 *  (its line at `scale`, its labels right-aligned at `labels`); the first release at `y0`, `k` px a release; each
 *  cord's x; the width of a cord's rope and the size of a knot. */
export interface CordsLayout {
  room: Rect;
  line: number;
  end: number;
  scale: number;
  labels: number;
  y0: number;
  k: number;
  x: number[];
  spacing: number;
  rope: number;
  knot: number;
}

/** Room kept above the first release (for the line and for answer rings at the top) and under the last. */
const HEAD = 30;
const FOOT = 16;
const PAD = 12;

/** The layout of `model` in `room`, its scale's labels `labelWidth` px wide: the scale at the room's left, the cords
 *  spread evenly right of it (at most 48 px apart, the group centred where the room is wider). */
export function cordsLayout(model: Cords, room: Rect, labelWidth: number): CordsLayout {
  const n = Math.max(1, model.cords.length);
  const y0 = room.top + HEAD;
  const k = Math.max(1, (room.bottom - FOOT - y0) / Math.max(1, model.last - model.first));
  // Right of the last cord, room for its threads and its sway (the line ends there).
  const spacing = Math.min(48, (room.right - room.left - labelWidth - 22 - PAD) / n);
  const width = labelWidth + 22 + spacing * n + PAD;
  const left = room.left + Math.max(0, (room.right - room.left - width) / 2);
  const labels = left + labelWidth;
  const scale = labels + 8;
  const x = model.cords.map((_, j) => scale + 14 + spacing * (j + 0.5));
  return {
    room,
    line: room.top + 6,
    end: Math.min(room.right - 1, scale + 14 + spacing * n + PAD / 2),
    scale,
    labels,
    y0,
    k,
    x,
    spacing,
    rope: Math.min(3.4, Math.max(2.2, 0.11 * spacing)),
    knot: Math.min(5.2, Math.max(2.6, 0.55 * k)),
  };
}

/** The y of a release (CSS px). */
export const yOf = (layout: CordsLayout, model: Cords, release: number) =>
  layout.y0 + (release - model.first) * layout.k;

/** The cord nearest the pointer (within 120 CSS px across, between the line and the foot of the room), or -1. */
export function nearestCord(layout: CordsLayout, point: { x: number; y: number }): number {
  if (point.y < layout.line - 8 || point.y > layout.room.bottom + 8) return -1;
  let best = -1;
  let distance = 120;
  layout.x.forEach((x, j) => {
    const d = Math.abs(x - point.x);
    if (d < distance) {
      distance = d;
      best = j;
    }
  });
  return best;
}

/** Where the card naming a cord stands (its top-left, CSS px): beside the cord at the pointer's height, on the side
 *  with room, inside the room and right of the scale; moved up or down, where it would cover a label or a word
 *  (`avoid`), to the nearest place that covers none. */
export function cardPlace(
  layout: CordsLayout,
  j: number,
  point: { x: number; y: number },
  card: { width: number; height: number },
  avoid: readonly Rect[],
): { x: number; y: number } {
  const x0 = layout.x[j] ?? point.x;
  const room = layout.room;
  const minX = layout.scale + 6;
  const right = x0 + 14;
  const left = x0 - 14 - card.width;
  const x =
    right + card.width <= room.right || left < minX ? Math.max(minX, Math.min(right, room.right - card.width)) : left;
  const clampY = (y: number) => Math.max(room.top, Math.min(room.bottom - card.height, y));
  const hits = (y: number) =>
    avoid.some((a) => x < a.right && x + card.width > a.left && y < a.bottom && y + card.height > a.top);
  const start = clampY(point.y - card.height / 2);
  for (let d = 0; d <= room.bottom - room.top; d += 4)
    for (const y of [start - d, start + d]) if (y === clampY(y) && !hits(y)) return { x, y };
  return { x, y: start };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The words of the card that names a cord, short: the id asked for; its answer (the first, and how many more), its
 *  releases, its steps, and the other ids its splits and merges passed on, where there are any. */
export function cordWords(cord: Cord): { title: string; line: string } {
  const n = cord.answers.length;
  const answer =
    n === 0 ? "no answer" : n === 1 ? (cord.answers[0] ?? "") : `${cord.answers[0] ?? ""} +${String(n - 1)}`;
  const others = cord.knots.reduce((s, k) => s + (k.kind === KNOT.fan ? k.splits + k.merges : 0), 0);
  const parts = [`→ ${answer}`, `${String(cord.from)}→${String(cord.to)}`, cord.stepsText];
  if (others) parts.push(plural(others, "other id"));
  return { title: cord.identifier, line: parts.join(" · ") };
}

/** The sentence a screen reader reads for the cords (at most 120 words): what hangs where, the marks counted from the
 *  showcase's answers, the journey this visit follows, and where it comes from. */
export function cordsSentence(
  model: Cords,
  words: { name: string; assemblies: ReadonlyMap<number, string>; endpoint: string; visit: number | null },
): string {
  const c = cordCounts(model);
  const changes = model.changes.map((r) => `${words.assemblies.get(r) ?? "an assembly"} at ${String(r)}`).join(", ");
  const visit = words.visit === null ? undefined : model.cords[words.visit];
  const answer = visit ? (cordWords(visit).line.split(" · ")[0]?.slice(2) ?? "") : "";
  return [
    `${String(model.cords.length)} cords hang from one line: the most convoluted answers of the ${words.name} showcase, the most convoluted first, over Ensembl ${String(model.first)} at the top to ${String(model.last)} at the foot${changes ? `; hairlines mark ${changes}` : ""}.`,
    `Each cord twists a ply for each gene id of its best path and marks each step: ${plural(c.fans, "knot")} where Ensembl's mapping splits or merges, threads for their ${plural(c.others, "other id")}; ${plural(c.handoffs, "knot")} across an assembly change; ${plural(c.changes, "knot")} to another id; ${plural(c.versions, "grain")} for new versions; ${plural(c.external, "step")} through another database, in green.`,
    "Rings mark each id asked for and each answer.",
    visit ? `This visit follows ${visit.identifier} to ${answer}, ${visit.stepsText}.` : "",
    `From ${words.endpoint}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
