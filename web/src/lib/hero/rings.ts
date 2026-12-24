// The home's picture, as numbers: what the disc counts, where each mark stands and which words it carries. Pure
// functions of the api's answers; the page draws them on a canvas (components/hero/draw.ts), the shared card as SVG
// (scripts/icons.ts), so both are one drawing.
//
// Each Ensembl release of the graph is one ring, the first innermost (`GET /organisms/{organism}/history`). Every
// ring's runs begin at one meridian, the ray straight up: to the right, outside the ring, a tick for every `unit` gene
// IDs whose first release it is; to the left, inside it, a tick for every `unit` IDs retired on the way into it; to the
// right again, in the event hue and heavier, between the ring inside it and it, a spoke for every `fanUnit` splits and
// merges on the way into it. All stand at one angular pitch, so that equal counts are equal angles on every ring and
// two releases can be compared by eye. A count that is no whole number of its unit ends in a mark cut to the rest, so
// nothing is rounded; every tenth mark is longer, as on a ruler. The first ring is where the graph begins: its IDs are
// not new, so it has no run.
//
// Along the meridian a history sets off (histories.ts, course.ts). A lane of one width is kept clear for it on every
// ring.

/** What is read of the history's answer (its own parts, named here so that the card's script needs no page's code). */
interface History {
  releases: readonly { release: number; genes_active: number; created: number }[];
  transitions: readonly {
    to_release: number;
    retired: number;
    one_to_many?: number | null;
    many_to_one?: number | null;
  }[];
}

/** What is read of the graph's description (`GET /organisms/{organism}`): the assembly each release is served on, and
 *  the assemblies' names. */
interface Served {
  serving_assembly: Readonly<Record<string, number>>;
  assemblies: readonly { assembly: number; name?: string | null }[];
}

export interface Ring {
  release: number;
  /** The assembly the release is served on, by name. */
  assembly: string;
  /** The gene IDs it lists. */
  active: number;
  /** The gene IDs whose first release it is (null: the graph's first release, where the count begins). */
  created: number | null;
  /** The gene IDs of the release before that it lists no more (null at the first release). */
  retired: number | null;
  /** The splits and merges on the way into it (null at the first release). */
  fans: number | null;
}

export interface RingsModel {
  rings: Ring[];
  /** Gene IDs a tick. */
  unit: number;
  /** Splits and merges a spoke: far fewer than the IDs, so counted by a unit of their own. */
  fanUnit: number;
  /** Where the graph changes assembly: the ring of each later assembly's first release, and its name. */
  assemblies: { ring: number; name: string }[];
}

/** The round numbers a unit is chosen from. */
const ROUND = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
/** The marks of the busiest run, at most. */
const MOST_MARKS = 240;

/** The least round unit at which `count` makes at most `marks` marks. */
function unitFor(count: number, marks: number): number {
  return ROUND.find((u) => count / u <= marks) ?? Math.ceil(count / marks);
}

