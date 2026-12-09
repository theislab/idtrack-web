// The layout of a path drawing (DESIGN.md, "The path drawing"): every mark of one answer's lineage placed at one of
// three scales, pure, so that what is drawn is what the tests measure. Time runs left to right on the elastic rule
// (lib/path/elastic.ts); each lane is a level thread; a step between two ids parts the thread by one curve whose
// middle is the step's knot; the ends are the open mark read and the filled square of the answer. The miniature draws
// the walk's sequence (a slot a marked place) without labels, fans, candidates, assemblies or a rule; the row adds the
// assemblies, the frames of a crossing and up to three loose ends a side; the full figure adds every label, the counts,
// the candidates and its own rule. Labels are placed by one rule: a lane's id before its thread on its own line, never
// dropped (the lanes part further where a fan would touch it); every other label in its order of priority, left out
// where it would touch a label, a line or a mark already placed. A phone's full figure runs down the page
// (lib/path/layoutDown.ts).
import type { Band } from "../../components/figure/releases";
import { textWidth } from "../../components/figure/labels";
import {
  DOWN_QUIET,
  DOWN_RULE,
  elastic,
  FULL_RULE,
  markedReleases,
  PITCH_FLOOR,
  ROW_RULE,
  slots,
  type Elastic,
} from "./elastic";
import {
  boxAround,
  curve,
  curveAngle,
  curvePoints,
  f,
  grow,
  lineTouches,
  overlaps,
  snap,
  type Box,
  type Point,
} from "./geometry";
import type { GeneLife, KnotKind, Lineage, LineageCandidate, LineageKnot, Place } from "./lineage";

export type PathScale = "mini" | "row" | "full";

/** The widest frame of a phone's plate (`ruleSpan`'s): a full drawing narrower runs down the page. */
export const PHONE_FRAME = 641 - 32;

/** The sizes of the marks at each scale (DESIGN.md, the marks), px. */
export const DIM = {
  mini: { lane: 4, pad: 5, thread: 1.5, disc: 3, ring: 2.5, square: 6, tick: 7, tickWidth: 1.5, loop: 7, diamond: 0 },
  row: { lane: 6, pad: 8, thread: 1.5, disc: 3.5, ring: 3, square: 6, tick: 7, tickWidth: 1.5, loop: 7, diamond: 7.5 },
  full: { lane: 24, pad: 12, thread: 3, disc: 4.5, ring: 4, square: 8, tick: 11, tickWidth: 2, loop: 10, diamond: 8.5 },
} as const;

/** The fans of loose ends: how far a loose end reaches, its level tail, the first one's distance from the lane, the
 *  pitch between them, and how many are drawn a side. */
const FAN = {
  row: { reach: 9, tail: 6, first: 4, pitch: 4, cap: 3 },
  full: { reach: 30, tail: 12, first: 12, pitch: 5, cap: 6 },
} as const;

/** The candidates' rows (full): 12 px apart, at most six drawn, and the room their ranks and ids take beside the
 *  answer on a walk forward. */
const CANDIDATE_PITCH = 12;
export const CANDIDATE_CAP = 6;
const CANDIDATE_ROOM = 176;

/** The drawings' text (11 px): the box a line of it takes above and below its baseline, and the baseline's place
 *  under a lane's y (0.35 em). */
const TEXT = 11;
const ASCENT = 8;
const DESCENT = 2.5;
const BASELINE = 0.35 * TEXT;

export type LabelRole = "lane" | "name" | "through" | "count" | "candidate" | "rank" | "more" | "version" | "rule";

export interface DrawnLabel {
  key: string;
  role: LabelRole;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  face: "mono" | "sans";
  strong: boolean;
  box: Box;
  /** The knot or lane it names. */
  knot: string | null;
  lane: number | null;
}

export interface DrawnKnot {
  key: string;
  kind: KnotKind;
  x: number;
  y: number;
  /** The thread's angle at the knot (radians; a replacement's tick stands across its curve). */
  angle: number;
  /** A step across an assembly change: framed by the open diamond. */
  framed: boolean;
  /** The loop's half-width. */
  loopHalf: number;
  /** Its place along the walk (0 the release read). */
  walk: number;
  box: Box;
  /** The lanes it stands on (the earlier and the later). */
  lanes: [number, number];
  source: LineageKnot;
}

export interface DrawnPiece {
  d: string;
  /** A bridge: the dashed curve. */
  dashed: boolean;
  /** Drawn at the followed path's weight (a tie's path is lighter after it parts). */
  strong: boolean;
  /** Its place along the walk. */
  order: number;
  points: Point[];
  /** A gene's last release: the cap across its thread's end (a life, not a path). */
  cap?: boolean;
}

export interface DrawnLoose {
  d: string;
  knot: string;
  side: "out" | "in";
  j: number;
  points: Point[];
}

export interface DrawnCandidate {
  index: number;
  rank: number;
  tie: boolean;
  d: string;
  /** The open square (a tie's filled) at the release answered, on its row. */
  x: number;
  y: number;
  from: string;
  points: Point[];
}

export interface DrawnFold {
  a: number;
  b: number;
  count: number;
  x: number;
  /** The threads it cuts (their y): the path's, marked by the break's two strokes. */
  ys: number[];
  /** The candidates' threads it cuts: the gap of the ground alone, no strokes (the context stays calm). */
  quiet: number[];
}

export interface DrawnRule {
  y: number;
  /** The hairline's parts (cut at each fold). */
  parts: [number, number][];
  ticks: { x: number; long: boolean }[];
  numbers: DrawnLabel[];
  /** The folds' marks on the rule, and their counts. */
  folds: { x: number; count: DrawnLabel | null }[];
  /** The busy releases (for a row of years). */
  releases: number[];
  yearsY: number;
}

export interface DrawnAssembly {
  x: number;
  y0: number;
  y1: number;
  name: DrawnLabel | null;
  /** The stretches left out behind lanes' ids that stand across it. */
  cuts?: [number, number][];
}

export interface PathLayout {
  scale: PathScale;
  width: number;
  height: number;
  /** The rule's pitch of a busy release (a slot in the miniature). */
  pitch: number;
  tight: boolean;
  lanes: { y: number; x0: number; x1: number }[];
  /** The walk, in its order: solid runs and dashed bridges. */
  pieces: DrawnPiece[];
  /** The whole walk as one line, the pen's route (from the release read to the answer). */
  track: string;
  knots: DrawnKnot[];
  loose: DrawnLoose[];
  candidates: DrawnCandidate[];
  labels: DrawnLabel[];
  folds: DrawnFold[];
  rule: DrawnRule | null;
  assemblies: DrawnAssembly[];
  /** What is not drawn, counted: the loose ends of each knot (beyond those drawn) and the candidates. */
  counted: { loose: Record<string, { out: number; in: number }>; candidates: number; steps: number };
  elastic: Elastic | null;
  /** A phone's full drawing runs down the page: its rule stands at the left (`down`). */
  down: DownRule | null;
}

/** The rule of a drawing that runs down the page: a hairline at `x`, cut at each fold, a tick a busy release to its
 *  left, the releases' numbers left of the ticks. */
export interface DownRule {
  x: number;
  parts: [number, number][];
  ticks: { y: number; long: boolean }[];
  numbers: DrawnLabel[];
  folds: { y: number; count: DrawnLabel | null }[];
  /** The places of the years of its first and last release (each under its release's number, or over it where the
   *  next number stands there): a rule down the page is dated at its two ends as a rule across is. */
  years: { release: number; x: number; y: number }[];
}

export interface LayoutOptions {
  scale: PathScale;
  /** The drawing's width, px (its svg's). */
  width: number;
  /** The miniature's height, px (its box's). */
  height?: number;
  /** Where the rule runs in the drawing (row and full): its start and end; the room before it is the gutter. */
  x0?: number;
  x1?: number;
  /** Labels drawn (always at full; at row scale on the row lit or in focus). */
  labels?: boolean;
  /** The assemblies of the graph (their names and releases); without them, the assemblies the path crosses. */
  bands?: readonly Band[] | undefined;
  /** Every candidate drawn ("Draw all"), not the first six. */
  allCandidates?: boolean;
  /** The rule drawn (full; a row on a plate shares the plate's). */
  rule?: boolean;
  /** A rule the drawing shares with others on one plate (`plateRule`), and the kinds of mark it leaves out to hold
   *  it. */
  shared?: PlateRule;
  /** The device's pixel ratio: lines placed on whole device pixels. */
  dpr?: number;
}

const ENSEMBL_LANE = /^(ENS[A-Z]*?G)(\d+)$/;

/** A lane's id cut to fit the plate (DESIGN.md, labels, rule 1): its prefix, then its last seven digits and its
 *  version ("ENSG…0270834.1"). */
function cutLaneId(label: string): string {
  const [stable, version] = label.split(/(?=\.\d+$)/);
  const m = ENSEMBL_LANE.exec(stable ?? "");
  if (!m) return label;
  return `${m[1] ?? ""}…${(m[2] ?? "").slice(-7)}${version ?? ""}`;
}

/** How far a mark's ring reaches past its box when it is pointed at or focused (3 px and its 1.5 px stroke). */
export const RING_REACH = 3.75;

/** A mark's box with its ring: no label may stand there, so that a ringed mark never touches a word. */
export function ringBox(k: Pick<DrawnKnot, "box">): Box {
  return grow(k.box, RING_REACH);
}

/** The box of a line of text. */
function textBox(
  x: number,
  y: number,
  text: string,
  anchor: DrawnLabel["anchor"],
  face: "mono" | "sans",
  weight = 400,
) {
  const w = textWidth(text, TEXT, face, weight);
  const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  return { x0, y0: y - ASCENT, x1: x0 + w, y1: y + DESCENT };
}

/** The half-size of a mark's box (its outline included), by kind, at a scale. */
function markRadius(kind: KnotKind, scale: PathScale): number {
  const d = DIM[scale];
  switch (kind) {
    case "read":
      return d.ring + 0.75;
    case "event":
      return d.disc + 0.75;
    case "version":
    case "replacement":
      return d.tick / 2;
    case "loop":
      return d.loop;
    default:
      return d.square / 2 + 0.75;
  }
}

const isBoundary = (k: LineageKnot) => k.place.at === 0.5;
const changesLane = (k: LineageKnot) => isBoundary(k) && k.lane !== k.to;

/** The places marked by a lineage (and by the assemblies' boundaries it spans, at row and full scale). */
function placesOf(lineage: Lineage, bands: readonly Band[] | undefined, scale: PathScale): Place[] {
  const places = lineage.knots.map((k) => k.place);
  if (scale !== "mini") for (const b of boundaries(lineage, bands)) places.push({ r: b.r, at: 0.5 });
  return places;
}

/** The assemblies' boundaries within the drawing's releases: after release `r`, the assembly `to` begins. */
function boundaries(lineage: Lineage, bands: readonly Band[] | undefined): { r: number; to: number; name: string }[] {
  if (bands?.length) {
    return bands
      .filter((b, i) => i > 0 && b.first > lineage.first && b.first <= lineage.last)
      .map((b) => ({ r: b.first - 1, to: b.assembly, name: b.name }));
  }
  const seen = new Map<number, { r: number; to: number; name: string }>();
  for (const k of lineage.knots) {
    if (!k.crossing) continue;
    seen.set(k.place.r, { r: k.place.r, to: k.crossing[1], name: `assembly ${String(k.crossing[1])}` });
  }
  return [...seen.values()].sort((a, b) => a.r - b.r);
}

