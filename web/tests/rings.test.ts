// The disc of the home's picture, as numbers (lib/hero/rings.ts): it counts what the api's answers hold, equal counts
// make equal angles on every ring, no mark lies on another or in the lane of the path, no word lies on a mark or on
// another word, and the entrance ends with everything drawn. Read from the human graph's recorded history, and from a
// small history whose counts are plain to check by hand. The paths on it: histories.test.ts.
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import type { HistoryResponse } from "../src/api/types";
import { RingsOutline } from "../src/components/home/RingsOutline";
import {
  discOf,
  ENTRANCE,
  letterOf,
  letteringOf,
  marksAt,
  penAt,
  radiusOf,
  ringAt,
  ringsOf,
  ringTime,
  RUNS,
  runOf,
  type Disc,
  type RingsModel,
} from "../src/lib/hero/rings";
import { description, fixture } from "./fixtures";

const human = JSON.parse(fixture("homo_sapiens", "history").raw) as HistoryResponse;
const model = ringsOf(human, description("homo_sapiens"));

const small = ringsOf(
  {
    releases: [
      { release: 10, genes_active: 100, created: 100 },
      { release: 11, genes_active: 110, created: 20 },
      { release: 12, genes_active: 150, created: 45 },
    ],
    transitions: [
      { to_release: 11, retired: 10, one_to_many: 3, many_to_one: 1 },
      { to_release: 12, retired: 5, one_to_many: 1, many_to_one: null },
    ],
  },
  {
    serving_assembly: { "10": 1, "11": 1, "12": 2 },
    assemblies: [
      { assembly: 1, name: "A1" },
      { assembly: 2, name: "A2" },
    ],
  },
);

/** The diameters the page draws the disc at, from a phone's to a large window's. */
const RADII = [140, 179, 240, 300, 380, 560];

/** The marks of a run: the angle, the inner and the outer radius of each. */
function marks(m: RingsModel, disc: Disc, k: number, run: (typeof RUNS)[number]) {
  const s = runOf(m, disc, k, run);
  return Array.from({ length: s.length / 4 }, (_, i) => {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = s.slice(4 * i, 4 * i + 4);
    const ends = [Math.hypot(x1, y1), Math.hypot(x2, y2)];
    return {
      angle: Math.atan2(x1, -y1),
      low: Math.min(...ends),
      high: Math.max(...ends),
      length: Math.hypot(x2 - x1, y2 - y1),
      from: [x1, y1],
      to: [x2, y2],
    };
  });
}

describe("what the rings count", () => {
  it("is each release's own row of the history, and at the first release only what it lists", () => {
    expect(small.rings).toEqual([
      { release: 10, assembly: "A1", active: 100, created: null, retired: null, fans: null },
      { release: 11, assembly: "A1", active: 110, created: 20, retired: 10, fans: 4 },
      { release: 12, assembly: "A2", active: 150, created: 45, retired: 5, fans: 1 },
    ]);
    expect(small.assemblies).toEqual([{ ring: 2, name: "A2" }]);
    expect(model.rings.map((r) => r.release)).toEqual(human.releases.map((r) => r.release));
    expect(model.rings.slice(1).map((r) => r.created)).toEqual(human.releases.slice(1).map((r) => r.created));
    const into = new Map(human.transitions.map((t) => [t.to_release, t]));
    for (const ring of model.rings.slice(1)) {
      const t = into.get(ring.release);
      expect(ring.retired).toBe(t?.retired ?? 0);
      expect(ring.fans).toBe((t?.one_to_many ?? 0) + (t?.many_to_one ?? 0));
    }
  });

  it("is drawn whole: a run's marks add up to its count, the last cut to the rest, every tenth the longer", () => {
    for (const m of [small, model]) {
      const disc = discOf(m, 380);
      m.rings.forEach((ring, k) => {
        for (const run of RUNS) {
          const count = ring[run] ?? 0;
          const unit = run === "fans" ? m.fanUnit : m.unit;
          const lengths = marks(m, disc, k, run).map((mark) => mark.length);
          expect(lengths).toHaveLength(Math.ceil(count / unit));
          if (!count) continue;
          const whole = run === "fans" ? disc.step * 0.98 : run === "retired" ? disc.tick * 0.9 : disc.tick;
          const counted = lengths.reduce(
            (sum, l, i) => sum + l / whole / (run !== "fans" && (i + 1) % 10 === 0 ? 1.75 : 1),
            0,
          );
          expect(counted * unit).toBeCloseTo(count, 0);
        }
      });
    }
  });

  it("is read by angle: one pitch on every ring, new to the right, retired to the left, within one turn", () => {
    for (const outer of RADII) {
      const disc = discOf(model, outer);
      model.rings.forEach((_, k) => {
        for (const run of RUNS) {
          const angles = marks(model, disc, k, run).map(({ angle }) => (run === "retired" ? -angle : angle));
          const turned = angles.map((a) => (a < 0 ? a + 2 * Math.PI : a));
          turned.slice(1).forEach((a, i) => {
            expect(a - (turned[i] ?? 0)).toBeCloseTo(disc.pitch, 3);
          });
          if (turned.length) expect(turned[0]).toBeLessThan(Math.PI / 2);
        }
      });
    }
  });
});

