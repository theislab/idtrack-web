// A list's pictures and words, read from the answer alone (DESIGN.md, "The batch and the names"): the strip has one
// cell for each identifier in the list's order, each cell's kind its row's status and warnings, never under one device
// pixel; the threads are the rows with a path, each from the release it was read at to its target; the table says the
// list's reading once and a row only how its own differs; the settings line says the target and every setting that is
// not a default.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { cellAt, cellBox, stripKind, stripLayout, stripMarks, TICK_RISE, type CellKind } from "../src/lib/batchStrip";
import {
  addThreads,
  BLOCK_GAP,
  blocksHeight,
  blockWords,
  BUNDLE,
  DENSE,
  markedThreads,
  stemFamilies,
  threadBlocks,
  type Thread,
  inkOf,
  marksDrawn,
  pitchOf,
  stillAt,
  threadsHeight,
  threadsOf,
} from "../src/lib/batchThreads";
import { batchRows, listReading, readAt, readingDiffers, readWords, type BatchRow } from "../src/lib/batchTable";
import { namePieces, settingPieces, type SettingFacts } from "../src/lib/settingWords";
import { readVocabulary } from "../src/lib/vocabulary";
import { datesOf, NO_DATES } from "../src/lib/releaseDates";
import { conversions, fixture, releasesResponse, vocabularyResponse } from "./fixtures";

/** The settings line as plain text, as the pages draw its pieces (one piece after another, " · " between). */
const plainSetting = (facts: SettingFacts, brief = false) =>
  settingPieces(facts, brief)
    .map((piece) => piece.map((p) => p.text).join(""))
    .join(" · ");

const vocabulary = readVocabulary(vocabularyResponse());

/** A list of eight mixed identifiers as the human graph answered it (five recorded), and a list of 1,000 made of every
 *  recorded conversion of both graphs, in turn. */
const eight = (JSON.parse(fixture("homo_sapiens", "batch_json").raw) as { results: ConversionResult[] }).results;
const all = conversions().map((c) => c.result);
const thousand = Array.from({ length: 1000 }, (_, i) => all[i % all.length]).filter((r) => r !== undefined);

/** What a row's cell must be, said from the api's fields alone. */
function expected(r: ConversionResult): CellKind {
  const targets = r.no_target ? [] : r.candidates.filter((c) => c.best);
  if (!targets.length) return "none";
  if (r.status === "tie") return "tie";
  return r.notes.some((n) => n.tone === "warning") ? "care" : "answer";
}

