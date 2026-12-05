// The Method page's rules of what it may say and draw: each stage's case taken from the showcase by its stated rule;
// the other tools in words no wider than their evidence; a rate beside the share of its lines judged; the parts of a
// truth read from IDTrack's own code; the vocabulary's three states.
import { describe, expect, it } from "vitest";
import type { ConversionResult, ShowcaseResponse } from "../src/api/types";
import {
  BENCHMARKS,
  belowFloor,
  besideItems,
  powerText,
  rateDots,
  readsIdtrackTables,
  sameAnswersAs,
  toolsApart,
  toolsHeadline,
  truthLine,
  judgedText,
  rateRange,
  taskComparison,
  taskWords,
  truthFromIdtrack,
  toolWrongShare,
  idtrackWrongShare,
  comparable,
} from "../src/lib/benchmarks";
import { holdsStage, showcaseCase, travels, type Stage } from "../src/lib/method/cases";
import { convolution, journeySteps } from "../src/lib/path/steps";
import { limitationsNaming } from "../src/lib/method/limitations";
import { FAILED_VOCABULARY, NO_VOCABULARY, readVocabulary } from "../src/lib/vocabulary";
import { readRelease } from "../src/lib/values";
import { conversions, vocabularyResponse } from "./fixtures";

const all = conversions();

function showcaseOf(results: readonly ConversionResult[]): ShowcaseResponse {
  return {
    organism: "sus_scrofa",
    content_digest: null,
    checked_on: null,
    journeys: results.map((r) => ({
      query: {
        identifier: r.query_id,
        from_release: readRelease(r),
        to_release: r.to_release,
        to_database: r.final_database,
        explain: true,
      },
      result: r,
      error: null,
    })),
    cases: [],
  };
}

describe("each stage's case", () => {
  const results = all.map((c) => c.result);
  const v = readVocabulary(vocabularyResponse());
  const STAGES: Stage[] = ["read", "walk", "link", "decide", "answer"];

  it("is the walk's most convoluted answer that walks through a split without a shared identifier, not the longest chain", () => {
    const chosen = showcaseCase("walk", showcaseOf(results), v);
    const eligible = results.filter(
      (r) => travels(r) && holdsStage("walk", r) && !journeySteps(r).some((s) => s.kind === "shared_identifier"),
    );
    expect(eligible.length).toBeGreaterThan(0);
    if (!chosen) throw new Error("no walk case chosen");
    const c = convolution(chosen.result);
    for (const r of eligible) {
      const o = convolution(r);
      expect(o.total < c.total || (o.total === c.total && o.history <= c.history)).toBe(true);
    }
    // An answer that is a long chain of new versions of one id but changes id once is never chosen over one that
    // changes id, splits and merges more often, however many steps it takes.
    const chain = eligible.reduce((a, b) => (journeySteps(b).length > journeySteps(a).length ? b : a));
    if (convolution(chain).total < c.total) expect(chosen.result.query_id).not.toBe(chain.query_id);
  }, 30_000);

  it("shows what its stage draws, and is the same whatever order the showcase gives the answers in", () => {
    for (const stage of STAGES) {
      const chosen = showcaseCase(stage, showcaseOf(results), v);
      if (!chosen) continue;
      expect(holdsStage(stage, chosen.result), stage).toBe(chosen.holds);
      // A case travels: it is read at one release and answered at another.
      expect(readRelease(chosen.result), stage).not.toBe(chosen.result.to_release);
      expect(showcaseCase(stage, showcaseOf([...results].reverse()), v)?.result.query_id, stage).toBe(
        chosen.result.query_id,
      );
    }
  }, 30_000);

  it("ranks the decide stage by the independent origins that speak on the answer, and the answer stage by its targets", () => {
    const decide = showcaseCase("decide", showcaseOf(results), v);
    // The origins for the answer and against it, then those against: compared in that order.
    const weighed = (r: ConversionResult) => [
      r.origins_for.length + r.origins_against.length,
      r.origins_against.length,
    ];
    const notAbove = (a: number[], b: number[]) =>
      (a[0] ?? 0) < (b[0] ?? 0) || (a[0] === b[0] && (a[1] ?? 0) <= (b[1] ?? 0));
    expect(decide?.holds).toBe(true);
    if (decide)
      for (const r of results.filter((x) => travels(x) && holdsStage("decide", x)))
        expect(notAbove(weighed(r), weighed(decide.result)), r.query_id).toBe(true);
    const answer = showcaseCase("answer", showcaseOf(results), v);
    const targets = (r: ConversionResult) => new Set(r.candidates.filter((c) => c.best).map((c) => c.target)).size;
    if (answer)
      for (const r of results.filter((x) => travels(x) && holdsStage("answer", x)))
        expect(targets(r)).toBeLessThanOrEqual(targets(answer.result));
  }, 30_000);

  it("is the showcase's most convoluted answer that travels, said to lack the stage, where it holds none", () => {
    for (const stage of STAGES) {
      const plain = results.filter((r) => !holdsStage(stage, r));
      const chosen = showcaseCase(stage, showcaseOf(plain), v);
      expect(chosen?.holds, stage).toBe(false);
      const travelling = plain.filter(travels);
      const most = Math.max(...travelling.map((r) => convolution(r).total));
      expect(convolution(chosen?.result ?? null).total, stage).toBe(most);
    }
    // No answer that travels: nothing to draw.
    const still = results.filter((r) => !travels(r));
    expect(showcaseCase("walk", showcaseOf(still), v)).toBeNull();
  });
});