/** The rings of a graph's history. */
export function ringsOf(history: History, graph: Served): RingsModel {
  const names = new Map(graph.assemblies.map((a) => [a.assembly, a.name ?? String(a.assembly)]));
  const rings: Ring[] = history.releases.map((r, k) => ({
    release: r.release,
    assembly: names.get(graph.serving_assembly[String(r.release)] ?? NaN) ?? "",
    active: r.genes_active,
    created: k === 0 ? null : r.created,
    retired: k === 0 ? null : 0,
    fans: k === 0 ? null : 0,
  }));
  const at = new Map(rings.map((r, k) => [r.release, k]));
  for (const t of history.transitions) {
    const ring = rings[at.get(t.to_release) ?? 0];
    if (typeof ring?.retired !== "number" || ring.fans === null) continue;
    ring.retired += t.retired;
    ring.fans += (t.one_to_many ?? 0) + (t.many_to_one ?? 0);
  }
  const most = (count: (r: Ring) => number | null) => Math.max(1, ...rings.map((r) => count(r) ?? 0));
  const busiest = Math.max(
    most((r) => r.created),
    most((r) => r.retired),
  );
  const unit = unitFor(busiest, MOST_MARKS);
  return {
    rings,
    unit,
    fanUnit: unitFor(
      most((r) => r.fans),
      busiest / unit,
    ),
    assemblies: rings.flatMap((r, k) =>
      r.assembly && k > 0 && r.assembly !== rings[k - 1]?.assembly ? [{ ring: k, name: r.assembly }] : [],
    ),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The disc: its measures at a size.

export interface Disc {
  /** The last ring's radius (CSS px), and the first's. */
  outer: number;
  hub: number;
  /** Between two rings. */
  step: number;
  /** The angle from one mark to the next (radians), the same on every ring. */
  pitch: number;
  /** The clear lane at each side of the meridian (CSS px). */
  lane: number;
  /** A tick's length (CSS px): short of the next ring, so that no mark lies on another; every tenth is `LONG` times as
   *  long. */
  tick: number;
}

/** The first ring's radius, a share of the last's: room in the middle for its release, its year and a gene's name. */
const HUB = 0.15;
/** Every tenth mark, in lengths of a mark. */
export const LONG = 1.75;
/** The radius below which the disc is small, a phone's, and from which it is large. */
const SMALL = 230;
const LARGE = 440;

/** The angle from the meridian at which ring `k`'s runs begin: the lane's width as seen from the centre, so that the
 *  first marks of every ring stand on one line beside the meridian. */
function beginning(disc: Pick<Disc, "hub" | "step" | "lane">, k: number): number {
  return Math.asin(Math.min(1, disc.lane / (disc.hub + disc.step * k)));
}

/** The marks a count makes at `unit` (the last cut to the rest). */
export function marksOf(count: number | null, unit: number): number {
  return count ? Math.ceil(count / unit - 1e-9) : 0;
}

/** The disc of a model whose last ring has the radius `outer`: the pitch is the widest at which every ring's longest
 *  run stays within one turn and out of the lane. */
export function discOf(model: RingsModel, outer: number): Disc {
  const n = model.rings.length;
  const hub = outer * HUB;
  const step = (outer - hub) / Math.max(1, n - 1);
  const lane = Math.max(4, Math.min(14, outer * 0.032));
  let pitch = Math.PI / 12;
  model.rings.forEach((ring, k) => {
    const marks = Math.max(
      marksOf(ring.created, model.unit),
      marksOf(ring.retired, model.unit),
      marksOf(ring.fans, model.fanUnit),
    );
    if (marks) pitch = Math.min(pitch, (2 * Math.PI - 2 * beginning({ hub, step, lane }, k)) / marks);
  });
  return { outer, hub, step, pitch, lane, tick: 0.92 * step };
}

/** The radius of ring `k`. */
export function radiusOf(disc: Pick<Disc, "hub" | "step">, k: number): number {
  return disc.hub + disc.step * k;
}

/** The room a disc needs outside its last ring for that ring's longest tick (CSS px). */
export function rimOf(disc: Disc): number {
  return Math.ceil(LONG * disc.tick) + 1;
}

/** The ring nearest a point (from the disc's centre, CSS px), or null outside the disc and inside its hub. */
export function ringAt(disc: Disc, count: number, x: number, y: number): number | null {
  const r = Math.hypot(x, y);
  if (r < disc.hub - disc.step || r > disc.outer + rimOf(disc)) return null;
  return Math.max(0, Math.min(count - 1, Math.round((r - disc.hub) / disc.step)));
}

// ---------------------------------------------------------------------------------------------------------------------
// The marks.

export const RUNS = ["fans", "retired", "created"] as const;
export type Run = (typeof RUNS)[number];

/** Where a run's marks stand on their ring: from which radius to which (whole mark, in the ring's own terms), and
 *  which way round they go. */
function standOf(disc: Disc, run: Run): { from: number; length: number; way: 1 | -1; grows: boolean } {
  if (run === "created") return { from: 0, length: disc.tick, way: 1, grows: true };
  if (run === "retired") return { from: 0, length: -disc.tick * 0.9, way: -1, grows: true };
  return { from: -disc.step, length: disc.step * 0.98, way: 1, grows: false };
}

/** The marks of a run of ring `k`, from the meridian on, each a segment `x1, y1, x2, y2` from the disc's centre. */
export function runOf(model: RingsModel, disc: Disc, k: number, run: Run): Float32Array {
  const ring = model.rings[k];
  const count = ring?.[run] ?? 0;
  const unit = run === "fans" ? model.fanUnit : model.unit;
  const marks = marksOf(count, unit);
  const out = new Float32Array(4 * marks);
  const { from, length, way, grows } = standOf(disc, run);
  // The spokes stand between the ticks' angles, so that a spoke and the ticks of the ring inside it are both seen.
  const offset = run === "fans" ? 1 : 0.5;
  const start = beginning(disc, k);
  const r = radiusOf(disc, k);
  for (let i = 0; i < marks; i++) {
    const angle = way * (start + (i + offset) * disc.pitch);
    const rest = i === marks - 1 ? count / unit - i : 1;
    const long = grows && (i + 1) % 10 === 0 ? LONG : 1;
    const sin = Math.sin(angle);
    const cos = -Math.cos(angle);
    const a = r + from;
    const b = a + length * long * rest;
    out.set([a * sin, a * cos, b * sin, b * cos], 4 * i);
  }
  return out;
}

/** A length as a drawing writes it: to a hundredth of a pixel. */
const written = (v: number) => String(Math.round(v * 100) / 100);

/** Marks as the data of an SVG path. */
export function pathOf(marks: Float32Array): string {
  let d = "";
  for (let i = 0; i < marks.length; i += 4)
    d += `M${written(marks[i] ?? 0)} ${written(marks[i + 1] ?? 0)}L${written(marks[i + 2] ?? 0)} ${written(marks[i + 3] ?? 0)}`;
  return d;
}

/** The arc a name is set along, so that it reads from left to right: over the disc's middle from its upper left on,
 *  under it from its lower right back. `half`: the arc's half length in CSS px. */
export function arcOf(radius: number, angle: number, half: number): string {
  const at = (a: number) => `${written(radius * Math.sin(a))} ${written(-radius * Math.cos(a))}`;
  const [turn, way] = [half / radius, Math.cos(angle) > 0 ? 1 : 0];
  const [from, to] = way ? [angle - turn, angle + turn] : [angle + turn, angle - turn];
  return `M${at(from)}A${written(radius)} ${written(radius)} 0 ${2 * turn > Math.PI ? "1" : "0"} ${String(way)} ${at(to)}`;
}

/** How a ring's own line is drawn: the first and the last strongest, every tenth release as an index line (a contour
 *  map's), the first ring of a later assembly in the hue of a change of assembly. */
export type RingLine = "end" | "index" | "assembly" | "plain";

export function lineOf(model: RingsModel, k: number): RingLine {
  if (model.assemblies.some((a) => a.ring === k)) return "assembly";
  if (k === 0 || k === model.rings.length - 1) return "end";
  return (model.rings[k]?.release ?? 1) % 10 === 0 ? "index" : "plain";
}

/** The strokes of the disc: each ring line's and each run's width (CSS px) and share of its ink, the one table of the
 *  page's drawing and the card's. `dark`: on the dark ground a plain ring needs a little more ink to stand as light.
 *  On a small disc the runs are drawn finer, so that their marks still stand apart. */
export function strokesOf(
  disc: Disc,
  dark: boolean,
): {
  lines: Record<RingLine, { width: number; alpha: number }>;
  runs: Record<Run, { width: number; alpha: number }>;
} {
  const fine = sizeOf(disc) === "small" ? 0.75 : 1;
  return {
    lines: {
      end: { width: 1, alpha: 0.7 },
      index: { width: 1, alpha: 0.42 },
      assembly: { width: 1, alpha: 0.9 },
      plain: { width: 1, alpha: dark ? 0.2 : 0.17 },
    },
    runs: {
      created: { width: fine, alpha: 1 },
      retired: { width: fine, alpha: 1 },
      fans: { width: 1.5 * fine, alpha: 0.9 },
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The words on the disc. Each stands where it hides no mark, or is left out: what it says is said beside the disc too.

/** A box on the disc, from its centre. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Lettering {
  /** The scale of releases and years on the ray straight down, each on its ring; the last under the disc where marks lie
   *  on its place (`under`). */
  scale: { ring: number; release: number; year: number | null; y: number; under: boolean }[];
  /** The assemblies' names, set along their rings at the lower left: the radius of the letters' middle line, and the
   *  angle of the text's middle (radians clockwise from straight up). */
  assemblies: { ring: number; name: string; radius: number; angle: number }[];
}

/** The sizes a disc is drawn at: a phone's, a page's, a large window's. */
export type Size = "small" | "page" | "large";

export function sizeOf(disc: Pick<Disc, "outer">): Size {
  return disc.outer < SMALL ? "small" : disc.outer < LARGE ? "page" : "large";
}

/** A character of the disc's labels, in CSS px: its width (JetBrains Mono: 0.6 of its size, 11 px and on a large disc
 *  13.5) and the height it takes. */
export function letterOf(disc: Pick<Disc, "outer">): { width: number; height: number } {
  return sizeOf(disc) === "large" ? { width: 8.1, height: 15 } : { width: 6.6, height: 12 };
}

/** A mark of the disc: a segment from its centre. */
export type Mark = readonly [x1: number, y1: number, x2: number, y2: number];

/** Every mark of a disc, or those of some runs. */
export function marksIn(model: RingsModel, disc: Disc, runs: readonly Run[] = RUNS): Mark[] {
  const marks: Mark[] = [];
  model.rings.forEach((_, k) => {
    for (const run of runs) {
      const s = runOf(model, disc, k, run);
      for (let i = 0; i < s.length; i += 4) marks.push([s[i] ?? 0, s[i + 1] ?? 0, s[i + 2] ?? 0, s[i + 3] ?? 0]);
    }
  });
  return marks;
}

/** The points of a mark asked for: its ends and three between them (a mark is shorter than a label is high). */
const POINTS = [0, 0.25, 0.5, 0.75, 1];

/** Whether a mark meets a box. */
function meets(box: Box, [x1, y1, x2, y2]: Mark): boolean {
  if (Math.max(x1, x2) < box.left || Math.min(x1, x2) > box.right) return false;
  if (Math.max(y1, y2) < box.top || Math.min(y1, y2) > box.bottom) return false;
  return POINTS.some((s) => {
    const x = x1 + (x2 - x1) * s;
    const y = y1 + (y2 - y1) * s;
    return x > box.left && x < box.right && y > box.top && y < box.bottom;
  });
}

/** The disc's words: `yearOf` the year of a release (null: not dated), `letter` the size they are set in, `marks` every
 *  mark of the disc. */
export function letteringOf(
  model: RingsModel,
  disc: Disc,
  yearOf: (release: number) => number | null,
  letter = letterOf(disc),
  marks = marksIn(model, disc),
): Lettering {
  const covers = (box: Box) => marks.some((mark) => meets(box, mark));
  const half = letter.height / 2;
  const scale: Lettering["scale"] = [];
  const scaleHalf = 5 * letter.width + 6;
  // The last ring closes the scale at every size; then every tenth release, from the rim inward, where it has room.
  const last = model.rings.length - 1;
  const ends = [
    last,
    ...model.rings.flatMap((r, k) => (r.release % 10 === 0 && k !== last && k > 0 ? [k] : [])).reverse(),
  ];
  for (const k of ends) {
    const ring = model.rings[k];
    if (!ring) continue;
    const on = radiusOf(disc, k);
    const under = covers({ left: -scaleHalf, right: scaleHalf, top: on - half, bottom: on + half });
    if (under && k !== last) continue;
    const y = under ? disc.outer + rimOf(disc) + half : on;
    const nearest = Math.min(Infinity, ...scale.map((s) => Math.abs(s.y - y)));
    if (nearest < letter.height + 3 || y - half < disc.hub + 1) continue;
    scale.push({ ring: k, release: ring.release, year: yearOf(ring.release), y, under });
  }
  scale.reverse();
  const assemblies: Lettering["assemblies"] = [];
  const named: Box[] = [];
  for (const { ring, name } of model.assemblies) {
    const long = name.length * letter.width * 1.04 + 8;
    let taken: Box | null = null;
    let found: Lettering["assemblies"][number] | null = null;
    const reach = half + 1 + 5 * disc.step + 2 * disc.tick;
    const about = marks.flatMap((mark) =>
      POINTS.flatMap((s) => {
        const x = mark[0] + (mark[2] - mark[0]) * s;
        const y = mark[1] + (mark[3] - mark[1]) * s;
        const r = Math.hypot(x, y);
        const far = r - radiusOf(disc, ring);
        return y > 0 && far > -half && far < reach + half ? [{ r, a: Math.atan2(x, -y) }] : [];
      }),
    );
    // From the ring's own line outward, and from the lower left round the lower half: the first place clear of marks.
    for (let lift = half + 1; lift < reach && !found; lift += 1.5)
      for (const turn of [0, 6, -6, 12, -12, 18, -18, 24, 30, 36, 42]) {
        const radius = radiusOf(disc, ring) + lift;
        const angle = ((225 + turn) * Math.PI) / 180;
        const wide = long / 2 / radius;
        const hit = about.some(
          ({ r, a }) => Math.abs(r - radius) < half && Math.abs((a < 0 ? a + 2 * Math.PI : a) - angle) < wide,
        );
        // Nor on a word of the scale: the ends of the name and its middle, each a letter's height clear; nor in the
        // box of another assembly's name.
        const places = [-1, -0.5, 0, 0.5, 1].map((share) => {
          const a = angle + share * wide;
          return { x: radius * Math.sin(a), y: -radius * Math.cos(a) };
        });
        const crossed = places.some(({ x, y }) =>
          scale.some((s) => Math.abs(y - s.y) < letter.height && Math.abs(x) < scaleHalf + half),
        );
        const box: Box = {
          left: Math.min(...places.map(({ x }) => x)) - half,
          right: Math.max(...places.map(({ x }) => x)) + half,
          top: Math.min(...places.map(({ y }) => y)) - half,
          bottom: Math.max(...places.map(({ y }) => y)) + half,
        };
        const beside = named.some(
          (n) => box.left < n.right && box.right > n.left && box.top < n.bottom && box.bottom > n.top,
        );
        if (!hit && !crossed && !beside && radius + half < disc.outer) {
          found = { ring, name, radius, angle };
          taken = box;
          break;
        }
      }
    if (found) assemblies.push(found);
    if (taken) named.push(taken);
  }
  return { scale, assemblies };
}

// ---------------------------------------------------------------------------------------------------------------------
// The entrance: the disc grows from the first release to the last while the year counts at its foot, then the followed
// gene's path is drawn. In seconds from its start.

export const ENTRANCE = {
  /** The last ring stands. */
  grown: 2.1,
  /** A run of one turn sweeps round in this time, every run at that pace. */
  turn: 0.75,
  /** The path sets off, and arrives. */
  setOff: 2.35,
  arrive: 3.3,
  /** All stands. */
  end: 3.5,
} as const;

/** The moment ring `k` of `n` stands: slowly at first and at last. */
export function ringTime(k: number, n: number): number {
  const u = n > 1 ? k / (n - 1) : 1;
  // The inverse of a smooth step, so that the front starts and lands softly.
  return ENTRANCE.grown * (0.5 - Math.sin(Math.asin(1 - 2 * u) / 3));
}

/** How many of a run's marks stand `t` seconds into the entrance. */
export function marksAt(disc: Disc, ringStands: number, t: number): number {
  return Math.max(0, Math.floor(((t - ringStands) / ENTRANCE.turn) * ((2 * Math.PI) / disc.pitch)));
}

/** How far along the path the pen is at `t` (0 to 1). */
export function penAt(t: number): number {
  const u = Math.max(0, Math.min(1, (t - ENTRANCE.setOff) / (ENTRANCE.arrive - ENTRANCE.setOff)));
  return u * u * (3 - 2 * u);
}