/** The widths of the releases that need more than one pitch at a pitch `p`: a release that holds several marks is as
 *  many pitches wide; an end mark beside a framed knot one and a half; and wherever two neighbouring marks would stand
 *  closer than their sizes and a pixel, the releases between them widen until they do not (the rule keeps its one
 *  pitch elsewhere). */
/** The least room between two neighbouring marks of one drawing, box to box, px: a piece of thread shows between. */
const MARK_GAP = 4;

function weightsOf(lineage: Lineage, scale: PathScale, p: number): Map<number, number> {
  const w = new Map<number, number>();
  const count = new Map<number, number>();
  for (const k of lineage.knots) if (!isBoundary(k)) count.set(k.place.r, (count.get(k.place.r) ?? 0) + 1);
  for (const [r, n] of count) if (n > 1) w.set(r, n);
  if (scale === "mini") return w;
  for (const k of lineage.knots) {
    if (!k.crossing || !isBoundary(k)) continue;
    for (const r of [k.place.r, k.place.r + 1])
      if (r === lineage.read || r === lineage.answered) w.set(r, Math.max(w.get(r) ?? 1, 1.5));
  }
  const weight = (r: number) => w.get(r) ?? 1;
  const marks = [...lineage.knots].sort((a, b) => a.place.r + a.place.at - (b.place.r + b.place.at));
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i];
    const b = marks[i + 1];
    if (!a || !b) continue;
    // Two neighbouring marks stand at least MARK_GAP px apart, box to box, at every scale.
    const need =
      markHalfWidth(a.kind, scale, a.crossing !== null) + markHalfWidth(b.kind, scale, b.crossing !== null) + MARK_GAP;
    // The share of each release between the two marks (in its own column's units).
    const spans: [number, number][] = [];
    for (let r = a.place.r; r <= b.place.r; r++) {
      const lo = r === a.place.r ? a.place.at + 0.5 : 0;
      const hi = r === b.place.r ? b.place.at + 0.5 : 1;
      if (hi > lo) spans.push([r, hi - lo]);
    }
    if (spans.length > 2) continue;
    const distance = spans.reduce((n, [r, share]) => n + share * weight(r) * p, 0);
    if (distance <= 0 || distance >= need) continue;
    const grow = need / distance;
    for (const [r] of spans) w.set(r, weight(r) * grow);
  }
  return w;
}

/** A mark's half-width along time (its outline and halo included), by kind, at a scale. */
function markHalfWidth(kind: KnotKind, scale: PathScale, framed: boolean): number {
  const d = DIM[scale];
  if (framed) return d.diamond + 0.75;
  if (kind === "version") return d.tickWidth / 2 + 1.5;
  if (kind === "loop") return scale === "mini" ? 3.5 : 5;
  return markRadius(kind, scale);
}

/** The elastic rule of one lineage at a scale, in [x0, x1]: its widths solved for the pitch it comes to. */
function ruleOf(lineage: Lineage, scale: "row" | "full", x0: number, x1: number, bands?: readonly Band[]): Elastic {
  return solveRule([lineage], scale, x0, x1, bands);
}

/** A plate's rule (`plateRule`) and the kinds of mark its rows leave out to hold it. */
export interface PlateRule extends Elastic {
  leftOut: readonly KnotKind[];
}

/** What a row too narrow for its marks leaves out, in turn: nothing; its re-mappings; its re-mappings and the new
 *  versions of one id (never a step between two ids, a split or a merge). */
const LEFT_OUT: readonly (readonly KnotKind[])[] = [[], ["loop"], ["loop", "version"]];

/** A lineage without its marks of the kinds `kinds` that stay on one lane. */
function leaveOut(lineage: Lineage, kinds: readonly KnotKind[]): Lineage {
  return kinds.length
    ? { ...lineage, knots: lineage.knots.filter((k) => !(kinds.includes(k.kind) && k.lane === k.to)) }
    : lineage;
}

/** The one rule of a plate of rows (Convert's examples, Explore's journeys): the union of their marks, laid out once in
 *  the plate's frame (`ruleSpan`), passed to each row (`PathDrawing`'s `shared`) and drawn once under them
 *  (`PathRule`). Where the union does not fit the frame at the least pitch, the rows leave out what a row too narrow
 *  for its marks leaves out (its re-mappings, then the new versions of one id), each counting them at its end, and
 *  the rule is laid out from what they keep. */
export function plateRule(
  lineages: readonly Lineage[],
  scale: "row" | "full",
  x0: number,
  x1: number,
  bands?: readonly Band[],
): PlateRule | null {
  if (!lineages.length) return null;
  let rule: PlateRule | null = null;
  for (const leftOut of LEFT_OUT) {
    const el = solveRule(
      lineages.map((l) => leaveOut(l, leftOut)),
      scale,
      x0,
      x1,
      bands,
    );
    rule = { ...el, leftOut };
    if (!el.tight) break;
  }
  return rule;
}

/** The one elastic rule of one or more lineages (a plate's), the releases' widths solved for the pitch it comes to. */
function solveRule(
  lineages: readonly Lineage[],
  scale: "row" | "full",
  x0: number,
  x1: number,
  bands?: readonly Band[],
  down = false,
): Elastic {
  const params = down ? DOWN_RULE : scale === "full" ? FULL_RULE : ROW_RULE;
  const marked = new Set<number>();
  for (const l of lineages) for (const r of markedReleases(placesOf(l, bands, scale))) marked.add(r);
  let p = params.pMin;
  let el: Elastic | null = null;
  for (let round = 0; round < 4; round++) {
    const weights = new Map<number, number>();
    for (const l of lineages)
      for (const [r, v] of weightsOf(l, scale, p)) weights.set(r, Math.max(weights.get(r) ?? 1, v));
    el = elastic({
      first: Math.min(...lineages.map((l) => l.first)),
      last: Math.max(...lineages.map((l) => l.last)),
      marked,
      x0,
      x1,
      params,
      floor: down ? params.pMin : PITCH_FLOOR[scale],
      stretch: !down,
      quiet: down ? DOWN_QUIET : 6,
      weight: (r) => weights.get(r) ?? 1,
    });
    if (Math.abs(el.pitch - p) < 0.25 || el.pitch >= p) break;
    p = el.pitch;
  }
  if (!el) throw new Error("no rule");
  return el;
}

interface Collider {
  labels: Box[];
  boxes: Box[];
  lines: { points: Point[]; width: number }[];
  /** The assemblies' hairlines: a line for every label but a lane's id, which never moves (the hairline is cut
   *  behind it instead). */
  hairlines?: { points: Point[]; width: number }[];
  /** The marks: each its own box and the room its focus ring takes. That room is closed to the labels of other
   *  marks, never to the mark's own label (a version over its tick) or to the names read and answered. */
  marks?: { knot: string; box: Box; ring: Box }[];
}

/** Whether a label's box touches a label (0.5 px apart: rows of text 12 px apart stand), a mark (1 px) or a line
 *  (2 px). */
function collides(box: Box, c: Collider, lane = false, own: { knot: string | null; name: boolean } = NO_OWN): boolean {
  if (c.labels.some((b) => overlaps(grow(box, 0.25), grow(b, 0.25)))) return true;
  if (c.boxes.some((b) => overlaps(grow(box, 1), b))) return true;
  const g1 = grow(box, 1);
  if ((c.marks ?? []).some((m) => overlaps(g1, own.name || m.knot === own.knot ? m.box : m.ring))) return true;
  const g = grow(box, 2);
  if (!lane && (c.hairlines ?? []).some((l) => lineTouches(l.points, l.width, g))) return true;
  return c.lines.some((l) => lineTouches(l.points, l.width, g));
}

/** An assembly's hairline in its parts: its length less the stretches cut behind lanes' ids. */
export function hairlineParts(a: DrawnAssembly): [number, number][] {
  const parts: [number, number][] = [];
  let from = a.y0;
  for (const [c0, c1] of [...(a.cuts ?? [])].sort((p, q) => p[0] - q[0])) {
    if (c0 > from) parts.push([from, Math.min(c0, a.y1)]);
    from = Math.max(from, c1);
  }
  if (from < a.y1) parts.push([from, a.y1]);
  return parts;
}

const NO_OWN = { knot: null, name: false };

/** How far an assembly's hairline is cut round a lane's id that stands across it, px. */
const HAIRLINE_CUT = 3;

/** The stretches of an assembly's hairline (at `x`, down the page `down`) cut behind the lanes' ids it crosses. */
function hairlineCuts(at: number, labels: readonly DrawnLabel[], down: boolean): [number, number][] {
  return labels
    .filter((l) => l.role === "lane" || l.role === "name")
    .map((l) => (down ? [l.box.y0, l.box.y1, l.box.x0, l.box.x1] : [l.box.x0, l.box.x1, l.box.y0, l.box.y1]))
    .filter(([a, b]) => a !== undefined && b !== undefined && a - HAIRLINE_CUT <= at && at <= b + HAIRLINE_CUT)
    .map(([, , c, d]) => [(c ?? 0) - HAIRLINE_CUT, (d ?? 0) + HAIRLINE_CUT]);
}

/** A full drawing laid out in its frame: across the page where its rule fits the frame at the least pitch and every
 *  mark and label lies inside it (its gutter holds its lanes' ids), else down the page (a phone's form), whatever the
 *  frame's width: nothing of a figure stands outside its plate. */
export function layoutFull(lineage: Lineage, options: LayoutOptions): PathLayout {
  if (options.width < PHONE_FRAME) return layoutDown(lineage, options);
  const across = layoutPath(lineage, options);
  return fitsAcross(across) ? across : layoutDown(lineage, options);
}

/** Every mark, label and line of a drawing laid across inside its frame, at a pitch its rule holds, and no lane's
 *  id on a mark (the gutter holds the ids). */
function fitsAcross(l: PathLayout): boolean {
  if (l.tight) return false;
  const inside = (b: Box) => b.x0 >= 0 && b.y0 >= 0 && b.x1 <= l.width && b.y1 <= l.height;
  const points = [...l.pieces, ...l.loose, ...l.candidates].flatMap((p) => p.points);
  const marks = l.knots.map((k) => ringBox(k));
  return (
    l.labels.every((x) => inside(x.box) && (x.role !== "lane" || !marks.some((m) => overlaps(x.box, m)))) &&
    l.knots.every((k) => inside(k.box)) &&
    points.every(([x, y]) => inside({ x0: x, y0: y, x1: x, y1: y }))
  );
}