describe("the other tools, in words", () => {
  it("say a tool disagrees with the truth, never that it is wrong, with what the reading found truly wrong", () => {
    for (const task of Object.keys(BENCHMARKS.tools.tasks)) {
      const c = taskComparison(task);
      if (!c.compared && !c.apart) continue;
      const words = taskWords(c);
      expect(words).not.toMatch(/\bwrong more often\b/);
      if (c.more) expect(words).toContain("disagrees with the truth");
      if (c.truly.length) expect(words).toMatch(/% (are )?truly wrong|truly wrong/);
    }
  });

  it("name the comparisons a range leaves out: where IDTrack disagrees on no line, no ratio exists", () => {
    let named = 0;
    for (const task of Object.keys(BENCHMARKS.tools.tasks)) {
      const c = taskComparison(task);
      const rows = BENCHMARKS.tools.tools.filter((t) => t.task === task);
      const expected = rows.flatMap((t) =>
        t.cells.filter(
          (cell): cell is NonNullable<typeof cell> =>
            cell !== null && comparable(cell) && toolWrongShare(cell) > 0 && idtrackWrongShare(cell).share === 0,
        ),
      );
      expect(c.unrated).toHaveLength(expected.length);
      if (expected.length) {
        named += 1;
        expect(taskWords(c)).toMatch(/no ratio/);
      }
    }
    expect(named).toBeGreaterThan(0);
  });
});

describe("a rate and its lines judged", () => {
  it("write the share judged without saying more than its counts", () => {
    expect(judgedText({ right: 85_978 - 4_611, wrong: 4_611, n: 117_470 })).toBe("73.2 %");
    expect(judgedText({ right: 10, wrong: 0, n: 10 })).toBe("100 %");
    expect(judgedText({ right: 99_999, wrong: 0, n: 100_000 })).toBe("> 99.9 %");
    expect(judgedText({ right: 1, wrong: 0, n: 100_000 })).toBe("< 0.1 %");
    expect(judgedText({ right: 0, wrong: 0, n: 5 })).toBe("0 %");
  });

  it("state the range of the headline rates with the family and organism of each end", () => {
    const range = rateRange();
    expect(range).not.toBeNull();
    for (const family of BENCHMARKS.families)
      for (const row of family.rows.filter((r) => r.part === null && r.judge === family.rows[0]?.judge)) {
        expect(Number(row.rate)).toBeGreaterThanOrEqual(Number(range?.low.row.rate));
        expect(Number(row.rate)).toBeLessThanOrEqual(Number(range?.high.row.rate));
      }
  });

  it("find the parts of a truth read from a checkout of IDTrack's code by the commit they name", () => {
    const shared = BENCHMARKS.families.flatMap((f) => truthFromIdtrack(f).map((i) => ({ family: f.key, ...i })));
    for (const item of shared) expect(item.text).toMatch(/`[0-9a-f]{7,40}`/);
    for (const family of BENCHMARKS.families)
      for (const item of family.truth.items)
        if (/`[0-9a-f]{7,40}`/.test(item.text)) expect(shared.some((s) => s.lead === item.lead)).toBe(true);
  });
});

