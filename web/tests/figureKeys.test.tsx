// @vitest-environment jsdom
// The Key names every mark (DESIGN.md, "The figure grammar"): each line, band, circle, square and dot that a plate draws
// says which entries of its Key it answers to, and the plate's Key has them all. What needs none is the axis with its
// ticks, which its numbers name; the post of a question on the rule, which its words stand over; the paper behind a
// text; and the texts. Held over every recorded answer, gene and join, and over an organism's drawings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GeneLife, GenesNamedResponse, HistoryResponse, LayersResponse } from "../src/api/types";
import { answerColumn } from "../src/components/answer/column";
import { endsOf, lifeOfPage } from "../src/components/answer/ends";
import { sectionKey } from "../src/components/explore/sectionKey";
import { OrganismPlate } from "../src/components/explore/OrganismPlate";
import { gutterOf, ruleSpan } from "../src/components/figure/gutter";
import { releaseScale } from "../src/components/figure/releases";
import { layoutRule } from "../src/components/figure/rule";
import { bridgeKeyOf } from "../src/components/join/bridgeKey";

import { assemblyBands } from "../src/lib/assemblyBands";
import { layoutGene } from "../src/lib/gene/layout";
import { geneModel } from "../src/lib/gene/model";
import { ringsOf } from "../src/lib/hero/rings";
import { banksOf, bridgeOf } from "../src/lib/join/bridge";
import { layoutFold, layoutKnot } from "../src/lib/join/layout";
import { ASSEMBLY_LINE, lifeKeyOf } from "../src/lib/life/key";
import { layoutLife, postsOf } from "../src/lib/life/layout";
import type { LifeMark } from "../src/lib/life/marks";
import { lifeOfAnswer, lifeOfName } from "../src/lib/life/model";
import type { KeyLine } from "../src/lib/life/swatches";
import { datesOf } from "../src/lib/releaseDates";
import { description, fixture, releasesResponse } from "./fixtures";
import { pairsOf, RECORDED, REPORTS } from "./joinReports";
import { answers } from "./lives";

vi.mock("../src/lib/organisms", () => ({ useOrganisms: () => ({ version: null }) }));
afterEach(cleanup);

const WIDTHS = [1232, 640, 358];
const PLAIN = new Set(["axis", "ground"]);

/** The marks a Key leaves unnamed, by role: those that say no entry, and those whose entry it has not. */
function unnamed(marks: readonly LifeMark[], key: readonly KeyLine[]): string[] {
  const lights = new Set(key.map((entry) => entry.lights));
  return [
    ...new Set(
      marks
        .filter((mark) => mark.type !== "text" && !PLAIN.has(mark.role))
        .filter((mark) => !mark.entry?.length || !mark.entry.every((entry) => lights.has(entry)))
        .map((mark) => mark.role),
    ),
  ];
}

const human = description("homo_sapiens");
const bands = assemblyBands(human);
const { releases } = human;

