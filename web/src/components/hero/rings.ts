// The home's picture: the releases as rings, an architectural piece in hairlines, sparse and exact. Each Ensembl
// release of the graph is one ring, the first innermost (`GET /organisms/{organism}/history`), its line the brighter
// the more gene ids are active there. Outside a ring, a tick for every `unit` gene ids whose first release it is
// (`created`); inside it, a tick for every `unit` retirements of a gene id on the way into it (`retired`), running the
// other way round; between it and the ring inside it, a spoke for every `fanUnit` gene versions whose history edges
// fan out to two or more versions or in from two or more (`one_to_many` + `many_to_one`, exact), in the event hue, a
// stroke heavier than a tick, running from where its new ids' ticks start. Ticks and spokes of every ring stand at one
// angular pitch, the unit chosen so that the busiest run of new ids or retirements makes one turn: each run fills an
// arc of its own count, and equal counts are equal angles (a radial chart). The fans are far fewer than the ids, so
// they are counted by a unit of their own (the smallest round number at which the busiest ring's spokes make at most
// one turn), named in the caption's key. A count that is not a whole number of units ends in a shorter tick as long
// as the rest is of a unit, so nothing is rounded; every tenth tick is longer, as on a ruler. The first ring of each
// later assembly is drawn in the assembly-change hue. In the dark a ring glows softly, in a neutral light, by how much
// Ensembl changed in it (new versions, new ids and retirements over the ids active: its churn); in the light theme the
// rings are true ink alone (the new ids' ticks in the ink, the retirements' in the context's ink), with no glow on the
// paper. Each turns at a pace set by its churn, so slowly that the picture is at rest: the most churned ring's ticks
// move about a pixel a second at the rim.
//
// The journey this visit follows is traced through the rings as one thread in the history hue (`threadOf`): from the
// ring of the release its identifier is read at to the ring of the release it is answered at, on the ray straight up;
// where Ensembl's history continues one id by another, the thread moves one lane anticlockwise by an arc between the
// two rings of that step, so a lane is one stable id. Each step its words count is a grain at its release's ring: of
// the history hue for a new version or a change of id (smaller where Ensembl maps a version to itself), of the event
// hue where the mapping fans there (a split or a merge), of the assembly-change hue across a change of assembly; a
// step into or through another database is a small circle in the external hue. A casing of the paper parts the ticks
// under the thread. On arrival the rings grow from the first release outward, the thread is then drawn once by a pen
// in the order the journey was walked, and afterwards a light travels it on a slow cycle: where it passes, the thread
// is a stroke heavier, its grains a size larger, and the ticks about it a step darker (in the dark, lighter). That
// light is the only thing that moves of itself besides the rings' slow turn.
//
// Labels name the first ring and its assembly, the first ring of the assembly in force with its name, each other
// later assembly's first ring with its name and the last ring, each on a ray of its own; on the ray straight down
// stands a scale of years, each at the ring of the first release Ensembl published in it. Each appears as its ring
// grows in, on the picture's own clock. The ring under the pointer answers over a moment: its line in full ink, its
// ticks longer, the other rings a step back. The disc is the largest whole disc the room leaves clear of the words
// (`fittedPlace`). In forced colours every hue is the system's text colour: the thread is told from the ticks by its
// casing, a split or merge's grain by a second circle about it, a change of assembly's by a bar along its ring.
//
// One fragment shader draws all of it over the disc's square (WebGL2): every line anti-aliased at device pixels, the
// glow without a blur pass, one draw call a frame. Without WebGL2, or where WebGL draws in software, the same picture
// is drawn once on a 2D canvas (in slices, so that no long task holds the page) and holds still.
import type { ConversionResult, HistoryResponse, PathStep } from "../../api/types";
import { crossesAssembly } from "../../lib/path/assembly";
import { journeySteps, stableId } from "../../lib/path/steps";
import type { YearMark } from "../../lib/releaseDates";
import {
  devicePixels,
  stillContext,
  hostPicture,
  programsDone,
  reachOf,
  startProgram,
  uniformsOf,
  type HeroRoom,
  type Inks,
  type Picture,
  type Rgb,
} from "../figure/canvas";
import { readRelease } from "../../lib/values";

export interface RingsModel {
  releases: number[];
  /** The assembly each release is served on (its name). */
  assemblies: string[];
  active: number[];
  created: number[];
  retired: number[];
  fans: number[];
  /** New versions, id changes and retirements on the way into a release, over its active gene ids. */
  churn: number[];
  /** Gene ids per tick. */
  unit: number;
  /** Gene versions per spoke: the fans are far fewer than the ids, so they are counted by a unit of their own, the
   *  smallest round number at which the busiest ring's spokes make at most one turn at the ticks' pitch. */
  fanUnit: number;
  /** The ticks of the busiest run of new ids or retirements of any ring: they make one turn (the pitch of every ring's
   *  ticks and spokes is a turn over this). */
  turn: number;
  /** Ring indices at which a later assembly begins. */
  changes: number[];
}

/** The rings of a graph's history; `bands` its assemblies by release (the first band is where the graph begins). */
export function ringsOf(
  history: HistoryResponse,
  bands: readonly { name: string; first: number; last: number }[],
): RingsModel {
  const releases = history.releases.map((r) => r.release);
  const at = new Map(releases.map((r, k) => [r, k]));
  const retired = releases.map(() => 0);
  const fans = releases.map(() => 0);
  const changed = releases.map(() => 0);
  for (const t of history.transitions) {
    const k = at.get(t.to_release);
    if (k === undefined) continue;
    retired[k] = (retired[k] ?? 0) + t.retired;
    fans[k] = (fans[k] ?? 0) + (t.one_to_many ?? 0) + (t.many_to_one ?? 0);
    changed[k] = (changed[k] ?? 0) + t.version_changes + t.id_changes + t.retired;
  }
  const active = history.releases.map((r) => r.genes_active);
  // The first release's ids are where the graph begins, not ids created there.
  const created = history.releases.map((r, k) => (k === 0 ? 0 : r.created));
  // The busiest run of any ring, of new ids or retirements, sets the one pitch of ticks and spokes.
  const busiest = Math.max(1, ...created, ...retired);
  // About 240 ticks on the busiest ring, at a round number of ids per tick.
  const raw = busiest / 240;
  const unit = ROUND.find((u) => u >= raw) ?? Math.ceil(raw);
  const turn = Math.max(1, Math.ceil(busiest / unit - 1e-4));
  // The fans' own unit: the smallest round number at which the busiest ring's spokes make at most one turn.
  const mostFans = Math.max(0, ...fans.slice(1));
  const fanUnit = ROUND.find((u) => mostFans / u <= turn) ?? Math.ceil(mostFans / turn);
  return {
    releases,
    assemblies: releases.map((r) => bands.find((b) => r >= b.first && r <= b.last)?.name ?? ""),
    active,
    created,
    retired,
    fans,
    churn: releases.map((_, k) => (changed[k] ?? 0) / Math.max(1, active[k] ?? 1)),
    unit,
    fanUnit,
    turn,
    changes: bands
      .slice(1)
      .map((b) => at.get(b.first))
      .filter((k): k is number => k !== undefined),
  };
}

/** The round numbers a unit is chosen from. */
const ROUND = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

// ---------------------------------------------------------------------------------------------------------------------
// The journey of the visit, traced through the rings.

/** What a ring of the journey carries: nothing; a grain for a new version of the same id; a grain of the event hue
 *  where Ensembl's mapping fans there (a split or a merge); a grain for a change of id without a fan; a small grain
 *  where Ensembl maps a version to itself; a circle for a step through another database. */
export const MARK = { none: 0, version: 1, fan: 2, change: 3, same: 4, external: 5, handoff: 6 } as const;
/** Which mark a ring keeps where two steps are taken at it: the rarer event. */
const MARK_RANK = [9, 5, 1, 4, 6, 3, 2];

export interface RingsThread {
  /** For each ring, the lane the journey stands on there: 0 the ray straight up, one lane anticlockwise for each change
   *  of id on the way (away from the rays the rings' labels stand on) (a lane is one stable id); -1 where the journey does not pass. */
  lane: number[];
  /** For each ring k, how the journey passes between the ring inside it and it: 0 not at all, 1 straight on its lane,
   *  2 with an arc from the lane at ring k - 1 to the lane at ring k (Ensembl's history continues one id by another). */
  gap: number[];
  /** For each ring, the mark of the step taken at it (`MARK`). */
  mark: number[];
  /** For each ring the journey passes, how far along the journey it is (0 where the walk begins, 1 where it ends). */
  along: number[];
  /** The rings in the order walked. */
  walk: number[];
}

/** The mark of a step of Ensembl's history (`changed`: its two ids differ): a fan before a change of assembly before
 *  a change of id before a new version; a version mapped to itself is the least. */
