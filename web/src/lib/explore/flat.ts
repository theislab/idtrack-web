// The home's rings laid flat (DESIGN.md, "Explore"): the same model, units and marks (lib/hero/rings.ts), each release's
// runs standing on one line under the rule in place of round a ring. Upward a tick for every `unit` gene IDs new at the
// release, downward one for every `unit` retired into it, beside the new ones and in the event hue one for every
// `fanUnit` splits and merges. A last tick is cut to the rest and every tenth is longer, as on the home. Pure.
import type { ReleaseScale } from "../../components/figure/releases";
import { LONG, marksOf, type Ring, type RingsModel, type Run } from "../hero/rings";

export interface FlatColumn {
  release: number;
  /** The column on the rule. */
  x0: number;
  x1: number;
  /** The run of each kind as a path of level ticks (empty: none). */
  runs: Record<Run, string>;
  /** How far the column stands over the line, and under it. */
  top: number;
  foot: number;
}

export interface FlatLayout {
  /** The line the ticks stand on. */
  ground: number;
  height: number;
  /** How much smaller the runs are drawn than they are written, from their line up and down (1: as they are). */
  scale: number;
  columns: FlatColumn[];
}

/** From the line to the first tick, and past the last one (CSS px). */
const RISE = 3;
/** The widest a release's ticks stand together (CSS px), in the middle of its column. */
const WIDEST = 20;
/** Where they stand in that width, in shares of it: those of gene IDs begin, how long one is (a tenth is `LONG` times as
 *  long), and those of splits and merges, from and to. */
const FROM = 0.06;
const TICK = 0.38;
const FANS = [0.76, 0.96] as const;

const written = (v: number) => String(Math.round(v * 100) / 100);

/** The gene IDs a release changed: those new at it and those retired into it. */
const changed = (ring: Ring) => (ring.created ?? 0) + (ring.retired ?? 0);

