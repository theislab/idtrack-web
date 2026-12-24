// The way of a history through the rings, as numbers: which direction each gene ID runs in, the strokes of the path,
// the moment the pen passes each of their points, and the marks on them. Pure; components/hero/path.ts draws it.
//
// Time runs outwards, so a gene ID is a straight line, one direction of the disc, from the ring the path comes to it to
// the ring it leaves it at. A turn is a new ID: on the ring of the release at which it happened the path goes along the
// ring to the ID's own direction, and a split goes both ways at once. It is the drawing of an answer
// (lib/life/layout.ts: lanes, and links at right angles to them) with its lanes bent round the disc, and its marks are
// the same: the open circle where the identifier is read, the filled square where it is answered, an open one where an
// ID ends without a successor, the event's dot on a split or a merge, a stroke across the path where the gene's name
// changes, a break for each new version; solid, dashed and dotted by the kind of evidence.
//
// The pen follows the releases at one speed. A turn is drawn while the release it happened at stands, and every other
// branch takes that time into its own stretch, so all of them come to a ring together.
import { answersOf, heldAt, renamesOf, type By, type History } from "./histories.ts";
import { radiusOf, sizeOf, type Disc, type RingsModel, type Size } from "./rings.ts";

/** A stroke of the path, as a line through points, and the moment the pen passes each (CSS px of the pen's way). */
export interface Strand {
  by: By;
  x: number[];
  y: number[];
  at: number[];
}

/** A mark on the path: a point, the angle the path runs in there (radians clockwise from straight up), its moment. */
export interface Spot {
  x: number;
  y: number;
  angle: number;
  at: number;
}

/** A point of the path that can be taken in hand: a gene ID at a release, or a turn; `mark`: a mark of the path stands
 *  there, which is taken before the line beside it. */
export interface Place {
  x: number;
  y: number;
  mark: boolean;
  on: { lane: number; release: number } | { turn: number };
}

export interface Course {
  strands: Strand[];
  start: Spot;
  /** Where the path ends: with what stands there, or without an answer (`text` null). */
  ends: (Spot & { text: string | null })[];
  /** Splits and merges, changes of name, new versions. */
  events: Spot[];
  renames: Spot[];
  versions: Spot[];
  /** The path as what can be pointed at, point by point. */
  places: Place[];
  /** The pen's way from the reading, its moment 0, to the last end (CSS px). */
  length: number;
}

/** The measures of a path at the disc's sizes (CSS px): its corners, the length of an arc that is seen as a turn, half
 *  the side of an end's mark, the distance of an answer's middle line from the last ring, a character's width and the
 *  height of a line of the path's names. */
export const PATH: Record<
  Size,
  { corner: number; arc: number; mark: number; outward: number; letter: number; line: number }
> = {
  small: { corner: 5, arc: 26, mark: 3, outward: 13, letter: 6.6, line: 12 },
  page: { corner: 9, arc: 40, mark: 4.5, outward: 18, letter: 9, line: 17 },
  large: { corner: 11, arc: 46, mark: 5.5, outward: 22, letter: 10.2, line: 20 },
};

const DEGREE = Math.PI / 180;
/** The way a path turns that only turns: clockwise, so far at once, and never further in all than a name at the rim is
 *  read without turning the head. */
const TURN = 26 * DEGREE;
const TURNED = 40 * DEGREE;
/** A turn beside other branches. */
const TURN_ASIDE = 12 * DEGREE;
/** The least angle between two ends of a path. */
const PARTED = 25 * DEGREE;

/** The ring of a release, or of the last before it that the graph holds. */
export function ringOf(model: RingsModel, release: number): number {
  const k = model.rings.findIndex((r) => r.release > release);
  return k < 0 ? model.rings.length - 1 : Math.max(0, k - 1);
}

/** The radius of the ring each turn runs along: that of the first release after the ID is left. */
function ringedOf({ turns }: History, model: RingsModel, disc: Disc): number[] {
  return turns.map((t) => {
    const next = radiusOf(disc, Math.min(model.rings.length - 1, ringOf(model, t.left) + 1));
    return t.entered > t.left ? Math.min(radiusOf(disc, ringOf(model, t.entered)), next) : next;
  });
}