function historyMark(step: PathStep, changed: boolean): number {
  if (step.splits > 0 || step.merges > 0) return MARK.fan;
  if (crossesAssembly(step)) return MARK.handoff;
  if (changed) return MARK.change;
  return step.kind === "self_loop" ? MARK.same : MARK.version;
}

/** The angle between two lanes (radians). */
export const LANE = (7 * Math.PI) / 180;

/** The journey of an answer as a thread through the rings: the steps its words count (`journeySteps`), each at its
 *  true releases. A history step runs between the rings of its two releases; where its two ids differ the thread
 *  moves one lane anticlockwise by an arc between the two rings; a step from one identifier to another at one release
 *  (into, out of or through another database) is a circle at that release's ring; between two steps, from the release the identifier
 *  is read at to its first step and from its last step to the release it is answered at, the id stands unchanged and
 *  the thread runs straight on its lane. Null where fewer than two rings are passed. */
export function threadOf(result: ConversionResult, model: Pick<RingsModel, "releases">): RingsThread | null {
  const n = model.releases.length;
  const at = new Map(model.releases.map((r, k) => [r, k]));
  const lane = model.releases.map(() => -1);
  const gap = model.releases.map(() => 0);
  const mark = model.releases.map(() => 0);
  const walk: number[] = [];
  const cost: number[] = [];
  // Where the walk stands (the ring, -1 before it begins) and on which lane.
  const walker = { ring: -1, lane: 0 };
  const stand = (k: number, spent: number) => {
    lane[k] = walker.lane;
    walk.push(k);
    cost.push(spent);
    walker.ring = k;
  };
  // Walk straight on the lane to ring `k` (the id is unchanged over these releases).
  const reach = (k: number) => {
    if (walker.ring < 0) {
      stand(k, 0);
      return;
    }
    while (walker.ring !== k) {
      const next = walker.ring + Math.sign(k - walker.ring);
      const between = Math.max(walker.ring, next);
      if (gap[between] === 0) gap[between] = 1;
      stand(next, 1);
    }
  };
  const put = (k: number, kind: number) => {
    if ((MARK_RANK[kind] ?? 9) < (MARK_RANK[mark[k] ?? 0] ?? 9)) mark[k] = kind;
  };
  // The journey begins at the ring of the release its identifier is read at.
  const readAt = readRelease(result);
  const read = readAt === null ? undefined : at.get(readAt);
  if (read !== undefined) reach(read);
  for (const step of journeySteps(result)) {
    const older = step.old_release === null ? undefined : at.get(step.old_release);
    const newer = step.new_release === null ? undefined : at.get(step.new_release);
    if ((step.kind === "history" || step.kind === "self_loop") && older !== undefined && newer !== undefined) {
      // The walk takes the step from the ring nearer to where it stands.
      const forward =
        walker.ring < 0
          ? result.to_release >= (readAt ?? 0)
          : Math.abs(walker.ring - older) <= Math.abs(walker.ring - newer);
      const from = forward ? older : newer;
      const to = forward ? newer : older;
      reach(from);
      const changed = step.source !== null && stableId(step.source) !== stableId(step.target);
      if (changed) walker.lane += 1;
      if (Math.abs(to - from) === 1) {
        gap[Math.max(from, to)] = changed ? 2 : 1;
        stand(to, changed ? 3 : 1);
      } else reach(to);
      put(newer, historyMark(step, changed));
      continue;
    }
    const release = step.release ?? step.new_release ?? step.old_release;
    const k = release === null ? undefined : at.get(release);
    if (k === undefined) continue;
    reach(k);
    // A step from one identifier to another at one release: into, out of or through another database (a base id
    // read as its own version is no such step).
    if (step.source !== null && stableId(step.source) !== stableId(step.target)) put(k, MARK.external);
  }
  // And ends at the ring of the release it is answered at: the answer's id stands unchanged from its last step there.
  const answered = at.get(result.to_release);
  if (answered !== undefined && walker.ring >= 0) reach(answered);
  if (walk.length < 2 || n < 2) return null;
  const total = cost.reduce((a, b) => a + b, 0) || 1;
  const along = model.releases.map(() => 0);
  let spent = 0;
  walk.forEach((k, i) => {
    spent += cost[i] ?? 0;
    along[k] = spent / total;
  });
  return { lane, gap, mark, along, walk };
}

/** What a journey's thread shows, for the sentence a screen reader reads: the releases it runs from and to, how many
 *  lanes it moves aside (changes of id by Ensembl's history), and whether it carries a grain of a split or merge, of a
 *  change of assembly, or a circle of a step through another database. */
export interface ThreadSaid {
  from: number;
  to: number;
  lanes: number;
  fan: boolean;
  handoff: boolean;
  external: boolean;
}

export function threadSaid(thread: RingsThread, model: Pick<RingsModel, "releases">): ThreadSaid {
  const first = thread.walk[0] ?? 0;
  const last = thread.walk.at(-1) ?? 0;
  return {
    from: model.releases[first] ?? 0,
    to: model.releases[last] ?? 0,
    lanes: Math.max(0, ...thread.lane),
    fan: thread.mark.includes(MARK.fan),
    handoff: thread.mark.includes(MARK.handoff),
    external: thread.mark.includes(MARK.external),
  };
}

/** The share of the rings a journey's thread passes (0 to 1): how much of the disc it crosses. */
export function threadSpan(result: ConversionResult, model: Pick<RingsModel, "releases">): number {
  const thread = threadOf(result, model);
  if (!thread) return 0;
  return (Math.max(...thread.walk) - Math.min(...thread.walk)) / Math.max(1, model.releases.length - 1);
}

/** The number of ticks a count makes at `unit` ids a tick: whole ticks, and the length of a last shorter one (0–1). */
export function ticksOf(count: number, unit: number): { whole: number; rest: number } {
  const whole = Math.floor(count / unit);
  return { whole, rest: (count - whole * unit) / unit };
}

/** The angle between two ticks: a turn over the busiest run's ticks. */
export function pitchOf(model: Pick<RingsModel, "turn">): number {
  return (2 * Math.PI) / model.turn;
}

// ---------------------------------------------------------------------------------------------------------------------
// Where the disc stands: clear of every word of the hero, inside the picture's ends.

/** The disc: its centre, and its inner and outer rings' radii (CSS px). */
export interface RingsPlace {
  cx: number;
  cy: number;
  inner: number;
  outer: number;
}

/** The inner ring's radius, a share of the outer's. */
const INNER = 0.14;

/** The length of a tick (CSS px) for rings `spacing` apart. */
function tickOf(spacing: number): number {
  return Math.max(3.5, Math.min(9, 1.45 * spacing));
}

/** The outer radius of `n` rings whose ticks reach no further than `room` from the centre: the longest tick, every
 *  tenth, is 1.75 ticks, and a tick's length follows the rings' spacing, which follows the radius. */
function outerWithin(room: number, n: number): number {
  let outer = room - 16;
  for (let i = 0; i < 4; i++) outer = room - 1.75 * tickOf(((1 - INNER) * outer) / Math.max(1, n - 1));
  return Math.max(0, outer);
}
/** The least outer radius of a disc worth drawing (CSS px). */
const LEAST_RADIUS = 44;
/** The ends of the picture: the content column's left edge, and the right edge every picture of the home may reach
 *  (`reachOf`, components/figure/canvas.ts). */
export function pictureEnds(room: HeroRoom): { left: number; right: number } {
  return { left: room.left, right: reachOf(room.width, room.right) };
}

/** The largest whole disc of `n` rings the hero's room holds: inside the picture's ends, under the top margin and
 *  above the caption, its ticks included, and clear of every block of the words by a margin (each block as inked: a
 *  line of text as long as it runs, so the disc may stand nearer a short line than a long one). Found on a grid of
 *  centres 4 px apart, then pixel by pixel about the grid's best; of equal discs the one farthest right (the home's
 *  picture ends at one right edge), then the one nearest the room's middle height. Null where no disc worth drawing
 *  fits. */