describe("the Key names every mark", () => {
  it("of an answer's life", () => {
    const roles = new Set<string>();
    for (const [name, result] of answers) {
      const organism = name.split("/")[0] ?? "";
      const life = lifeOfAnswer(result);
      if (!life || !["homo_sapiens", "mus_musculus", "sus_scrofa"].includes(organism)) continue;
      const graph = description(organism);
      for (const width of WIDTHS) {
        const { marks } = layoutLife(life, { width, releases: graph.releases, bands: assemblyBands(graph) });
        expect(unnamed(marks, lifeKeyOf(marks)), `${name} at ${String(width)}`).toEqual([]);
        for (const mark of marks) roles.add(mark.role);
      }
      // The same answer as the plate of its page, whose bands share one row.
      const own = lifeOfPage(result);
      if (!own) continue;
      const { room, rows } = endsOf(own, result, result.no_target ? null : result.final_database);
      for (const width of WIDTHS) {
        const answer = { column: answerColumn(width, rows), room, paper: false };
        const { marks } = layoutLife(own, { width, releases: graph.releases, bands: assemblyBands(graph), answer });
        expect(unnamed(marks, lifeKeyOf(marks)), `${name} as a plate at ${String(width)}`).toEqual([]);
        for (const mark of marks) roles.add(mark.role);
      }
    }
    // The answers recorded hold each of these at least once.
    for (const role of [
      "read",
      "end",
      "aside-end",
      "renamed",
      "event",
      "asked-line",
      "asked-strip",
      "name-second",
      "path-inferred",
    ])
      expect(roles, role).toContain(role);
  });

  it("of the genes a name has named", () => {
    const answer = JSON.parse(fixture("homo_sapiens", "genes_named_ins").raw) as GenesNamedResponse;
    const life = lifeOfName("INS", answer);
    if (!life) throw new Error("no life");
    const { marks } = layoutLife(life, { width: 1232, releases, bands });
    expect(unnamed(marks, lifeKeyOf(marks))).toEqual([]);
  });

  it("of a gene's page", () => {
    for (const name of ["gene_renamed", "gene_split_and_merged", "gene_most_names", "gene_symbols_at_once"]) {
      const gene = JSON.parse(fixture("homo_sapiens", name).raw) as GeneLife;
      const model = geneModel(gene, { bands, kinds: { accessions: new Set(), beyond: new Set() }, version: null });
      if (!model) throw new Error(`no life of ${name}`);
      for (const width of WIDTHS) {
        const { head, groups } = layoutGene(model, { width, releases, bands, open: new Set(["names", "synonyms"]) });
        const marks = [...head.marks, ...groups.flatMap((group) => group.marks)];
        expect(unnamed(marks, lifeKeyOf(marks)), `${name} at ${String(width)}`).toEqual([]);
      }
    }
  });

  it("of two lists joined", () => {
    for (const name of RECORDED) {
      const report = REPORTS[name];
      const banks = banksOf(report.summary, releases);
      const { knots } = bridgeOf(pairsOf(name, report), banks);
      const { gutter, x0, x1 } = ruleSpan(1184, banks.releases?.length ?? 0, { beside: gutterOf(1184) });
      const frame = { width: 1184, gutter, scale: releaseScale(banks.releases ?? [], x0, x1) };
      const marks = [
        ...knots.flatMap((knot) => layoutKnot(knot, banks, { a: null, b: null }, frame).marks),
        ...layoutFold({ left: "", right: "" }, frame).marks,
      ];
      expect(unnamed(marks, bridgeKeyOf(marks, null)), name).toEqual([]);
    }
  });

  it("of the rule: an assembly's line in every Key, and a post by the words over it", () => {
    const { x0, x1 } = ruleSpan(1232, releases.length);
    const scale = releaseScale(releases, x0, x1);
    const dates = datesOf(releasesResponse());
    for (const [, result] of answers.filter(([name]) => name.startsWith("homo_sapiens/"))) {
      const life = lifeOfAnswer(result);
      if (!life) continue;
      const posts = postsOf(life);
      const { marks } = layoutRule({ scale, bands, dates, posts });
      expect(unnamed(marks, [ASSEMBLY_LINE]).filter((role) => role !== "post")).toEqual([]);
      const said = marks.flatMap((m) => (m.type === "text" && m.role === "post-words" ? [m.text] : []));
      expect(said).toEqual(expect.arrayContaining(posts.map(({ words }) => words)));
    }
  });

  it("of an organism's drawings", () => {
    const read = (name: string): unknown =>
      JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "homo_sapiens", `${name}.json`), "utf8"));
    const layers = read("layers") as LayersResponse;
    const history = read("history") as HistoryResponse;
    const { container } = render(<OrganismPlate description={human} answers={{ layers, history }} />);
    const lights = new Set(sectionKey(ringsOf(history, human)).map((entry) => entry.lights));
    const drawn = [...container.querySelectorAll(".layers svg, .flat__svg")].flatMap((svg) => [
      ...svg.querySelectorAll<SVGElement>("path, line, rect, circle"),
    ]);
    expect(drawn.length).toBeGreaterThan(100);
    // The line both drawings stand on is their axis; what is pointed at is no mark.
    const marks = drawn.filter((mark) => !/fig-hit|__ground|__lit/.test(mark.getAttribute("class") ?? ""));
    const without = marks.filter((mark) => !lights.has(mark.getAttribute("data-glyph") ?? ""));
    expect([...new Set(without.map((mark) => mark.getAttribute("class")))]).toEqual([]);
  });
});
