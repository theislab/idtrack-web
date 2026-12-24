// The plate of two lists joined (lib/join/bridge.ts, lib/join/layout.ts), on recorded answers: which list stands where,
// when each gene's name changed, what stands together, and the drawing of it at every width.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { JoinResponse } from "../src/api/types";
import { pencilNames } from "../src/components/join/formParts";
import { gutterOf, ruleSpan } from "../src/components/figure/gutter";
import { releaseScale } from "../src/components/figure/releases";
import type { RuleFrame } from "../src/components/figure/ReleaseRule";
import { widthOf } from "../src/components/figure/rule";
import {
  aloneOf,
  banksAt,
  banksOf,
  bridgeOf,
  crossingOf,
  FOLD_FROM,
  isOneGene,
  takeoverOf,
  type Banks,
} from "../src/lib/join/bridge";
import { bridgeClaim, joinSentences } from "../src/lib/join/caption";
import { headDate, noRuleWords, type Bank } from "../src/lib/join/dates";
import { fitted, layoutFold, layoutKnot, ROW, ROW_UNDER, type KnotLayout } from "../src/lib/join/layout";
import {
  joinPairs,
  type JoinFeature,
  type JoinPair,
  type JoinPairs,
  type Run,
  type Tenure,
} from "../src/lib/join/pairs";
import { aloneWords, equalWords, pairWords } from "../src/lib/join/words";
import type { LifeMark } from "../src/lib/life/marks";
import type { ReleaseRange } from "../src/lib/values";
import { distinctCopies, oneGene, pairsOf, RECORDED, REPORTS } from "./joinReports";

const RELEASES = Array.from({ length: 116 - 48 + 1 }, (_, i) => 48 + i);
const plate = (name: (typeof RECORDED)[number], report = REPORTS[name]) => {
  const joined = pairsOf(name, report);
  const banks = banksOf(report.summary, RELEASES);
  return { joined, banks, bridge: bridgeOf(joined, banks) };
};
const frameOf = ({ releases }: Banks, width: number): RuleFrame => {
  const { gutter, x0, x1 } = ruleSpan(width, releases?.length ?? 0, { beside: gutterOf(width) });
  return { width, gutter, scale: releaseScale(releases ?? [], x0, x1) };
};
const pairOf = (joined: JoinPairs, a: string, b: string): JoinPair => {
  const pair = joined.pairs.find((p) => p.a.query === a && p.b.query === b);
  if (!pair) throw new Error(`${a} and ${b} are no pair`);
  return pair;
};

const names = plate("names");
const renamed = pairOf(names.joined, "GNB2L1", "RACK1");

/** A pair that only history joins, of two identifiers that are the gene's at the releases given. */
function told(
  a: { kind?: Tenure["kind"]; at: Run[]; read: string | null },
  b: { kind?: Tenure["kind"]; at: Run[]; read: string | null },
): JoinPair {
  const of = (f: JoinFeature, { kind = "name", at, read }: typeof a): JoinFeature => ({
    ...f,
    genes: ["ENSG_1.1"],
    readAt: read,
    tenures: new Map([["ENSG_1.1", { kind, releases: at }]]),
  });
  return { ...renamed, a: of(renamed.a, a), b: of(renamed.b, b) };
}