function fittedPlace(room: HeroRoom, n: number, blocks: readonly LabelBox[]): RingsPlace | null {
  const narrow = room.width < 720;
  const ends = pictureEnds(room);
  const top = narrow ? 12 : 20;
  const bottom = Math.min(room.height, room.captionTop) - (narrow ? 12 : 22);
  const gap = narrow ? 12 : 40;
  const walls = blocks.length ? blocks : room.words ? [room.words] : [];
  const middle = (top + bottom) / 2;
  interface Disc {
    cx: number;
    cy: number;
    r: number;
  }
  // The radius of the largest disc about a centre: to the picture's ends, the top, the foot and every block.
  const discAt = (cx: number, cy: number): Disc => {
    let r = Math.min(cx - ends.left, ends.right - cx, cy - top, bottom - cy);
    for (const b of walls) {
      const dx = Math.max(b.left - cx, 0, cx - b.right);
      const dy = Math.max(b.top - cy, 0, cy - b.bottom);
      r = Math.min(r, Math.hypot(dx, dy) - gap);
    }
    return { cx, cy, r };
  };
  const better = (a: Disc, b: Disc) =>
    a.r > b.r + 0.01 ||
    (a.r > b.r - 0.01 && (a.cx > b.cx || (a.cx === b.cx && Math.abs(a.cy - middle) < Math.abs(b.cy - middle))));
  let best: Disc | null = null;
  for (let cy = Math.ceil(top + LEAST_RADIUS); cy <= bottom - LEAST_RADIUS; cy += 4)
    for (let cx = Math.ceil(ends.left + LEAST_RADIUS); cx <= ends.right - LEAST_RADIUS; cx += 4) {
      const disc = discAt(cx, cy);
      if (!best || better(disc, best)) best = disc;
    }
  if (!best) return null;
  // Then pixel by pixel about the grid's best, so that the disc does not lose the grid's step.
  const rough: Disc = best;
  for (let cy = rough.cy - 3; cy <= rough.cy + 3; cy++)
    for (let cx = rough.cx - 3; cx <= rough.cx + 3; cx++) {
      const disc = discAt(cx, cy);
      if (better(disc, best)) best = disc;
    }
  const outer = outerWithin(best.r, n);
  if (outer < LEAST_RADIUS) return null;
  return { cx: best.cx, cy: best.cy, inner: outer * INNER, outer };
}

/** The place of `n` rings in the hero's room: the largest whole disc clear of every block of the words (`fittedPlace`),
 *  or none where no disc worth drawing fits. */
export function ringsPlace(room: HeroRoom, n: number): RingsPlace | null {
  return fittedPlace(room, n, room.blocks ?? []);
}

/** The radius of ring `k` of `n`. */
export function radiusOf(place: Pick<RingsPlace, "inner" | "outer">, k: number, n: number): number {
  return place.inner + (n > 1 ? k / (n - 1) : 1) * (place.outer - place.inner);
}

export interface RingLabel {
  k: number;
  /** The ring's release, or empty where its label gives the assembly's name alone. */
  release: string;
  /** The assembly's name, or the busiest ring's count of new ids, or empty. */
  name: string;
  x: number;
  y: number;
  /** Where the text stands from its point: after it, or centred under it. */
  align: "after" | "under";
  /** A year of the scale of years (quieter than a ring's own label). */
  year?: boolean;
}

/** The least distance between two years of the scale (CSS px between their rings). */
const YEAR_GAP = 15;

/** The scale of years: on the ray straight down from the centre, a year at the ring of the first release Ensembl
 *  published in it (`years`: the site's one row of years, `yearRow` of lib/releaseDates.ts; a release the api states
 *  no date of has none). Every year where their rings lie at least `YEAR_GAP` apart, else every second, fifth or tenth
 *  year (the years that are multiples of it), so that the scale keeps one step from the centre to the rim; none where
 *  even those would crowd. */
export function yearLabels(
  model: Pick<RingsModel, "releases">,
  place: RingsPlace,
  years: readonly YearMark[],
  bottom: number,
): RingLabel[] {
  const n = model.releases.length;
  const firsts = years.flatMap((y) => {
    const k = model.releases.indexOf(y.release);
    return k >= 0 ? [{ year: y.year, k }] : [];
  });
  const yOf = (k: number) => place.cy + radiusOf(place, k, n);
  for (const step of [1, 2, 5, 10]) {
    const kept = firsts.filter((f) => f.year % step === 0 && yOf(f.k) + LABEL_HEIGHT / 2 <= bottom);
    if (kept.length < 2 || kept.some((f, i) => i > 0 && yOf(f.k) - yOf(kept[i - 1]?.k ?? 0) < YEAR_GAP)) continue;
    return kept.map((f) => ({
      k: f.k,
      release: "",
      name: String(f.year),
      x: place.cx,
      y: yOf(f.k),
      align: "under",
      year: true,
    }));
  }
  return [];
}

/** The rays labels stand on, by preference: the horizontal and rays stepped 28° from it (screen angles). */
const RAY = (28 * Math.PI) / 180;
const RAYS: readonly (readonly number[])[] = [
  [0, -RAY, RAY, -2 * RAY, 2 * RAY],
  [-RAY, 0, -2 * RAY, RAY, 2 * RAY],
];
/** A label's height (CSS px) and the least gap between two labels. */
const LABEL_HEIGHT = 16;
const LABEL_GAP = 6;

interface LabelBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const clash = (a: LabelBox, b: LabelBox, gap: number) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

interface Wanted {
  k: number;
  /** Its texts, by preference. */
  texts: { release: string; name: string }[];
  /** Never left out. */
  always: boolean;
}

/** The labels wanted, in the order they are placed, one a ring (`wide`: from 641 px, every one; else the first, the
 *  assembly in force and the last). */
function wantedLabels(model: RingsModel, wide: boolean): Wanted[] {
  const n = model.releases.length;
  const release = (k: number) => String(model.releases[k] ?? "");
  const named = (k: number, name: string) =>
    name
      ? [
          { release: release(k), name },
          { release: "", name },
        ]
      : [{ release: release(k), name: "" }];
  const inForce = model.changes.at(-1) ?? 0;
  const wanted: Wanted[] = [
    { k: 0, texts: named(0, model.assemblies[0] ?? ""), always: true },
    { k: inForce, texts: named(inForce, model.assemblies[inForce] ?? ""), always: true },
    { k: n - 1, texts: named(n - 1, ""), always: true },
  ];
  if (wide)
    for (const k of [...model.changes].reverse())
      wanted.push({ k, texts: named(k, model.assemblies[k] ?? ""), always: false });
  // One label a ring: the first wanted of it.
  return wanted.filter((w, i) => wanted.findIndex((o) => o.k === w.k) === i);
}

/** The labels, each on its ring where the ring meets a ray from the centre (on a horizon, under one of the ring's two
 *  ends), on a scrap of its own: the first ring with its assembly's name; the first ring of the assembly in force (the
 *  last release's) with its name; the last ring; then each other later assembly's first ring with its name (the ring
 *  with the most new ids is named with its count beside the pointer and to a screen reader). Consecutive labels stand
 *  on alternate rays, and a label moves to another ray, then gives up its release number and keeps its name, before it is left out where it would come within 6 px of
 *  another label (the first, the assembly in force and the last are never left out). Every label stays inside the
 *  picture's ends, clear of the words and above the caption. Below 641 px, the first, the assembly in force and the
 *  last only. `charWidth`: a character of the labels' type. */
export function ringLabels(
  model: RingsModel,
  place: RingsPlace,
  room: HeroRoom,
  years: readonly YearMark[] = [],
  charWidth = 7,
): RingLabel[] {
  const n = model.releases.length;
  if (n === 0 || place.outer <= 0) return [];
  const ends = pictureEnds(room);
  const wanted = wantedLabels(model, room.width >= 641);
  // Each label's turn on the rays: by its ring's order among the labels wanted.
  const order = new Map([...wanted].sort((a, b) => a.k - b.k).map((w, i) => [w.k, i % 2]));
  const anchors = (k: number): Pick<RingLabel, "x" | "y" | "align">[] => {
    const r = radiusOf(place, k, n);
    return (RAYS[order.get(k) ?? 0] ?? []).map((a) => ({
      x: place.cx + r * Math.cos(a),
      y: place.cy + r * Math.sin(a),
      align: "after",
    }));
  };
  const widthOf = (text: { release: string; name: string }) =>
    (text.release.length + text.name.length + (text.release && text.name ? 1 : 0)) * charWidth + 8;
  const boxOf = (a: Pick<RingLabel, "x" | "y" | "align">, w: number): LabelBox => {
    const left = a.align === "under" ? a.x - w / 2 : a.x + 3;
    return { left, top: a.y - LABEL_HEIGHT / 2, right: left + w, bottom: a.y + LABEL_HEIGHT / 2 };
  };
  const words = room.words;
  const inside = (b: LabelBox) =>
    b.left >= ends.left &&
    b.right <= ends.right &&
    b.top >= 0 &&
    b.bottom <= room.captionTop - 4 &&
    !(words && clash(b, words, 4));
  const placed: { label: RingLabel; box: LabelBox }[] = [];
  const free = (b: LabelBox) => placed.every((p) => !clash(b, p.box, LABEL_GAP));
  for (const w of wanted) {
    const tries = w.texts.flatMap((text) =>
      anchors(w.k).map((at) => {
        return { text, a: at, box: boxOf(at, widthOf(text)) };
      }),
    );
    const found =
      tries.find((t) => inside(t.box) && free(t.box)) ?? (w.always ? tries.find((t) => inside(t.box)) : undefined);
    if (found) placed.push({ label: { k: w.k, ...found.text, ...found.a }, box: found.box });
  }
  // The scale of years, from 641 px: on the ray straight down, which no ring's label stands on.
  const scale = room.width >= 641 ? yearLabels(model, place, years, room.captionTop - 4) : [];
  return [...placed.map((p) => p.label).sort((a, b) => a.k - b.k), ...scale];
}

