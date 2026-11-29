// A list's pictures and words, read from the answer alone (DESIGN.md, "The batch and the names"): the strip has one
// cell for each identifier in the list's order, each cell's kind its row's status and cautions, never under one device
// pixel; the threads are the rows with a path, each from the release it was read at to its target; the table says the
// list's reading once and a row only how its own differs; the settings line says the target and every setting that is
// not a default.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { cellAt, cellBox, stripKind, stripLayout, stripRuns, type CellKind } from "../src/lib/batchStrip";
import { addThreads, DENSE, inkOf, pitchOf, stillAt, threadsHeight, threadsOf } from "../src/lib/batchThreads";
import { batchRows, listReading, readAt, readingDiffers, type BatchRow } from "../src/lib/batchTable";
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

/** The review brief's list of eight as the human graph answered it (five recorded), and a list of 1,000 made of every
 *  recorded conversion of both graphs, in turn. */
const eight = (JSON.parse(fixture("homo_sapiens", "batch_json").raw) as { results: ConversionResult[] }).results;
const all = conversions().map((c) => c.result);
const thousand = Array.from({ length: 1000 }, (_, i) => all[i % all.length]).filter((r) => r !== undefined);

/** What a row's cell must be, said from the api's fields alone. */
function expected(r: ConversionResult): CellKind {
  const targets = r.no_target ? [] : r.candidates.filter((c) => c.best);
  if (!targets.length) return "none";
  if (r.status === "tie") return "tie";
  return r.cautions.some((c) => c.tone !== "note") ? "care" : "answer";
}

describe("the list's strip", () => {
  for (const [name, results] of [
    ["eight", eight],
    ["a thousand", thousand],
  ] as const) {
    it(`${name}: one cell per identifier in the list's order, each its row's status and cautions`, () => {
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
        // Every index in exactly one run, of its own kind; runs merge only where no gap stands between cells.
        const runs = stripRuns(kinds, layout);
        const seen = new Array<number>(rows.length).fill(0);
        for (const run of runs)
          for (let i = run.from; i <= run.to; i++) {
            seen[i] = (seen[i] ?? 0) + 1;
            expect(kinds[i]).toBe(run.kind);
          }
        expect(seen.every((n) => n === 1)).toBe(true);
        if (layout.gap) expect(runs).toHaveLength(rows.length);
        // A point in a cell names that cell.
        for (const i of [0, Math.floor(rows.length / 2), rows.length - 1]) {
          const box = cellBox(layout, i);
          expect(cellAt(layout, rows.length, box.x + layout.cell / 2, box.y + 6)).toBe(i);
        }
      }
    });
  }

  it("draws 1 px between cells from 4 px wide, and wraps a list longer than the strip's device pixels", () => {
    expect(stripLayout(8, 1232).gap).toBe(1);
    expect(stripLayout(1000, 1232).gap).toBe(0);
    const wrapped = stripLayout(3000, 1232, 1);
    expect(wrapped.rows).toBe(3);
    expect(wrapped.cell).toBe(1);
    expect(stripLayout(3000, 1232, 3).rows).toBe(1);
  });
});

/** A row with a path whose best answer reaches the target, read at a release. */
const withPath = (rows: readonly BatchRow[]) =>
  rows.filter((r) => readAt(r.result) !== null && r.result.candidates.some((c) => c.best));

describe("the threads through the releases", () => {
  it("are the rows with a path, in the list's order, each from its read release to its target", () => {
    const rows = batchRows(thousand, vocabulary);
    const threads = threadsOf(rows);
    const expectedRows = withPath(rows);
    expect(threads.map((t) => t.index)).toEqual(expectedRows.map((r) => r.index));
    threads.forEach((t, k) => {
      const r = expectedRows[k]?.result;
      if (!r) throw new Error("no row");
      expect(t.from).toBe(r.from_release);
      expect(t.to).toBe(r.to_release);
      expect(t.lo).toBeLessThanOrEqual(Math.min(t.from, t.to));
      expect(t.hi).toBeGreaterThanOrEqual(Math.max(t.from, t.to));
      for (const k2 of t.knots) {
        expect(k2.release).toBeGreaterThanOrEqual(t.lo);
        expect(k2.release).toBeLessThanOrEqual(t.hi);
      }
      expect(t.grain).toBe(t.lo === t.hi);
    });
    expect(threads.length).toBeGreaterThan(DENSE);
    expect(threadsHeight(threads.length)).toBe(280);
  });

  it("stack at 280 px over their count, between 2 and 10 px", () => {
    expect(pitchOf(8)).toBe(10);
    expect(pitchOf(40)).toBe(7);
    expect(pitchOf(140)).toBe(2);
    expect(threadsHeight(40)).toBe(280);
    expect(threadsHeight(8)).toBe(80);
  });

  it("say when the list did not travel", () => {
    const rows = batchRows(eight, vocabulary);
    const threads = threadsOf(rows);
    const at = threads[0]?.from ?? null;
    expect(stillAt(threads)).toBe(threads.every((t) => t.grain && t.from === at) ? at : null);
  });

  it("add up to the density of the field: each thread one on every cell of its row", () => {
    const rows = batchRows(thousand, vocabulary);
    const threads = threadsOf(rows);
    const width = 68;
    const height = 280;
    const density = new Float32Array(width * height);
    const x = (release: number, edge: -1 | 1) => release - 48 + (edge === 1 ? 1 : 0);
    for (let from = 0; from < threads.length; from += 250)
      addThreads({ density, width, height, x, thickness: 1 }, threads, from, from + 250);
    const total = density.reduce((a, b) => a + b, 0);
    const covered = threads.reduce(
      (n, t) => n + (t.grain ? 2 : Math.min(width, Math.ceil(x(t.hi, 1))) - Math.max(0, Math.floor(x(t.lo, -1)))),
      0,
    );
    expect(total).toBe(covered);
    expect(inkOf(0)).toBe(0);
    expect(inkOf(1)).toBeCloseTo(1 - Math.exp(-0.4), 9);
  });
});

describe("the table says the list's reading once", () => {
  it("a row says only how its reading differs, and not where a caution of the row says it", () => {
    const rows = batchRows(all, vocabulary);
    const list = listReading(rows);
    expect(list).not.toBeNull();
    for (const row of rows) {
      const said = readingDiffers(row, list);
      if (row.result.graph_id === null) expect(said).toBeNull();
      const codes = new Set(row.result.cautions.map((c) => c.code));
      if (row.read === "synonym" && codes.has("match_synonym")) expect(said ?? "").not.toContain("synonym");
      if (row.read === "case" && codes.has("match_case")) expect(said ?? "").not.toContain("letter case");
      if (said === null && row.result.graph_id !== null && row.read !== list?.kind)
        expect(row.result.cautions.length, row.result.query_id).toBeGreaterThan(0);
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