describe("where the lists stand", () => {
  it("is by their dates, the earlier at the left, with the releases from the one to the other", () => {
    const { releases, ...banks } = names.banks;
    expect(banks).toMatchObject({ left: "a", right: "b" });
    expect([releases?.[0], releases?.at(-1), releases?.length]).toEqual([75, 98, 24]);
    // Given the other way round, the earlier one still stands at the left.
    expect(plate("ids_and_names").banks).toMatchObject({ left: "b", right: "a" });
  });
  it("has no releases between lists that share one, or of which one has no date, and says why", () => {
    const words = (name: (typeof RECORDED)[number]) => {
      const { banks } = plate(name);
      expect(banks.releases).toBeNull();
      return noRuleWords(banks);
    };
    expect(words("nothing_shared")).toBe(
      "Both lists are read at release 98, so there is no time between them to draw.",
    );
    expect(words("mixed")).toBe("List B has no date, so there is no time between the lists to draw.");
    expect(words("ids")).toBe("Both lists fit releases 56 to 89, so there is no sure time between them to draw.");
  });
  it("is the target release for a list that has no date of its own and fits it", () => {
    const { summary } = REPORTS.mixed;
    const fits = { a: null, b: { first: 90, last: summary.to_release } };
    const { at, left, releases } = banksOf(summary, RELEASES, fits);
    expect(at.b).toEqual({ range: { first: summary.to_release, last: summary.to_release }, by: "target" });
    expect([left, releases?.at(-1)]).toEqual(["a", summary.to_release]);
    expect(banksOf(summary, RELEASES, { a: null, b: { first: 48, last: 89 } }).releases).toBeNull();
  });
  it("is as they are given while they stand in the form, which says what the answer turns", () => {
    const at = (release: number) => ({ range: { first: release, last: release }, by: "read" as const });
    const banks = banksAt({ a: at(98), b: at(75) }, RELEASES, "a");
    expect([banks.left, banks.releases]).toEqual(["a", null]);
    expect(noRuleWords(banks)).toBe("List B is the earlier one, so in the answer it is at the left.");
    expect(banksAt({ a: at(75), b: at(98) }, RELEASES, "a").releases).toHaveLength(24);
  });
  it("is headed by the month, or by the release where no date is known", () => {
    const dates = new Map([
      [75, { release: 75, year: 2014, month: 2, sources: [] }],
      [74, { release: 74, year: 2013, month: 12, sources: [] }],
    ]);
    const head = (range: ReleaseRange | null, by: Bank["by"] = "read", known = dates) =>
      headDate({ range, by }, known, TODAY);
    const TODAY = { to: 116, last: 116 };
    expect(head({ first: 75, last: 75 })).toEqual({ words: "February 2014", read: "read at release 75" });
    expect(head({ first: 74, last: 75 }).words).toBe("Dec 2013 to Feb 2014");
    expect(head({ first: 75, last: 75 }, "read", new Map())).toEqual({ words: "Release 75", read: "" });
    expect(head(null)).toEqual({ words: "No date", read: "read as today" });
    // A list that is read as today stands at the releases it fits all the same.
    expect(head({ first: 74, last: 75 }, "fits")).toEqual({ words: "Dec 2013 to Feb 2014", read: "read as today" });
    expect(headDate({ range: { first: 74, last: 75 }, by: "fits" }, dates, { to: 100, last: 116 }).read).toBe(
      "read as at release 100",
    );
    // A list that fits the release asked for can hold old names, synonyms by then: it is not said to be of that release.
    expect(head({ first: 116, last: 116 }, "target")).toEqual({ words: "Fits today", read: "read as today" });
    expect(headDate({ range: { first: 75, last: 75 }, by: "target" }, dates, { to: 75, last: 116 })).toEqual({
      words: "Fits release 75",
      read: "read as at release 75",
    });
  });
});

describe("the release at which a name took over", () => {
  it("is the first of the later name's, after the last of the earlier one's", () => {
    expect(takeoverOf(renamed)).toEqual({ side: "b", since: 85, until: 84 });
    const { stretches, changes } = crossingOf(renamed, names.banks);
    expect(stretches).toEqual([
      { first: 75, last: 84, found: true },
      { first: 85, last: 98, found: false },
    ]);
    expect(changes).toEqual([85]);
  });
  it("is told by neither where the two are of two kinds, or both were the gene's when the earlier list was written", () => {
    const at = (kind: Tenure["kind"]) =>
      takeoverOf(told({ kind, at: [[48, 116]], read: "75" }, { at: [[85, 116]], read: "98" }));
    expect(at("gene_id")).toBeNull();
    expect(at("synonym")).toBeNull();
    expect(takeoverOf(told({ at: [[48, 98]], read: "75" }, { at: [[60, 116]], read: "98" }))).toBeNull();
  });
  it("is told by neither of two synonyms or transcripts, which a gene has many of", () => {
    const pair = told(
      { kind: "synonym", at: [[48, 80]], read: "75" },
      { kind: "synonym", at: [[90, 116]], read: "98" },
    );
    expect(takeoverOf(pair)).toBeNull();
    expect(crossingOf(pair, names.banks).stretches).toEqual([{ first: 75, last: 98, found: false }]);
  });
  it("leaves the releases between the two names to neither", () => {
    const { stretches, changes } = crossingOf(
      told({ at: [[48, 79]], read: "75" }, { at: [[90, 116]], read: "98" }),
      names.banks,
    );
    expect(stretches).toEqual([
      { first: 75, last: 79, found: true },
      { first: 80, last: 98, found: false },
    ]);
    // The name went at 80, and the next came at 90.
    expect(changes).toEqual([80, 90]);
  });
  it("is the last time it did, where a gene went back to a name", () => {
    const pair = told({ at: [[48, 80]], read: "75" }, { at: [[60, 70], [85, 116]], read: "98" }); // prettier-ignore
    expect(takeoverOf(pair)).toMatchObject({ since: 85 });
  });
  it("is found whichever list is given first", () => {
    const pair = told({ at: [[85, 116]], read: "98" }, { at: [[48, 84]], read: "75" });
    expect(takeoverOf(pair)).toEqual({ side: "a", since: 85, until: 84 });
  });
  it("is said, and no release is said where there is none", () => {
    expect(pairWords(renamed, takeoverOf(renamed), 116)).toBe(
      "GNB2L1 was the gene’s name to release 84, and RACK1 from release 85.",
    );
    const other = told({ kind: "gene_id", at: [[48, 116]], read: "75" }, { at: [[85, 116]], read: "98" });
    expect(pairWords(other, takeoverOf(other), 116)).toBe("GNB2L1 is the gene’s ID, and RACK1 is the gene’s name.");
  });
});

