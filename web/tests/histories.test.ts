// The histories the home follows through its rings (lib/hero/): what one is read as, how it is drawn on a disc of any
// size, the words beside it, and the order they come in. Every history of every file the page is built with is drawn at
// every size the page gives the disc: its path begins in its circle, turns on the rings of its events and comes to its
// ends together, and no word lies on a mark, on the path or on another word.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { GeneLife, HistoryResponse, ReleasesResponse } from "../src/api/types";
import { wholeOf } from "../src/components/hero/path";
import examples from "../src/generated/examples.json";
import { ringOf, type Course } from "../src/lib/hero/course";
import {
  answersOf,
  happenedTo,
  happenedWords,
  heldAt,
  historyFrom,
  historyOfGene,
  renamesOf,
  writtenOf,
  type History,
  type Lane,
  type Turn,
  type Written,
} from "../src/lib/hero/histories";
import { askedOf, drawnOf, onDisc, type Along, type Drawn, type OnDisc } from "../src/lib/hero/pathWords";
import { discOf, letterOf, marksIn, radiusOf, ringsOf, sizeOf, type Mark } from "../src/lib/hero/rings";
import { drawnIn, goOn, TIMES, tourOf, widen } from "../src/lib/hero/tour";
import { description, fixture } from "./fixtures";

const read = (name: string): unknown => JSON.parse(fixture("homo_sapiens", name).raw);
const model = ringsOf(read("history") as HistoryResponse, description("homo_sapiens"));
const gene = read("gene_renamed") as GeneLife;
const releases = model.rings.map((r) => r.release);
const years = new Map((read("releases") as ReleasesResponse).releases.map((r) => [r.release, r.year]));
const yearOf = (release: number) => years.get(release) ?? null;
const first = historyOfGene(gene, ["HGNC Symbol"], releases);
if (!first) throw new Error("the gene of the picture has no history");

const folder = new URL("../src/generated/histories/", import.meta.url);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .map((name) => {
    const raw = readFileSync(new URL(name, folder), "utf8");
    const file = JSON.parse(raw) as { checked_on: string; first: number; histories: Written[] };
    return { name, raw, organism: name.replace(".json", ""), ...file, read: file.histories.map(historyFrom) };
  });
const human = files.find((f) => f.organism === "homo_sapiens")?.read ?? [];
const opens = files.find((f) => f.organism === "homo_sapiens")?.first ?? 0;

/** The radii the page draws the disc at, from a small phone's to a large window's. */
const RADII = [144, 179, 240, 300, 378, 468, 560];

const lane = (gene: string, from: number, to: number, more: Partial<Lane> = {}): Lane => ({
  gene,
  from,
  to,
  by: "recorded",
  answer: false,
  versions: [[from, 1]],
  names: [[from, gene.toLowerCase()]],
  ...more,
});
const turn = (from: number, to: number, left: number, more: Partial<Turn> = {}): Turn => ({
  from,
  to,
  left,
  entered: left + 1,
  by: "recorded",
  split: false,
  merged: false,
  ...more,
});
const history = (lanes: Lane[], turns: Turn[]): History => ({
  identifier: "asked",
  form: "symbol",
  release: 48,
  lanes,
  turns,
});

describe("the gene the picture is drawn with", () => {
  it("runs from its first release to its last under the names it was given, each from the release that gives it", () => {
    const [only] = first.lanes;
    expect(first).toMatchObject({ identifier: "GNB2L1", release: 48, turns: [] });
    expect(only).toMatchObject({ gene: gene.gene, from: 48, to: 116, answer: true });
    expect(only?.names.map(([, name]) => name)).toEqual(["GNB2L1", "RACK1"]);
    const symbol = gene.names.find((n) => n.name === "RACK1" && n.database === "HGNC Symbol" && !n.synonym);
    const change = only?.names[1]?.[0] ?? 0;
    expect(change).toBe(Math.min(...(symbol?.releases ?? [])));
    expect(heldAt(only?.names ?? [], change - 1)).toBe("GNB2L1");
    expect(heldAt(only?.names ?? [], change)).toBe("RACK1");
    expect(only?.versions).toHaveLength(gene.versions.length);
  });

  it("is none where the graph gives it no name, or lists it at one release only", () => {
    expect(historyOfGene(gene, ["No such database"], releases)).toBeNull();
    const once = { ...gene, versions: [{ gene: "X.1", active: [[60, 60]] }] };
    expect(historyOfGene(once, ["HGNC Symbol"], releases)).toBeNull();
  });
});

