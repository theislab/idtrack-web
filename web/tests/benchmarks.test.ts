// The benchmarks' published results as the Method page reads them (src/generated/benchmarks.json, made by
// scripts/benchmarks.ts from idtrack-reproducibility at one commit): every rate its counts', the strata with their
// intervals, what each family is judged against, the tools on the same lines, and the generator's parsing rules.
import { describe, expect, it } from "vitest";
import benchmarks from "../src/generated/benchmarks.json";
import {
  BENCHMARK_ORGANISMS,
  BENCHMARKS,
  comparable,
  familyLines,
  hardest,
  historyOf,
  placeUndetermined,
  powerParts,
  taskHistory,
  truthLine,
  shownInterval,
  stratumMeaning,
  taskComparison,
  wrongOnly,
  idtrackWrongShare,
  judged,
  measuredGraph,
  intervalText,
  rateDots,
  rateText,
  strataByRate,
  toolWrongShare,
  WRONG_TICKS,
  wrongPosition,
  wrongRatio,
} from "../src/lib/benchmarks";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WrongMark } from "../src/components/method/WrongAxis";
import { description } from "./fixtures";
import {
  firstClause,
  firstSentence,
  openWithinOf,
  percent,
  assembliesOf,
  readingOf,
  readJudgeOf,
  stratumWordsOf,
  strataMeaningsOf,
  strataPattern,
  releaseOf,
  tableRows,
  totalsOf,
  truthOf,
  qualifierOf,
  wilson,
  withoutAsides,
} from "../scripts/benchmarks.ts";