describe("the marks", () => {
  it("leave the lane of the path clear on every ring", () => {
    for (const outer of RADII) {
      const disc = discOf(model, outer);
      model.rings.forEach((_, k) => {
        for (const run of RUNS)
          for (const { from, to } of marks(model, disc, k, run))
            for (const [x = 0, y = 0] of [from, to]) if (y < 0) expect(Math.abs(x)).toBeGreaterThan(disc.lane * 0.85);
      });
    }
  });

  it("stand apart: a mark ends short of the next ring's, and the splits and merges stand between the ticks' angles", () => {
    const disc = discOf(model, 380);
    model.rings.forEach((_, k) => {
      const at = radiusOf(disc, k);
      marks(model, disc, k, "created").forEach(({ low, high }, i) => {
        expect(low).toBeCloseTo(at, 3);
        if ((i + 1) % 10) expect(high).toBeLessThan(radiusOf(disc, k + 1));
      });
      marks(model, disc, k, "fans").forEach(({ low, high }) => {
        expect(low).toBeGreaterThanOrEqual(radiusOf(disc, k - 1) - 0.01);
        expect(high).toBeLessThan(at);
      });
      const tick = marks(model, disc, k, "created")[0];
      const spoke = marks(model, disc, k, "fans")[0];
      if (tick && spoke) expect(spoke.angle - tick.angle).toBeCloseTo(disc.pitch / 2, 3);
    });
  });

  it("find the ring under a point, none outside the disc and none in its middle", () => {
    const disc = discOf(model, 380);
    const n = model.rings.length;
    model.rings.forEach((_, k) => {
      const r = radiusOf(disc, k) + disc.step * 0.3;
      expect(ringAt(disc, n, r * 0.6, r * 0.8)).toBe(k);
    });
    expect(ringAt(disc, n, 2, 3)).toBeNull();
    expect(ringAt(disc, n, 380 + 40, 0)).toBeNull();
  });
});