describe("what happened, in one line", () => {
  const cases: [string, History][] = [
    ["retired 2014", history([lane("A", 48, 75)], [])],
    ["two genes", history([lane("A", 48, 116, { answer: true }), lane("B", 48, 116, { answer: true })], [])],
    [
      "split 2014",
      history(
        [lane("A", 48, 75), lane("B", 76, 116, { answer: true }), lane("C", 76, 116, { answer: true })],
        [turn(0, 1, 75, { split: true }), turn(0, 2, 75, { split: true })],
      ),
    ],
    [
      "split 2014, 2021",
      history(
        [lane("A", 48, 75), lane("B", 76, 103), ...["C", "D", "E"].map((g) => lane(g, 104, 116, { answer: true }))],
        [
          turn(0, 1, 75, { split: true }),
          turn(0, 2, 75, { split: true }),
          turn(1, 3, 103, { split: true }),
          turn(1, 4, 103, { split: true }),
        ],
      ),
    ],
    [
      "inferred 2014",
      history(
        [lane("A", 48, 75), lane("B", 80, 116, { answer: true, by: "inferred" })],
        [turn(0, 1, 75, { entered: 80, by: "inferred" })],
      ),
    ],
    [
      "moved 2014",
      history([lane("A", 48, 75), lane("B", 76, 116, { answer: true })], [turn(0, 1, 75, { by: "transcripts" })]),
    ],
    [
      "merged 2014",
      history([lane("A", 48, 75), lane("B", 76, 116, { answer: true })], [turn(0, 1, 75, { merged: true })]),
    ],
    ["new ID 2014", history([lane("A", 48, 75), lane("B", 76, 116, { answer: true })], [turn(0, 1, 75)])],
    [
      "renamed 2014",
      history(
        [
          lane("A", 48, 116, {
            answer: true,
            names: [
              [48, "a"],
              [76, "b"],
            ],
          }),
        ],
        [],
      ),
    ],
  ];
  it.each(cases)("says %s", (words, h) => {
    const happened = happenedTo(h);
    expect(happened && happenedWords(happened, yearOf)).toBe(words);
  });

  it("names the release where that has no date", () => {
    const happened = happenedTo(history([lane("A", 48, 75)], []));
    expect(happened && happenedWords(happened, () => null)).toBe("retired at 76");
  });

  it("names two years of one kind and of more the last, at the last of them, whatever the order of the turns", () => {
    const parts = [lane("A", 48, 49), lane("B", 91, 116, { answer: true }), lane("C", 76, 90), lane("D", 50, 75)];
    const turns = [turn(2, 1, 90), turn(3, 2, 75), turn(0, 3, 49)];
    const thrice = happenedTo(history(parts, turns));
    expect(thrice).toMatchObject({ releases: [50, 76, 91] });
    expect(thrice && happenedWords(thrice, yearOf)).toBe(`new ID ${String(yearOf(91))}`);
  });

  it("puts a gene's name at each end, and the IDs where a name is missing or stands at two of them", () => {
    const ends = (a: Partial<Lane>, b: Partial<Lane>) =>
      answersOf(
        history([lane("A", 48, 116, { answer: true, ...a }), lane("B", 48, 116, { answer: true, ...b })], []),
      ).map((e) => e.text);
    expect(ends({}, {})).toEqual(["a", "b"]);
    expect(ends({ names: [[48, "x"]] }, { names: [[48, "x"]] })).toEqual(["A", "B"]);
    expect(ends({ names: [] }, {})).toEqual(["A", "b"]);
  });
});