export function layoutFlat(
  model: RingsModel,
  {
    scale,
    pitch,
    most: highest = Infinity,
    head = 0,
    crisp = (x) => x,
  }: {
    scale: ReleaseScale;
    /** From one tick to the next (CSS px). */
    pitch: number;
    /** The height the whole may have at most: where it would pass it, the runs are drawn smaller. */
    most?: number;
    head?: number;
    /** Puts the end of a tick on the screen's whole pixels. */
    crisp?: (x: number) => number;
  },
): FlatLayout {
  const unitOf = (run: Run) => (run === "fans" ? model.fanUnit : model.unit);
  const marks = (ring: Ring, run: Run) => marksOf(ring[run], unitOf(run));
  const most = (...runs: Run[]) => Math.max(0, ...model.rings.flatMap((ring) => runs.map((run) => marks(ring, run))));
  const [over, under] = [most("created", "fans"), most("retired")];
  const tall = (count: number) => (count ? RISE + count * pitch : 0);
  const smaller = Math.min(1, (highest - head) / Math.max(1, tall(over) + tall(under)));
  const reach = (count: number) => smaller * tall(count);
  const ground = head + reach(over);
  const width = Math.min(scale.step, WIDEST);
  const half = scale.step / 2;
  const run = (ring: Ring, kind: Run): string => {
    const count = (ring[kind] ?? 0) / unitOf(kind);
    const left = scale.x(ring.release) - width / 2;
    const from = crisp(left + width * (kind === "fans" ? FANS[0] : FROM));
    let d = "";
    for (let i = 0; i < marks(ring, kind); i++) {
      const whole = kind === "fans" ? width * (FANS[1] - FANS[0]) : width * TICK * ((i + 1) % 10 === 0 ? LONG : 1);
      // The middle of a tick of 1 px that begins on a whole pixel.
      const up = RISE + 0.5 + i * pitch;
      const y = kind === "retired" ? ground + up : ground - up;
      d += `M${written(from)},${written(y)}H${written(crisp(from + whole * Math.min(1, count - i)))}`;
    }
    return d;
  };
  return {
    ground,
    height: ground + reach(under),
    scale: smaller,
    columns: model.rings.map((ring) => ({
      release: ring.release,
      x0: scale.x(ring.release) - half,
      x1: scale.x(ring.release) + half,
      runs: { created: run(ring, "created"), retired: run(ring, "retired"), fans: run(ring, "fans") },
      top: ground - reach(Math.max(marks(ring, "created"), marks(ring, "fans"))),
      foot: ground + reach(marks(ring, "retired")),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The releases that changed the most.

/** The most releases named, and the least share of the largest's changes a release needs to be named beside it. */
const NAMED = 3;
const BESIDE = 0.1;

/** The releases that changed the most gene IDs, in their order: three at most, and none that is small beside the
 *  largest (an organism whose history is one new assembly has one). */
export function largestOf(model: RingsModel): Ring[] {
  const sorted = model.rings.filter((r) => changed(r) > 0).sort((a, b) => changed(b) - changed(a));
  const least = BESIDE * (sorted[0] ? changed(sorted[0]) : 0);
  return sorted
    .slice(0, NAMED)
    .filter((r) => changed(r) >= least)
    .sort((a, b) => a.release - b.release);
}

/** What part of all new gene IDs, and of all splits and merges, some releases made (null: there are none). */
export function shareOf(model: RingsModel, some: readonly Ring[]): { created: number | null; fans: number | null } {
  const part = (count: (r: Ring) => number | null) => {
    const sum = (rings: readonly Ring[]) => rings.reduce((n, r) => n + (count(r) ?? 0), 0);
    const all = sum(model.rings);
    return all ? sum(some) / all : null;
  };
  return { created: part((r) => r.created), fans: part((r) => r.fans) };
}

export interface FlatLabel {
  release: number;
  x: number;
  /** The top of its first line. */
  y: number;
  anchor: "start" | "end";
}

/** The room between a label and what stands beside it (CSS px). */
const CLEAR = 10;

/** Where the words of some releases stand: beside the release's ticks, as high as they reach, at the right or at the
 *  left, wherever no other ticks and no other words stand; a line of an assembly is crossed only where neither side is
 *  free of one. A release without such a place has no words in the drawing. `sizeOf`: the room its words need. */
export function placeLabels(
  layout: FlatLayout,
  releases: readonly number[],
  sizeOf: (release: number) => { width: number; height: number },
  lines: readonly number[],
): FlatLabel[] {
  const { columns, ground } = layout;
  const from = columns[0]?.x0 ?? 0;
  const to = columns.at(-1)?.x1 ?? 0;
  const taken: { a: number; b: number; top: number; bottom: number }[] = columns.map((c) => ({
    a: c.x0,
    b: c.x1,
    top: c.top,
    bottom: ground,
  }));
  const labels: FlatLabel[] = [];
  // The highest first: it has the least choice.
  const order = columns.filter((c) => releases.includes(c.release)).sort((a, b) => a.top - b.top);
  for (const column of order) {
    const { width, height } = sizeOf(column.release);
    const own = taken.findIndex((t) => t.a === column.x0);
    const places = [false, true].flatMap((crossing) =>
      [1, -1].flatMap((side) => {
        const x = side > 0 ? column.x1 + CLEAR / 2 : column.x0 - CLEAR;
        const [a, b] = side > 0 ? [x, x + width] : [x - width, x];
        if (a < from || b > to || (!crossing && lines.some((line) => line > a - 2 && line < b + 2))) return [];
        const over = taken.filter((t, i) => i !== own && t.a < b + CLEAR / 2 && t.b > a - CLEAR / 2);
        // As high as its ticks, or over what stands beside it there.
        const y = [column.top, ...over.map((t) => t.top - height - CLEAR / 2)]
          .filter((top) => top >= 0 && top <= column.top && column.top - top <= height)
          .sort((one, other) => other - one)
          .find((top) => !over.some((t) => top < t.bottom && top + height > t.top));
        return y === undefined ? [] : [{ x, y, side, a, b }];
      }),
    );
    const place = places[0];
    if (!place) continue;
    labels.push({ release: column.release, x: place.x, y: place.y, anchor: place.side > 0 ? "start" : "end" });
    taken.push({ a: place.a, b: place.b, top: place.y, bottom: place.y + height });
  }
  return labels.sort((a, b) => a.release - b.release);
}
