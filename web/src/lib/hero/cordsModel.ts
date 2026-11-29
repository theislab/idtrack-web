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
import { crossesAssembly } from "../path/assembly";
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
 *  cord's twist: its slot among `slots` plies that run at once, and its tone (the plies alternate two undyed inks in
 *  the order the walk meets them, the answer's id in the deeper). */
interface Ply {
  id: string;
  from: number;
  to: number;
  slot: number;
  slots: number;
  tone: 0 | 1;
}

/** A knot (or grain) at a release: between the two releases of a step of the history, its kind, and the other ids
 *  Ensembl's mapping passed the earlier id to (`splits`) and merged into the later one (`merges`). */
interface Knot {
  at: number;
  kind: KnotKind;
  splits: number;
  merges: number;
}

/** A length of the external hue: releases `from` to `to`; `end`: anchored at the cord's end read (`query`) or
 *  answered (`answer`), where it runs inward from it, else centred on its releases. */
interface Sleeve {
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

/** An Ensembl gene id, with its version or without. */
const geneKind = (kind: string | undefined) => kind === "ensembl_gene" || kind === "base_ensembl_gene";

/** The gene ids (without their versions) an answer's path passes. */
export function pathGenes(r: ConversionResult): Set<string> {
  return new Set((r.path?.nodes ?? []).filter((n) => geneKind(n.kind)).map((n) => stableId(n.id)));
}

const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";

/** A step of the history's knot: a split or merge first, then a change of assembly, then a change of id; a new version
 *  of the same id (or Ensembl's mapping of a gene to itself) is a grain. */
function knotKind(s: PathStep): KnotKind {
  if (s.splits > 0 || s.merges > 0) return KNOT.fan;
  if (crossesAssembly(s)) return KNOT.handoff;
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
function pliesOf(r: ConversionResult, steps: readonly PathStep[], lo: number, hi: number): Ply[] {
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
      // The answer's id (the last the walk meets) in the deeper ink, the others alternating back from it.
      const tone = ((order.length - 1 - i) % 2) as 0 | 1;
      if (to > from) plies.push({ id, from, to, slot: 0, slots: 1, tone });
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
function sleevesOf(r: ConversionResult, steps: readonly PathStep[]): { sleeves: Sleeve[]; external: number } {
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

/** The rope (CSS px): each ply a yarn 2.2 px wide; a cord 3, 4.4 or 6.6 px wide where one, two or three plies run at
 *  once (a single ply is one spun yarn; two or three wind round each other); the primary cord a rope of three strands
 *  5 px thick. Width is the count of the ids alive at that release, so it never changes with focus. */
export const ROPE = { yarn: 2.2, widths: [3, 4.4, 6.6], primary: 5 } as const;

/** A cord's width where `plies` plies run at once (three at most are drawn). */
export const ropeWidth = (plies: number) => ROPE.widths[Math.min(3, Math.max(1, plies)) - 1] ?? ROPE.widths[0];

/** The lay: one turn of a rope is one release where a release is at least 9 px tall, else two releases where two are,
 *  else five; the hatch of a single yarn has the same pitch. */
export function releasesPerTurn(k: number): number {
  if (k >= 9) return 1;
  return 2 * k >= 9 ? 2 : 5;
}

/** The primary cord: it sags as a catenary by 3.2 % of its span; tied off at the left in a loop with a 28 px tail; at
 *  the right it runs over its point of hang and hangs 40 px. The release scale begins 12 px under its lowest point. */
export const PRIMARY = { sag: 0.032, tail: 28, hang: 40, below: 12 } as const;

/** The air: a wave crosses the cords from left to right every 9 s; a cord's offset across grows with the square of its
 *  distance from its tie, at its foot at most 15 px (and never more than 0.55 of the pitch between two cords) for a
 *  cord as long as the room, and is divided by 1 + knots / 6 (a cord with more knots is heavier). */
export const SWAY = { most: 15, share: 0.55, period: 9, heavy: 6 } as const;

/** The pointer's breath: cords within 80 px of it lean away by at most 10 px (across only). */
export const LEAN = { reach: 80, most: 10 } as const;

/** The least pitch between two cords (CSS px): where the room gives less, the most convoluted that fit are drawn. */
export const LEAST_PITCH = 18;

/** The length of a loose thread (CSS px): a subsidiary 14 to 30, an end thread 10 to 22, from a hash of what it is. */
export const THREAD = { subsidiary: [14, 30], end: [10, 22] } as const;

/** Room kept at the foot under the last release: the longest end thread, its frayed tip and its shadow. */
const FOOT = 34;
/** Room kept between the scale's labels and the primary cord's tie, and between the tie and the first cord. */
const TIE = 10;
const FIRST = 30;

/** A hash of a string in [0, 1) (FNV-1a): the layout's free lengths, the same at every size and on every visit. */
export function hash01(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

/** Which cords are drawn in a room `width` px wide (the room's own width, less the scale's labels): all where the
 *  pitch is at least 18 px; else the most convoluted that fit, the journey this visit follows (`visit`, its place
 *  among the cords) always among them, in the last place where it would not be. Indices into `model.cords`. */
export function cordsChosen(model: Cords, width: number, visit: number | null): number[] {
  const n = model.cords.length;
  const fit = Math.max(1, Math.min(n, Math.floor(width / LEAST_PITCH)));
  const chosen = Array.from({ length: fit }, (_, j) => j);
  if (visit !== null && visit >= fit && visit < n) chosen[fit - 1] = visit;
  return chosen;
}

/** Where everything stands (CSS px). The primary cord hangs from `primary.left` to `primary.right` at `primary.top`,
 *  sagging to `primary.lowest`; its right end hangs to `primary.end`. The release scale has its line at `scale` and its
 *  labels right-aligned at `labels`; the first release stands at `y0`, `k` px a release; one turn of the lay is `turn`
 *  releases (`pitch` px). `chosen` are the cords drawn (indices into the model), `x[i]` and `ties[i]` the place of the
 *  i-th of them along the primary cord and the height it is tied at; `sway` the most a cord's foot moves across. */
export interface CordsLayout {
  room: Rect;
  reach: number;
  primary: { left: number; right: number; top: number; sag: number; lowest: number; end: number };
  scale: number;
  labels: number;
  y0: number;
  k: number;
  turn: number;
  pitch: number;
  chosen: number[];
  x: number[];
  ties: number[];
  spacing: number;
  /** The most a cord's foot moves across with the air, for a cord `longest` px long (a cord as long as the room). */
  sway: number;
  longest: number;
}

/** The height of the primary cord at `x` (CSS px): a catenary through its two points of hang with its sag. */
export function primaryAt(layout: Pick<CordsLayout, "primary">, x: number): number {
  const { left, right, top, sag } = layout.primary;
  const half = (right - left) / 2;
  if (half <= 0 || sag <= 0) return top;
  const a = catenaryParameter(half, sag);
  const mid = (left + right) / 2;
  const u = Math.max(-half, Math.min(half, x - mid));
  return top + sag - a * (Math.cosh(u / a) - 1);
}

/** The catenary's parameter `a` for a half span and a sag: `a (cosh(half / a) - 1) = sag`, by bisection. */
function catenaryParameter(half: number, sag: number): number {
  let lo = 1e-3;
  let hi = 1e7;
  for (let i = 0; i < 80; i++) {
    const a = Math.sqrt(lo * hi);
    if (a * (Math.cosh(Math.min(700, half / a)) - 1) > sag) lo = a;
    else hi = a;
  }
  return Math.sqrt(lo * hi);
}

/** The layout of `model` in `room`, its scale's labels `labelWidth` px wide, the picture reaching `reach` at most (the
 *  primary cord's hanging end): the scale at the room's left, the primary cord from beside it to the reach, the cords
 *  spread evenly under it (at most 48 px apart, the group centred where the room is wider). */
export function cordsLayout(
  model: Cords,
  room: Rect,
  labelWidth: number,
  options: { reach?: number; visit?: number | null } = {},
): CordsLayout {
  const reach = Math.max(room.right, options.reach ?? room.right);
  const labels = room.left + labelWidth;
  const scale = labels + 8;
  const top = room.top + 14;
  const left = scale + TIE;
  const end = reach - 3;
  const right = end - 6;
  const sag = PRIMARY.sag * Math.max(0, right - left);
  const lowest = top + sag;
  const y0 = lowest + PRIMARY.below;
  const k = Math.max(1, (room.bottom - FOOT - y0) / Math.max(1, model.last - model.first));
  const turn = releasesPerTurn(k);
  // The cords' band: right of the tie and its tail, short of the column's edge by the sway, a knot's threads and its
  // shadow at rest (the sway as the pitch first found allows it).
  const from = left + FIRST;
  const band = (sway: number) => Math.min(room.right - 4, reach - sway - 26) - from;
  const estimate = Math.min(48, band(SWAY.most) / Math.max(1, Math.min(model.cords.length, Math.floor(band(SWAY.most) / LEAST_PITCH))));
  const sway = Math.min(SWAY.most, SWAY.share * estimate);
  const to = from + band(sway);
  const chosen = cordsChosen(model, to - from, options.visit ?? null);
  const n = Math.max(1, chosen.length);
  const spacing = Math.min(48, (to - from) / n);
  const start = from + Math.max(0, (to - from - spacing * n) / 2);
  const x = chosen.map((_, i) => start + spacing * (i + 0.5));
  const layout: CordsLayout = {
    room,
    reach,
    primary: { left, right, top, sag, lowest, end },
    scale,
    labels,
    y0,
    k,
    turn,
    pitch: turn * k,
    chosen,
    x,
    ties: [],
    spacing,
    sway,
    longest: Math.max(1, room.bottom - top),
  };
  layout.ties = x.map((v) => primaryAt(layout, v));
  return layout;
}

/** The most the foot of a cord `length` px below its tie moves across with the air (before its weight): with the
 *  square of its length. */
export function swayMost(layout: Pick<CordsLayout, "sway" | "longest">, length: number): number {
  return layout.sway * Math.min(1, Math.max(0, length) / layout.longest) ** 2;
}

/** The y of a release (CSS px). */
export const yOf = (layout: CordsLayout, model: Cords, release: number) =>
  layout.y0 + (release - model.first) * layout.k;

/** The cord nearest the pointer (within 120 CSS px across, between the line and the foot of the room), or -1; an index
 *  into `model.cords`. */
export function nearestCord(layout: CordsLayout, point: { x: number; y: number }): number {
  if (point.y < layout.primary.top - 8 || point.y > layout.room.bottom + 8) return -1;
  let best = -1;
  let distance = 120;
  layout.x.forEach((x, i) => {
    const d = Math.abs(x - point.x);
    if (d < distance) {
      distance = d;
      best = layout.chosen[i] ?? -1;
    }
  });
  return best;
}

/** Where the card naming cord `j` (an index into `model.cords`) stands (its top-left, CSS px): beside the cord at the
 *  pointer's height, on the side with room, inside the room and right of the scale; moved up or down, where it would
 *  cover a label or a word (`avoid`), to the nearest place that covers none. */
export function cardPlace(
  layout: CordsLayout,
  j: number,
  point: { x: number; y: number },
  card: { width: number; height: number },
  avoid: readonly Rect[],
): { x: number; y: number } {
  const x0 = layout.x[layout.chosen.indexOf(j)] ?? point.x;
  const room = layout.room;
  const minX = layout.scale + 6;
  const right = x0 + 18;
  const left = x0 - 18 - card.width;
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

/** The lay in words: "one turn: one release" (or two, or five). */
export const layWords = (turn: number) => `one turn: ${turn === 1 ? "one release" : `${String(turn)} releases`}`;

/** The cords' claim: "The 18 most convoluted answers"; where fewer fit, "The 12 most convoluted answers", or, where
 *  the journey this visit follows takes the last place, "12 of the most convoluted answers" (`chosen`: the cords
 *  drawn, indices into the model). */
export function cordsClaim(chosen: readonly number[]): string {
  const n = chosen.length;
  return chosen.every((j, i) => j === i)
    ? `The ${String(n)} most convoluted answers`
    : `${String(n)} of the most convoluted answers`;
}

/** What the caption's "More" says of the cords: what hangs, the lay's pitch, and which lengths are layout. */
export function cordsMore(layout: Pick<CordsLayout, "turn" | "chosen">, model: Cords, visit: number | null): string {
  const few = layout.chosen.length < model.cords.length;
  const order = few
    ? ` Here ${String(layout.chosen.length)} fit: the most convoluted${visit !== null && visit >= layout.chosen.length ? ", and this visit's" : ""}.`
    : "";
  return [
    `Each cord is one answer of the showcase, hung from the primary cord in the order of convolution, the most convoluted at the left.${order}`,
    `Its plies are the gene ids of its best path; the lay is the release scale, ${layWords(layout.turn)}.`,
    "Slubs are new versions, knots changes of id, three wraps a split or merge with a loose thread for each other id; whipping is another database; the end frays into one thread for each answer.",
    "The sag, the sway and the lengths of the loose threads are layout; every mark stands at the height of its release.",
  ].join(" ");
}

/** The sentence a screen reader reads for the cords (at most 120 words): what hangs where, the lay, the marks counted
 *  from the answers drawn, the journey this visit follows, and where it comes from. */
export function cordsSentence(
  model: Cords,
  words: {
    name: string;
    assemblies: ReadonlyMap<number, string>;
    endpoint: string;
    visit: number | null;
    /** The cords drawn (indices into the model; all where not given) and the lay's releases a turn. */
    chosen?: readonly number[] | undefined;
    turn?: number | undefined;
  },
): string {
  const chosen = words.chosen ?? model.cords.map((_, j) => j);
  const drawn = { ...model, cords: chosen.flatMap((j) => model.cords[j] ?? []) };
  const c = cordCounts(drawn);
  const changes = model.changes.map((r) => `${words.assemblies.get(r) ?? "an assembly"} at ${String(r)}`).join(", ");
  const visit = words.visit === null ? undefined : model.cords[words.visit];
  const answer = visit ? (cordWords(visit).line.split(" · ")[0]?.slice(2) ?? "") : "";
  const claim = cordsClaim(chosen);
  return [
    `${claim} of the ${words.name} showcase hang from one rope, the most convoluted at the left, Ensembl ${String(model.first)} at the top to ${String(model.last)} at the foot${changes ? `; hairlines mark ${changes}` : ""}.`,
    `Each cord's plies are its best path's gene ids, ${layWords(words.turn ?? 1)}: ${plural(c.fans, "knot")} of three wraps where Ensembl's mapping splits or merges, threads for ${plural(c.others, "other id")}; ${plural(c.handoffs, "tie")} at an assembly change; ${plural(c.changes, "knot")} to another id; ${plural(c.versions, "slub")} for new versions; ${plural(c.external, "step")} through another database, whipped in green.`,
    "Rings mark the ids asked for; each end frays into its answers.",
    visit ? `The journey this visit follows is ${visit.identifier} to ${answer}, ${visit.stepsText}.` : "",
    `From ${words.endpoint}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