describe("the files of histories", () => {
  it("are of the graphs the examples were checked on, small, and come back as they were written", () => {
    expect(files.length).toBeGreaterThan(0);
    const checked = examples.organisms as Record<string, { checked_on: string } | undefined>;
    for (const file of files) {
      expect(file.checked_on, file.name).toBe(checked[file.organism]?.checked_on);
      expect(gzipSync(file.raw).length, file.name).toBeLessThan(12_000);
      expect(file.read.map(writtenOf)).toEqual(file.histories);
    }
  });

  it("hold a hundred of the human graph, of every kind, most of which turn, part or join, over all its years", () => {
    expect(human).toHaveLength(100);
    expect(new Set(human.map((h) => h.identifier)).size).toBe(100);
    expect(new Set(human.map((h) => h.form)).size).toBe(8);
    const what = human.map((h) => happenedTo(h)?.what);
    expect(what).not.toContain(undefined);
    expect(new Set(what).size).toBe(8);
    expect(human.filter((h) => h.turns.length || h.lanes.length > 1).length).toBeGreaterThan(75);
    const when = human.map((h) => happenedTo(h)?.releases.at(-1) ?? 0);
    for (const [from, to] of [
      [48, 60],
      [60, 76],
      [76, 100],
      [100, 116],
    ] as const)
      expect(when.filter((r) => r >= from && r <= to).length, `${String(from)} to ${String(to)}`).toBeGreaterThan(8);
  });
});

/** The middles of the letters of a word along a ring, and of a level one. */
const along = ({ text, radius, angle, half }: Along) =>
  Array.from(text, (_, i) => {
    const a = angle + (((i + 0.5) / text.length) * 2 - 1) * (half / radius);
    return { x: radius * Math.sin(a), y: -radius * Math.cos(a) };
  });
const level = (text: string, x: number, y: number, width: number) =>
  Array.from(text, (_, i) => ({ x: x + (i + 0.5 - text.length / 2) * width, y }));

/** Where a point of a mark lies nearer to a letter than it is wide or high. */
const covered = (at: { x: number; y: number }, marks: readonly Mark[], width: number, height: number) =>
  marks.some(([x1, y1, x2, y2]) =>
    [0, 0.25, 0.5, 0.75, 1].some(
      (s) => Math.abs(x1 + (x2 - x1) * s - at.x) < width / 2 && Math.abs(y1 + (y2 - y1) * s - at.y) < height / 2 - 1,
    ),
  );

/** The path as marks, close enough together that none passes a letter unseen. */
const strokes = ({ strands }: Course): Mark[] =>
  strands.flatMap(({ x, y }) =>
    x.slice(1).flatMap((x1, i) => {
      const [x0 = 0, y0 = 0, y1 = 0] = [x[i], y[i], y[i + 1]];
      const parts = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
      return Array.from({ length: parts }, (_, k): Mark => {
        const at = (s: number) => [x0 + ((x1 - x0) * s) / parts, y0 + ((y1 - y0) * s) / parts] as const;
        return [...at(k), ...at(k + 1)];
      });
    }),
  );