/** The ring under a point (CSS px), or -1. */
export function ringAt(place: RingsPlace, n: number, p: { x: number; y: number }): number {
  const d = Math.hypot(p.x - place.cx, p.y - place.cy);
  const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : 1;
  const f = (d - place.inner) / Math.max(1e-6, spacing);
  if (f < -0.6 || f > n - 0.4) return -1;
  return Math.max(0, Math.min(n - 1, Math.round(f)));
}

// ---------------------------------------------------------------------------------------------------------------------
// The renderer.

/** Seconds the rings take to grow from the first release to the last, once. */
const GROW_SECONDS = 3.2;
/** The ease of the growth. */
const GROW_EASE = 0.85;
/** The pen that draws the journey of the visit, once: it starts when the rings have grown and takes `PEN_SECONDS`. */
const PEN_START = GROW_SECONDS + 0.15;
const PEN_SECONDS = 1.9;
/** The light that travels the journey: every `LIGHT_PERIOD` seconds it runs the journey's length in `LIGHT_SECONDS`,
 *  the first time `LIGHT_FIRST` seconds after the start. Nothing else of the picture moves by more than the rings'
 *  slow turn. */
const LIGHT_FIRST = PEN_START + PEN_SECONDS + 1.4;
const LIGHT_PERIOD = 20;
const LIGHT_SECONDS = 8;
/** The pace of a ring in the dark (radians a second): the calmest, and how much more the most churned turns; the
 *  light theme turns at half it (`paceShare`). The most churned ring's ticks move about a pixel a second at the rim in
 *  the light (0.0032 rad/s at 341 px), about two in the dark: a turn seen only by one who watches for it. */
const PACE_CALM = 0.0004;
const PACE_CHURN = 0.006;
/** How long a ring takes to answer the pointer, and to settle once the pointer has left it (ms). */
const FOCUS_IN_MS = 160;
const FOCUS_OUT_MS = 380;
/** The share of the pace (`PACE_CALM`, `PACE_CHURN`) the theme turns the rings at: the light theme, where every tick is
 *  ink on the paper, at half the dark's. */
export const paceShare = (inks: Pick<Inks, "dark">): number => (inks.dark ? 1 : 0.5);
/** The golden angle: each ring's ticks start a little further round than the ring inside it. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The rings grown in at `seconds` (a fraction of rings: ring `k` is drawn once this passes it, fading in over three). */
function growAt(seconds: number, n: number): number {
  return -3 + (n + 7) * Math.min(1, seconds / GROW_SECONDS) ** GROW_EASE;
}

/** How far ring `k` has grown in (0 not yet, 1 drawn) at `grow`, as the shader draws it (its label with it). */
function grownOf(grow: number, k: number): number {
  return Math.max(0, Math.min(1, (grow - k) / 3));
}

function paceOf(model: RingsModel): { pace: number[]; churn: number[] } {
  const most = Math.max(1e-6, ...model.churn);
  const churn = model.churn.map((c) => Math.sqrt(c / most));
  return { pace: churn.map((c) => PACE_CALM + PACE_CHURN * c), churn };
}