describe("the list's strip", () => {
  for (const [name, results] of [
    ["eight", eight],
    ["a thousand", thousand],
  ] as const) {
    it(`${name}: one cell per identifier in the list's order, each its row's status and warnings`, () => {
      const rows = batchRows(results, vocabulary);
      const kinds = rows.map(stripKind);
      expect(kinds).toHaveLength(results.length);
      kinds.forEach((k, i) => {
        const r = results[i];
        if (!r) throw new Error(`no result ${String(i)}`);
        expect(k, `cell ${String(i)}`).toBe(expected(r));
      });
      for (const [width, dpr] of [
        [1232, 1],
        [1232, 2],
        [358, 1],
        [358, 3],
      ] as const) {
        const layout = stripLayout(rows.length, width, dpr);
        // Never under one device pixel; the cells fill the strip's width at most.
        expect(layout.cell * dpr).toBeGreaterThanOrEqual(1 - 1e-9);
        expect(layout.perRow * layout.cell).toBeLessThanOrEqual(width + 1e-6);
        expect(layout.rows * layout.perRow).toBeGreaterThanOrEqual(rows.length);
        // One thread with marks: every answered index on the thread, every other in one tick of its own kind; ticks
        // merge only where their marks would touch (the same pixels).
        const marks = stripMarks(kinds, layout, dpr);
        const seen = new Array<number>(rows.length).fill(0);
        for (const tick of marks.ticks)
          for (let i = tick.from; i <= tick.to; i++) {
            seen[i] = (seen[i] ?? 0) + 1;
            expect(kinds[i]).toBe(tick.kind);
          }
        kinds.forEach((k, i) => {
          expect(seen[i], `cell ${String(i)}`).toBe(k === "answer" ? 0 : 1);
        });
        // The thread is one path, its segments on whole device pixels (a 1 px line, never two half-dark rows).
        const ys = [...marks.thread.matchAll(/M[\d.]+ ([\d.]+)H/g)].map((m) => Number(m[1]));
        expect(ys.length).toBeGreaterThan(0);
        for (const y of ys) expect(Math.abs(((y * dpr) % 1) - 0.5)).toBeLessThan(1e-6);
        // A point in a cell names that cell.
        for (const i of [0, Math.floor(rows.length / 2), rows.length - 1]) {
          const box = cellBox(layout, i);
          expect(cellAt(layout, rows.length, box.x + layout.cell / 2, box.y + 6)).toBe(i);
        }
      }
    });
  }

  it("is one thread: no gap between cells; a list longer than the strip's device pixels wraps", () => {
    const wrapped = stripLayout(3000, 1232, 1);
    expect(wrapped.rows).toBe(3);
    expect(wrapped.cell).toBe(1);
    expect(stripLayout(3000, 1232, 3).rows).toBe(1);
    // Answered neighbours, a caution among them included, are one stretch of thread; no answer breaks it.
    const kinds: CellKind[] = ["answer", "care", "answer", "none", "answer", "tie"];
    const layout = stripLayout(kinds.length, 600);
    const marks = stripMarks(kinds, layout);
    expect(marks.thread).toBe("M0 11.5H300M400 11.5H600");
    // A caution is a 2 px tick at its cell's centre, rising 9 px; a tie its open tick; no answer a 1 px stem.
    const tick = (kind: CellKind) => marks.ticks.find((t) => t.kind === kind);
    expect(tick("care")).toMatchObject({ from: 1, to: 1, x: 149, width: 2 });
    expect(tick("tie")).toMatchObject({ from: 5, to: 5, width: 3 });
    expect(tick("none")).toMatchObject({ from: 3, to: 3, width: 1 });
    expect(TICK_RISE).toBe(9);
    // A wall of cautions in narrow cells stays a comb where the ticks do not touch, one mark where they do.
    const comb = stripMarks(["care", "care", "care"], stripLayout(3, 12));
    expect(comb.ticks).toHaveLength(3);
    const dense = stripMarks(["care", "care", "care"], stripLayout(3, 3));
    expect(dense.ticks).toHaveLength(1);
    expect(dense.ticks[0]).toMatchObject({ from: 0, to: 2 });
  });
});

/** A row with a path whose best answer reaches the target, read at a release. */
const withPath = (rows: readonly BatchRow[]) =>
  rows.filter((r) => readAt(r.result) !== null && r.result.candidates.some((c) => c.best));