/** What is wrong with a history as it is drawn. */
function faultsOf(h: History, { course, words }: Drawn, on: OnDisc, marks: readonly Mark[]): string[] {
  const { disc, letter } = on;
  const faults: string[] = [];
  const size = sizeOf(disc);
  const name = { small: 6.6, page: 9, large: 10.2 }[size];
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  /** How far a point is from a stroke, between its points too. */
  const off = (p: { x: number; y: number }, line: readonly { x: number; y: number }[]) =>
    Math.min(
      ...line.slice(1).map((b, i) => {
        const a = line[i] ?? b;
        const long = near(a, b) ** 2;
        const s = long ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long)) : 0;
        return near(p, { x: a.x + s * (b.x - a.x), y: a.y + s * (b.y - a.y) });
      }),
    );
  const points = course.strands.map(({ x, y, at }) => x.map((v, i) => ({ x: v, y: y[i] ?? 0, at: at[i] ?? 0 })));
  // One path: it begins in its circle, and every stroke where another has come to.
  course.strands.forEach((_, i) => {
    const start = points[i]?.[0];
    if (!start) return;
    if (start.at === 0 ? near(start, course.start) > 0.01 : !points.some((p, k) => k !== i && off(start, p) < 0.01))
      faults.push(`stroke ${String(i)} begins apart`);
    if (points[i]?.some((p, k, all) => k > 0 && p.at < (all[k - 1]?.at ?? 0) - 1e-6)) faults.push("the pen goes back");
  });
  if (points.flat().some((p) => Math.hypot(p.x, p.y) > disc.outer + 0.01)) faults.push("the path leaves the disc");
  // Every event on the ring of its release.
  const rings = h.turns.map((t) => radiusOf(disc, ringOf(model, t.left) + 1));
  for (const e of course.events)
    if (!rings.some((r) => Math.abs(Math.hypot(e.x, e.y) - r) < 0.5)) faults.push("an event is on another ring");
  renamesOf(h).forEach(({ release }, i) => {
    const mark = course.renames[i];
    if (!mark || Math.abs(Math.hypot(mark.x, mark.y) - radiusOf(disc, ringOf(model, release))) > 0.5)
      faults.push("a change of name is on another ring");
  });
  // The ends come together, and the names at them are read without turning the head.
  const arrive = course.ends.filter((e) => e.text !== null).map((e) => e.at);
  if (Math.max(...arrive) - Math.min(...arrive) > 0.01) faults.push("an end comes before another");
  if (course.ends.some((e) => Math.abs(e.angle) > (42 * Math.PI) / 180)) faults.push("a name at the rim is turned far");
  // The words: each letter clear of the disc's marks, of the path and of every other word.
  const { asked, answers, happened } = words;
  if (!happened) return [...faults, "nothing is said of it"];
  if (Math.abs(happened.angle) + happened.half / happened.radius > (68 * Math.PI) / 180)
    faults.push(`what happened is turned far: ${String(Math.round((happened.angle * 180) / Math.PI))}`);
  const said = along(happened);
  const placed = [
    said,
    ...answers.map(along),
    "y" in asked ? level(asked.text, 0, asked.y, asked.fine ? letter.width : name) : along(asked),
    ...on.lettering.scale.map((s) => level(`${String(s.release)}   2000`, 0, s.y, letter.width)),
    ...on.lettering.assemblies.map((a) =>
      along({ text: a.name, radius: a.radius, angle: a.angle, half: (a.name.length * letter.width) / 2 }),
    ),
  ];
  const path = strokes(course);
  if (said.some((at) => covered(at, marks, letter.width, letter.height))) faults.push("what happened lies on a mark");
  if (said.some((at) => covered(at, path, letter.width, letter.height))) faults.push("what happened lies on the path");
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1))
      if (
        a.some((p) =>
          b.some((q) => Math.abs(p.x - q.x) < letter.width * 0.9 && Math.abs(p.y - q.y) < letter.height * 0.75),
        )
      )
        faults.push(`word ${String(i)} lies on another`);
  });
  return faults;
}

describe("a history on the disc", () => {
  it.each(RADII)("is drawn clear at a radius of %i px, whichever it is", (outer) => {
    const disc = discOf(model, outer);
    const on = onDisc(model, disc, yearOf);
    const marks = marksIn(model, disc);
    const shown = [first, ...human].filter((h) => askedOf(h.identifier, disc));
    // A small disc has room for the short names only, and there are enough of them for minutes.
    expect(shown.length).toBeGreaterThan(outer < 300 ? 30 : 98);
    const faults = shown.flatMap((h) =>
      faultsOf(h, drawnOf(h, on), on, marks).map((fault) => `${h.identifier}@${String(h.release)}: ${fault}`),
    );
    expect(faults).toEqual([]);
  });

  it("is left out where the disc has no room for its identifier, which never lies across the rings", () => {
    const [small, page] = [discOf(model, 179), discOf(model, 378)];
    expect(askedOf("GNB2L1", small)).toMatchObject({ text: "GNB2L1", fine: false });
    expect(askedOf("ENSG00000117289", small)).toBeNull();
    expect(askedOf("ENSMUSG00000022346", page)).toMatchObject({ angle: 0, fine: true });
    for (const outer of RADII) {
      const disc = discOf(model, outer);
      for (const { identifier } of human) {
        const asked = askedOf(identifier, disc);
        if (asked && "radius" in asked)
          expect(asked.radius + letterOf(disc).height / 2, identifier).toBeLessThan(disc.hub);
      }
    }
  });

  it("is drawn at one speed over the releases, a turn while its release stands", () => {
    const disc = discOf(model, 378);
    const on = onDisc(model, disc, yearOf);
    const straight = drawnOf(first, on).course;
    expect(straight.length).toBeCloseTo(disc.outer - disc.hub, 6);
    const [strand] = straight.strands;
    strand?.y.forEach((y, i) => {
      expect(strand.at[i]).toBeCloseTo(-y - disc.hub, 6);
    });
    const parted = human.find((h) => h.turns.filter((t) => t.from === 0 && t.split).length > 1);
    if (!parted) throw new Error("no history parts");
    const course = drawnOf(parted, on).course;
    expect(course.length).toBeGreaterThan(disc.outer - radiusOf(disc, ringOf(model, parted.release)));
    // Whatever its way, it is drawn, and stands a while, within the beat that every history has.
    for (const h of human) {
      const drawn = drawnIn(wholeOf(drawnOf(h, on).course), disc.outer - disc.hub);
      expect(TIMES.setsOff + drawn, h.identifier).toBeLessThanOrEqual(0.65 * TIMES.beat);
    }
  });
});