/** How far along the journey the pen has drawn at `seconds` (0 to 1; below 0 before it starts). */
function penAt(seconds: number): number {
  const x = (seconds - PEN_START) / PEN_SECONDS;
  if (x <= 0) return -1;
  if (x >= 1) return 1;
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/** The light on the journey at `seconds`: how far along it is (0 to 1) and its strength (it rises and falls at the
 *  journey's ends); null between two passes. */
function lightAt(seconds: number): { along: number; strength: number } | null {
  const t = seconds - LIGHT_FIRST;
  if (t < 0) return null;
  const x = (t % LIGHT_PERIOD) / LIGHT_SECONDS;
  if (x > 1) return null;
  const rise = Math.min(1, x / 0.06);
  const fall = Math.min(1, (1 - x) / 0.1);
  return { along: x, strength: Math.max(0, Math.min(rise, fall)) };
}

/** Where the journey is (CSS px) once `along` of it is walked (0 to 1). */
function threadPoint(
  thread: RingsThread,
  along: number,
  place: RingsPlace,
  n: number,
): { x: number; y: number } | null {
  const { walk } = thread;
  for (let i = 1; i < walk.length; i++) {
    const a = walk[i - 1] ?? 0;
    const b = walk[i] ?? 0;
    const s0 = thread.along[a] ?? 0;
    const s1 = thread.along[b] ?? 0;
    if (along > s1 && i < walk.length - 1) continue;
    const t = s1 > s0 ? Math.max(0, Math.min(1, (along - s0) / (s1 - s0))) : 1;
    const r0 = radiusOf(place, a, n);
    const r1 = radiusOf(place, b, n);
    const a0 = -Math.PI / 2 - (thread.lane[a] ?? 0) * LANE;
    const a1 = -Math.PI / 2 - (thread.lane[b] ?? 0) * LANE;
    let r = r0 + (r1 - r0) * t;
    let angle = a1;
    if (thread.gap[Math.max(a, b)] === 2) {
      const middle = (r0 + r1) / 2;
      if (t < 0.25) {
        r = r0 + ((middle - r0) * t) / 0.25;
        angle = a0;
      } else if (t < 0.75) {
        r = middle;
        angle = a0 + ((a1 - a0) * (t - 0.25)) / 0.5;
      } else r = middle + ((r1 - middle) * (t - 0.75)) / 0.25;
    }
    return { x: place.cx + r * Math.cos(angle), y: place.cy + r * Math.sin(angle) };
  }
  return null;
}

const VERTEX = `#version 300 es
precision highp float;
uniform vec4 u_rect; // the square drawn, device px: left, top, right, bottom
uniform vec2 u_res;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0);
  vec2 p = mix(u_rect.xy, u_rect.zw, corner);
  vec2 clip = p / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform vec2 u_centre;    // device px from the top left
uniform float u_inner;
uniform float u_spacing;  // between two rings, device px
uniform int u_n;
uniform float u_dpr;
uniform float u_time;     // seconds the rings have turned
uniform float u_grow;     // rings drawn up to this one (fading in)
uniform vec4 u_focus;     // the ring under the pointer and how far it has answered (0 to 1); the ring the pointer left and how far it still answers
uniform vec2 u_pointer;   // device px, or far away
uniform float u_tick;     // a tick's length, device px
uniform float u_pitch;    // the angle between two ticks
uniform float u_drawn;    // how far along the journey the pen has drawn (0 to 1; negative: not begun)
uniform vec4 u_lamp;      // the light on the journey: where it is (device px), how far along (0 to 1), its strength (0: none)
uniform float u_pace;     // the theme's share of the rings' pace (the light theme turns at half the dark's)
uniform float u_dark;
uniform float u_forced;   // 1 in forced colours: every hue the system's text colour, the kinds told by shape
uniform vec3 u_ink;
uniform vec3 u_context;   // the context's ink (the light theme's retirements)
uniform vec3 u_light;     // the neutral light of the glow
uniform vec3 u_history;
uniform vec3 u_event;
uniform vec3 u_handoff;
uniform vec3 u_external;
uniform vec3 u_paper;
// Per ring: (weight, created ticks, retired ticks, fan spokes), (churn, phase, pace, flags), and of the journey
// (its lane's angle from the ray straight up, its mark, how it passes from the ring inside, how far along it is).
uniform highp sampler2D u_data;
out vec4 colour;

const float TAU = 6.28318530718;
const float PI = 3.14159265359;

vec4 acc;
void over(vec3 rgb, float a) {
  a = clamp(a, 0.0, 1.0);
  acc.rgb += rgb * a * (1.0 - acc.a);
  acc.a += a * (1.0 - acc.a);
}

// The coverage of a run of \`count\` ticks at the one pitch from angle 0 onward, tick i at (i + 0.5) pitches (\`angle\`
// the pixel's angle from the run's start, 0 to TAU), the last tick as long as the rest of the count; \`along\` is how
// far the pixel is from the ring toward the ticks' side (device px), \`d\` its radius, \`ruler\` how much longer every
// tenth tick is, \`wide\` a tick's half width (device px, with its soft edge).
float ticks(float count, float along, float angle, float d, float len, float ruler, float wide) {
  if (count <= 0.0 || along < -0.5) return 0.0;
  float m = ceil(count - 1e-4);
  float a = mod(angle - 0.5 * u_pitch, TAU);
  float i = floor(a / u_pitch + 0.5);
  float turn = TAU / u_pitch;
  if (i > turn - 0.5) i -= turn;
  if (i < 0.0 || i > m - 0.5) return 0.0;
  float arc = abs(a - i * u_pitch) * d;
  arc = min(arc, abs(a - TAU - i * u_pitch) * d);
  float rest = count - floor(count - 1e-4);
  float l = len * (mod(i, 10.0) < 0.5 ? ruler : 1.0) * (i > m - 1.5 ? rest : 1.0);
  float radial = clamp(along + 0.5, 0.0, 1.0) * clamp(l - along + 0.5, 0.0, 1.0);
  return radial * clamp(wide - arc, 0.0, 1.0);
}

// How far \`q\` is from the segment a to b, and how far along it (0 to 1) the nearest point lies.
vec2 toSegment(vec2 q, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = clamp(dot(q - a, ab) / max(1e-6, dot(ab, ab)), 0.0, 1.0);
  return vec2(length(q - a - h * ab), h);
}

vec2 ray(float angle) {
  return vec2(cos(angle), sin(angle));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  vec2 q = p - u_centre;
  float d = length(q);
  float theta = atan(q.y, q.x);
  acc = vec4(0.0);
  float f = (d - u_inner) / u_spacing;
  int k0 = int(floor(f + 0.5));
  float spot = exp(-dot(p - u_pointer, p - u_pointer) / pow(150.0 * u_dpr, 2.0));
  // The pool of the journey's light: what it passes stands a step darker (in the dark, lighter) about it.
  float lampD = length(p - u_lamp.xy);
  float pool = u_lamp.w * exp(-lampD * lampD / pow(56.0 * u_dpr, 2.0));

  // The journey of the visit, over everything (front to back: its light, its marks, its thread, a casing of the
  // paper that parts the ticks under it). In the dark, where the new ids' ticks are in the history hue too, its own
  // line is a step lighter than they are.
  vec3 threadHue = u_dark > 0.5 ? mix(u_history, vec3(1.0), 0.35) : u_history;
  if (u_drawn >= 0.0) {
    if (u_lamp.w > 0.0) {
      over(u_dark > 0.5 ? mix(u_history, vec3(1.0), 0.7) : u_history, u_lamp.w * clamp(2.9 * u_dpr + 0.5 - lampD, 0.0, 1.0));
      over(u_paper, u_lamp.w * clamp(4.4 * u_dpr + 0.5 - lampD, 0.0, 1.0));
      if (u_dark > 0.5) over(u_history, 0.4 * u_lamp.w * exp(-lampD * lampD / pow(11.0 * u_dpr, 2.0)));
    }
    for (int j = -1; j <= 1; j++) {
      int k = k0 + j;
      if (k < 0 || k >= u_n) continue;
      vec4 c = texelFetch(u_data, ivec2(k, 2), 0);
      if (c.y < 0.5) continue;
      float md = length(q - (u_inner + float(k) * u_spacing) * ray(c.x - 0.5 * PI));
      // A mark is no larger than the rings' spacing lets it be (on a phone the rings lie 2 px apart).
      float fit = min(1.0, 0.62 * u_spacing / (2.7 * u_dpr));
      float pen = clamp((u_drawn - c.w) * 60.0 + 1.0, 0.0, 1.0);
      float lit = u_lamp.w * exp(-pow((c.w - u_lamp.z) / 0.035, 2.0));
      if (abs(c.y - 5.0) < 0.5) {
        // A step through another database: a circle.
        float r = (3.1 + 0.8 * lit) * fit * u_dpr;
        over(u_external, pen * clamp(0.75 * u_dpr + 0.5 - abs(md - r), 0.0, 1.0));
        over(u_paper, pen * clamp(r + 1.4 * u_dpr + 0.5 - md, 0.0, 1.0));
      } else if (u_forced > 0.5 && c.y > 5.5) {
        // In forced colours a step across a change of assembly is a bar along its ring (6 by 2 px).
        vec2 v = q - (u_inner + float(k) * u_spacing) * ray(c.x - 0.5 * PI);
        vec2 radial = ray(c.x - 0.5 * PI);
        float across = abs(dot(v, vec2(-radial.y, radial.x)));
        float bar = clamp(3.0 * fit * u_dpr + 0.5 - across, 0.0, 1.0) * clamp(1.0 * u_dpr + 0.5 - abs(dot(v, radial)), 0.0, 1.0);
        over(u_handoff, pen * bar);
        over(u_paper, pen * clamp(3.0 * fit * u_dpr + 1.5 * u_dpr + 0.5 - length(v), 0.0, 1.0));
      } else {
        float r = (abs(c.y - 4.0) < 0.5 ? 1.5 : c.y < 1.5 ? 2.3 : 2.7) * (1.0 + 0.4 * lit) * fit * u_dpr;
        vec3 hue = abs(c.y - 2.0) < 0.5 ? u_event : c.y > 5.5 ? u_handoff : threadHue;
        // In forced colours a split or merge carries a second circle about its grain.
        if (u_forced > 0.5 && abs(c.y - 2.0) < 0.5)
          over(hue, pen * clamp(0.5 * u_dpr + 0.5 - abs(md - r - 2.0 * u_dpr), 0.0, 1.0));
        over(hue, pen * clamp(r + 0.5 - md, 0.0, 1.0));
        over(u_paper, pen * clamp(r + (u_forced > 0.5 && abs(c.y - 2.0) < 0.5 ? 3.5 : 1.5 * fit) * u_dpr + 0.5 - md, 0.0, 1.0));
      }
    }
    float threadD = 1e6;
    float threadS = 0.0;
    int kg = int(floor(f));
    for (int j = 0; j <= 2; j++) {
      int k = kg + j; // the gap between ring k - 1 and ring k
      if (k < 1 || k >= u_n) continue;
      vec4 c1 = texelFetch(u_data, ivec2(k, 2), 0);
      if (c1.z < 0.5) continue;
      vec4 c0 = texelFetch(u_data, ivec2(k - 1, 2), 0);
      float r0 = u_inner + float(k - 1) * u_spacing;
      float r1 = r0 + u_spacing;
      float a0 = c0.x - 0.5 * PI;
      float a1 = c1.x - 0.5 * PI;
      if (c1.z < 1.5) {
        vec2 t = toSegment(q, r0 * ray(a1), r1 * ray(a1));
        if (t.x < threadD) { threadD = t.x; threadS = mix(c0.w, c1.w, t.y); }
      } else {
        // A change of id: out to the middle of the gap on the old lane, along it to the new lane, on outward.
        float rm = 0.5 * (r0 + r1);
        vec2 t = toSegment(q, r0 * ray(a0), rm * ray(a0));
        if (t.x < threadD) { threadD = t.x; threadS = mix(c0.w, c1.w, 0.25 * t.y); }
        t = toSegment(q, rm * ray(a1), r1 * ray(a1));
        if (t.x < threadD) { threadD = t.x; threadS = mix(c0.w, c1.w, 0.75 + 0.25 * t.y); }
        float lo = min(a0, a1);
        float hi = max(a0, a1);
        float th = lo + mod(theta - lo, TAU);
        float dd = abs(d - rm);
        if (th <= hi && dd < threadD) { threadD = dd; threadS = mix(c0.w, c1.w, 0.25 + 0.5 * (th - a0) / (a1 - a0)); }
      }
    }
    if (threadD < 6.0 * u_dpr) {
      float pen = clamp((u_drawn - threadS) * 500.0 + 1.0, 0.0, 1.0);
      // The light: bright where it is, a tail behind it.
      float ds = threadS - u_lamp.z;
      float lit = u_lamp.w * exp(-pow(ds / (ds < 0.0 ? 0.11 : 0.012), 2.0));
      float w = (1.5 + 0.9 * lit) * u_dpr;
      vec3 hue = u_dark > 0.5 ? mix(threadHue, vec3(1.0), 0.6 * lit) : mix(u_history, u_ink, 0.3 * lit);
      over(hue, (0.84 + 0.16 * lit) * pen * clamp(0.5 * w + 0.5 - threadD, 0.0, 1.0));
      if (u_dark > 0.5) over(u_history, 0.45 * lit * pen * exp(-pow(threadD / (4.0 * u_dpr), 2.0)));
      over(u_paper, 0.94 * pen * clamp(2.6 * u_dpr + 0.5 - threadD, 0.0, 1.0));
    }
  }

  // The other rings step back a little while one answers the pointer.
  float answering = max(u_focus.y, u_focus.w);
  for (int j = -4; j <= 4; j++) {
    int k = k0 + j;
    if (k < 0 || k >= u_n) continue;
    float fk = float(k);
    float grown = clamp((u_grow - fk) / 3.0, 0.0, 1.0);
    if (grown <= 0.0) continue;
    vec4 a = texelFetch(u_data, ivec2(k, 0), 0);
    vec4 b = texelFetch(u_data, ivec2(k, 1), 0);
    float r = u_inner + fk * u_spacing;
    float dr = d - r;
    float change = mod(b.w, 2.0);
    float focused = min(1.0, (abs(fk - u_focus.x) < 0.5 ? u_focus.y : 0.0) + (abs(fk - u_focus.z) < 0.5 ? u_focus.w : 0.0));
    float others = 1.0 - 0.24 * answering * (1.0 - focused);
    float lift = (1.0 + (u_dark > 0.5 ? 1.3 : 0.7) * pool + 0.5 * spot) * others;
    // Where the ring's runs start: at its turn (its phase, and its pace times the seconds).
    float turned = b.y + u_pace * b.z * u_time;
    float angle = mod(theta - turned, TAU);
    // Front to back (each mark goes under those before it): ticks and spokes, the ring, its glow.
    // Ticks: the ids new at this release outward, the retirements on the way into it inward, the other way round; the
    // ring the pointer is on holds its ticks a little longer.
    float len = u_tick * (1.0 + 0.3 * focused);
    float created = ticks(a.y, dr, angle, d, len, 1.75, 1.05);
    float retired = ticks(a.z, -dr, mod(turned - theta, TAU), d, len * 0.85, 1.75, 1.05);
    float tickLift = (1.0 + (u_dark > 0.5 ? 0.9 : 0.5) * pool + 0.9 * focused + 0.4 * spot) * others;
    // In the dark the new ids in the history hue and the retirements in the ink; in the light true ink: the new ids in
    // the ink, the retirements in the context's ink (the journey's light draws them a step darker, never a glow).
    if (u_dark > 0.5) {
      over(u_history, 0.62 * tickLift * created * grown);
      over(u_ink, 0.3 * tickLift * retired * grown);
    } else {
      over(u_ink, 0.72 * tickLift * created * grown);
      over(u_context, 0.8 * tickLift * retired * grown);
    }
    // Spokes between this ring and the one inside it, at the ticks' pitch and the fans' own unit from where its new
    // ids' ticks start: the fans of Ensembl's mapping on the way into this release, a stroke heavier than a tick.
    if (k > 0) {
      float spoke = ticks(a.w, -dr, angle, d, u_spacing, 1.0, 1.3);
      over(u_event, (u_dark > 0.5 ? 0.8 : 0.72) * tickLift * spoke * grown);
    }
    // The ring: a hairline at device pixels, a little heavier with more gene ids; an assembly's first ring a pair of
    // hairlines in the assembly-change hue.
    float w = mix(0.8, 1.1, a.x) + 0.5 * focused;
    float ringLine = change > 0.5
      ? max(clamp(0.5 * w + 0.5 - abs(dr - 1.25 * u_dpr), 0.0, 1.0), clamp(0.5 * w + 0.5 - abs(dr + 1.25 * u_dpr), 0.0, 1.0))
      : clamp(0.5 * w + 0.5 - abs(dr), 0.0, 1.0);
    float ringA = change > 0.5 ? (u_dark > 0.5 ? 0.55 : 0.5) : (u_dark > 0.5 ? 0.1 + 0.3 * a.x : 0.08 + 0.27 * a.x);
    ringA = mix(ringA, 0.9, focused);
    // The journey's light lightens a ring toward the neutral light.
    vec3 ringHue = change > 0.5 ? u_handoff : mix(u_ink, u_light, 0.45 * pool);
    over(ringHue, ringA * lift * ringLine * grown);
    // The glow of a churned ring, in the neutral light: soft and only where Ensembl changed much.
    float halo = exp(-pow(dr / (1.6 * u_spacing + 2.0 * u_dpr), 2.0));
    // No glow on the paper: in the light theme the rings are ink alone.
    if (u_dark > 0.5) {
      over(u_light, 0.2 * b.x * b.x * b.x * b.x * halo * grown);
      // The journey's light, and the ring under the pointer, each a soft light of its own.
      over(u_light, 0.07 * pool * halo * grown);
      over(u_ink, 0.09 * focused * halo * grown);
    }
  }
  // The air of the disc: a faint light about its centre, under everything.
  float rim = u_inner + u_spacing * float(u_n - 1);
  float air = exp(-pow(d / (u_inner + 0.9 * u_spacing * float(u_n)), 2.0) * 1.6) * smoothstep(rim + 3.0 * u_spacing, rim - 6.0 * u_spacing, d) * clamp((u_grow - f) / 6.0, 0.0, 1.0);
  if (u_dark > 0.5) over(u_light, 0.06 * air * clamp(u_grow / float(u_n), 0.0, 1.0));
  colour = acc;
}`;

/** What the rings are placed by: the disc's place and the labels on it. */
export interface RingsLayout {
  place: RingsPlace;
  labels: RingLabel[];
}

export type RingsView = Picture<RingsLayout>;

/** Each ring's values as three rows of texels: (weight, created ticks, retired ticks, fan spokes), (churn, phase,
 *  pace, flags: 1 an assembly's first ring), and of the journey the visit follows (its lane's angle from the ray
 *  straight up, its mark, how it passes from the ring inside, how far along it is). */
function texelsOf(model: RingsModel, thread: RingsThread | null, still: boolean): Float32Array {
  const n = model.releases.length;
  const { pace, churn } = paceOf(model);
  const top = Math.max(1, ...model.active);
  const data = new Float32Array(n * 12);
  for (let k = 0; k < n; k++) {
    data.set(
      [
        (model.active[k] ?? 0) / top,
        (model.created[k] ?? 0) / model.unit,
        (model.retired[k] ?? 0) / model.unit,
        k > 0 ? (model.fans[k] ?? 0) / model.fanUnit : 0,
      ],
      k * 4,
    );
    data.set([churn[k] ?? 0, k * GOLDEN, still ? 0 : (pace[k] ?? 0), model.changes.includes(k) ? 1 : 0], (n + k) * 4);
    if (thread && (thread.lane[k] ?? -1) >= 0)
      data.set(
        [-(thread.lane[k] ?? 0) * LANE, thread.mark[k] ?? 0, thread.gap[k] ?? 0, thread.along[k] ?? 0],
        (2 * n + k) * 4,
      );
  }
  return data;
}

/** Whether the system's colours are forced (every hue is then its text colour: the kinds of the journey's marks are
 *  told apart by shape). */
const forcedColours = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(forced-colors: active)").matches;

/** The hue of the journey's thread: the history hue; in the dark a step lighter (the new ids' ticks are in the history
 *  hue there). */
const threadHueOf = (inks: Inks): Rgb =>
  inks.dark ? (inks.history.map((v) => v + (1 - v) * 0.35) as Rgb) : inks.history;

const LIGHT_INKS: Inks = {
  ink: [0.05, 0.07, 0.09],
  context: [0.5, 0.52, 0.55],
  accent: [0.12, 0.31, 0.82],
  paper: [0.98, 0.98, 0.97],
  history: [0.18, 0.37, 0.82],
  event: [0.76, 0.29, 0],
  handoff: [0.75, 0.22, 0.6],
  external: [0, 0.5, 0.36],
  dark: false,
};

/** The rings' ink (the theme's; a cool silver in the dark) and their neutral light (ink in the light theme, silver in
 *  the dark): the glow of churn and the pool of the journey's light, which are no data hue. */
const inkOf = (inks: Inks): Rgb => (inks.dark ? [0.84, 0.88, 0.95] : inks.ink);
const lightOf = (inks: Inks): Rgb => (inks.dark ? [0.86, 0.9, 0.98] : inks.ink);

/** The labels of the rings, on the picture's own clock: each appears as its ring grows in. */
function createLabels(layer: HTMLElement) {
  const box = document.createElement("div");
  box.className = "hero2__ring-labels";
  // The scale of years is the year row of the rings' axis of releases: a group of its own.
  const scale = document.createElement("div");
  scale.className = "hero2__year-axis";
  layer.append(box);
  let spans: { k: number; span: HTMLSpanElement }[] = [];
  // A label is shown whole or not at all, never at part of its ink: so it waits for the field's own fade-in (the
  // picture's arrival, CSS `hero2-in`; none under reduced motion) to end, and for its ring to have grown in.
  let arrived = false;
  let grown = -Infinity;
  const apply = () => {
    for (const { k, span } of spans)
      span.classList.toggle("hero2__ring-label--shown", arrived && grownOf(grown, k) >= 1);
  };
  void Promise.allSettled(("getAnimations" in layer ? layer.getAnimations() : []).map((a) => a.finished)).then(() => {
    arrived = true;
    apply();
  });
  return {
    set(labels: readonly RingLabel[]) {
      box.replaceChildren(scale);
      scale.replaceChildren();
      spans = labels.map((l) => {
        const span = document.createElement("span");
        span.className = `hero2__ring-label hero2__ring-label--${l.align}${l.year ? " hero2__ring-label--year" : ""}`;
        span.style.left = `${l.x.toFixed(1)}px`;
        span.style.top = `${l.y.toFixed(1)}px`;
        if (l.release) {
          const release = document.createElement("span");
          release.className = "mono";
          release.textContent = l.release;
          span.append(release);
        }
        if (l.name) {
          const name = document.createElement("span");
          name.className = l.year ? "mono" : "hero2__ring-name";
          name.textContent = l.name;
          span.append(name);
        }
        (l.year ? scale : box).append(span);
        return { k: l.k, span };
      });
      apply();
    },
    show(grow: number) {
      grown = grow;
      apply();
    },
    remove() {
      box.remove();
    },
  };
}

/** The renderer. `layer` holds the labels; `journey` the answer whose journey this visit follows; `stepped` the
 *  development switch (the moving path in software too, drawing only the moments asked for). */
export function createRings(
  canvas: HTMLCanvasElement,
  layer: HTMLElement,
  model: RingsModel,
  options: {
    reduced: boolean;
    journey: ConversionResult | null;
    stepped: boolean;
    changed?: () => void;
    /** Called once, when the rings' first pixels are on the canvas. */
    painted?: () => void;
  },
): RingsView {
  const thread = options.journey ? threadOf(options.journey, model) : null;
  const labels = createLabels(layer);
  const host = hostPicture<RingsLayout>(
    canvas,
    {
      attributes: {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        powerPreference: "low-power",
        preserveDrawingBuffer: options.stepped,
      },
      start(gl) {
        const program = startProgram(gl, VERTEX, FRAGMENT);
        return {
          done: () => programsDone(gl, [program]),
          build: () =>
            createWebgl(gl, program, model, {
              thread,
              labels,
              reduced: options.reduced,
              stepped: options.stepped,
              painted: options.painted,
            }),
        };
      },
    },
    (target) => createStill(target, model, thread, labels, options.painted),
    options.stepped,
    options.changed,
  );
  return {
    ...host,
    get mode() {
      return host.mode;
    },
    get element() {
      return host.element;
    },
    get moving() {
      return host.moving;
    },
    destroy() {
      host.destroy();
      labels.remove();
    },
  };
}

type Labels = ReturnType<typeof createLabels>;

function createWebgl(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  model: RingsModel,
  {
    thread,
    labels,
    reduced,
    stepped,
    painted,
  }: {
    thread: RingsThread | null;
    labels: Labels;
    reduced: boolean;
    stepped: boolean;
    painted?: (() => void) | undefined;
  },
): RingsView {
  const n = model.releases.length;
  let dpr = 1;
  let width = 1;
  let height = 1;
  let place: RingsPlace = { cx: 0, cy: 0, inner: 10, outer: 100 };
  let inks = LIGHT_INKS;
  // The ring under the pointer and how far it has answered; the ring the pointer left and how far it still answers.
  const focus = { ring: -1, amount: 0, left: -1, leaving: 0 };
  let pointer: { x: number; y: number } | null = null;
  let running = false;
  let raf = 0;
  let start = -1;
  let last = 0;
  let drawnAt = 0;
  let ended = false;
  // Whether the next frame must follow at once: the arrival, the light on the journey, a ring answering the pointer.
  let lively = true;
  const times = { frames: 0, frameMs: 0, drawMs: 0 };
  /** The moment shown when time is stepped by hand (the development switch), else null: the clock's. */
  let forced: number | null = stepped ? 0 : null;
  let area = 0;
  const vao = gl.createVertexArray();
  const texture = gl.createTexture();
  const u = uniformsOf(gl, program);
  const upload = () => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 3, 0, gl.RGBA, gl.FLOAT, texelsOf(model, thread, reduced));
  };
  upload();

  /** A ring answers the pointer over a moment and settles over a longer one (at once where time is stepped or under
   *  reduced motion). */
  function easeFocus(now: number) {
    const passed = last ? now - last : 16;
    if (forced !== null || reduced) {
      focus.amount = focus.ring >= 0 ? 1 : 0;
      focus.leaving = 0;
      return;
    }
    focus.amount = focus.ring >= 0 ? Math.min(1, focus.amount + passed / FOCUS_IN_MS) : 0;
    focus.leaving = Math.max(0, focus.leaving - passed / FOCUS_OUT_MS);
  }

  /** The journey's pen and light at `seconds` as the shader takes them (all drawn and no light where `calm`). */
  function setJourney(seconds: number, calm: boolean) {
    const pen = calm ? 1 : penAt(seconds);
    const light = calm || !thread ? null : lightAt(seconds);
    const lamp = light && thread ? threadPoint(thread, light.along, place, n) : null;
    gl.uniform1f(u("u_drawn"), thread ? pen : -1);
    gl.uniform4f(
      u("u_lamp"),
      lamp ? lamp.x * dpr : -1e5,
      lamp ? lamp.y * dpr : -1e5,
      light ? light.along : -1,
      lamp && light ? light.strength : 0,
    );
    return light !== null;
  }

  function draw(now: number) {
    if (ended) return;
    const t0 = performance.now();
    if (start < 0) start = now;
    const seconds = forced ?? (now - start) / 1000;
    const calm = reduced && forced === null;
    const grow = calm ? n + 4 : growAt(seconds, n);
    const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : place.outer;
    const reach = place.outer + 2.4 * tickOf(spacing) + 3 * spacing + 4;
    easeFocus(now);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    gl.uniform2f(u("u_res"), width, height);
    const bottom = place.cy + reach;
    const rect = [
      Math.max(0, place.cx - reach) * dpr,
      Math.max(0, place.cy - reach) * dpr,
      Math.min(width / dpr, place.cx + reach) * dpr,
      Math.min(height / dpr, bottom) * dpr,
    ] as const;
    gl.uniform4f(u("u_rect"), ...rect);
    area = Math.round(Math.max(0, rect[2] - rect[0]) * Math.max(0, rect[3] - rect[1]));
    gl.uniform2f(u("u_centre"), place.cx * dpr, place.cy * dpr);
    gl.uniform1f(u("u_inner"), place.inner * dpr);
    gl.uniform1f(u("u_spacing"), spacing * dpr);
    gl.uniform1i(u("u_n"), n);
    gl.uniform1f(u("u_dpr"), dpr);
    gl.uniform1f(u("u_time"), calm ? 0 : seconds);
    gl.uniform1f(u("u_grow"), grow);
    gl.uniform4f(u("u_focus"), focus.ring, focus.amount, focus.left, focus.leaving);
    gl.uniform2f(u("u_pointer"), pointer ? pointer.x * dpr : -1e5, pointer ? pointer.y * dpr : -1e5);
    gl.uniform1f(u("u_tick"), tickOf(spacing) * dpr);
    gl.uniform1f(u("u_pitch"), pitchOf(model));
    const lit = setJourney(seconds, calm);
    lively = seconds < LIGHT_FIRST || lit || (focus.ring >= 0 && focus.amount < 1) || focus.leaving > 0;
    gl.uniform1f(u("u_pace"), paceShare(inks));
    gl.uniform1f(u("u_dark"), inks.dark ? 1 : 0);
    gl.uniform1f(u("u_forced"), forcedColours() ? 1 : 0);
    gl.uniform3f(u("u_ink"), ...inkOf(inks));
    gl.uniform3f(u("u_context"), ...inks.context);
    gl.uniform3f(u("u_light"), ...lightOf(inks));
    gl.uniform3f(u("u_history"), ...inks.history);
    gl.uniform3f(u("u_event"), ...inks.event);
    gl.uniform3f(u("u_handoff"), ...inks.handoff);
    gl.uniform3f(u("u_external"), ...inks.external);
    gl.uniform3f(u("u_paper"), ...inks.paper);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(u("u_data"), 0);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    labels.show(grow);
    times.drawMs += performance.now() - t0;
    if (last) times.frameMs += now - last;
    last = now;
    drawnAt = now;
    if (!times.frames) painted?.();
    times.frames++;
  }
  // While the picture arrives, while the light travels the journey and while a ring answers the pointer, every frame
  // of the display is drawn. Between two passes of the light only the rings' slow turn moves: a frame every 64 ms is
  // smooth for it and spares the work; a frame asked for (a resize, a theme, the pointer) is drawn at the next one.
  let asked = false;
  const loop = (now: number) => {
    raf = 0;
    if (asked || lively || now - drawnAt >= 63) draw(now);
    asked = false;
    if (running && !reduced && forced === null) raf = requestAnimationFrame(loop);
  };
  const request = () => {
    if (ended) return;
    if (forced !== null) {
      draw(performance.now());
      return;
    }
    asked = true;
    if (!raf) raf = requestAnimationFrame(loop);
  };

  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: !reduced,
    resize(w, h, laid) {
      const size = devicePixels(w, h);
      dpr = size.dpr;
      width = size.width;
      height = size.height;
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.width = width;
      canvas.height = height;
      place = laid.place;
      labels.set(laid.labels);
      labels.show(reduced ? n + 4 : forced === null && start < 0 ? -3 : growAt(forced ?? 0, n));
      request();
    },
    setColours(c) {
      inks = c;
      request();
    },
    setPointer(p) {
      const k = p ? ringAt(place, n, p) : -1;
      if (reduced) return k;
      pointer = p;
      if (k !== focus.ring) {
        if (focus.ring >= 0) {
          focus.left = focus.ring;
          focus.leaving = focus.amount;
        }
        focus.ring = k;
        focus.amount = 0;
      }
      request();
      return k;
    },
    setRunning(on) {
      running = on;
      if (on) request();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      }
    },
    stats: () => ({
      frames: times.frames,
      meanFrameMs: times.frames > 1 ? times.frameMs / (times.frames - 1) : 0,
      meanDrawMs: times.frames ? times.drawMs / times.frames : 0,
    }),
    work: () => ({
      drawCalls: 1,
      vertices: 4,
      fragments: area,
      texture: { width: n, height: 3, bytes: n * 3 * 16 },
      place: { ...place },
    }),
    drawAt(seconds) {
      forced = seconds;
      draw(performance.now());
    },
    destroy() {
      ended = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}