describe("the benchmarks' published results", () => {
  it("name the repository's commit, the tree of the release and the graphs it was asked on", () => {
    expect(benchmarks.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(benchmarks.tree.name).toBe("v0.2.0");
    for (const digest of Object.values(benchmarks.graphs)) expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(measuredGraph("sus_scrofa", benchmarks.graphs.sus_scrofa)).toBe(true);
    expect(measuredGraph("sus_scrofa", "0".repeat(64))).toBe(false);
    // The published results were asked on graphs of release 115; the pig graph recorded here is release 116's, built by
    // IDTrack 0.2.0, of another content digest: its page says the benchmarks asked another graph of the organism.
    expect(measuredGraph("sus_scrofa", description("sus_scrofa").content_digest)).toBe(false);
  });

  it("hold, for every row, a rate that is its counts' and lies in its interval", () => {
    for (const family of BENCHMARKS.families) {
      expect(familyLines(family).length).toBeGreaterThan(0);
      for (const row of family.rows) {
        const { judged: n } = judged(row);
        expect(Math.abs(row.right / n - Number(row.rate))).toBeLessThanOrEqual(1.5e-5);
        expect(Number(row.low)).toBeLessThanOrEqual(Number(row.rate));
        expect(Number(row.high)).toBeGreaterThanOrEqual(Number(row.rate));
        const [low, high] = wilson(row.right, n);
        expect(Math.abs(low - Number(row.low))).toBeLessThanOrEqual(1.5e-5);
        expect(Math.abs(high - Number(row.high))).toBeLessThanOrEqual(1.5e-5);
      }
    }
  });

  it("show the tools' rows as the family's document does, each with idtrack's rate on the same lines", () => {
    for (const t of BENCHMARKS.tools.tools)
      for (const c of t.cells) if (c) expect(Number(c.idtrack)).toBeGreaterThanOrEqual(0);
    expect(Object.keys(BENCHMARKS.tools.tasks)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("place a wrong share on one logarithmic axis from one in a million to all, with ticks every two decades", () => {
    expect(wrongPosition(0)).toBeNull();
    expect(wrongPosition(1e-6)).toBe(0);
    expect(wrongPosition(1)).toBe(1);
    expect(wrongPosition(1e-3)).toBeCloseTo(0.5);
    expect(WRONG_TICKS.map((t) => t.exponent)).toEqual([-6, -4, -2, 0]);
    expect(WRONG_TICKS.map((t) => t.at)).toEqual([0, 1 / 3, 2 / 3, 1]);
  });

  it("are parsed by the generator's rules: whole per cent half to even, tables and totals", () => {
    expect(percent(0.685)).toBe(68);
    expect(percent(0.695)).toBe(70);
    expect(percent(0.9096)).toBe(91);
    expect(tableRows(["| a | b |", "| --- | ---: |", "| 1 | 2 |"])).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    // A table is read by the columns its header names: the views' rates where it gives them, a timeout apart where it
    // counts it so.
    const doc = [
      "### On v0.2.0",
      "",
      "| family | organism | n | right | wrong (`best` · `all`) | undetermined | rate (Wilson 95 %) | answer (view best) | listing (view all) | `main` |",
      "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
      "| b (now) | pig | 1,000 | 990 | 2 (1 · 1) | 8 | 0.99798 (0.99267–0.99945) | 0.99800 | 0.99799 | 0.99900 |",
      "",
      "| family | organism | n | right | wrong | undetermined | timeout | rate (Wilson 95 %) | `main` |",
      "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
      "| b [decided] | pig | 1,000 | 990 | 2 | 7 | 1 | 0.99798 (0.99267–0.99945) | 0.99900 |",
      "",
    ].join("\n");
    const [row, timed] = totalsOf(doc, "b", [["pig", "sus_scrofa"]]);
    expect(row).toMatchObject({ judge: "now", wrong: 2, answer: "0.99800", listing: "0.99799", timeout: null });
    expect(timed).toMatchObject({ judge: "decided", undetermined: 7, timeout: 1, answer: null, listing: null });
    expect(() => totalsOf(doc.replace("listing (view all)", "listed"), "b", [["pig", "sus_scrofa"]])).toThrow(
      /one view's rate without the other's/,
    );
  });
});

describe("the benchmarks as the page shows them", () => {
  it("show the families in the order of the method's claim: history travel first, robustness last", () => {
    expect(BENCHMARKS.families.map((f) => f.key)).toEqual(["a", "astar", "b", "c", "d", "e"]);
  });

  it("never write a rate the source rounded to 1 or 0 as 1 or 0 where its counts say otherwise", () => {
    expect(rateText("1.00000", { right: 51559144, wrong: 66 }).text).toBe("> 0.99999");
    expect(rateText("1.00000", { right: 10, wrong: 0 }).text).toBe("1.00000");
    expect(rateText("0.0000", { right: 3, wrong: 4000000 }).text).toBe("< 0.0001");
    expect(rateText("0.685", { right: 1, wrong: 1 }, 4).text).toBe("0.6850");
    expect(rateText("1.0", { right: 1, wrong: 1 }, 4)).toEqual({ text: "> 0.9999", published: "1.0", rounded: true });
    for (const family of BENCHMARKS.families)
      for (const row of family.rows) {
        const shown = rateText(row.rate, row);
        if (row.wrong > 0) expect(Number(shown.text.replace(/^[<>] /, ""))).toBeLessThan(1);
      }
  });

  it("write an interval the source rounded to 1 as lying within the last unit below 1", () => {
    expect(intervalText({ low: "1.00000", high: "1.00000", rate: "1.00000", right: 9, wrong: 1 })).toBe(
      "within 0.99999–1",
    );
    expect(intervalText({ low: "0.9", high: "0.95", rate: "0.92", right: 9, wrong: 1 })).toBe("0.9–0.95");
  });

  it("list every stratum with a wrong answer, the lowest rate first, and the hardest per organism", () => {
    for (const family of BENCHMARKS.families) {
      const rows = strataByRate(family);
      for (const s of rows) {
        expect(s.wrong).toBeGreaterThan(0);
        expect(Number(s.low)).toBeLessThanOrEqual(Number(s.rate) + 1e-9);
        expect(Number(s.high)).toBeGreaterThanOrEqual(Number(s.rate) - 1e-9);
      }
      for (let i = 1; i < rows.length; i++)
        expect(Number(rows[i]?.high)).toBeGreaterThanOrEqual(Number(rows[i - 1]?.high));
      for (const o of Object.keys(family.strata.clean)) {
        const h = hardest(family, o);
        if (h)
          expect(
            rows
              .filter((s) => s.organism === o && !wrongOnly(family, s.stratum))
              .every((s) => Number(s.high) >= Number(h.high)),
          ).toBe(true);
      }
    }
    const a = BENCHMARKS.families.find((f) => f.key === "a");
    expect(a && hardest(a, "homo_sapiens")?.stratum).toBe("A5_75_76_born");
    const b = BENCHMARKS.families.find((f) => f.key === "b");
    // A low rate on twelve lines (interval up to 1) does not stand before a low rate on hundreds.
    expect(b && Number(hardest(b, "mus_musculus")?.high)).toBeLessThan(0.5);
  });

  it("say what each family is judged against, from its document, and which truths walk Ensembl's history", () => {
    for (const family of BENCHMARKS.families) {
      expect(family.truth.opening).toMatch(/^Nothing of IDTrack/);
      expect(family.truth.source).toMatch(/#truth$/);
    }
    const byKey = new Map(BENCHMARKS.families.map((f) => [f.key, f.truth.history]));
    expect(byKey.get("a")).toBe(true);
    expect(byKey.get("astar")).toBe(true);
    expect(byKey.get("e")).toBe(false);
    expect(BENCHMARKS.historyCaveat).toMatch(/stable_id_event.*the same table IDTrack stores/);
    expect(BENCHMARKS.intervals.wilson).toMatch(/independent/);
  });

  it("name the measured idtrack by the release whose answers it has, without the repository's inner names", () => {
    expect(BENCHMARKS.tree.answers).toEqual({ release: "0.2.0", commit: "f37b9dd" });
    expect(
      releaseOf("answers are those of the release 0.1.2 (`7f71b26`: documentation strings only)", "cabfd9a"),
    ).toEqual({
      release: "0.1.2",
      commit: "7f71b26",
    });
    expect(releaseOf("the release 0.2.0: its engine", "f37b9dd (the runs); tag v0.2.0 (the release)")).toEqual({
      release: "0.2.0",
      commit: "f37b9dd",
    });
    expect(() => releaseOf("a tree", "abc1234")).toThrow();
  });

  it("compare a tool's wrong share with idtrack's on the same lines, exactly where the counts allow", () => {
    const cell = { right: 90, wrong: 9, error: 1, idtrack: "0.99", idtrackN: 100 } as Parameters<
      typeof toolWrongShare
    >[0];
    expect(toolWrongShare(cell)).toBeCloseTo(0.1);
    expect(idtrackWrongShare(cell).share).toBeCloseTo(0.01);
    expect(wrongRatio(0.1, 0.01)).toBe("about 10×");
    expect(wrongRatio(0.0904, 0.0146)).toBe("about 6.2×");
    expect(wrongRatio(0.1155, 0.0002)).toBe("460–770×");
    expect(wrongRatio(0.1, 0.00004)).toBe("more than 1100×");
    expect(wrongRatio(0.1, 0)).toBeNull();
    // A published 1.0 on few lines is exact (half a unit of the 4th decimal is under one line); on many, a bound.
    expect(idtrackWrongShare({ ...cell, idtrack: "1.0", idtrackN: 6677 })).toEqual({ share: 0, bounded: false });
    expect(idtrackWrongShare({ ...cell, idtrack: "1.0", idtrackN: 80000 })).toEqual({ share: 0, bounded: true });
    for (const t of BENCHMARKS.tools.tools)
      for (const c of t.cells)
        if (c) {
          expect(c.kept).toBeLessThanOrEqual(c.posed);
          expect(Math.abs(toolWrongShare(c) - (1 - Number(c.rate)))).toBeLessThanOrEqual(5.0001e-5);
        }
  });

  it("are read by the generator's rules: asides with code or links left out, the first sentence", () => {
    expect(withoutAsides("the walk (`expect`) and the rule (a plain aside)")).toBe(
      "the walk and the rule (a plain aside)",
    );
    expect(withoutAsides("read here ([[the harness]]).")).toBe("read here.");
    expect(firstSentence("One. Two.")).toBe("One.");
    const truth = truthOf(
      ["## Truth", "", "Nothing of IDTrack:", "", "- **The walk** (`x`): the strict walk. More.", "", "## Next"].join(
        "\n",
      ),
    );
    expect(truth).toEqual({
      opening: "Nothing of IDTrack.",
      items: [{ lead: "The walk", qualifier: null, text: "the strict walk.", part: null, kind: null, history: true }],
      history: true,
    });
    // The words a lead's parenthesis says of its item reach the reader; the code that reads it does not.
    expect(qualifierOf("(`Authority`, beside the truth, never the judge): NCBI's files.")).toBe(
      "beside the truth, never the judge",
    );
    expect(qualifierOf("(beside the truth, never the judge): HGNC's set.")).toBe("beside the truth, never the judge");
    expect(qualifierOf("(`Xrefs`, the tables IDTrack reads): the extract")).toBe("the tables IDTrack reads");
    expect(qualifierOf("(`gen_d2`; revision `d2_r4`): per release")).toBeNull();
    expect(qualifierOf("(`check_truth_c`): BioMart agrees")).toBeNull();
    expect(qualifierOf("(B9): each gene's display cross-reference")).toBeNull();
    expect(qualifierOf(": the genes, (not a lead's parenthesis)")).toBeNull();
  });
});

describe("the benchmarks' rules for what a rate may say", () => {
  it("never take as the weakest part a stratum in which no line can be judged right, and say it as a count", () => {
    for (const family of BENCHMARKS.families) {
      const right = new Map<string, boolean>();
      for (const s of family.strata.rows) right.set(s.stratum, (right.get(s.stratum) ?? false) || s.right > 0);
      for (const code of family.strata.wrongOnly) expect(right.get(code) ?? false).toBe(false);
      for (const o of BENCHMARKS.tools.organisms) {
        const h = hardest(family, o);
        if (h) expect(wrongOnly(family, h.stratum)).toBe(false);
      }
    }
    expect(
      openWithinOf("## Truth\n\njudged with F0's `open_within` (nothing is undetermined, elsewhere wrong).\n"),
    ).toBe("nothing is undetermined, elsewhere wrong");
  });

  it("write no interval of zero width: exact bounds for all right or all wrong, Wilson otherwise, from the counts", () => {
    const allWrong = shownInterval({ low: "0.0000", high: "0.0000", rate: "0.0000", right: 0, wrong: 123 });
    expect(allWrong.method).toBe("exact");
    // Clopper-Pearson for 0 of 123: the upper end 1 - 0.025^(1/123) = 0.02955...
    expect(allWrong.text).toBe("0.0000–0.0296");
    const allRight = shownInterval({ low: "1.0000", high: "1.0000", rate: "1.0000", right: 70324868, wrong: 0 });
    expect(allRight.method).toBe("exact");
    expect(allRight.text).toMatch(/^0\.9999999–1\.0+$/);
    const rounded = shownInterval({ low: "0.9997", high: "0.9997", rate: "0.9997", right: 1703782, wrong: 527 });
    expect(rounded.method).toBe("wilson");
    const [lo, hi] = rounded.text.split("–").map(Number);
    expect(lo).toBeLessThan(hi ?? 0);
    expect(shownInterval({ low: "0.9", high: "0.95", rate: "0.92", right: 9, wrong: 1 })).toEqual({
      text: "0.9–0.95",
      method: "published",
    });
    for (const family of BENCHMARKS.families)
      for (const s of family.strata.rows) {
        const [a, b] = shownInterval(s)
          .text.replace(/^within /, "")
          .split("–");
        expect(a).not.toBe(b);
      }
  });

  it("head B and E by the judge their document says to read, and read it from the document", () => {
    const e = BENCHMARKS.families.find((f) => f.key === "e");
    expect(e?.readJudge).toBe("decided");
    expect(e?.rows[0]?.judge).toBe("decided");
    expect(e?.strata.judge).toBe("decided");
    const b = BENCHMARKS.families.find((f) => f.key === "b");
    expect(b?.readJudge).toBeNull();
    expect(b?.rows[0]?.judge).toBe("now");
    expect(readJudgeOf("### On v0.2.0\n\nThis tree builds them, so its `decided` rate is the one to read.\n")).toBe(
      "decided",
    );
    expect(readJudgeOf("### On v0.2.0\n\nTotals.\n")).toBeNull();
  });

  it("name every part by what its lines ask, in its document's words", () => {
    expect(strataPattern("d1_<id\\|symbol>_<same\\|cross>_<one\\|dominant\\|open>").test("d1_id_cross_open")).toBe(
      true,
    );
    expect(strataPattern("b1_atR_<c>").test("b1_atR_unique")).toBe(true);
    expect(strataPattern("c5_ccds_*").test("c5_ccds_retired")).toBe(true);
    expect(strataPattern("c1_at").test("c1_at_v")).toBe(false);
    expect(firstClause("every handoff (last release L): every id present; more")).toBe("every handoff");
    const doc = [
      "## The sets",
      "",
      "| part | strata | rule |",
      "| --- | --- | --- |",
      "| c1 NCBI gene ids | `c1_at` (every id where held), `c1_retired` | `set` |",
      "",
      "## Truth",
      "",
      "Nothing of IDTrack.",
    ].join("\n");
    expect(strataMeaningsOf(doc, ["c1_at", "c1_retired", "c9"])).toEqual({
      c1_at: "NCBI gene ids; every id where held",
      c1_retired: "NCBI gene ids",
      c9: null,
    });
    const a = BENCHMARKS.families.find((f) => f.key === "a");
    expect(a && stratumMeaning(a, { stratum: "A1" })?.words).toMatch(/^every gene id at every release R/);
  });

  it("compare a tool with idtrack only where its kept lines hold answers, and read G's reading of the wrong lines", () => {
    for (const t of BENCHMARKS.tools.tools)
      for (const c of t.cells)
        if (c) {
          expect(c.right + c.wrong + c.undetermined + c.error).toBe(c.kept);
          expect(comparable(c)).toBe(!(c.kept > 0 && Number(c.coverage) === 0));
        }
    const apart = BENCHMARKS.tools.tools.flatMap((t) => t.cells.filter((c) => c && !comparable(c)));
    expect(apart.length).toBeGreaterThan(0);
    expect(BENCHMARKS.tools.tools.filter((t) => t.task !== "b").every((t) => t.reading !== null)).toBe(true);
    const c = taskComparison("c");
    expect(c.compared + c.apart).toBe(
      BENCHMARKS.tools.tools.filter((t) => t.task === "c").flatMap((t) => t.cells.filter(Boolean)).length,
    );
    expect(c.more + c.same + c.fewer).toBe(c.compared);
    const reading = readingOf(
      [
        "## The reading of the disagreements",
        "",
        "<!-- table g:reading -->",
        "| tool | task | tool wrong, read | truly wrong | right under another reading | not a question the tool claims | the service failed | IDTrack wrong, read | of them a known limitation |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "| BioMart | c | 311 | 16 | 18 | 66 | 0 | 110 | 83 |",
        "",
      ].join("\n"),
    );
    expect(reading).toEqual([
      {
        tool: "BioMart",
        task: "c",
        read: 311,
        truly: 16,
        another: 18,
        notClaimed: 66,
        failed: 0,
        idtrackRead: 110,
        idtrackKnown: 83,
      },
    ]);
  });

  it("write a tick's exponent apart, with a true minus, so it is drawn at the type scale's floor", () => {
    expect(powerParts(-6)).toEqual({ base: "10", exponent: "−6" });
    expect(powerParts(0)).toBeNull();
  });
});

describe("what a rate's words and marks say, no wider than its lines", () => {
  const family = (key: string) => {
    const f = BENCHMARKS.families.find((x) => x.key === key);
    if (!f) throw new Error(key);
    return f;
  };

  it("name a weakest part by its own code's parts: a handoff by its releases, assemblies and side", () => {
    const pig = hardest(family("a"), "sus_scrofa");
    const named = pig && stratumMeaning(family("a"), pig);
    expect(named?.words).toBe("the handoff 66 to 67 (Sscrofa9 to Sscrofa10.2), ids born at 67");
    expect(named?.row).toMatch(/^every assembly handoff/);
    for (const f of BENCHMARKS.families)
      for (const s of f.strata.rows)
        if (s.stratum.startsWith("A5_")) expect(s.words).toMatch(/^the handoff \d+ to \d+ \(.+ to .+\), ids /);
    const c = family("c").strata.rows.find((r) => r.stratum === "c4_rfam_label_not_held");
    expect(c?.words).toMatch(/^RNA databases, RFAM label: /);
    const harness = [
      "## Places across assemblies",
      "",
      "| organism | assemblies (GTF) | chains |",
      "| --- | --- | --- |",
      "| pig | Sscrofa9 (56-66), Sscrofa10.2 (67-89), Sscrofa11.1 (90-) | x |",
      "| rat | RGSC3.4 (48-69), GRCr8 (114-) | x |",
      "",
    ].join("\n");
    const assemblies = assembliesOf(harness, [["pig", "sus_scrofa"]]);
    expect(assemblies["sus_scrofa"]?.[2]).toEqual({ name: "Sscrofa11.1", first: 90, last: null });
    // A row of an organism the families do not measure is not read; an organism of the families without a row fails.
    expect(Object.keys(assemblies)).toEqual(["sus_scrofa"]);
    expect(() => assembliesOf(harness, [["mouse", "mus_musculus"]])).toThrow(/no row of mouse/);
    const doc = [
      "## The sets",
      "",
      "| stratum | what is asked | truth |",
      "| --- | --- | --- |",
      "| A5 | every assembly handoff (last release L of one assembly, first F of the next): strata `A5_<L>_<F>_lives`, `_dies`, `_born` | walks |",
      "",
    ].join("\n");
    expect(stratumWordsOf(doc, "A5_89_90_dies", "sus_scrofa", assemblies)).toBe(
      "the handoff 89 to 90 (Sscrofa10.2 to Sscrofa11.1), ids present at 89, not at 90",
    );
    expect(() => stratumWordsOf(doc, "A5_70_71_born", "sus_scrofa", assemblies)).toThrow();
  });

  it("mark the history's caveat on exactly the parts whose truth walks it", () => {
    expect(historyOf(family("a")).reads).toBe("all");
    expect(historyOf(family("e")).reads).toBeNull();
    const d = historyOf(family("d"));
    expect(d.reads).toBe("some");
    expect(d.history).toEqual(["D3", "D4"]);
    expect(d.other).toEqual([{ part: "D2", kind: null }]);
    expect(truthLine(family("d"))).toMatch(/^by Ensembl's history .*\(D3, D4\)$/);
    expect(taskHistory("e")).toBe("all");
    // Task a is asked from A1 and A*, both of whose truths walk the history.
    expect(taskHistory("a")).toBe("all");
  });

  it("say what the lines not judged are, and that a bridge's answer at the old place is among them", () => {
    expect(placeUndetermined(family("a"))).toBe(true);
    expect(placeUndetermined(family("d"))).toBe(false);
    expect(placeUndetermined(family("e"))).toBe(false);
    expect(family("astar").truth.undetermined.join(" ")).toMatch(/at the old place is undetermined/);
    expect(family("d").truth.undetermined.join(" ")).toMatch(/is `open` within the genes that carry it/);
  });

  it("draw a wrong share as a dot with its interval, never a stem from the axis's floor", () => {
    const html = renderToStaticMarkup(createElement(WrongMark, { share: 1e-3, interval: [5e-4, 2e-3] }));
    expect(html).toContain("wrong-mark__dot");
    expect(html).toContain("wrong-mark__whisker");
    expect(html).not.toMatch(/stem/);
    expect(html.match(/wrong-axis__grid/g)?.length).toBe(7);
  });
});

describe("the plate of the families' rates", () => {
  it("draws every organism's dot of every family at log10 of its wrong share, one per measured organism", () => {
    const dots = rateDots(BENCHMARK_ORGANISMS);
    // One track per line: a family by its main measurement, D by each of its parts.
    expect(dots.map((d) => d.line.name)).toEqual(BENCHMARKS.families.flatMap((f) => familyLines(f).map((l) => l.name)));
    expect(dots.filter((d) => d.family.key === "d").map((d) => d.line.name)).toEqual([
      "D2, the dating of a list",
      "D3, marker lists",
      "D4, mixed lists",
    ]);
    for (const { line, dots: own } of dots) {
      expect(own.map((d) => d.organism).sort()).toEqual([...line.rows.keys()].sort());
      for (const d of own) {
        const share = d.row.wrong / (d.row.right + d.row.wrong);
        if (d.row.wrong === 0) expect(d.at).toBeNull();
        else expect(d.at).toBeCloseTo(Math.min(1, Math.max(0, (Math.log10(share) + 6) / 6)), 10);
      }
    }
    // Every organism the benchmarks asked has a dot on some track.
    expect(new Set(dots.flatMap((f) => f.dots.map((d) => d.organism)))).toEqual(new Set(BENCHMARK_ORGANISMS));
  });
});