/** Lay out one lineage at a scale. */
export function layoutPath(lineage: Lineage, options: LayoutOptions): PathLayout {
  if (options.scale === "mini") return layoutMini(lineage, options);
  if (options.scale === "row") {
    // A row too narrow for its marks leaves out the re-mappings, then the new versions of one id (never a step
    // between two ids, a split or a merge), and counts them at its end; a row on a plate leaves out what the plate's
    // rule left out.
    const fit = (kinds: readonly KnotKind[]) => {
      const kept = leaveOut(lineage, kinds);
      const drawn = layoutWide(kept, options, rowGaps(lineage));
      drawn.counted.steps = lineage.knots.length - kept.knots.length;
      return drawn;
    };
    let layout = fit(options.shared?.leftOut ?? []);
    if (!options.shared)
      for (const kinds of LEFT_OUT.slice(1)) {
        if (!layout.tight) break;
        layout = fit(kinds);
      }
    const left = layout.counted.steps;
    if (left > 0) {
      const text = `+${String(left)} ${left === 1 ? "step" : "steps"}`;
      const x = options.width - 1;
      const y = layout.height + 9;
      layout.labels.push({
        key: "steps",
        role: "more",
        text,
        x,
        y,
        anchor: "end",
        face: "sans",
        strong: false,
        knot: null,
        lane: null,
        box: textBox(x, y, text, "end", "sans"),
      });
      layout.height += 12;
    }
    return layout;
  }
  const base = DIM.full.lane;
  const gaps = new Array<number>(Math.max(0, lineage.lanes.length - 1)).fill(base);
  let layout = layoutWide(lineage, options, gaps);
  // A lane's id is never dropped at full scale: where it would touch a loose end, a curve or another mark, the lane
  // parts further from the one above it.
  for (let round = 0; round < 40; round++) {
    const blocked = blockedLanes(layout);
    if (!blocked.length) break;
    for (const i of blocked) if (i > 0) gaps[i - 1] = (gaps[i - 1] ?? base) + 6;
    layout = layoutWide(lineage, options, gaps);
  }
  return layout;
}

/** The gaps between a row's lanes: 6 px, 4 px from ten lanes. */
function rowGaps(lineage: Lineage): number[] {
  const n = lineage.lanes.length;
  return new Array<number>(Math.max(0, n - 1)).fill(n >= 10 ? 4 : DIM.row.lane);
}

/** The lanes whose id touches a line or a mark of the drawing. */
function blockedLanes(layout: PathLayout): number[] {
  const out = new Set<number>();
  const marks = layout.knots.map((k) => k.box);
  // A candidate's thread is not moved away by parting the lanes (its rows stand beyond them): only the path, its
  // loose ends and its marks.
  const lines = [
    ...layout.pieces.map((p) => ({ points: p.points, width: DIM.full.thread })),
    ...layout.loose.map((l) => ({ points: l.points, width: 1 })),
  ];
  for (const label of layout.labels) {
    if (label.role !== "lane" || label.lane === null) continue;
    const g = grow(label.box, 2);
    if (marks.some((b) => overlaps(g, b)) || lines.some((l) => lineTouches(l.points, l.width, g))) out.add(label.lane);
  }
  return [...out];
}

/** The miniature (DESIGN.md, the miniature): the walk's sequence, a slot a marked place, the drawing filling its box's
 *  width and centred in its height. A walk with more marks than its box holds leaves out its new versions of one id
 *  (counted at its end, "+12 new versions"), then is not drawn (`tight`). */
function layoutMini(lineage: Lineage, options: LayoutOptions): PathLayout {
  const width = Math.max(96, options.width);
  const whole = miniOf(lineage, options, width, 0);
  if (!whole.tight) return whole;
  const kept = { ...lineage, knots: lineage.knots.filter((k) => !(k.kind === "version" && k.lane === k.to)) };
  const left = lineage.knots.length - kept.knots.length;
  if (!left) return whole;
  // What it leaves out is counted on a line under it, centred: the drawing keeps the box's whole width.
  const text = `+${String(left)} new ${left === 1 ? "version" : "versions"}`;
  const fewer = miniOf(kept, options, width, 0);
  const y = fewer.height + ASCENT + 1;
  fewer.labels.push({
    key: "steps",
    role: "more",
    text,
    x: width / 2,
    y,
    anchor: "middle",
    face: "sans",
    strong: false,
    knot: null,
    lane: null,
    box: textBox(width / 2, y, text, "middle", "sans"),
  });
  fewer.height = Math.ceil(y + DESCENT + 1);
  fewer.counted.steps = left;
  return fewer;
}

/** A miniature of a lineage's knots in a box, `room` px kept at its right. */
function miniOf(lineage: Lineage, options: LayoutOptions, width: number, room: number): PathLayout {
  const d = DIM.mini;
  const height = options.height ?? 28;
  const dpr = options.dpr ?? 1;
  const n = lineage.lanes.length;
  const pitch = Math.min(d.lane, (height - 2 * d.pad) / Math.max(1, n - 1));
  const top = (height - pitch * (n - 1)) / 2;
  const ys = lineage.lanes.map((_, i) => snap(top + i * pitch, d.thread, dpr));
  const s = slots(
    lineage.knots.map((k) => k.place),
    d.pad,
    width - d.pad - room,
  );
  const x = (k: LineageKnot) => (s ? s.x(k.place) : d.pad);
  const half = Math.min((s?.slot ?? 16) / 2, 8);
  return assemble(lineage, {
    scale: "mini",
    width,
    height,
    ys,
    x,
    half: () => half,
    loopHalf: Math.min(4, (s?.slot ?? 10) / 2 - 1),
    pitch: s?.slot ?? 0,
    tight: s === null,
    elastic: null,
    options,
  });
}

function layoutWide(lineage: Lineage, options: LayoutOptions, gaps: readonly number[]): PathLayout {
  const scale = options.scale === "full" ? "full" : "row";
  const d = DIM[scale];
  const dpr = options.dpr ?? 1;
  const width = options.width;
  const drawCandidates = scale === "full" && lineage.candidates.length > 0;
  const x0 = options.x0 ?? d.pad;
  const right = drawCandidates && !lineage.back ? CANDIDATE_ROOM : 0;
  const x1 = (options.x1 ?? width - d.pad) - right;
  const el = options.shared ?? ruleOf(lineage, scale, x0, x1, options.bands);
  const ys: number[] = [];
  let y = 0;
  lineage.lanes.forEach((_, i) => {
    ys.push(snap(y, d.thread, dpr));
    y += gaps[i] ?? 0;
  });
  const capHalf = (scale === "full" ? FULL_RULE.pMax : ROW_RULE.pMax) / 2;
  const x = (k: LineageKnot) => snap(el.x(k.place.r, k.place.at), d.tickWidth, dpr);
  const half = (k: LineageKnot, xk: number) =>
    Math.max(2, Math.min(capHalf, xk - el.x(k.place.r, 0), el.x(k.place.r + 1, 0) - xk));
  return assemble(lineage, {
    scale,
    width,
    height: 0,
    ys,
    x,
    half: (k) => half(k, x(k)),
    loopHalf: Math.min(4, el.pitch / 2 - 1),
    pitch: el.pitch,
    tight: el.tight,
    elastic: el,
    options,
  });
}

interface Frame {
  scale: PathScale;
  width: number;
  height: number;
  ys: number[];
  x: (k: LineageKnot) => number;
  half: (k: LineageKnot) => number;
  loopHalf: number;
  pitch: number;
  tight: boolean;
  elastic: Elastic | null;
  options: LayoutOptions;
  /** A phone's full drawing, laid out across time and turned to run down the page (`layoutDown`): no labels, no
   *  candidates and no rule of the horizontal drawing. */
  down?: boolean;
}