describe("the threads through the releases", () => {
  it("are the rows with a path, in the list's order, each from its read release to its target, its marks inside it", () => {
    const rows = batchRows(thousand, vocabulary);
    const threads = threadsOf(rows);
    const expectedRows = withPath(rows);
    expect(threads.map((t) => t.index)).toEqual(expectedRows.map((r) => r.index));
    threads.forEach((t, k) => {
      const r = expectedRows[k]?.result;
      if (!r) throw new Error("no row");
      expect(t.from).toBe(r.read_at?.first);
      expect(t.to).toBe(r.to_release);
      expect(t.lo).toBeLessThanOrEqual(Math.min(t.from, t.to));
      expect(t.hi).toBeGreaterThanOrEqual(Math.max(t.from, t.to));
      // The lineage folded flat: the release read first, the answer last, every mark between the thread's ends.
      expect(t.marks.length).toBeGreaterThanOrEqual(2);
      expect(["read", "read-external"]).toContain(t.marks[0]?.kind);
      expect(["answer", "answer-external", "no-answer"]).toContain(t.marks[t.marks.length - 1]?.kind);
      for (const m of t.marks) {
        expect(m.r + m.at).toBeGreaterThanOrEqual(t.lo);
        expect(m.r + m.at).toBeLessThanOrEqual(t.hi);
      }
    });
    expect(threads.length).toBeGreaterThan(DENSE);
    expect(threadsHeight(threads.length)).toBe(280);
  });

  it("carry their marks from a pitch of 10 px (a list of up to 40 rows takes it), else lines alone", () => {
    expect(pitchOf(8)).toBe(12);
    expect(pitchOf(28)).toBe(10);
    expect(pitchOf(40)).toBe(10);
    expect(marksDrawn(40)).toBe(true);
    expect(marksDrawn(41)).toBe(false);
    expect(pitchOf(140)).toBe(2);
    expect(threadsHeight(40)).toBe(400);
    expect(threadsHeight(8)).toBe(96);
  });

  it("draw a list read at one release as one bundle, the few threads that differ beside it, and a field only where the ends spread", () => {
    const rows = batchRows(thousand, vocabulary);
    const all = threadsOf(rows);
    const at = (t: Thread, from: number, to: number): Thread => ({ ...t, from, to, lo: from, hi: to });
    // 208 read at 74 and answered at 115, 7 whose best path steps elsewhere: one bundle with its count, 7 lines.
    const one = all.slice(0, 215).map((t, i) => (i < 208 ? at(t, 74, 115) : at(t, 60 + i - 208, 115)));
    const blocks = threadBlocks(one);
    expect(blocks.map((b) => [b.kind, b.threads.length])).toEqual([
      ["bundle", 208],
      ["lines", 7],
    ]);
    expect(blocks.some((b) => b.kind === "field")).toBe(false);
    expect(blocks[0]?.height).toBe(BUNDLE);
    expect(blocks[1]?.top).toBe(BUNDLE + BLOCK_GAP);
    expect(blocksHeight(blocks)).toBe(BUNDLE + BLOCK_GAP + threadsHeight(7));
    expect(markedThreads(blocks)).toHaveLength(7);
    expect(blockWords(blocks)).toMatch(/^The 208 identifiers read at 74 and answered at 115 are one bundle/);
    // Ends that spread: a field, as before; up to DENSE threads: lines.
    const spread = all.slice(0, DENSE + 60).map((t, i) => at(t, 48 + (i % 60), 115));
    expect(threadBlocks(spread).map((b) => b.kind)).toEqual(["field"]);
    expect(threadBlocks(one.slice(0, DENSE)).map((b) => b.kind)).toEqual(["lines"]);
    expect(threadBlocks([])).toEqual([]);
  });

  it("cap a stem with the marks of the steps counted there, never a crossing of assemblies as a split's disc", () => {
    const events = new Map([
      [
        76,
        new Map([
          ["handoff", 25],
          ["version", 21],
          ["merge", 4],
        ]),
      ],
      [98, new Map([["remap", 3]])],
    ]);
    const summary = { events } as never;
    expect(stemFamilies(summary)).toEqual(["event", "version", "loop"]);
    // A boundary where only assemblies changed draws no cap mark: its hairline says it.
    expect(stemFamilies({ events: new Map([[76, new Map([["handoff", 2]])]]) } as never)).toEqual([]);
  });

  it("say when the list did not travel", () => {
    const rows = batchRows(eight, vocabulary);
    const threads = threadsOf(rows);
    const at = threads[0]?.from ?? null;
    const still = threads.every((t) => t.from === at && t.to === at && t.marks.every((m) => m.r === at));
    expect(stillAt(threads)).toBe(still ? at : null);
  });

  it("add up to the density of the field: each thread spread over its own row, no row rounded onto another", () => {
    const rows = batchRows(thousand, vocabulary);
    const threads = threadsOf(rows);
    const width = 68;
    const height = 280;
    const density = new Float32Array(width * height);
    const x = (place: number) => place - 48;
    for (let from = 0; from < threads.length; from += 250)
      addThreads({ density, width, height, x }, threads, from, from + 250);
    // Each thread adds the ink of one thread over its span, whatever the rows' pitch against whole cells.
    const band = height / threads.length;
    const covered = threads.reduce((n, t) => {
      const a = Math.max(0, Math.min(width - 1, Math.floor(x(t.lo))));
      const b = Math.max(a + 1, Math.min(width, Math.ceil(x(t.hi))));
      return n + (b - a) * (band / Math.min(1, band));
    }, 0);
    const total = density.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(covered, 1);
    // Threads that all span the same releases make every row of the field alike: no moiré.
    const same = threads.map((t) => ({ ...t, lo: 60, hi: 115 }));
    const flat = new Float32Array(width * height);
    addThreads({ density: flat, width, height, x }, same, 0, same.length);
    const column = Array.from({ length: height }, (_, y) => flat[y * width + 30] ?? 0);
    expect(Math.max(...column) - Math.min(...column)).toBeLessThan(1e-3);
    expect(inkOf(0)).toBe(0);
    expect(inkOf(1)).toBeCloseTo(1 - Math.exp(-0.4), 9);
  });
});