describe("the vocabulary's state", () => {
  it("is loading before it is read, failed only when the api did not give it, done once read", () => {
    expect(NO_VOCABULARY.state).toBe("loading");
    expect(FAILED_VOCABULARY.state).toBe("failed");
    expect(readVocabulary(vocabularyResponse()).state).toBe("done");
  });

  it("keeps each error code's wait and how a client goes on, as the api gives them", () => {
    const response = vocabularyResponse();
    const read = readVocabulary(response);
    expect(response.errors.length).toBeGreaterThan(0);
    for (const e of response.errors) {
      const held = read.errors.get(e.code);
      expect(held?.retryAfter).toBe(e.retry_after);
      expect(held?.retry).toBe(e.retry);
      expect(held?.retry).toBeTruthy();
    }
  });
});

describe("the accuracy's marks and words say no more than the data", () => {
  const order = ["sus_scrofa", "mus_musculus", "homo_sapiens", "macaca_mulatta", "macaca_fascicularis"];
  const dots = rateDots(order).flatMap((f) => f.dots);

  it("draws a share below the axis's floor as an arrow, and never a dot at the floor for a share that is not none", () => {
    for (const d of dots) {
      const share = d.row.wrong / (d.row.right + d.row.wrong);
      if (d.at === 0) expect(d.below || share === 1e-6, `${d.family.key} ${d.organism}`).toBe(true);
      expect(d.below).toBe(share > 0 && share < 1e-6);
    }
    // The crab-eating macaque's C: 1 wrong of 34 350 319.
    const c = dots.find((d) => d.family.key === "c" && d.organism === "macaca_fascicularis");
    expect(c?.below).toBe(true);
    expect(powerText(1 / 34350319)).toBe("2.9 × 10⁻⁸");
    expect(belowFloor(0)).toBe(false);
    expect(belowFloor(1e-5)).toBe(false);
  });

  it("gives every organism its own mark: marks at one place stand apart, one after another", () => {
    for (const { dots: own } of rateDots(order)) {
      const atEnd = own.filter((d) => d.at === null || d.below).map((d) => d.stack);
      expect(atEnd).toEqual(atEnd.map((_, i) => i));
    }
    const a = rateDots(order).find((f) => f.family.key === "a");
    expect(a?.dots.filter((d) => d.at === null).map((d) => d.stack)).toEqual([0, 1]);
  });

  it("names no authority where a truth reads none, and says what is kept beside the truth", () => {
    for (const key of ["a", "astar"]) {
      const f = BENCHMARKS.families.find((x) => x.key === key);
      if (!f) throw new Error(key);
      expect(truthLine(f)).not.toMatch(/authorit/i);
      expect(besideItems(f)).toEqual([]);
    }
    const c = BENCHMARKS.families.find((x) => x.key === "c");
    if (!c) throw new Error("c");
    expect(truthLine(c)).toContain("Ensembl's cross-references of every release, the tables IDTrack reads");
    expect(readsIdtrackTables(c).length).toBe(1);
    expect(besideItems(c).map((b) => b.qualifier)).toEqual(["beside the truth, never the judge"]);
    // The limitation that sizes where the two differ is found by its section naming the table and a file kept beside.
    const [table] = (readsIdtrackTables(c)[0]?.lead ?? "").split(" of ");
    expect(besideItems(c)[0]?.files).toContain("gene2ensembl");
    const sized = limitationsNaming(table ?? "", besideItems(c)[0]?.files ?? []);
    expect(sized.map((l) => l.anchor)).toEqual([
      "what-idtrack-reads-of-an-identifier-and-what-its-own-database-states",
    ]);
    expect(limitationsNaming(table ?? "", [])).toEqual([]);
  });

  it("says the server's development version gives the same answers only where the changes page records it", () => {
    expect(sameAnswersAs("0.1.3.dev0")).toEqual({ source: expect.stringContaining("docs/changes.rst") as string });
    expect(sameAnswersAs("0.1.2")).toBeNull();
    // A version the changes page does not record is not vouched for.
    expect(sameAnswersAs("0.2.0")).toBe(false);
  });

  it("names the measure of the other tools a disagreement, over every task in one sentence without a parenthesis", () => {
    const line = toolsHeadline();
    expect(line).toMatch(/^In (all \d+ comparisons made|\d+ of \d+ comparisons), the tool disagrees with the truth/);
    expect(line).not.toMatch(/[()]/);
    // What could not be compared is said with how the panel is read, not on the first screen.
    expect(line).not.toContain("could not");
    const apart = toolsApart();
    if (apart !== null) expect(apart).toMatch(/^(One comparison|\d+ comparisons) could not be made\.$/);
  });
});