/** Numbers at random that are the same in every run. */
function drawing(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe("the order of the histories", () => {
  const shape = (h: History) =>
    [h.lanes.filter((l) => l.answer).length, h.turns.length, h.lanes.length - h.turns.length].join(" ");
  const calm = (h: History) => !h.turns.length && h.lanes.length === 1;

  /** The whole of a visit: the gene of the picture, then every other. */
  const visit = (seed: number, fits: (h: History) => boolean = () => true) => {
    const tour = tourOf(`visit ${String(seed)}`, first);
    if (!tour.others) widen(tour, human, opens);
    const draw = drawing(seed);
    return [tour.now, ...human.filter(fits).map(() => goOn(tour, fits, draw))].filter((h) => h !== null);
  };

  it("opens with the ones chosen for it, F8A1 first, in an order of its own each time, then shows every other once", () => {
    expect(opens).toBe(19);
    const second = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const all = visit(seed);
      expect(new Set(all).size).toBe(human.length + 1);
      expect(all[1]).toBe(human[0]);
      expect(new Set(all.slice(1, opens + 1))).toEqual(new Set(human.slice(0, opens)));
      second.add(all[2]?.identifier ?? "");
      expect(new Set(all.slice(0, 11).map((h) => h.form)).size, `kinds in visit ${String(seed)}`).toBe(8);
      all.slice(1).forEach((h, i) => {
        expect(shape(h), `${String(seed)}: ${String(i)}, ${h.identifier}`).not.toBe(shape(all[i] ?? h));
      });
      // The plain ones are rests between the others: at most one in three, early in a visit.
      const calms = all.slice(0, 40).flatMap((h, i) => (calm(h) ? [i] : []));
      calms.slice(1).forEach((at, i) => {
        expect(at - (calms[i] ?? 0), `rests in visit ${String(seed)}`).toBeGreaterThan(2);
      });
    }
    expect(second.size).toBeGreaterThan(4);
  });

  it("rests on no inferred link in what it opens with", () => {
    expect(human.slice(0, opens).map((h) => happenedTo(h)?.what)).not.toContain("inferred");
  });

  it("goes on through all of them, those that fit, before one comes again; and is where it was left", () => {
    const tour = tourOf("an organism", first);
    expect(goOn(tour, () => true, Math.random)).toBeNull();
    widen(tour, human, opens);
    const fits = (h: History) => h.identifier.length < 7;
    const count = human.filter(fits).length;
    const seen = Array.from({ length: count }, () => goOn(tour, fits, drawing(7))?.identifier);
    expect(new Set(seen).size).toBe(count);
    // Those chosen to open with come before the others.
    const opening = human.slice(0, opens).filter(fits);
    expect(new Set(seen.slice(0, opening.length))).toEqual(new Set(opening.map((h) => h.identifier)));
    expect(seen.every((id) => id !== undefined && id.length < 7)).toBe(true);
    expect(tourOf("an organism", first).now.identifier).toBe(seen.at(-1));
    expect(goOn(tour, fits, drawing(7))).not.toBeNull();
  });
});