describe("the table says the list's reading once", () => {
  it("a row says only how its reading differs, and not where a warning of the row says it", () => {
    const rows = batchRows(all, vocabulary);
    const list = listReading(rows);
    expect(list).not.toBeNull();
    for (const row of rows) {
      const said = readingDiffers(row, list, null, vocabulary);
      if (row.result.graph_id === null) expect(said).toBeNull();
      const warned = new Set(row.result.notes.filter((n) => n.tone === "warning").map((n) => n.code));
      // The title of the reading a warning says is not said again.
      if (row.read === "synonym" && warned.has("match_synonym"))
        expect(said ?? "").not.toContain(readWords(vocabulary, "synonym"));
      if (row.read === "case" && warned.has("match_case"))
        expect(said ?? "").not.toContain(readWords(vocabulary, "case"));
      if (said === null && row.result.graph_id !== null && row.read !== list?.kind)
        expect(warned.size, row.result.query_id).toBeGreaterThan(0);
    }
  });
});

describe("the settings line of a list", () => {
  const base: SettingFacts = {
    from: null,
    to: null,
    snapshot: 115,
    releases: Array.from({ length: 68 }, (_, i) => 48 + i),
    dates: datesOf(releasesResponse()),
    finalDatabase: null,
    fromDatabase: null,
    allowBridges: true,
    many: true,
    paths: "every",
  };
  it("says the target and nothing else at the defaults", () => {
    expect(plainSetting(base, true)).toBe("to release 115 · Ensembl gene");
  });
  it("says every setting that is not a default, each changed in turn", () => {
    expect(plainSetting({ ...base, from: 67 }, true)).toBe("from 67 to release 115 · Ensembl gene");
    expect(plainSetting({ ...base, to: 98 }, true)).toBe("to release 98 · Ensembl gene");
    expect(plainSetting({ ...base, finalDatabase: "HGNC Symbol" }, true)).toContain("HGNC Symbol");
    expect(plainSetting({ ...base, fromDatabase: "RefSeq_mRNA" }, true)).toContain("read in RefSeq");
    expect(plainSetting({ ...base, allowBridges: false }, true)).toContain("no bridges");
    expect(plainSetting({ ...base, paths: "none" }, true)).toContain("without the paths");
    // A year (IDTrack's table dates it; the graph holds no such release) asks for a release, a piece of its own; any
    // other text that is no release of the graph is written as typed and said to be none. Neither is written as a
    // release.
    expect(plainSetting({ ...base, from: "2012" }, true)).toBe(
      "from 2012: choose a release · to release 115 · Ensembl gene",
    );
    expect(plainSetting({ ...base, to: "2012" }, true)).toBe("to 2012: choose a release · Ensembl gene");
    expect(plainSetting({ ...base, from: "2012", many: false })).toContain("from 2012: choose a release · to 115");
    expect(plainSetting({ ...base, from: "300" }, true)).toBe(
      "from 300, not a release · to release 115 · Ensembl gene",
    );
    expect(plainSetting({ ...base, from: "2012", dates: NO_DATES }, true)).toBe(
      "from 2012, not a release · to release 115 · Ensembl gene",
    );
    expect(namePieces("2012", false, base).map((p) => p.map((t) => t.text).join(""))).toEqual([
      "at 2012: choose a release",
    ]);
    expect(namePieces("abc", false, base).map((p) => p.map((t) => t.text).join(""))).toEqual(["at abc, not a release"]);
    expect(namePieces("98", true, base).map((p) => p.map((t) => t.text).join(""))).toEqual([
      "at release 98",
      "any letter case",
    ]);
    expect(namePieces("", false, base).map((p) => p.map((t) => t.text).join(""))).toEqual(["every release"]);
    // The whole line stays the whole setting.
    expect(plainSetting(base)).toBe(
      "each from its own release to 115 · Ensembl gene · read in any database · bridges allowed · with every path",
    );
  });
});