/** The item at `i` of a list the layout built itself (always there). */
function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item ${String(i)}`);
  return item;
}

/** A knot's two ends along time: a step between two lanes is its parting curve's two ends. */
interface Ends {
  early: Point;
  late: Point;
}

/** What each part of the layout reads: the frame, its lanes and its knots placed. */
interface Ctx {
  lineage: Lineage;
  frame: Frame;
  d: (typeof DIM)[PathScale];
  full: boolean;
  wide: boolean;
  laneY: (i: number) => number;
  knots: DrawnKnot[];
  ends: Ends[];
}

/** The box of a mark at a knot. */
function knotBox(kind: KnotKind, xk: number, yk: number, angle: number, framed: boolean, frame: Frame): Box {
  const d = DIM[frame.scale];
  if (framed) return boxAround(xk, yk, d.diamond + 0.75);
  if (kind === "loop")
    return { x0: xk - frame.loopHalf - 1, y0: yk - d.loop - 1, x1: xk + frame.loopHalf + 1, y1: yk + 1 };
  if (kind !== "version" && kind !== "replacement") return boxAround(xk, yk, markRadius(kind, frame.scale));
  // A tick at right angles to the thread at its angle: the box of its segment, its halo included.
  const len = d.tick / 2;
  const sin = Math.abs(Math.sin(angle));
  const nx = sin * len;
  const ny = Math.abs(Math.cos(angle)) * len;
  const halo = d.tickWidth / 2 + 1.5;
  return { x0: xk - nx - halo, y0: yk - ny - halo * sin, x1: xk + nx + halo, y1: yk + ny + halo * sin };
}

/** Every knot placed, in the order of the walk, with its two ends. */
function placeKnots(
  lineage: Lineage,
  frame: Frame,
  laneY: (i: number) => number,
): { knots: DrawnKnot[]; ends: Ends[] } {
  const wide = frame.scale !== "mini";
  const knots = lineage.knots.map((k, walk): DrawnKnot => {
    const xk = frame.x(k);
    const yk = (laneY(k.lane) + laneY(k.to)) / 2;
    const h = changesLane(k) ? frame.half(k) : 0;
    const angle = changesLane(k) ? curveAngle(2 * h, laneY(k.to) - laneY(k.lane)) : 0;
    const framed = wide && k.crossing !== null;
    const box = knotBox(k.kind, xk, yk, angle, framed, frame);
    return {
      key: k.key,
      kind: k.kind,
      x: xk,
      y: yk,
      angle,
      framed,
      loopHalf: frame.loopHalf,
      walk,
      box,
      lanes: [k.lane, k.to],
      source: k,
    };
  });
  const ends = knots.map((k) => {
    const h = changesLane(k.source) ? frame.half(k.source) : 0;
    return { early: [k.x - h, laneY(k.source.lane)] as Point, late: [k.x + h, laneY(k.source.to)] as Point };
  });
  return { knots, ends };
}

interface Seg {
  points: Point[];
  d: string;
  dashed: boolean;
  walk: number;
}

const segment = (a: Point, b: Point, dashed: boolean, walk: number): Seg => ({
  points: curvePoints(a[0], a[1], b[0], b[1]),
  d: curve(a[0], a[1], b[0], b[1]),
  dashed,
  walk,
});

/** The knots of a link between two genes, whose two ends a dashed curve joins: a bridge (a shared identifier), a
 *  content's link and a place's. */
const LINK_KINDS: ReadonlySet<string> = new Set(["bridge", "content", "place"]);

/** The walk's segments in the order of time (a walk back is the same drawing): each parting curve, each level stretch
 *  between two knots, each bridge. */
function segmentsOf(ctx: Ctx): Seg[] {
  const { lineage, ends } = ctx;
  const order = lineage.knots.map((_, i) => i);
  if (lineage.back) order.reverse();
  const segs: Seg[] = [];
  order.forEach((i, n) => {
    const k = at(lineage.knots, i);
    const e = at(ends, i);
    if (changesLane(k)) segs.push(segment(e.early, e.late, false, i));
    const j = order[n + 1];
    if (j === undefined) return;
    const next = at(lineage.knots, j);
    const a = e.late;
    const b = at(ends, j).early;
    const walk = lineage.back ? j : i;
    const bridge = LINK_KINDS.has(k.kind) && next.kind === k.kind && k.bridge !== null && k.bridge === next.bridge;
    if (bridge || a[1] !== b[1]) segs.push(segment(a, b, bridge, walk));
    // A level stretch in either direction: a walk that steps back in time (to a bridge's earlier end, round a loop)
    // runs along its lane leftwards, and the pen follows it there.
    else if (b[0] !== a[0]) segs.push({ points: [a, b], d: `H${f(b[0])}`, dashed: false, walk });
  });
  return segs;
}

/** The knot at which a tie's answers part (the path is the followed path's weight up to it). */
function tiePartOf(lineage: Lineage): number {
  const from = lineage.candidates
    .filter((c) => c.tie)
    .map((c) => lineage.knots.findIndex((k) => k.key === c.from))
    .filter((i) => i >= 0);
  return from.length ? Math.min(...from) : Number.POSITIVE_INFINITY;
}

const joined = (a: Point | undefined, b: Point | undefined) =>
  a !== undefined && b !== undefined && Math.abs(a[0] - b[0]) <= 0.01 && Math.abs(a[1] - b[1]) <= 0.01;

/** The walk as pieces: solid runs joined into one line each, a bridge alone, dashed; in the walk's order. */
function piecesOf(ctx: Ctx): DrawnPiece[] {
  const tiePart = tiePartOf(ctx.lineage);
  const pieces: DrawnPiece[] = [];
  let run: Seg[] = [];
  const push = (segs: Seg[], dashed: boolean) => {
    const start = segs[0]?.points[0];
    if (!start) return;
    const walk = Math.min(...segs.map((s) => s.walk));
    const d = `M${f(start[0])},${f(start[1])}${segs.map((s) => s.d).join("")}`;
    pieces.push({ d, dashed, strong: walk < tiePart, order: walk, points: segs.flatMap((s) => s.points) });
  };
  const close = () => {
    push(run, false);
    run = [];
  };
  for (const s of segmentsOf(ctx)) {
    if (s.dashed) {
      close();
      push([s], true);
      continue;
    }
    const last = run[run.length - 1];
    // A run ends where the path does not continue, and where a tie's answers part (its weight changes).
    if (last && (!joined(last.points[last.points.length - 1], s.points[0]) || last.walk < tiePart !== s.walk < tiePart))
      close();
    run.push(s);
  }
  close();
  // A piece's place is the least walk index of its segments: the release read is 0 whichever way the walk runs in
  // time, so the walk's order is the ascending order for a walk forward and a walk back alike.
  pieces.sort((a, b) => a.order - b.order);
  pieces.forEach((p, i) => (p.order = i));
  return pieces;
}

/** The pen's route: the walk from the release read to the answer, one line. */
function trackOf(pieces: readonly DrawnPiece[], back: boolean): string {
  const route = pieces.flatMap((p) => (back ? [...p.points].reverse() : p.points));
  return route.length ? `M${route.map(([px, py]) => `${f(px)},${f(py)}`).join("L")}` : "";
}

/** Each lane's thread, from its first place to its last. */
function lanesOf(ctx: Ctx, pieces: readonly DrawnPiece[]): PathLayout["lanes"] {
  const ys = ctx.lineage.lanes.map((_, i) => ctx.laneY(i));
  const spans = ys.map((y) => ({ y, x0: Number.POSITIVE_INFINITY, x1: Number.NEGATIVE_INFINITY }));
  const widen = (i: number, x: number) => {
    const span = spans[i];
    if (!span) return;
    span.x0 = Math.min(span.x0, x);
    span.x1 = Math.max(span.x1, x);
  };
  for (const p of pieces)
    for (const [px, py] of p.points)
      widen(
        ys.findIndex((v) => Math.abs(v - py) < 0.01),
        px,
      );
  for (const k of ctx.knots) if (!changesLane(k.source)) widen(k.lanes[0], k.x);
  return spans.map((s) => (Number.isFinite(s.x0) ? s : { y: s.y, x0: 0, x1: 0 }));
}

interface CountLabel {
  knot: string;
  side: "out" | "in";
  n: number;
  x: number;
  y: number;
}

/** The candidates drawn (full): the first six in IDTrack's order (every one where all are asked), a tie's other answers among them. */
function drawnCandidates(ctx: Ctx): LineageCandidate[] {
  if (!ctx.full) return [];
  // Down the page a tie's other answers are drawn (they are answers, on every width); the other candidates counted.
  if (ctx.frame.down) return ctx.lineage.candidates.filter((c) => c.tie).slice(0, CANDIDATE_CAP);
  return ctx.lineage.candidates.slice(0, ctx.frame.options.allCandidates ? undefined : CANDIDATE_CAP);
}

/** One loose end: from the knot up to the right ("out") or into it from below on the left ("in"). */
function looseEnd(k: DrawnKnot, side: "out" | "in", j: number, ty: number, reach: number, tail: number): DrawnLoose {
  if (side === "out") {
    const end = k.x + reach;
    return {
      d: `M${f(k.x)},${f(k.y)}${curve(k.x, k.y, end, ty)}H${f(end + tail)}`,
      knot: k.key,
      side,
      j,
      points: [...curvePoints(k.x, k.y, end, ty), [end + tail, ty]],
    };
  }
  const sx = k.x - reach - tail;
  return {
    d: `M${f(sx)},${f(ty)}H${f(k.x - reach)}${curve(k.x - reach, ty, k.x, k.y)}`,
    knot: k.key,
    side,
    j,
    points: [[sx, ty], ...curvePoints(k.x - reach, ty, k.x, k.y)],
  };
}

/** The loose ends of every split and merge (row and full): the other ids of a split part upward after the knot, those
 *  of a merge meet it from below before it; beyond the cap a side, counted. A candidate drawn from the knot is one of
 *  its other ids, drawn whole. */
function fansOf(ctx: Ctx, drawn: readonly LineageCandidate[]) {
  const loose: DrawnLoose[] = [];
  const counted: Record<string, { out: number; in: number }> = {};
  const counts: CountLabel[] = [];
  if (!ctx.wide) return { loose, counted, counts };
  const fan = FAN[ctx.full ? "full" : "row"];
  for (const k of ctx.knots) {
    const s = k.source;
    if (!isBoundary(s) || s.splits + s.merges === 0) continue;
    const siblings = (side: "out" | "in") =>
      new Set(drawn.filter((c) => c.from === k.key && c.side === side && c.sibling).map((c) => c.sibling)).size;
    const others = { out: Math.max(0, s.splits - siblings("out")), in: Math.max(0, s.merges - siblings("in")) };
    const h = changesLane(s) ? ctx.frame.half(s) : 0;
    const reach = Math.min(Math.max(h, ctx.frame.pitch / 2), fan.reach);
    const edge = { out: ctx.laneY(s.lane) - fan.first, in: ctx.laneY(s.to) + fan.first };
    const away = { out: -fan.pitch, in: fan.pitch };
    for (const side of ["out", "in"] as const) {
      const n = Math.min(fan.cap, others[side]);
      for (let j = 0; j < n; j++) loose.push(looseEnd(k, side, j, edge[side] + j * away[side], reach, fan.tail));
      if (others[side] > n) {
        const x = side === "out" ? k.x + reach + fan.tail + 4 : k.x - reach - fan.tail - 4;
        counts.push({ knot: k.key, side, n: others[side] - n, x, y: edge[side] + (n - 1) * away[side] });
      }
    }
    counted[k.key] = { out: others.out - Math.min(fan.cap, others.out), in: others.in - Math.min(fan.cap, others.in) };
  }
  return { loose, counted, counts };
}

/** Where a candidate parts from the best path: at its knot (a member of the knot's fan), else where the walk leaves
 *  the last place it shares. */
function partOf(ctx: Ctx, c: LineageCandidate): Point {
  const k = ctx.knots.find((kk) => kk.key === c.from) ?? at(ctx.knots, 0);
  if (c.sibling) return [k.x, k.y];
  const e = at(ctx.ends, k.walk);
  return ctx.lineage.back ? e.early : e.late;
}

/** The candidates (full): level threads of the context on the target's side (above the path for a walk forward,
 *  below for a walk back), from the knot each parts at to the release answered, on rows 12 px apart beyond everything
 *  drawn over their stretch of time. */
function candidatesOf(
  ctx: Ctx,
  drawn: readonly LineageCandidate[],
  taken: { pieces: readonly DrawnPiece[]; loose: readonly DrawnLoose[]; counts: readonly CountLabel[] },
): DrawnCandidate[] {
  const answer = ctx.knots[ctx.knots.length - 1];
  if (!drawn.length || !answer) return [];
  const back = ctx.lineage.back;
  const xEnd = answer.x;
  const parts = drawn.map((c) => partOf(ctx, c));
  const xs = parts.map((p) => p[0]);
  const lo = back ? xEnd : Math.min(...xs);
  const hi = back ? Math.max(...xs) : xEnd + CANDIDATE_ROOM;
  const within = (px: number) => px >= lo - 1 && px <= hi + 1;
  const ys = [
    ...[...taken.pieces, ...taken.loose].flatMap((p) => p.points.filter(([px]) => within(px)).map(([, py]) => py)),
    ...ctx.knots.filter((k) => within(k.x)).flatMap((k) => [k.box.y0, k.box.y1]),
    ...taken.counts.filter((c) => within(c.x)).flatMap((c) => [c.y - ASCENT, c.y + DESCENT]),
  ];
  // Down the page the rows stand right of the lanes (left of them stand the rule and its numbers).
  const after = back || ctx.frame.down === true;
  const edge = after ? Math.max(...ys, ctx.laneY(ctx.lineage.lanes.length - 1)) : Math.min(...ys, ctx.laneY(0));
  const away = after ? 1 : -1;
  // The rows stand in the order of rank, the best nearest the path: a candidate's curve may cross another's level
  // line (two hairlines of the context, steeply), never the path, a mark or a label.
  const order = drawn.map((_, j) => j).sort((a, b) => at(drawn, a).rank - at(drawn, b).rank || a - b);
  const rowOf = new Map(order.map((j, n) => [j, n]));
  // A comb: candidates that leave one knot do not each run their own curve from it (their ink would add up into a
  // blade): the first leaves the knot, each next one leaves the row of the one before it, where that row begins.
  const rowY = (j: number) => edge + away * (CANDIDATE_PITCH + 4 + (rowOf.get(j) ?? j) * CANDIDATE_PITCH);
  const before = new Map<number, number>();
  for (const j of order) {
    const prev = [...before.keys()].filter((k) => at(drawn, k).from === at(drawn, j).from).at(-1);
    before.set(j, prev ?? -1);
  }
  const starts = new Map<number, Point>();
  return order
    .map((j) => {
      const c = at(drawn, j);
      const prev = before.get(j) ?? -1;
      const [px, py] = prev >= 0 ? (starts.get(prev) ?? at(parts, j)) : at(parts, j);
      const row = rowY(j);
      const reach = Math.max(4, Math.min(ctx.frame.pitch, 60, Math.abs(xEnd - px)));
      const cx = px + (back ? -reach : reach);
      starts.set(j, [cx, row]);
      return { j, c, px, py, row, cx };
    })
    .sort((p, q) => p.j - q.j)
    .map(({ c, px, py, row, cx }) => {
      return {
        index: c.index,
        rank: c.rank,
        tie: c.tie,
        d: `M${f(px)},${f(py)}${curve(px, py, cx, row)}H${f(xEnd)}`,
        x: xEnd,
        y: row,
        from: c.from,
        points: [...curvePoints(px, py, cx, row), [xEnd, row]],
      };
    });
}

/** The labels of a drawing, placed in their order of priority. */
class Labels {
  readonly out: DrawnLabel[] = [];
  private readonly collider: Collider;

  constructor(
    private readonly width: number,
    collider: Omit<Collider, "labels">,
  ) {
    this.collider = { ...collider, labels: [] };
  }

  /** Place a label where it touches nothing placed (`force`: whatever it touches); false where it was left out. */
  put(label: Omit<DrawnLabel, "box">, force = false, weight = 400): boolean {
    const box = textBox(label.x, label.y, label.text, label.anchor, label.face, weight);
    const within = box.x0 >= 0 && box.x1 <= this.width;
    const own = { knot: label.knot, name: label.role === "name" };
    // A lane's id and the names read and answered never give way to a hairline: it is cut behind them.
    const fixed = label.role === "lane" || label.role === "name";
    if (!force && (!within || collides(box, this.collider, fixed, own))) return false;
    this.out.push({ ...label, box });
    this.collider.labels.push(box);
    return true;
  }

  /** Place a label at the first of its places where it fits. */
  first(
    label: Omit<DrawnLabel, "box" | "x" | "y" | "anchor">,
    places: Pick<DrawnLabel, "x" | "y" | "anchor">[],
    weight = 400,
  ) {
    for (const p of places) if (this.put({ ...label, ...p }, false, weight)) return;
  }
}

const quiet = { strong: false, knot: null, lane: null };

/** (1) Each lane's id before its thread, on its own line: right-aligned, 6 px before the curve that brings the path to
 *  the lane (12 px before the mark of the first lane); never moved off its place (at full scale never left out: the
 *  lanes part further where it would touch the path, a loose end or a mark; a candidate's thread of the context passes
 *  behind it, cut by its halo of the ground). */
function laneLabels(ctx: Ctx, labels: Labels, pieces: readonly DrawnPiece[], lanes: PathLayout["lanes"]): void {
  ctx.lineage.lanes.forEach((lane, i) => {
    const y = ctx.laneY(i);
    const into = ctx.knots.find((k) => changesLane(k.source) && k.source.to === i);
    const bridge = pieces.find(
      (p) => p.dashed && Math.abs((p.points.at(-1)?.[1] ?? -1) - y) < 0.01 && (p.points[0]?.[1] ?? y) < y,
    );
    const end = into
      ? at(ctx.ends, into.walk).early[0] - 6
      : bridge
        ? (bridge.points[0]?.[0] ?? 0) - 6
        : at(lanes, i).x0 - 12;
    const text = end - textWidth(lane.label) < 0 ? cutLaneId(lane.label) : lane.label;
    const label = {
      key: `lane-${lane.id}`,
      role: "lane" as const,
      text,
      face: "mono" as const,
      strong: true,
      knot: null,
      lane: i,
    };
    // Over or under its thread after its first mark, else further along it in steps of 12 px to the thread's end
    // (between the marks of a dense row): where a row's id cannot stand before its thread.
    const { x0, x1 } = at(lanes, i);
    const along: Pick<DrawnLabel, "x" | "y" | "anchor">[] = [];
    for (let x = x0 + 10; x + textWidth(text) <= Math.max(x1, x0 + 10 + textWidth(text)); x += 12)
      along.push({ x, y: y - 6, anchor: "start" }, { x, y: y + 6 + TEXT * 0.75, anchor: "start" });
    // A row lit on a plate with a gutter: an id that would reach into the gutter (where the row's own id stands) is
    // written over (or under) its thread after its first mark, or left to the gutter.
    const gutter = ctx.frame.elastic?.x0 ?? 0;
    if (!ctx.full && gutter > 0 && end - textWidth(text) < gutter) {
      labels.first(label, along);
      return;
    }
    const before = { x: end, y: y + BASELINE, anchor: "end" as const };
    // At full scale the id stands before its thread whatever it touches; on a row, there where it touches nothing,
    // else over or under its thread.
    if (ctx.full) labels.put({ ...label, ...before }, true);
    else labels.first(label, [before, ...along]);
  });
}

/** (2) The name read and the answer's name, 12 px above their marks: the read from its mark onward, the answer ending
 *  at its mark (each turns to the other side where that has no room). */
function nameLabels(ctx: Ctx, labels: Labels): void {
  const ends: [DrawnKnot | undefined, string, boolean][] = [
    [ctx.knots[0], "name-read", !ctx.lineage.back],
    [ctx.knots[ctx.knots.length - 1], "name-answer", ctx.lineage.back],
  ];
  for (const [k, key, onward] of ends) {
    if (!k?.source.name) continue;
    const y = k.y - 12;
    const label = {
      key,
      role: "name" as const,
      text: k.source.name,
      face: "mono" as const,
      strong: true,
      knot: k.key,
      lane: k.lanes[0],
    };
    // Over its mark, else moved along its lane's line (then a line higher, then under it) until it is free.
    const places: Pick<DrawnLabel, "x" | "y" | "anchor">[] = [];
    for (const up of [0, 12, 24, 36, -28])
      for (let dx = 0; dx <= 180; dx += 12)
        places.push(
          { x: onward ? k.x - 4 + dx : k.x + 4 - dx, y: y - up, anchor: onward ? "start" : "end" },
          { x: onward ? k.x - dx : k.x + dx, y: y - up, anchor: onward ? "end" : "start" },
        );
    labels.first(label, places, 640);
  }
}

/** (3) Each bridge's "through …", beside its curve's middle. */
function throughLabels(ctx: Ctx, labels: Labels, pieces: readonly DrawnPiece[]): void {
  for (const p of pieces) {
    const a = p.points[0];
    const b = p.points.at(-1);
    const k = ctx.knots.find((kk) => kk.source.bridge !== null && Math.abs(kk.x - (a?.[0] ?? -1)) < 0.5);
    if (!p.dashed || !a || !b || !k?.source.through) continue;
    const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    labels.first(
      {
        key: `through-${k.key}`,
        role: "through",
        text: `through ${k.source.through}`,
        face: "mono",
        ...quiet,
        knot: k.key,
      },
      [
        // Beside the curve's middle, on either side of it; then over or under the level thread before the bridge's
        // first end and after its second, a little further out each time.
        { x: mx + 8, y: my - 6, anchor: "start" },
        { x: mx - 8, y: my - 6, anchor: "end" },
        { x: mx - 8, y: my + 12, anchor: "end" },
        { x: mx + 10, y: my + 12, anchor: "start" },
        ...[8, 20, 32].flatMap((d): Pick<DrawnLabel, "x" | "y" | "anchor">[] => [
          { x: a[0] - d, y: a[1] - 8, anchor: "end" },
          { x: b[0] + d, y: b[1] - 8, anchor: "start" },
          { x: a[0] - d, y: a[1] + 14, anchor: "end" },
          { x: b[0] + d, y: b[1] + 14, anchor: "start" },
        ]),
      ],
    );
  }
}

/** (5) The candidates' ranks and ids, the answer's own rank and the count of those not drawn, beside the release
 *  answered (in the gutter on a walk back). */
function candidateLabels(ctx: Ctx, labels: Labels, candidates: readonly DrawnCandidate[], more: number): void {
  const answer = ctx.knots[ctx.knots.length - 1];
  if (!candidates.length || !answer) return;
  const back = ctx.lineage.back;
  const dx = back ? -10 : 10;
  const anchor = back ? "end" : "start";
  labels.put({
    key: "rank-answer",
    role: "rank",
    text: ctx.lineage.tie ? "=" : "1",
    x: answer.x + dx,
    y: answer.y + BASELINE,
    anchor,
    face: "mono",
    strong: true,
    knot: answer.key,
    lane: null,
  });
  for (const c of candidates) {
    const rank = c.tie ? "=" : String(c.rank);
    const id = ctx.lineage.candidates.find((cc) => cc.index === c.index)?.target ?? "";
    const label = {
      key: `candidate-${String(c.index)}`,
      role: "candidate" as const,
      face: "mono" as const,
      strong: c.tie,
      knot: null,
      lane: null,
    };
    const place = { x: c.x + dx, y: c.y + BASELINE, anchor: anchor as DrawnLabel["anchor"] };
    if (!labels.put({ ...label, ...place, text: back ? `${id}  ${rank}` : `${rank}  ${id}` }))
      labels.put({ ...label, ...place, text: rank });
  }
  if (more <= 0) return;
  const rows = candidates.map((c) => c.y);
  const y = (back ? Math.max(...rows) + CANDIDATE_PITCH : Math.min(...rows) - CANDIDATE_PITCH) + BASELINE;
  labels.put({
    key: "more",
    role: "more",
    text: `+${String(more)} more ${more === 1 ? "candidate" : "candidates"}`,
    x: answer.x + dx,
    y,
    anchor,
    face: "sans",
    ...quiet,
  });
}

/** Every label, in its order of priority: lanes, names, bridges, counts, candidates, versions. */
function labelsOf(
  ctx: Ctx,
  parts: {
    pieces: DrawnPiece[];
    lanes: PathLayout["lanes"];
    loose: DrawnLoose[];
    counts: CountLabel[];
    candidates: DrawnCandidate[];
    more: number;
  },
): DrawnLabel[] {
  const { frame, full, d } = ctx;
  const el = frame.elastic;
  const dpr = frame.options.dpr ?? 1;
  const hairlines = el
    ? boundaries(ctx.lineage, frame.options.bands).map((b) => {
        const x = snap(el.x(b.r, 0.5), 1, dpr);
        return { points: [[x, -1e4] as Point, [x, 1e4] as Point], width: 1 };
      })
    : [];
  const labels = new Labels(frame.width, {
    hairlines,
    marks: ctx.knots.map((k) => ({ knot: k.key, box: k.box, ring: ringBox(k) })),
    boxes: parts.candidates.map((c) => boxAround(c.x, c.y, 3.75)),
    lines: [
      ...parts.pieces.map((p) => ({ points: p.points, width: full ? d.thread + 3 : d.thread })),
      ...parts.loose.map((l) => ({ points: l.points, width: 1 })),
      ...parts.candidates.map((c) => ({ points: c.points, width: 1.5 })),
    ],
  });
  if (frame.down || (!full && !(frame.scale === "row" && frame.options.labels === true))) return labels.out;
  laneLabels(ctx, labels, parts.pieces, parts.lanes);
  nameLabels(ctx, labels);
  if (!full) return labels.out;
  throughLabels(ctx, labels, parts.pieces);
  for (const c of parts.counts) {
    const text = `+${String(c.n)}`;
    labels.put({
      key: `count-${c.knot}-${c.side}`,
      role: "count",
      text,
      x: c.x,
      y: c.y + BASELINE,
      anchor: c.side === "out" ? "start" : "end",
      face: "mono",
      ...quiet,
      knot: c.knot,
    });
  }
  candidateLabels(ctx, labels, parts.candidates, parts.more);
  for (const k of ctx.knots) {
    if (k.kind !== "version" || !k.source.version) continue;
    const y = k.y - (k.framed ? d.diamond : d.tick / 2) - 4;
    labels.put({
      key: `version-${k.key}`,
      role: "version",
      text: k.source.version,
      x: k.x,
      y,
      anchor: "middle",
      face: "mono",
      ...quiet,
      knot: k.key,
    });
  }
  return labels.out;
}

/** The folds on every thread that crosses a folded run (its level stretches; a candidate's thread). */
function foldsOf(el: Elastic, pieces: readonly DrawnPiece[], candidates: readonly DrawnCandidate[]): DrawnFold[] {
  return el.folds.map((fold) => {
    const fx = (fold.x0 + fold.x1) / 2;
    const crosses = (a: number, b: number) => Math.min(a, b) < fx - 4 && Math.max(a, b) > fx + 4;
    const ys = new Set<number>();
    for (const p of pieces)
      p.points.forEach((a, i) => {
        const b = p.points[i + 1];
        if (b?.[1] === a[1] && crosses(a[0], b[0])) ys.add(a[1]);
      });
    const quiet = new Set<number>();
    for (const c of candidates) if (crosses(c.points[0]?.[0] ?? c.x, c.x) && !ys.has(c.y)) quiet.add(c.y);
    return { a: fold.a, b: fold.b, count: fold.count, x: fx, ys: [...ys], quiet: [...quiet] };
  });
}

/** The vertical frame of a row or a full drawing: how far everything moves down (under the assemblies' names), the
 *  drawing's height, its rule and its assemblies. */
function verticalOf(ctx: Ctx, content: { tops: number[]; bottoms: number[] }) {
  const { frame, d, full, lineage } = ctx;
  const el = frame.elastic;
  if (!ctx.wide || !el || frame.down)
    return { shift: 0, height: frame.height, rule: null, assemblies: [] as DrawnAssembly[] };
  const dpr = frame.options.dpr ?? 1;
  const bounds = boundaries(lineage, frame.options.bands);
  const names = full && bounds.length > 0;
  const shift = Math.round((d.pad + (names ? 22 : 0) - Math.min(...content.tops)) * dpr) / dpr;
  const bottom = Math.max(...content.bottoms) + shift;
  const drawRule = frame.options.rule ?? full;
  const ruleY = snap(bottom + (full ? 20 : d.pad), 1, dpr);
  const height = drawRule ? ruleY + (full ? 38 : 22) : bottom + d.pad;
  const rule = drawRule ? ruleLayout(lineage, el, ruleY, full, dpr) : null;
  // The assemblies: a dashed hairline over the drawing's height at each boundary, its name at its head (full).
  const assemblies = bounds.map((b): DrawnAssembly => {
    const bx = snap(el.x(b.r, 0.5), 1, dpr);
    const y = d.pad + 9;
    // The name after its hairline, or before it where the drawing ends first.
    const after = textBox(bx + 5, y, b.name, "start", "mono");
    const fits = after.x1 <= frame.options.width;
    const name: DrawnLabel | null = names
      ? {
          key: `assembly-${String(b.to)}`,
          role: "name",
          text: b.name,
          x: fits ? bx + 5 : bx - 5,
          y,
          anchor: fits ? "start" : "end",
          face: "mono",
          ...quiet,
          box: fits ? after : textBox(bx - 5, y, b.name, "end", "mono"),
        }
      : null;
    return { x: bx, y0: names ? d.pad + 14 : 2, y1: drawRule ? ruleY : height - 2, name };
  });
  return { shift, height, rule, assemblies };
}

/** The marks, lines and labels of a lineage on a frame of lanes and places. */
function assemble(lineage: Lineage, frame: Frame): PathLayout {
  const laneY = (i: number) => frame.ys[i] ?? 0;
  const { knots, ends } = placeKnots(lineage, frame, laneY);
  const ctx: Ctx = {
    lineage,
    frame,
    d: DIM[frame.scale],
    full: frame.scale === "full",
    wide: frame.scale !== "mini",
    laneY,
    knots,
    ends,
  };
  const pieces = piecesOf(ctx);
  const lanes = lanesOf(ctx, pieces);
  const drawn = drawnCandidates(ctx);
  const fans = fansOf(ctx, drawn);
  const candidates = candidatesOf(ctx, drawn, { pieces, loose: fans.loose, counts: fans.counts });
  const more = lineage.candidates.length - drawn.length;
  const labels = labelsOf(ctx, { pieces, lanes, loose: fans.loose, counts: fans.counts, candidates, more });
  const t = ctx.d.thread;
  const v = verticalOf(ctx, {
    tops: [
      ...lanes.map((l) => l.y - t),
      ...knots.map((k) => k.box.y0),
      ...fans.loose.flatMap((l) => l.points.map((p) => p[1])),
      ...candidates.map((c) => c.y - 4),
      ...labels.map((l) => l.box.y0),
    ],
    bottoms: [
      ...lanes.map((l) => l.y + t),
      ...knots.map((k) => k.box.y1),
      ...fans.loose.flatMap((l) => l.points.map((p) => p[1])),
      ...candidates.map((c) => c.y + 4),
      ...labels.map((l) => l.box.y1),
    ],
  });
  const folds = frame.elastic && ctx.wide ? foldsOf(frame.elastic, pieces, candidates) : [];
  // Everything moves under the names' row by whole device pixels, which keeps the lanes on the pixel grid.
  const sy = v.shift;
  const moveP = (p: Point): Point => [p[0], p[1] + sy];
  const moveB = (b: Box): Box => ({ x0: b.x0, y0: b.y0 + sy, x1: b.x1, y1: b.y1 + sy });
  const moveD = (dd: string) => (sy ? shiftPath(dd, sy) : dd);
  return {
    scale: frame.scale,
    width: frame.width,
    height: Math.ceil(v.height),
    pitch: frame.pitch,
    tight: frame.tight,
    lanes: lanes.map((l) => ({ ...l, y: l.y + sy })),
    pieces: pieces.map((p) => ({ ...p, d: moveD(p.d), points: p.points.map(moveP) })),
    track: moveD(trackOf(pieces, lineage.back)),
    knots: knots.map((k) => ({ ...k, y: k.y + sy, box: moveB(k.box) })),
    loose: fans.loose.map((l) => ({ ...l, d: moveD(l.d), points: l.points.map(moveP) })),
    candidates: candidates.map((c) => ({ ...c, y: c.y + sy, d: moveD(c.d), points: c.points.map(moveP) })),
    labels: labels.map((l) => ({ ...l, y: l.y + sy, box: moveB(l.box) })),
    folds: folds.map((fo) => ({ ...fo, ys: fo.ys.map((y) => y + sy), quiet: fo.quiet.map((y) => y + sy) })),
    rule: v.rule,
    assemblies: v.assemblies.map((a) => ({
      ...a,
      cuts: hairlineCuts(
        a.x,
        labels.map((l) => ({ ...l, box: moveB(l.box) })),
        false,
      ),
    })),
    counted: { loose: fans.counted, candidates: more, steps: 0 },
    elastic: frame.elastic,
    down: null,
  };
}

/** A phone's full drawing (DESIGN.md, "The path drawing", a phone): the same drawing with time running down. Its
 *  lanes step to the right at 12 px, a busy release is 28 to 44 px tall, the rule stands at the left with its numbers
 *  at its left, and text stays upright: a lane's id stands right of the first release of its thread, on that
 *  release's row (the path has come from the upper left, so that place is free); where the ids do not fit beside the
 *  lanes, the lanes are numbered and the ids listed under the drawing. The candidates are counted under it. */
export function layoutDown(lineage: Lineage, options: LayoutOptions): PathLayout {
  // The drawing begins at its highest mark, label, loose end or the start of its rule, 4 px under its top: no room is
  // kept above it, and nothing of it (the rule's hairline included) stands above its top.
  const highest = (l: PathLayout) =>
    Math.min(
      ...(l.down?.parts.map((p) => p[0]) ?? []),
      ...l.labels.map((x) => x.box.y0),
      ...l.knots.map((k) => k.box.y0),
      ...l.loose.flatMap((x) => x.points.map((p) => p[1])),
    );
  const first = downOf(lineage, options, 0);
  return downOf(lineage, options, Math.round(DOWN_TOP - highest(first)));
}

/** How far under its top a phone's drawing begins, px. */
const DOWN_TOP = 4;

/** A phone's drawing with its first release's column beginning at `top`. */
function downOf(lineage: Lineage, options: LayoutOptions, top: number): PathLayout {
  const dpr = options.dpr ?? 1;
  const width = options.width;
  const span = (lineage.last - lineage.first + 1) * DOWN_RULE.pMax * 3;
  const el = solveRule([lineage], "full", top, top + span, options.bands, true);
  // The lanes start right of the rule and of the widest fan that parts to the left of a lane.
  const depth = lineage.knots.map((k) =>
    k.splits > 0 ? FAN.full.first + (Math.min(FAN.full.cap, k.splits) - 1) * FAN.full.pitch - k.lane * DOWN.lane : 0,
  );
  const lane0 = Math.max(DOWN.laneX, DOWN.ruleX + 12 + Math.max(0, ...depth));
  const laneX = (i: number) => snap(lane0 + i * DOWN.lane, DIM.full.thread, dpr);
  const ys = lineage.lanes.map((_, i) => laneX(i));
  const capHalf = DOWN_RULE.pMax / 2;
  const x = (k: LineageKnot) => snap(el.x(k.place.r, k.place.at), DIM.full.tickWidth, dpr);
  const half = (k: LineageKnot) =>
    Math.max(2, Math.min(capHalf, x(k) - el.x(k.place.r, 0), el.x(k.place.r + 1, 0) - x(k)));
  const across = assemble(lineage, {
    scale: "full",
    width,
    height: 0,
    ys,
    x,
    half,
    loopHalf: Math.min(4, el.pitch / 2 - 1),
    pitch: el.pitch,
    tight: false,
    elastic: el,
    options,
    down: true,
  });
  const turned = turn(across);
  const bounds = boundaries(lineage, options.bands);
  const labels = downLabels(
    lineage,
    turned,
    width,
    bounds.map((b) => ({ y: snap(el.x(b.r, 0.5), 1, dpr), name: b.name })),
  );
  const rule = downRule(el, dpr);
  const bottom = Math.max(
    el.x1,
    ...rule.years.map((y) => y.y + DESCENT),
    ...labels.map((l) => l.box.y1),
    ...turned.loose.flatMap((l) => l.points.map((q) => q[1])),
  );
  const assemblies = bounds.map((b): DrawnAssembly => {
    const y = snap(el.x(b.r, 0.5), 1, dpr);
    return { x: y, y0: DOWN.ruleX, y1: width - 2, name: null, cuts: hairlineCuts(y, labels, true) };
  });
  const foot = footCandidates(lineage, options, width, bottom, dpr);
  return {
    ...turned,
    width,
    height: Math.ceil(foot.bottom + 16),
    labels: [...labels, ...foot.labels],
    assemblies,
    candidates: [...turned.candidates, ...foot.rows],
    counted: { ...turned.counted, candidates: foot.more },
    down: rule,
  };
}

/** The candidates down the page that are not a tie's answers: a row each at the drawing's foot, under everything, the
 *  first in IDTrack's order (its open square, its rank and id), at most six unless all are asked, then "+n more
 *  candidates". */
function footCandidates(lineage: Lineage, options: LayoutOptions, width: number, top: number, dpr: number) {
  const others = lineage.candidates.filter((c) => !c.tie);
  const listed = options.allCandidates ? others : others.slice(0, CANDIDATE_CAP);
  const more = others.length - listed.length;
  const x = snap(DOWN.laneX, 1, dpr);
  const rowY = (n: number) => snap(top + 22 + n * 14, 1, dpr);
  const rows: DrawnCandidate[] = listed.map((c, n) => ({
    index: c.index,
    rank: c.rank,
    tie: false,
    d: "",
    x,
    y: rowY(n),
    from: c.from,
    points: [],
  }));
  const labels: DrawnLabel[] = rows.map((c) => {
    const target = lineage.candidates.find((cc) => cc.index === c.index)?.target ?? "";
    const whole = `${String(c.rank)}  ${target}`;
    const text = x + 8 + textWidth(whole) <= width - 2 ? whole : `${String(c.rank)}  ${cutLaneId(target)}`;
    const y = c.y + BASELINE;
    return {
      key: `candidate-${String(c.index)}`,
      role: "candidate",
      text,
      x: x + 8,
      y,
      anchor: "start",
      face: "mono",
      ...quiet,
      box: textBox(x + 8, y, text, "start", "mono"),
    };
  });
  if (more > 0) {
    const text = `+${String(more)} more ${more === 1 ? "candidate" : "candidates"}`;
    const y = rowY(rows.length) + BASELINE;
    labels.push({
      key: "more",
      role: "more",
      text,
      x: x - 4,
      y,
      anchor: "start",
      face: "sans",
      ...quiet,
      box: textBox(x - 4, y, text, "start", "sans"),
    });
  }
  const bottom = Math.max(top, ...labels.map((l) => l.box.y1));
  return { rows, labels, more, bottom };
}

/** The geometry of a phone's drawing: the rule's place, the first lane's, the lanes' pitch. */
const DOWN = { ruleX: 32, laneX: 54, lane: 12 };

/** A drawing laid out across time, turned to run down the page: x and y change places. */
function turn(l: PathLayout): PathLayout {
  const p = (q: Point): Point => [q[1], q[0]];
  const b = (q: Box): Box => ({ x0: q.y0, y0: q.x0, x1: q.y1, y1: q.x1 });
  return {
    ...l,
    lanes: l.lanes.map((lane) => ({ y: lane.y, x0: lane.x0, x1: lane.x1 })),
    pieces: l.pieces.map((q) => ({ ...q, d: turnPath(q.d), points: q.points.map(p) })),
    track: turnPath(l.track),
    knots: l.knots.map((k) => ({ ...k, x: k.y, y: k.x, angle: Math.PI / 2 - k.angle, box: b(k.box) })),
    loose: l.loose.map((q) => ({ ...q, d: turnPath(q.d), points: q.points.map(p) })),
    candidates: l.candidates.map((c) => ({ ...c, x: c.y, y: c.x, d: turnPath(c.d), points: c.points.map(p) })),
    folds: l.folds.map((fo) => ({ ...fo })),
  };
}

/** A drawing's path with x and y changed (its M, C and L pairs; an H becomes a V). */
function turnPath(d: string): string {
  return d.replace(/([MCLH])([^MCLH]*)/g, (_, cmd: string, args: string) => {
    const nums = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (cmd === "H") return `V${f(nums[0] ?? 0)}`;
    const out: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) out.push(`${f(nums[i + 1] ?? 0)},${f(nums[i] ?? 0)}`);
    return `${cmd}${out.join(" ")}`;
  });
}

/** The labels of a phone's drawing, upright: each lane's id right of its first release, on that release's row (or,
 *  where an id does not fit there, the lane's numeral, the ids listed under the drawing); the names read and
 *  answered beside their marks; a bridge's "through …"; the fans' counts. */
function downLabels(
  lineage: Lineage,
  l: PathLayout,
  width: number,
  assemblies: readonly { y: number; name: string }[],
): DrawnLabel[] {
  const labels = new Labels(width, {
    hairlines: assemblies.map((a) => ({ points: [[0, a.y] as Point, [width, a.y] as Point], width: 1 })),
    boxes: l.knots.map((k) => ringBox(k)),
    lines: [
      ...l.pieces.map((q) => ({ points: q.points, width: 6 })),
      ...l.loose.map((q) => ({ points: q.points, width: 1 })),
      ...l.candidates.map((q) => ({ points: q.points, width: 2 })),
    ],
  });
  const starts = lineage.lanes.map((_, i) => {
    const ys = l.pieces.flatMap((q) =>
      q.points.filter((pt) => Math.abs(pt[0] - (l.lanes[i]?.y ?? -1)) < 0.01).map((pt) => pt[1]),
    );
    const own = l.knots.filter((k) => k.lanes[0] === i && k.lanes[1] === i).map((k) => k.y);
    return Math.min(...ys, ...own);
  });
  // Each id right of its lane, and right of every loose end and other thread that crosses its row.
  const lines = [...l.loose.map((q) => q.points), ...l.pieces.map((q) => q.points)];
  // A tie's answers run down as long uprights: an id keeps clear of the stretches of them that cross its row.
  const uprights = l.candidates.map((q) => q.points);
  const placesOf = (clearOfTies: boolean) =>
    lineage.lanes.map((_, i) => {
      const y = (starts[i] ?? 0) + BASELINE;
      const own = l.lanes[i]?.y ?? 0;
      const [top, foot] = [y - ASCENT - 3, y + DESCENT + 3];
      const crossing = lines.flatMap((pts) =>
        pts.filter(([px, py]) => py > top && py < foot && px > own + 2).map(([px]) => px + 6),
      );
      const ties = clearOfTies
        ? uprights.flatMap((pts) =>
            pts.flatMap(([px, py], j) => {
              const [qx, qy] = pts[j + 1] ?? [px, py];
              return Math.max(py, qy) > top && Math.min(py, qy) < foot
                ? [px, qx].filter((x) => x > own + 2).map((x) => x + 6)
                : [];
            }),
          )
        : [];
      // ...and right of every mark's ring on its row (the ring a pointed or focused mark takes).
      const rings = l.knots
        .map(ringBox)
        .filter((bx) => bx.y0 < y + DESCENT && bx.y1 > y - ASCENT)
        .map((bx) => bx.x1 + 2);
      return { x: Math.max(own + 10, ...crossing, ...ties, ...rings), y };
    });
  const fitting = (ps: { x: number }[], text: (label: string) => string) =>
    lineage.lanes.every((lane, i) => (ps[i]?.x ?? 0) + textWidth(text(lane.label)) <= width - 2);
  // Clear of a tie's uprights with the whole ids, else with the ids cut, else behind them (cut by the ids' halo).
  const whole = (label: string) => label;
  const clear = placesOf(true);
  const [places, idText] = fitting(clear, whole)
    ? [clear, whole]
    : fitting(clear, cutLaneId)
      ? [clear, cutLaneId]
      : [placesOf(false), whole];
  const fits = fitting(places, idText);
  lineage.lanes.forEach((lane, i) => {
    const { x, y } = places[i] ?? { x: 0, y: 0 };
    const text = fits ? idText(lane.label) : String(i + 1);
    labels.put(
      {
        key: `lane-${lane.id}`,
        role: "lane",
        text,
        x,
        y,
        anchor: "start",
        face: "mono",
        strong: true,
        knot: null,
        lane: i,
      },
      true,
    );
  });
  const end = Math.max(...l.knots.map((k) => k.box.y1), ...l.loose.flatMap((q) => q.points.map((pt) => pt[1])));
  if (!fits)
    lineage.lanes.forEach((lane, i) => {
      const y = end + 24 + i * 14;
      labels.put(
        {
          key: `list-${lane.id}`,
          role: "lane",
          text: `${String(i + 1)}  ${lane.label}`,
          x: DOWN.ruleX - 16,
          y,
          anchor: "start",
          face: "mono",
          strong: true,
          knot: null,
          lane: i,
        },
        true,
      );
    });
  // Each bridge's "through …", right of its curve's middle.
  for (const q of l.pieces) {
    const a = q.points[0];
    const b = q.points.at(-1);
    const k = l.knots.find((kk) => kk.source.bridge !== null && Math.abs(kk.y - (a?.[1] ?? -1)) < 0.5);
    if (!q.dashed || !a || !b || !k?.source.through) continue;
    const x = Math.max(a[0], b[0]) + 10;
    const y = (a[1] + b[1]) / 2 + BASELINE;
    labels.put({
      key: `through-${k.key}`,
      role: "through",
      text: `through ${k.source.through}`,
      x,
      y,
      anchor: "start",
      face: "mono",
      strong: false,
      knot: k.key,
      lane: null,
    });
  }
  // Each assembly's name over its hairline, at the drawing's right edge (where its line is inside the drawing).
  for (const a of assemblies)
    if (a.y - 4 - ASCENT >= 0)
      labels.put({
        key: `assembly-${a.name}`,
        role: "name",
        text: a.name,
        x: width - 2,
        y: a.y - 4,
        anchor: "end",
        face: "mono",
        strong: false,
        knot: null,
        lane: null,
      });
  // The counts of the fans, beyond their outermost loose end.
  for (const k of l.knots) {
    const counted = l.counted.loose[k.key];
    for (const side of ["out", "in"] as const) {
      const n = counted?.[side] ?? 0;
      const ends = l.loose.filter((q) => q.knot === k.key && q.side === side);
      const outer = ends[ends.length - 1];
      if (!n || !outer) continue;
      const tip = side === "out" ? outer.points[outer.points.length - 1] : outer.points[0];
      if (!tip) continue;
      const y = side === "out" ? tip[1] + 12 : tip[1] - 6;
      labels.put({
        key: `count-${k.key}-${side}`,
        role: "count",
        text: `+${String(n)}`,
        x: side === "out" ? tip[0] - 1 : tip[0],
        y,
        anchor: side === "out" ? "start" : "middle",
        face: "mono",
        strong: false,
        knot: k.key,
        lane: null,
      });
    }
  }
  for (const [k, key] of [
    [l.knots[0], "name-read"],
    [l.knots[l.knots.length - 1], "name-answer"],
  ] as const) {
    if (!k?.source.name) continue;
    const base = {
      key,
      role: "name" as const,
      text: k.source.name,
      face: "mono" as const,
      strong: true,
      knot: k.key,
      lane: k.lanes[0],
    };
    labels.first(
      base,
      [
        { x: k.box.x1 + 6, y: k.y - 10, anchor: "start" },
        { x: k.box.x1 + 6, y: k.y + 16, anchor: "start" },
      ],
      640,
    );
  }
  tieLabels(lineage, l, labels);
  return labels.out;
}

/** A tie's answers down the page: right of the rightmost square, a line each in the order of the squares from the
 *  left, "=" and the id (the squares stand a lane's pitch apart, too close for words beside each), from the answers'
 *  row down. */
function tieLabels(lineage: Lineage, l: PathLayout, labels: Labels): void {
  const tied = [...l.candidates].sort((p, q) => p.x - q.x);
  const right = Math.max(...tied.map((c) => c.x));
  let row = 0;
  for (const c of tied) {
    const id = lineage.candidates.find((cc) => cc.index === c.index)?.target ?? "";
    const label = {
      key: `candidate-${String(c.index)}`,
      role: "candidate" as const,
      face: "mono" as const,
      strong: true,
      knot: null,
      lane: null,
      x: right + 8,
      anchor: "start" as const,
    };
    // The next free line from the answers' row down (a lane's id may stand on that row).
    for (let tries = 0; tries < 8; tries++, row++) {
      const y = (tied[0]?.y ?? c.y) + BASELINE + row * CANDIDATE_PITCH;
      if (labels.put({ ...label, y, text: `=  ${id}` }) || labels.put({ ...label, y, text: "=" })) break;
    }
    row++;
  }
}

/** The rule of a phone's drawing: at the left, its numbers at its left. */
function downRule(el: Elastic, dpr: number): DownRule {
  const x = snap(DOWN.ruleX, 1, dpr);
  const parts: [number, number][] = [];
  let start = el.x0;
  const folds: DownRule["folds"] = [];
  for (const fold of el.folds) {
    const m = (fold.x0 + fold.x1) / 2;
    parts.push([start, m - 4]);
    start = m + 4;
    folds.push({ y: m, count: null });
  }
  parts.push([start, el.x1]);
  const numbers: DrawnLabel[] = [];
  for (const c of el.columns) {
    const y = el.x(c.r, 0) + 3.5;
    const text = String(c.r);
    const box = textBox(x - 9, y, text, "end", "mono");
    if (numbers.some((n) => overlaps(grow(n.box, 1), box))) continue;
    numbers.push({
      key: `release-${text}`,
      role: "rule",
      text,
      x: x - 9,
      y,
      anchor: "end",
      face: "mono",
      strong: false,
      knot: null,
      lane: null,
      box,
    });
  }
  const ticks = el.columns.map((c) => ({
    y: snap(el.x(c.r, 0), 1, dpr),
    long: c.r % 5 === 0 || c.r === el.first || c.r === el.last,
  }));
  return { x, parts, ticks, numbers, folds, years: downYears(el, numbers) };
}

/** The line a year takes under or over its release's number on a rule down the page, px. */
const YEAR_LINE = 11;

/** The years' places on a rule down the page: the first and the last release's, each under its number unless that
 *  touches the next number, then over it. */
function downYears(el: Elastic, numbers: readonly DrawnLabel[]): DownRule["years"] {
  const releases = el.first === el.last ? [el.first] : [el.first, el.last];
  return releases.flatMap((release) => {
    const own = numbers.find((n) => n.key === `release-${String(release)}`);
    const base = own?.y ?? el.x(release, 0) + 3.5;
    const others = numbers.filter((n) => n !== own);
    const free = (y: number) => !others.some((n) => overlaps(grow(n.box, 1), textBox(0, y, "0000", "start", "sans")));
    const below = base + YEAR_LINE;
    const above = base - YEAR_LINE;
    // Set from the drawing's left edge: a year is wider than the room of the numbers.
    return [{ release, x: 0, y: free(below) || !free(above) ? below : above }];
  });
}

/** A path's y coordinates moved down by `dy` (the drawing's own paths: M, C and H commands with absolute values). */
function shiftPath(d: string, dy: number): string {
  return d.replace(/([MCL])([^MCLH]*)/g, (_, cmd: string, args: string) => {
    const nums = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const out: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) out.push(`${f(nums[i] ?? 0)},${f((nums[i + 1] ?? 0) + dy)}`);
    return `${cmd}${out.join(" ")}`;
  });
}

/** The rule of a drawing (row and full; a plate's shared rule too): a hairline cut at each fold, a tick a busy
 *  release (6 px at the ends, at the releases read and answered and at every fifth, else 3), numbers where they do not
 *  touch (every release from a pitch of 22 px; else the ends, every fifth, the releases read and answered and a
 *  fold's two sides; the ends' and the read and answered releases' winning), a fold's two strokes and, from 120 px
 *  wide, its count. */
export function ruleLayout(
  ends: { read: number; answered: number } | null,
  el: Elastic,
  y: number,
  counts: boolean,
  dpr: number,
): DrawnRule {
  const parts: [number, number][] = [];
  let start = el.x0;
  const foldMarks: DrawnRule["folds"] = [];
  for (const fold of el.folds) {
    const m = (fold.x0 + fold.x1) / 2;
    parts.push([start, m - 4]);
    start = m + 4;
    const count =
      counts && fold.x1 - fold.x0 >= 120
        ? {
            key: `fold-${String(fold.a)}`,
            role: "rule" as const,
            text: `${String(fold.count)} releases`,
            x: m,
            y: y + 8 + TEXT + 15,
            anchor: "middle" as const,
            face: "sans" as const,
            strong: false,
            knot: null,
            lane: null,
            box: textBox(m, y + 8 + TEXT + 15, `${String(fold.count)} releases`, "middle", "sans"),
          }
        : null;
    foldMarks.push({ x: m, count });
  }
  parts.push([start, el.x1]);
  const special = new Set<number>([el.first, el.last]);
  if (ends) {
    special.add(ends.read);
    special.add(ends.answered);
  }
  const sides = new Set<number>();
  for (const fold of el.folds) {
    sides.add(fold.a - 1);
    sides.add(fold.b + 1);
  }
  const ticks = el.columns.map((c) => {
    const r = c.r;
    const long = special.has(r) || r % 5 === 0;
    return { x: snap(el.x(r, 0), 1, dpr), long, r };
  });
  // The numbers: those that must stand first, then the others, each left out where it would touch one placed.
  const wanted = el.columns
    .map((c) => c.r)
    .filter((r) => el.pitch >= 22 || special.has(r) || sides.has(r) || r % 5 === 0)
    .sort(
      (a, b) => Number(special.has(b)) - Number(special.has(a)) || Number(sides.has(b)) - Number(sides.has(a)) || a - b,
    );
  const numbers: DrawnLabel[] = [];
  const marks = foldMarks.map((m) => boxAround(m.x, y, 6, 6));
  for (const r of wanted) {
    const text = String(r);
    // A number near the rule's end is moved inward to end at it (it stays over its release's column).
    const half = textWidth(text) / 2;
    const nx = Math.min(Math.max(el.x(r, 0), el.x0 + half), el.x1 - half);
    const box = textBox(nx, y + 8 + TEXT, text, "middle", "mono");
    if (numbers.some((n) => overlaps(grow(n.box, 2), box)) || marks.some((m) => overlaps(m, box))) continue;
    numbers.push({
      key: `release-${text}`,
      role: "rule",
      text,
      x: nx,
      y: y + 8 + TEXT,
      anchor: "middle",
      face: "mono",
      strong: false,
      knot: null,
      lane: null,
      box,
    });
  }
  return {
    y,
    parts,
    ticks: ticks.map(({ x: tx, long }) => ({ x: tx, long })),
    numbers,
    folds: foldMarks,
    releases: el.columns.map((c) => c.r),
    yearsY: y + 12 + 2 * TEXT,
  };
}

/** A mark of a gene's life (not a step of a path). */
function lifeKnot(kind: KnotKind, key: string, place: Place, x: number, y: number): DrawnKnot {
  const source: LineageKnot = {
    key,
    kind,
    steps: [],
    reasons: [],
    place,
    lane: 0,
    to: 0,
    crossing: null,
    splits: 0,
    merges: 0,
    name: null,
    version: null,
    bridge: null,
    through: null,
    old: null,
    new: null,
  };
  const box = boxAround(x, y, markRadius(kind, "mini"));
  return { key, kind, x, y, angle: 0, framed: false, loopHalf: 0, walk: 0, box, lanes: [0, 0], source };
}

/** The miniature of a gene that answers nothing (DESIGN.md, "The path drawing", a gene's life): its thread over the
 *  runs of releases it is active at, a cap after its last release where it ended, the open ring at the release read
 *  and the dashed empty square where the answer would stand, at the release asked; a slot a place, as every
 *  miniature (`tight` where the box is too small for them). */
export function layoutLife(
  life: GeneLife,
  read: number | null,
  asked: number,
  options: Pick<LayoutOptions, "width" | "height" | "dpr">,
): PathLayout {
  const d = DIM.mini;
  const width = Math.max(96, options.width);
  const height = options.height ?? 28;
  const dpr = options.dpr ?? 1;
  const runs = life.active.map(([a, b]) => [a, b ?? Math.max(a, asked)] as const);
  const ended = life.active.every(([, b]) => b !== null);
  const last = Math.max(...runs.map(([, b]) => b));
  const cap: Place = { r: last, at: 0.5 };
  const places: Place[] = [
    ...runs.flatMap(([a, b]) => [
      { r: a, at: 0 },
      { r: b, at: 0 },
    ]),
    ...(ended ? [cap] : []),
    ...(read === null ? [] : [{ r: read, at: 0 }]),
    { r: asked, at: 0 },
  ];
  const s = slots(places, d.pad, width - d.pad);
  const x = (p: Place) => (s ? snap(s.x(p), d.tickWidth, dpr) : d.pad);
  const y = snap(height / 2, d.thread, dpr);
  const pieces: DrawnPiece[] = runs.map(([a, b], i) => {
    const x0 = x({ r: a, at: 0 });
    const x1 = ended && b === last ? x(cap) : x({ r: b, at: 0 });
    return {
      d: `M${f(x0)},${f(y)}H${f(x1)}`,
      dashed: false,
      strong: true,
      order: i,
      points: [
        [x0, y],
        [x1, y],
      ],
    };
  });
  if (ended) {
    const xc = x(cap);
    const half = d.tick / 2;
    pieces.push({
      d: `M${f(xc)},${f(y - half)}V${f(y + half)}`,
      dashed: false,
      strong: true,
      order: pieces.length,
      points: [
        [xc, y - half],
        [xc, y + half],
      ],
      cap: true,
    });
  }
  const knots = [
    ...(read === null ? [] : [lifeKnot("read", "k0", { r: read, at: 0 }, x({ r: read, at: 0 }), y)]),
    lifeKnot("no-answer", "k1", { r: asked, at: 0 }, x({ r: asked, at: 0 }), y),
  ];
  // An ended life asked about later: the empty answer is joined to the cap by a line of the context (the releases
  // between, at which the gene is not), so that it never stands alone at the drawing's edge.
  const rest: DrawnLoose[] = [];
  const answerAt = knots[knots.length - 1];
  if (ended && answerAt && asked > last) {
    const a = x(cap) + 3;
    const b = answerAt.box.x0 - 3;
    if (b > a)
      rest.push({
        d: `M${f(a)},${f(y)}H${f(b)}`,
        knot: answerAt.key,
        side: "in",
        j: 0,
        points: [
          [a, y],
          [b, y],
        ],
      });
  }
  return {
    scale: "mini",
    width,
    height,
    pitch: s?.slot ?? 0,
    tight: s === null,
    lanes: [
      {
        y,
        x0: Math.min(...pieces.map((p) => p.points[0]?.[0] ?? 0)),
        x1: Math.max(...pieces.map((p) => p.points[1]?.[0] ?? 0)),
      },
    ],
    pieces,
    track: "",
    knots,
    loose: rest,
    candidates: [],
    labels: [],
    folds: [],
    rule: null,
    assemblies: [],
    counted: { loose: {}, candidates: 0, steps: 0 },
    elastic: null,
    down: null,
  };
}