/** The direction of each gene ID, in radians clockwise from straight up. The one the path begins on runs straight up,
 *  in the lane the disc keeps clear; an ID that passes to one other turns once, on and on the same way round; one that
 *  passes to several, or goes on itself while others leave it, is the middle of its fan.
 *  `ringed`: the radius each turn runs at; `gap`: the angle between two ends; `arc`: the length of a turn. */
function directionsOf(history: History, ringed: readonly number[], gap: number, arc: number): number[] {
  const { lanes, turns } = history;
  const into = lanes.map((_, i) => turns.findIndex((t) => t.to === i));
  const next = (i: number) => {
    // The one left last stands nearest to the line it leaves, so that no turn crosses another.
    const kids = lanes.flatMap((_, k) => (turns[into[k] ?? -1]?.from === i ? [k] : []));
    const left = (k: number) => turns[into[k] ?? -1]?.left ?? 0;
    const order: number[] = [];
    kids
      .sort((a, b) => left(b) - left(a))
      .forEach((k, n) => {
        if (n % 3 === 2) order.unshift(k);
        else order.push(k);
      });
    return order;
  };
  const roots = lanes.flatMap((_, i) => (into[i] === -1 ? [i] : []));
  const leaves = (i: number): number => next(i).reduce((sum, k) => sum + leaves(k), lanes[i]?.answer ? 1 : 0) || 1;
  const single = roots.length === 1 && leaves(roots[0] ?? 0) === 1;
  // Of a path that only turns: each turn as wide as it is seen as one, all together within the most.
  const wished = ringed.map((radius) => Math.max(arc / radius, turns.length > 1 ? 0 : TURN));
  const whole = wished.reduce((sum, w) => sum + w, 0);
  const turn = (k: number) =>
    single ? (wished[into[k] ?? -1] ?? 0) * Math.min(1, TURNED / Math.max(TURNED, whole)) : TURN_ASIDE;
  const angle = lanes.map(() => 0);
  /** Set a fan about a direction: each of its parts as wide as the ends it leads to. */
  const fan = (parts: { lane: number; wide: number }[], about: number, self: number | null) => {
    let edge = 0;
    const middles = parts.map(({ wide }) => {
      edge += wide;
      return (edge - wide / 2) * gap;
    });
    const own = self === null ? -1 : parts.findIndex((p) => p.lane === self);
    const middle = own >= 0 ? (middles[own] ?? 0) : ((middles[0] ?? 0) + (middles.at(-1) ?? 0)) / 2;
    parts.forEach(({ lane }, i) => {
      const to = about + (middles[i] ?? 0) - middle;
      if (lane !== self) set(lane, to, to < about ? -1 : 1);
    });
  };
  const set = (i: number, about: number, way: number) => {
    angle[i] = about;
    const kids = next(i);
    const self = lanes[i]?.answer ? i : null;
    const only = kids[0];
    if (kids.length === 1 && self === null && only !== undefined) {
      set(only, about + way * turn(only), way);
      return;
    }
    const parts = kids.map((lane) => ({ lane, wide: leaves(lane) }));
    if (self !== null) parts.splice(Math.floor(kids.length / 2), 0, { lane: self, wide: 1 });
    if (kids.length) fan(parts, about, self);
  };
  if (roots.length === 1) set(roots[0] ?? 0, 0, 1);
  else
    fan(
      roots.map((lane) => ({ lane, wide: leaves(lane) })),
      0,
      null,
    );
  return angle;
}

type Point = readonly [radius: number, angle: number];
const xy = ([radius, angle]: Point): [number, number] => [radius * Math.sin(angle), -radius * Math.cos(angle)];

/** A smooth step from 0 to 1, and where it has a value. */
const smooth = (u: number) => u * u * (3 - 2 * u);
function inverse(value: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const u = (low + high) / 2;
    if (smooth(u) < value) low = u;
    else high = u;
  }
  return (low + high) / 2;
}