describe("what stands together", () => {
  it.each(RECORDED)("holds every pair of %s once, folded or on a line", (name) => {
    const { joined, bridge } = plate(name);
    const held = [...bridge.folded, ...bridge.knots.flatMap((k) => [...k.pairs, ...k.across])].map((p) => p.key);
    expect(held.sort()).toEqual(joined.pairs.map((p) => p.key).sort());
    for (const { rows } of bridge.knots) {
      const keys = rows.flatMap((r) => [r.left, r.right].flatMap((f) => (f ? [f.key] : [])));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("begins with equal names of two genes, then has the genes in the order they were renamed, and equal names last", () => {
    const [first, ...rest] = names.bridge.knots;
    expect(first?.across.map((p) => p.meeting)).toEqual(["apart"]);
    // Two genes exchanged a name: two lines that lie level, and the third pair across them.
    expect(first?.rows).toHaveLength(2);
    const since = rest.map((k) => (k.pairs[0] ? (takeoverOf(k.pairs[0])?.since ?? Infinity) : 0));
    expect(since).toEqual([...since].sort((x, y) => x - y));
    expect(rest.at(-1)?.pairs[0]?.meeting).toBe("both");
  });
  it("folds the pairs of equal names from a dozen on, and never fewer", () => {
    expect(names.bridge.folded).toEqual([]);
    const { bridge } = plate("names", distinctCopies(REPORTS.names, 3));
    expect(bridge.folded).toHaveLength(15);
    expect(bridge.folded.length).toBeGreaterThanOrEqual(FOLD_FROM);
    expect(bridge.folded.every((p) => p.meeting === "both")).toBe(true);
    expect(equalWords(15, "name")).toEqual({ left: "15 names", right: "in both lists" });
  });
  it("counts what is in one list alone by why it is", () => {
    const { joined } = plate("mixed");
    const alone = aloneOf(joined, "a", (f) => aloneWords(f, 116));
    expect(alone.count).toBe(joined.alone.a.length);
    expect(alone.parts.reduce((n, p) => n + p.features.length, 0)).toBe(alone.count);
    for (const { found, features } of alone.parts) expect(features.every((f) => f.genes.length > 0)).toBe(found);
  });
});

const extent = (mark: LifeMark): { xs: number[]; ys: number[] } => {
  if (mark.type === "line") return { xs: [mark.x1, mark.x2], ys: [mark.y1, mark.y2] };
  if (mark.type !== "text") throw new Error(`the plate draws no ${mark.type}`);
  const wide = widthOf(mark.text, mark.role);
  const x = mark.anchor === "end" ? mark.x - wide : mark.anchor === "middle" ? mark.x - wide / 2 : mark.x;
  return { xs: [x, x + wide], ys: [mark.y - 10, mark.y] };
};

describe("the drawing", () => {
  const WIDTHS = [288, 358, 560, 640, 704, 836, 1184, 1552];
  const drawn = (name: (typeof RECORDED)[number], width: number, also: string | null = null): KnotLayout[] => {
    const report = REPORTS[name];
    const said = also === null ? null : { code: "other_release", lead: also, text: "" };
    const { banks, bridge } = plate(name, {
      ...report,
      table: report.table.map((row) => ({ ...row, also: said })),
    });
    const frame = frameOf(banks, width);
    return bridge.knots.map((knot) => layoutKnot(knot, banks, { a: null, b: null }, frame));
  };

  it.each(WIDTHS)("keeps every mark inside %i px, and no text on another", (width) => {
    const words = [null, "Also a name of BRIP1", "Also once under 4 other gene IDs of ENSG00000291137 and LILRB2"];
    for (const [name, also] of RECORDED.flatMap((one) => words.map((said) => [one, said] as const)))
      for (const { marks, texts, height } of drawn(name, width, also)) {
        for (const mark of [...marks, ...texts]) {
          const { xs, ys } = extent(mark);
          const where = `${name}: ${JSON.stringify(mark)}`;
          expect(Math.min(...xs), where).toBeGreaterThanOrEqual(-0.5);
          expect(Math.max(...xs), where).toBeLessThanOrEqual(width + 0.5);
          expect(Math.min(...ys), where).toBeGreaterThanOrEqual(-0.5);
          expect(Math.max(...ys), where).toBeLessThanOrEqual(height + 0.5);
        }
        const boxes = texts.map(extent);
        boxes.forEach((one, i) => {
          for (const two of boxes.slice(i + 1)) {
            const apart = (p: number[], q: number[]) =>
              (p[1] ?? 0) <= (q[0] ?? 0) + 0.5 || (q[1] ?? 0) <= (p[0] ?? 0) + 0.5;
            expect(apart(one.xs, two.xs) || apart(one.ys, two.ys), `${name} ${JSON.stringify([one, two])}`).toBe(true);
          }
        });
      }
  });

  it.each(WIDTHS)(
    "gives every line of the plate a press of its own at %i px, as high as a finger on a phone",
    (width) => {
      for (const [name, also] of RECORDED.flatMap((one) =>
        [null, "Also once a name of 9 other genes"].map((said) => [one, said] as const),
      ))
        for (const { lines, height } of drawn(name, width, also)) {
          let at = 0;
          for (const { top, height: high } of lines) {
            expect(top).toBe(at);
            expect(high).toBeGreaterThanOrEqual(width < 560 ? ROW_UNDER : ROW);
            at += high;
          }
          expect(at).toBe(height);
        }
    },
  );

  it.each(WIDTHS)("gives a line that crosses the rows its own room there, at %i px", (width) => {
    const inside = (area: string, x: number, y: number): boolean => {
      const v = (area.match(/-?[\d.]+/g) ?? []).map(Number);
      const corners = Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i] ?? 0, v[2 * i + 1] ?? 0] as const);
      return corners.reduce((within, [ax, ay], i) => {
        const [bx, by] = corners[(i + 1) % corners.length] ?? [0, 0];
        return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !within : within;
      }, false);
    };
    const { marks, lines, height } = drawn("names", width).find((l) => l.marks.some((m) => m.role === "apart")) ?? {};
    const [crossing] = (marks ?? []).flatMap((m) => (m.type === "line" && m.role === "apart" ? [m] : []));
    const { band = [], cross } = lines?.find(({ reach }) => reach)?.reach ?? {};
    if (!crossing) throw new Error("no line crosses the rows");
    const on = (x: number, y: number) => band.some((area) => inside(area, x, y));
    for (const share of [0.1, 0.3, 0.5, 0.62, 0.9]) {
      const x = crossing.x1 + (crossing.x2 - crossing.x1) * share;
      const y = crossing.y1 + (crossing.y2 - crossing.y1) * share;
      expect(on(x, y)).toBe(true);
      // The lines of the two rows stay theirs, and what is nearer to them.
      for (const row of [crossing.y1, crossing.y2]) {
        expect(on(x, row)).toBe(false);
        expect(on(x, row + (y - row) * 0.4)).toBe(false);
        expect(on(x, row + (y - row) * 0.6)).toBe(true);
      }
    }
    const arms = (marks ?? []).flatMap((m) => (m.type === "line" && m.role === "apart-cross" ? [m] : []));
    expect(arms).toHaveLength(2);
    for (const { x1, x2, y1, y2 } of arms) {
      expect(cross?.x).toBeCloseTo((x1 + x2) / 2);
      expect(cross?.y).toBeCloseTo((y1 + y2) / 2);
    }
    expect(height).toBeGreaterThan(cross?.y ?? Infinity);
  });

  it.each(WIDTHS)("writes at %i px whose a name was too, whole, and of equal names once", (width) => {
    const also = "Also once the symbol of ENSG00000291137";
    const equal = drawn("names", width, also).find((l) =>
      l.lines.some(({ of }) => "left" in of && of.left?.query === of.right?.query),
    );
    const notes = (equal?.texts ?? []).flatMap((m) => (m.type === "text" && m.role === "side-note" ? [m.text] : []));
    expect(notes.join(" ").match(/also once the symbol of ENSG00000291137/g)).toHaveLength(1);
  });

  it("does not halve its height where the gutter begins", () => {
    for (const name of RECORDED.filter((one) => plate(one).bridge.knots.length)) {
      const [phone, wider, beside] = [560, 640, 704].map((width) =>
        drawn(name, width).reduce((sum, { height }) => sum + height, 0),
      );
      expect((phone ?? 0) / (wider ?? 0)).toBeLessThanOrEqual(1.5);
      expect((wider ?? 0) / (beside ?? 0)).toBeLessThanOrEqual(1.5);
    }
  });

  it("is grey to the release that renamed the gene, blue after it, and one red line for equal names of two genes", () => {
    const layouts = drawn("names", 1184);
    const frame = frameOf(names.banks, 1184);
    const at = names.bridge.knots.findIndex((k) => k.pairs[0]?.key === renamed.key);
    const { step } = frame.scale;
    const border = frame.scale.x(85) - step / 2;
    const lines = (layouts[at]?.marks ?? []).flatMap((m) => (m.type === "line" ? [m] : []));
    const px = Math.round;
    expect(lines.map((m) => [m.role, px(m.x1), px(m.x2)])).toEqual([
      ["gene", px(frame.scale.x0), px(border)],
      ["path", px(border), px(frame.scale.x1)],
      ["changed", px(border), px(border)],
    ]);
    const red = layouts.flatMap((l) => l.marks.filter((m) => m.role === "apart"));
    expect(red).toHaveLength(1);
    const said = layouts.flatMap((l) =>
      l.texts.flatMap((m) => (m.role === "apart-words" && m.type === "text" ? [m.text] : [])),
    );
    expect(said).toEqual(["NAA38 and NAA38 are two genes"]);
  });

  it("calls nothing wrong that is not shown to be: such a line is broken, and grey", () => {
    const table = REPORTS.names.table.map((row) => (row.query === "NAA38" ? { ...row, route: "inferred" } : row));
    const { banks, bridge } = plate("names", { ...REPORTS.names, table });
    const frame = frameOf(banks, 1184);
    const all = bridge.knots.map((knot) => layoutKnot(knot, banks, { a: null, b: null }, frame));
    const roles = new Set(all.flatMap((l) => [...l.marks, ...l.texts].map((m) => m.role)));
    for (const role of ["apart", "apart-cross", "apart-words"] as const) expect(roles.has(role)).toBe(false);
    expect(roles.has("unsure")).toBe(true);
    expect(
      all.flatMap((l) => l.texts).some((m) => m.type === "text" && m.text === "NAA38 and NAA38 may be two genes"),
    ).toBe(true);
  });

  it("holds the rows of one gene by one bracket, however many they are, and draws no net", () => {
    const { banks, bridge } = plate("names", oneGene(REPORTS.names, 300));
    const [knot] = bridge.knots;
    if (!knot) throw new Error("no knot");
    expect(knot.pairs).toHaveLength(90_000);
    expect(isOneGene(knot)).toBe(true);
    const { marks } = layoutKnot(knot, banks, { a: null, b: null }, frameOf(banks, 1184));
    const upright = marks.filter((m) => m.type === "line" && m.x1 === m.x2 && m.entry?.includes("held"));
    expect(upright).toHaveLength(1);
    expect(marks.length).toBeLessThan(300 * 4);
  });

  it("runs no line through a name on a phone, where the names stand over their lines", () => {
    const threeRows = oneGene(REPORTS.names, 3);
    // IDs as long as Ensembl's, which are read whole on the narrowest phone too.
    const table = threeRows.table.map((row) => ({ ...row, query: `ENSG0000020462${String(row.position)}` }));
    const { banks, bridge } = plate("names", { ...threeRows, table });
    const [knot] = bridge.knots;
    if (!knot) throw new Error("no knot");
    const { marks, texts } = layoutKnot(knot, banks, { a: null, b: null }, frameOf(banks, 288));
    const held = marks.flatMap((m) => (m.type === "line" && m.x1 === m.x2 && m.entry?.includes("held") ? [m.x1] : []));
    const ends = texts.flatMap((m) => (m.type === "text" && m.anchor === "end" ? [m.x] : []));
    expect(held).toHaveLength(1);
    expect(ends.length).toBeGreaterThan(2);
    expect(Math.max(...ends)).toBeLessThan(Math.min(...held));
    expect(texts.some((m) => m.type === "text" && m.text.includes("…"))).toBe(false);
  });

  it("writes a gene ID whole beside its line and on a phone, and cuts only what has no room", () => {
    expect(fitted("ENSG00000204628", 179)).toBe("ENSG00000204628");
    expect(fitted("ENSG00000204628.14", 60)).toMatch(/^ENSG\d*…$/);
    for (const width of [358, 836, 1184])
      for (const { texts } of drawn("ids_and_names", width))
        for (const m of texts) if (m.type === "text" && m.role === "gene-id") expect(m.text).not.toContain("…");
  });

  it("stands for the folded pairs as three lines between their number and its words", () => {
    const { marks, texts } = layoutFold(equalWords(812, "name"), frameOf(names.banks, 1184));
    expect(marks.map((m) => m.role)).toEqual(["gene", "gene", "gene"]);
    expect(texts.flatMap((m) => (m.type === "text" ? [m.text] : []))).toEqual(["812 names", "in both lists"]);
  });
});