describe("the words on the disc", () => {
  /** The points of every mark, close enough together that none passes a letter unseen. */
  const points = (disc: Disc) =>
    model.rings.flatMap((_, k) =>
      RUNS.flatMap((run) =>
        marks(model, disc, k, run).flatMap(({ from, to }) =>
          [0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => ({
            x: (from[0] ?? 0) + ((to[0] ?? 0) - (from[0] ?? 0)) * s,
            y: (from[1] ?? 0) + ((to[1] ?? 0) - (from[1] ?? 0)) * s,
          })),
        ),
      ),
    );
  /** The middles of the letters of every word, with the room each takes. */
  const letters = (disc: Disc) => {
    const words = letteringOf(model, disc, (r) => 1959 + r);
    const letter = letterOf(disc);
    const room = letter.width / 2;
    return {
      words,
      placed: [
        ...words.scale.map((s) => [-4, -3, -2, -1, 1, 2, 3, 4].map((i) => ({ x: i * letter.width, y: s.y }))),
        ...words.assemblies.map((a) =>
          Array.from(a.name, (_, i) => {
            const angle = a.angle + ((a.name.length / 2 - i - 0.5) * letter.width) / a.radius;
            return { x: a.radius * Math.sin(angle), y: -a.radius * Math.cos(angle) };
          }),
        ),
      ],
      room,
    };
  };

  it("cover no mark and no other word, at every size", () => {
    for (const outer of RADII) {
      const disc = discOf(model, outer);
      const all = points(disc);
      const { placed, room } = letters(disc);
      const letter = letterOf(disc);
      placed.forEach((word, w) => {
        for (const at of word) {
          expect(
            all.filter((p) => Math.abs(p.x - at.x) < room && Math.abs(p.y - at.y) < letter.height / 2 - 1),
            `radius ${String(outer)}, word ${String(w)}`,
          ).toEqual([]);
          placed.slice(w + 1).forEach((other) => {
            for (const o of other)
              expect(Math.abs(o.x - at.x) >= room || Math.abs(o.y - at.y) >= letter.height - 2).toBe(true);
          });
        }
      });
    }
  });

  it("name every assembly at every size, and more of the scale the larger the disc", () => {
    const counts = RADII.map((outer) => {
      const { words } = letters(discOf(model, outer));
      expect(words.assemblies.map((a) => a.name)).toEqual(model.assemblies.map((a) => a.name));
      return words.scale.length;
    });
    expect([...counts].sort((a, b) => a - b)).toEqual(counts);
    expect(counts[0]).toBeGreaterThanOrEqual(3);
  });

  it("close the scale with the last release at every size, on its ring or just under the disc", () => {
    const last = model.rings.length - 1;
    for (const outer of RADII) {
      const disc = discOf(model, outer);
      const end = letters(disc).words.scale.at(-1);
      expect(end?.ring, `radius ${String(outer)}`).toBe(last);
      if (end?.under) expect(end.y - disc.outer).toBeLessThan(16);
      else expect(end?.y).toBeCloseTo(disc.outer, 6);
    }
    // From a desktop's size on it stands on the ring.
    expect(letters(discOf(model, 380)).words.scale.at(-1)?.under).toBe(false);
  });
});

describe("the entrance", () => {
  it("adds the rings in their order from the first moment on, and leaves nothing undrawn at its end", () => {
    const n = model.rings.length;
    const times = model.rings.map((_, k) => ringTime(k, n));
    expect(times[0]).toBeCloseTo(0, 6);
    expect(times.at(-1)).toBeCloseTo(ENTRANCE.grown, 6);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const disc = discOf(model, 380);
    model.rings.forEach((_, k) => {
      const most = Math.max(...RUNS.map((run) => runOf(model, disc, k, run).length / 4));
      expect(marksAt(disc, times[k] ?? 0, ENTRANCE.end)).toBeGreaterThanOrEqual(most);
    });
    expect(penAt(ENTRANCE.setOff)).toBe(0);
    expect(penAt(ENTRANCE.arrive)).toBe(1);
    expect(ENTRANCE.end).toBeLessThanOrEqual(3.5);
  });

  it("begins from the page's still outline: its first ring's radius is the disc's", () => {
    const radii = [...renderToStaticMarkup(createElement(RingsOutline)).matchAll(/ r="([\d.]+)"/g)].map((m) =>
      Number(m[1]),
    );
    const disc = discOf(model, 100);
    expect(radii).toEqual([disc.outer, disc.hub]);
  });
});