/** The way from a bend on one ring to the next bend, a few rings on, too near for a straight line between two corners:
 *  round the disc from the middle of the one arc to the middle of the other, rising smoothly. */
interface Glide {
  from: Point;
  to: Point;
}
const on = ({ from, to }: Glide, angle: number): Point => [
  from[0] + (to[0] - from[0]) * smooth(Math.max(0, Math.min(1, (angle - from[1]) / (to[1] - from[1])))),
  angle,
];

/** A line being drawn: its points, and the moment the pen has come to. */
class Pen {
  readonly strand: Strand;
  at: number;
  private last: [number, number];

  constructor(strand: Strand, point: Point, at: number) {
    this.strand = strand;
    this.at = at;
    this.last = xy(point);
    if (!strand.x.length) this.put(this.last, at);
  }

  private put([x, y]: [number, number], at: number): void {
    this.strand.x.push(x);
    this.strand.y.push(y);
    this.strand.at.push(at);
    this.last = [x, y];
  }

  /** Through points at one speed, there at a moment. */
  through(points: readonly [number, number][], until: number): void {
    let whole = 0;
    let [x0, y0] = this.last;
    const gone = points.map(([x, y]) => {
      whole += Math.hypot(x - x0, y - y0);
      [x0, y0] = [x, y];
      return whole;
    });
    const begun = this.at;
    points.forEach((point, i) => {
      this.put(point, begun + (until - begun) * (whole ? (gone[i] ?? 0) / whole : 1));
    });
    this.at = until;
  }
}

/** Points along a ring, or a glide, from one angle to another. */
function arcOf(at: (angle: number) => Point, from: number, to: number): [number, number][] {
  const steps = Math.max(1, Math.ceil((Math.abs(to - from) * at(to)[0]) / 3));
  return Array.from({ length: steps }, (_, i) => xy(at(from + ((to - from) * (i + 1)) / steps)));
}

/** Points round a corner to a point. */
function cornerOf(from: Point, corner: Point, to: Point): [number, number][] {
  const [[x0, y0], [x1, y1], [x2, y2]] = [xy(from), xy(corner), xy(to)];
  return Array.from({ length: 6 }, (_, i) => {
    const [u, v] = [(i + 1) / 6, 1 - (i + 1) / 6];
    return [v * v * x0 + 2 * u * v * x1 + u * u * x2, v * v * y0 + 2 * u * v * y1 + u * u * y2];
  });
}