/** The same rings drawn once on a 2D canvas, in slices of a few milliseconds one a frame (they hold still; the
 *  pointer only names its ring). */
function createStill(
  canvas: HTMLCanvasElement,
  model: RingsModel,
  thread: RingsThread | null,
  labels: Labels,
  told?: () => void,
): RingsView {
  const n = model.releases.length;
  const { churn } = paceOf(model);
  let size = { w: 1, h: 1 };
  let place: RingsPlace = { cx: 0, cy: 0, inner: 10, outer: 100 };
  let inks = LIGHT_INKS;
  let job = 0;
  let painted = 0;
  // Whether its first pixels have been told (`told`).
  let first = false;
  let placed = false;
  const context = stillContext(canvas);
  const paint = () => {
    if (!context || !placed) return;
    if (job) cancelAnimationFrame(job);
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, size.w, size.h);
    const css = (rgb: Rgb, a: number) =>
      `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")} / ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    const top = Math.max(1, ...model.active);
    const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : place.outer;
    const tick = tickOf(spacing);
    const hair = 1 / dpr;
    const pitch = pitchOf(model);
    const ink = inkOf(inks);
    const spoke = (r0: number, r1: number, a: number) => {
      context.moveTo(place.cx + r0 * Math.cos(a), place.cy + r0 * Math.sin(a));
      context.lineTo(place.cx + r1 * Math.cos(a), place.cy + r1 * Math.sin(a));
    };
    // A run of ticks from `from`, `way` round, at the one pitch (tick i at half a pitch plus i), each `length` long
    // from `r` (outward, or inward where negative), every tenth `ruler` times as long, the last as long as the rest of
    // the count of `unit` a tick.
    const tickRun = (
      run: { count: number; unit: number },
      r: number,
      length: number,
      from: number,
      way: number,
      ruler: number,
    ) => {
      const { whole, rest } = ticksOf(run.count, run.unit);
      const m = whole + (rest > 0 ? 1 : 0);
      context.beginPath();
      for (let i = 0; i < m; i++) {
        const l = length * (i % 10 === 0 ? ruler : 1) * (i === m - 1 && rest > 0 ? rest : 1);
        spoke(r, r + l, from + way * (i + 0.5) * pitch);
      }
      context.stroke();
    };
    const ring = (k: number) => {
      const r = radiusOf(place, k, n);
      const weight = (model.active[k] ?? 0) / top;
      const change = model.changes.includes(k);
      const c = churn[k] ?? 0;
      // The glow, then the ring, then its ticks and spokes.
      if (inks.dark && c * c > 0.02) {
        context.strokeStyle = css(lightOf(inks), 0.08 * c * c);
        context.lineWidth = 2.5 * spacing;
        context.beginPath();
        context.arc(place.cx, place.cy, r, 0, Math.PI * 2);
        context.stroke();
      }
      context.lineWidth = change ? 1.35 * hair : hair;
      context.strokeStyle = change
        ? css(inks.handoff, 0.85)
        : css(ink, inks.dark ? 0.15 + 0.4 * weight : 0.12 + 0.36 * weight);
      context.beginPath();
      context.arc(place.cx, place.cy, r, 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = hair;
      // Its runs start at its turn: the still is the moment the rings begin to turn.
      const start = k * GOLDEN;
      const back = start;
      context.strokeStyle = inks.dark ? css(inks.history, 0.72) : css(ink, 0.78);
      tickRun({ count: model.created[k] ?? 0, unit: model.unit }, r, tick, start, 1, 1.75);
      context.strokeStyle = inks.dark ? css(ink, 0.44) : css(inks.context, 0.85);
      tickRun({ count: model.retired[k] ?? 0, unit: model.unit }, r, -tick * 0.85, back, -1, 1.75);
      if (k > 0 && (model.fans[k] ?? 0) > 0) {
        context.strokeStyle = css(inks.event, 0.9);
        context.lineWidth = 1.3 * hair;
        tickRun({ count: model.fans[k] ?? 0, unit: model.fanUnit }, r, -spacing, start, 1, 1);
        context.lineWidth = hair;
      }
    };
    // The journey's thread and its marks, over the rings.
    const drawThread = () => {
      if (!thread) return;
      const angleOf = (k: number) => -Math.PI / 2 - (thread.lane[k] ?? 0) * LANE;
      const trace = () => {
        context.beginPath();
        thread.walk.forEach((k, i) => {
          const r = radiusOf(place, k, n);
          const a = angleOf(k);
          const before = thread.walk[i - 1];
          if (before === undefined) {
            context.moveTo(place.cx + r * Math.cos(a), place.cy + r * Math.sin(a));
            return;
          }
          if (thread.gap[Math.max(before, k)] === 2) {
            const middle = (radiusOf(place, before, n) + r) / 2;
            const a0 = angleOf(before);
            context.lineTo(place.cx + middle * Math.cos(a0), place.cy + middle * Math.sin(a0));
            context.arc(place.cx, place.cy, middle, a0, a, a < a0);
          }
          context.lineTo(place.cx + r * Math.cos(a), place.cy + r * Math.sin(a));
        });
        context.stroke();
      };
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = css(inks.paper, 0.94);
      context.lineWidth = 5.2;
      trace();
      context.strokeStyle = css(threadHueOf(inks), 0.84);
      context.lineWidth = 1.5;
      trace();
      const forced = forcedColours();
      thread.mark.forEach((m, k) => {
        if (!m) return;
        const r = radiusOf(place, k, n);
        const x = place.cx + r * Math.cos(angleOf(k));
        const y = place.cy + r * Math.sin(angleOf(k));
        const fit = Math.min(1, (0.62 * spacing) / 2.7);
        const size = (m === MARK.external ? 3.1 : m === MARK.same ? 1.5 : m === MARK.version ? 2.3 : 2.7) * fit;
        context.fillStyle = css(inks.paper, 1);
        context.beginPath();
        context.arc(x, y, size + (forced && m === MARK.fan ? 3.5 : 1.5), 0, Math.PI * 2);
        context.fill();
        if (forced && m === MARK.handoff) {
          // In forced colours a step across a change of assembly is a bar along its ring (6 by 2 px).
          context.save();
          context.translate(x, y);
          context.rotate(angleOf(k) + Math.PI / 2);
          context.fillStyle = css(inks.handoff, 1);
          context.fillRect(-3 * fit, -1, 6 * fit, 2);
          context.restore();
          return;
        }
        if (forced && m === MARK.fan) {
          // In forced colours a split or merge carries a second circle about its grain.
          context.strokeStyle = css(inks.event, 1);
          context.lineWidth = 1;
          context.beginPath();
          context.arc(x, y, size + 2, 0, Math.PI * 2);
          context.stroke();
        }
        context.beginPath();
        context.arc(x, y, size, 0, Math.PI * 2);
        if (m === MARK.external) {
          context.strokeStyle = css(inks.external, 1);
          context.lineWidth = 1.5;
          context.stroke();
        } else {
          context.fillStyle = css(
            m === MARK.fan ? inks.event : m === MARK.handoff ? inks.handoff : threadHueOf(inks),
            1,
          );
          context.fill();
        }
      });
    };
    let k = 0;
    const step = () => {
      job = 0;
      const began = performance.now();
      while (k < n && performance.now() - began < 6) ring(k++);
      if (k >= n) drawThread();
      if (!first && k > 0) {
        first = true;
        told?.();
      }
      if (k < n) job = requestAnimationFrame(step);
      else painted++;
    };
    job = requestAnimationFrame(step);
  };
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, laid) {
      size = { w, h };
      place = laid.place;
      placed = true;
      labels.set(laid.labels);
      labels.show(n + 4);
      paint();
    },
    setColours(c) {
      inks = c;
      paint();
    },
    setPointer: (p) => (p ? ringAt(place, n, p) : -1),
    setRunning: () => undefined,
    stats: () => ({ frames: painted, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    destroy() {
      if (job) cancelAnimationFrame(job);
    },
  };
}