describe("what the plate says", () => {
  it("claims what its inks mean, in fourteen words at most, and nothing it does not draw", () => {
    const claims = Object.fromEntries(
      RECORDED.map((name) => {
        const { joined, banks } = plate(name);
        return [name, bridgeClaim(joined, banks)];
      }),
    );
    expect(claims).toMatchObject({
      names: "Grey while a join by name pairs them, blue once it no longer does",
      ids_and_names: "Blue where their history leads to one gene",
    });
    for (const claim of Object.values(claims)) {
      expect(claim.split(" ").length).toBeLessThanOrEqual(14);
      expect(claim).not.toMatch(/\.$/);
    }
  });
  it("is said in words for a reader who cannot see it", () => {
    const said = joinSentences(names.joined).join(" ");
    expect(said).toContain("5 pairs are found by name.");
    expect(said).toContain("GNB2L1 with RACK1");
    expect(said).toContain("1 pair of equal names is two genes: NAA38 with NAA38.");
  });
});

describe("the form's drawing", () => {
  const { example, banks, bridge, kinds } = (() => {
    const example = JSON.parse(
      readFileSync(join(import.meta.dirname, "../src/generated/example_answers/homo_sapiens.pair.json"), "utf8"),
    ) as JoinResponse;
    const joined = joinPairs(example.join, example.each_identifier);
    const banks = banksOf(example.join.summary, RELEASES);
    return { example, banks, bridge: bridgeOf(joined, banks), kinds: { a: "name", b: "name" } as const };
  })();
  it("has each of the example's names in a field, at the height of its line", () => {
    const { left, right } = pencilNames(bridge);
    const asked = (side: "a" | "b") => example.join.table.filter((row) => row.side === side).map((row) => row.query);
    // An empty line stands where the words over a second crossing do.
    expect(left.filter(Boolean).sort()).toEqual(asked("a").sort());
    expect(right.filter(Boolean).sort()).toEqual(asked("b").sort());
    // The first line of the fields stands under the words over the drawing's first.
    let at = 0;
    const lines = bridge.knots.flatMap((knot) => {
      const { height, lines } = layoutKnot(knot, banks, kinds, frameOf(banks, 1232));
      const tops = lines.flatMap(({ of, top }) => ("across" in of ? [] : [{ of, y: at + top }]));
      at += height;
      return tops;
    });
    for (const { of, y } of lines) {
      const line = y / ROW - 1;
      expect([left[line], right[line]]).toEqual([of.left?.query ?? "", of.right?.query ?? ""]);
    }
  });
});