/** The way of a history over a disc. */
export function courseOf(history: History, model: RingsModel, disc: Disc): Course {
  const { lanes, turns } = history;
  const { corner, arc, letter, outward } = PATH[sizeOf(disc)];
  const at = (release: number) => radiusOf(disc, ringOf(model, release));
  const answers = answersOf(history);
  const widest = Math.max(0, ...answers.map((a) => a.text.length)) * letter;
  const gap = Math.max(PARTED, (widest + 1.5 * letter) / (disc.outer + outward));
  const ringed = ringedOf(history, model, disc);
  const angle = directionsOf(history, ringed, gap, arc);
  const angleOf = (i: number) => angle[i] ?? 0;
  const begins = at(history.release);
  const into = lanes.map((_, i) => turns.findIndex((t) => t.to === i));
  const roots = lanes.flatMap((_, i) => (into[i] === -1 ? [i] : []));
  const outOf = (i: number) => turns.flatMap((t, n) => (t.from === i ? [n] : []));

  // The clock: the pen's way outwards, and at a ring with turns their longest arc.
  const holds = new Map<number, number>();
  const hold = (radius: number, from: number, to: number) => {
    holds.set(radius, Math.max(holds.get(radius) ?? 0, Math.abs(to - from) * radius));
  };
  if (roots.length > 1) for (const root of roots) hold(begins, 0, angleOf(root));
  turns.forEach((t, n) => {
    hold(ringed[n] ?? 0, angleOf(t.from), angleOf(t.to));
  });
  const comes = (radius: number) =>
    radius - begins + [...holds].reduce((sum, [ring, wide]) => sum + (ring < radius - 0.01 ? wide : 0), 0);
  const goes = (radius: number) => comes(radius) + (holds.get(radius) ?? 0);

  /** The bend that leads to a lane: its ring and where its arc begins (null: the path begins on the lane itself). */
  const bendInto = (i: number): { ring: number; from: number } | null => {
    const turn = turns[into[i] ?? -1];
    if (turn) return { ring: ringed[into[i] ?? -1] ?? 0, from: angleOf(turn.from) };
    return roots.length > 1 ? { ring: begins, from: 0 } : null;
  };
  /** A lane too short for a straight line between its two corners is glided over, where the path turns on the same way:
   *  from the middle of the arc before it (or from the reading) to the middle of the arc after it. */
  const glideOver = (i: number): Glide | null => {
    const out = outOf(i);
    const n = out[0];
    const turn = turns[n ?? -1];
    if (n === undefined || !turn || out.length > 1 || lanes[i]?.answer) return null;
    const before = bendInto(i);
    const [here, to, ring] = [angleOf(i), angleOf(turn.to), ringed[n] ?? 0];
    const from: Point = before ? [before.ring, (before.from + here) / 2] : [begins, here];
    const onwards = !before || Math.sign(here - before.from) === Math.sign(to - here);
    return onwards && ring - from[0] < 2.2 * corner ? { from, to: [ring, (here + to) / 2] } : null;
  };
  const glides = lanes.map((_, i) => glideOver(i));
  const strands: Strand[] = [];
  const penOf = (by: By, point: Point, moment: number): Pen => {
    const strand: Strand = { by, x: [], y: [], at: [] };
    strands.push(strand);
    return new Pen(strand, point, moment);
  };
  /** Each lane's own straight stretch (none: glided over). */
  const stretches = new Map<number, Stretch>();
  const bends = new Map<number, Spot>();
  const places: Place[] = [];
  /** Points of the path that belong to a turn, or to the reading of a name of several genes. */
  const pointsOf = (on: Place["on"], points: readonly [number, number][]): readonly [number, number][] => {
    for (const [x, y] of points) places.push({ x, y, mark: false, on });
    return points;
  };
  const intoLane = (i: number): Place["on"] => {
    const turn = into[i] ?? -1;
    return turn < 0 ? { lane: i, release: history.release } : { turn };
  };
  const spot = (radius: number, a: number, moment: number): Spot => {
    const [x, y] = xy([radius, a]);
    return { x, y, angle: a, at: moment };
  };
  /** How far a corner may round on a lane: half of what the lane has between its bends. */
  const room = (i: number) => {
    const inner = bendInto(i)?.ring ?? begins;
    const outer = Math.min(
      at(lanes[i]?.to ?? 0) + (lanes[i]?.answer ? 0 : disc.step),
      ...outOf(i).map((n) => ringed[n] ?? 0),
    );
    return Math.min(corner, Math.max(1, (outer - inner) / 2));
  };
  /** From the middle of an arc round to the lane it leads to: up to where the lane's own stretch begins, or to its
   *  direction where it is glided over. */
  const arrive = (pen: Pen, i: number, ring: number, middle: number) => {
    const here = angleOf(i);
    const glide = glides[i];
    let begun = ring;
    if (glide)
      pen.through(
        pointsOf(
          intoLane(i),
          arcOf((a) => on(glide, a), middle, here),
        ),
        (goes(ring) + comes(glide.to[0])) / 2,
      );
    else {
      const c = Math.min(room(i), Math.abs(here - middle) * ring);
      const before = here - (Math.sign(here - middle) * c) / ring;
      const round = [
        ...arcOf((a) => [ring, a], middle, before),
        ...cornerOf([ring, before], [ring, here], [ring + c, here]),
      ];
      pen.through(pointsOf(intoLane(i), round), goes(ring) + c);
      begun = ring + c;
    }
    follow(i, pen, begun);
  };
  /** Follow a lane from the radius the path has come to on it: its own stretch, then each turn out of it. */
  const follow = (i: number, pen: Pen, from: number) => {
    const lane = lanes[i];
    if (!lane) return;
    const here = angleOf(i);
    const glide = glides[i];
    const out = outOf(i);
    const c = room(i);
    let line = pen;
    if (!glide) {
      const last = Math.max(...out.map((n) => ringed[n] ?? 0), 0);
      const to = lane.answer || !out.length ? at(lane.to) : last - c;
      const moment = (radius: number) => (radius < last - c + 0.01 || !last ? comes(radius) : comes(last) - c);
      const done = lane.answer || !out.length ? comes(at(lane.to)) : moment(to);
      // The lane is at each ring a branch leaves it on when the branch sets off there.
      const stretch: Stretch = [[from, pen.at]];
      for (const radius of out.map((n) => ringed[n] ?? 0).sort((a, b) => a - b))
        if (radius > from && radius < to) stretch.push([radius, Math.max(pen.at, comes(radius))]);
      stretch.push([Math.max(from, to), Math.max(stretch.at(-1)?.[1] ?? 0, done)]);
      stretches.set(i, stretch);
      const when = (radius: number) => passes(stretch, radius);
      // The link's own kind runs on to the ring at which the ID is listed again; then the lane's.
      const listed = Math.min(Math.max(from, to), at(lane.from));
      if (listed > from + 1) line.through([xy([listed, here])], when(listed));
      if (line.strand.by !== lane.by) line = penOf(lane.by, [Math.max(from, listed), here], line.at);
      for (const [radius, moment] of stretch.slice(1))
        if (radius > listed || radius >= to) line.through([xy([radius, here])], moment);
    }
    for (const n of out) {
      const turn = turns[n];
      if (!turn) continue;
      const [bend, to] = [ringed[n] ?? 0, angleOf(turn.to)];
      const middle = (here + to) / 2;
      const stretch = stretches.get(i);
      const alone = out.length === 1 && !lane.answer;
      const begun = stretch ? passes(stretch, bend - c) : pen.at;
      let turned = line;
      if (glide) {
        if (turned.strand.by !== turn.by) turned = penOf(turn.by, on(glide, here), begun);
        turned.through(
          pointsOf(
            { turn: n },
            arcOf((a) => on(glide, a), here, middle),
          ),
          (comes(bend) + goes(bend)) / 2,
        );
      } else {
        if (!alone || turned.strand.by !== turn.by) turned = penOf(turn.by, [bend - c, here], begun);
        const w = Math.min(c, Math.abs(middle - here) * bend);
        const after = here + (Math.sign(to - here) * w) / bend;
        const round = [
          ...cornerOf([bend - c, here], [bend, here], [bend, after]),
          ...arcOf((a) => [bend, a], after, middle),
        ];
        turned.through(pointsOf({ turn: n }, round), (comes(bend) + goes(bend)) / 2);
      }
      // The mark stands on the fork, or in the middle of a turn to one ID.
      bends.set(n, alone ? spot(bend, middle, turned.at) : spot(bend, here, comes(bend)));
      arrive(turned, turn.to, bend, middle);
    }
  };
  for (const root of roots) {
    const pen = penOf(lanes[root]?.by ?? "recorded", [begins, 0], 0);
    const here = angleOf(root);
    if (Math.abs(here) < 1e-6) follow(root, pen, begins);
    else {
      pen.through(
        pointsOf(
          intoLane(root),
          arcOf((a) => [begins, a], 0, here / 2),
        ),
        goes(begins) / 2,
      );
      arrive(pen, root, begins, here / 2);
    }
  }

  /** Where the path passes a release on a lane. */
  const onLane = (i: number, release: number): Spot => {
    const [radius, here] = [at(release), angleOf(i)];
    const glide = glides[i];
    const stretch = stretches.get(i);
    if (!glide) return spot(radius, here, stretch ? passes(stretch, radius) : 0);
    const share = inverse((radius - glide.from[0]) / (glide.to[0] - glide.from[0]));
    const a = glide.from[1] + (glide.to[1] - glide.from[1]) * share;
    const [begun, done] = [goes(glide.from[0]), comes(glide.to[0])];
    return { ...spot(radius, a, begun + (done - begun) * share), angle: a + Math.PI / 2 };
  };
  const events: Spot[] = [];
  turns.forEach((t, n) => {
    const bend = bends.get(n);
    if (bend && (t.split || t.merged) && !events.some((e) => Math.hypot(e.x - bend.x, e.y - bend.y) < 1))
      events.push(bend);
  });
  const ends = lanes.flatMap((lane, i): Course["ends"] => {
    const answer = answers.find((a) => a.lane === i);
    if (answer) return [{ ...onLane(i, lane.to), text: answer.text }];
    return answers.length || outOf(i).length ? [] : [{ ...onLane(i, lane.to), text: null }];
  });
  const renamed = renamesOf(history);
  lanes.forEach((lane, i) => {
    const closed = lane.answer || !outOf(i).length;
    for (const { release } of model.rings)
      if (release >= lane.from && release <= lane.to) {
        const { x, y } = onLane(i, release);
        const mark = (closed && release === lane.to) || renamed.some((r) => r.lane === i && r.release === release);
        places.push({ x, y, mark, on: { lane: i, release } });
      }
  });
  for (const [turn, { x, y }] of bends) places.push({ x, y, mark: true, on: { turn } });
  const start = spot(begins, 0, 0);
  places.push({ x: start.x, y: start.y, mark: true, on: { lane: roots[0] ?? 0, release: history.release } });
  return {
    strands,
    start,
    ends,
    events,
    renames: renamed.map(({ lane, release }) => onLane(lane, release)),
    versions: lanes.flatMap((lane, i) =>
      glides[i]
        ? []
        : lane.versions.flatMap(([release]) => (release > lane.from && release <= lane.to ? [onLane(i, release)] : [])),
    ),
    places,
    length: Math.max(...strands.flatMap((s) => s.at)),
  };
}

/** How much nearer than the line beside it a mark of the path is taken to be (CSS px). */
const DRAWN = 7;

/** What of a path lies at a point, at most `reach` px away; null: nothing of it. */
export function placeNear({ places }: Course, x: number, y: number, reach: number): Place | null {
  let [best, least] = [null as Place | null, Infinity];
  for (const place of places) {
    const away = Math.hypot(place.x - x, place.y - y);
    const weighed = away - (place.mark ? DRAWN : 0);
    if (away <= reach && weighed < least) [best, least] = [place, weighed];
  }
  return best;
}

/** What of a path stands at a release: the turn made there, else a gene ID listed there; null: it is not on its way. */
export function placeOf({ places }: Course, { turns }: History, release: number): Place | null {
  return (
    places.find(({ mark, on }) => mark && "turn" in on && turns[on.turn]?.entered === release) ??
    places.find(({ on }) => "lane" in on && on.release === release) ??
    null
  );
}

/** A straight stretch of a lane: radii on it, outwards, and when the pen passes each. Between two it goes at one speed. */
type Stretch = [radius: number, moment: number][];

function passes(stretch: Stretch, radius: number): number {
  const [r1, m1] = stretch.find(([r]) => r >= radius) ?? stretch.at(-1) ?? [0, 0];
  const [r0, m0] = stretch.findLast(([r]) => r <= radius) ?? stretch[0] ?? [0, 0];
  if (r1 <= r0) return radius < r1 ? m1 : m0;
  return m0 + ((m1 - m0) * (radius - r0)) / (r1 - r0);
}

/** The gene's name and its ID with the version that a history stands on at a release, on each of its lanes there. */
export function standingAt(history: History, release: number): { name: string | null; id: string }[] {
  return history.lanes
    .filter((lane) => lane.from <= release && release <= lane.to)
    .map((lane) => {
      const version = heldAt(lane.versions, release);
      return {
        name: heldAt(lane.names, release),
        id: version === null ? lane.gene : `${lane.gene}.${String(version)}`,
      };
    });
}
