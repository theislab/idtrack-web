// @vitest-environment jsdom
// The names of genes over the releases (lib/nameRows.ts, components/explore/ReleaseRows.tsx) on recorded answers of the
// real api: a row a name or a database, its releases those of every version of the gene, drawn on the one release rule;
// and where the one field leads.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GeneLife, GenesNamedResponse } from "../src/api/types";
import { LookUp } from "../src/components/explore/LookUp";
import { ReleaseRows } from "../src/components/explore/ReleaseRows";
import { ruleSpan } from "../src/components/figure/gutter";
import { releaseScale } from "../src/components/figure/releases";
import { lookUpHref } from "../src/lib/genePage";
import { lifeOfName } from "../src/lib/life/model";
import { attachedLines, namedGenes, nameRows, runsOfReleases } from "../src/lib/nameRows";
import { recordedAnswers } from "../src/lib/recordedAnswers";
import { description, fixture, ORGANISMS } from "./fixtures";

afterEach(cleanup);

const answerOf = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as GenesNamedResponse;
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("a name's genes", () => {
  for (const organism of ORGANISMS)
    it(`${organism}: every match is in one row, by gene, database and kind, its versions together`, () => {
      const { matches, lives } = answerOf(organism, "genes_named_ins");
      const genes = namedGenes(matches, lives);
      expect(genes.map((g) => g.gene).sort()).toEqual(
        [...new Set(matches.map((m) => m.gene.replace(/\.\d+$/, "")))].sort(),
      );
      expect(genes.map((g) => g.first)).toEqual(genes.map((g) => g.first).sort((a, b) => a - b));
      for (const gene of genes)
        for (const { attached, runs } of gene.rows) {
          const mine = matches.filter(
            (m) => m.gene.startsWith(gene.gene) && m.database === attached.database && m.synonym === attached.synonym,
          );
          const releases = runsOfReleases(mine.flatMap((m) => m.releases));
          expect(attached.runs).toEqual(releases);
          expect(runs.flatMap((r) => span(r.from, r.to))).toEqual(releases.flatMap(([a, b]) => span(a, b)));
          expect(runs.every((r) => (r.kind === "synonym") === attached.synonym)).toBe(true);
        }
    });

  it("draws the name over the releases at which it names each gene, and tells those at which it is its symbol", async () => {
    const recorded = await recordedAnswers(description("homo_sapiens"));
    if (!recorded) throw new Error("no recorded name");
    const { name } = recorded;
    const life = lifeOfName(name.arguments.name, name);
    // The first example stands for two genes: it is the symbol of one, and of the other a synonym at every release.
    const lanes = life?.lanes.map(({ names }) => names.filter(({ asked }) => asked)) ?? [];
    expect(lanes.map((runs) => runs.filter(({ synonym }) => !synonym).length)).toEqual([0, 1]);
    const [other, own] = lanes;
    expect(other?.map(({ from, to }) => [from, to])).toEqual([[48, 116]]);
    const symbol = own?.find(({ synonym }) => !synonym);
    expect(symbol?.named).toEqual([[symbol?.from, symbol?.to]]);
    // Until then it was a synonym of the one gene too.
    expect(own?.filter(({ synonym }) => synonym).map(({ from, to }) => [from, to])).toEqual([
      [48, (symbol?.from ?? 0) - 1],
    ]);
  });
});

describe("a gene's names", () => {
  const life = JSON.parse(fixture("homo_sapiens", "gene_renamed").raw) as GeneLife;
  const accessions = new Set(["EntrezGene"]);
  const rows = nameRows(life, accessions);

  it("are a row each, in the order they began, the IDs of other databases last", () => {
    expect(rows.map((r) => r.name).sort()).toEqual([...new Set(life.names.map((n) => n.name))].sort());
    const ids = rows.map((r) => r.id);
    expect(ids.indexOf(true)).toBeGreaterThan(0);
    expect(ids.slice(ids.indexOf(true)).every(Boolean)).toBe(true);
    for (const part of [rows.filter((r) => !r.id), rows.filter((r) => r.id)]) {
      const first = part.map((r) => r.runs[0]?.from ?? 0);
      expect(first).toEqual([...first].sort((a, b) => a - b));
    }
  });

  it("say of each database the releases it gives the name at", () => {
    const [first] = rows;
    const lines = attachedLines(first?.attached ?? []);
    expect(lines).toHaveLength(first?.attached.length ?? 0);
    for (const line of lines) expect(line).toMatch(/^.+: releases? \d+(–\d+)?(, \d+(–\d+)?)*$/);
  });

  it("are drawn at the one place of each release, and read by one tab stop and the arrow keys", () => {
    const graph = description("homo_sapiens");
    const { x0, x1 } = ruleSpan(1232, graph.releases.length);
    const scale = releaseScale(graph.releases, x0, x1);
    const { container } = render(
      <ReleaseRows
        frame={{ width: 1232, gutter: x0, scale }}
        label="The names"
        groups={[
          {
            key: "names",
            rows: rows.map((r) => ({
              key: r.name,
              label: r.name,
              title: r.name,
              runs: r.runs,
              lines: attachedLines(r.attached),
            })),
          },
        ]}
      />,
    );
    const forms = [...container.querySelectorAll<SVGElement>(".life-mark")];
    const runs = rows.flatMap((r) => r.runs);
    expect(forms).toHaveLength(runs.length);
    // A symbol is a band, another name or an ID a strip, a synonym a line, each on the screen's whole pixels.
    const heights = { symbol: 14, name: 4 };
    forms.forEach((form, i) => {
      const run = runs[i];
      if (!run) throw new Error("a mark of no run");
      const at = (name: string) => Number(form.getAttribute(name));
      const [x0, x1] = form.tagName === "line" ? [at("x1"), at("x2")] : [at("x"), at("x") + at("width")];
      expect(form.tagName).toBe(run.kind === "synonym" ? "line" : "rect");
      if (run.kind !== "synonym") expect(at("height")).toBe(heights[run.kind]);
      expect(Math.abs(x0 - (scale.x(run.from) - scale.step / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs(x1 - (scale.x(run.to) + scale.step / 2))).toBeLessThanOrEqual(1);
    });
    const stops = screen.getAllByRole("img");
    expect(stops.filter((s) => s.getAttribute("tabindex") === "0")).toHaveLength(1);
    const [first, second] = stops;
    if (!first || !second) throw new Error("fewer than two rows");
    fireEvent.focus(first);
    expect(container.querySelector(".fig-note__title")?.textContent).toBe(rows[0]?.name);
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
  });
});

describe("the one field", () => {
  it("leads a gene ID to its page, in any letter case, and any other text to Names", () => {
    expect(lookUpHref("homo_sapiens", " ensg00000141510 ")).toBe("/organisms/homo_sapiens/genes/ENSG00000141510");
    expect(lookUpHref("homo_sapiens", "ENSG00000141510.20")).toBe("/organisms/homo_sapiens/genes/ENSG00000141510.20");
    expect(lookUpHref("homo_sapiens", "Naa38")).toBe("/names?organism=homo_sapiens&name=Naa38");
    expect(lookUpHref("homo_sapiens", "  ")).toBeNull();
  });

  it("opens what is typed, follows the address, and takes the focus where it is empty", () => {
    const field = (value: string) => <LookUp organism="homo_sapiens" placeholder="HTT" value={value} />;
    const { rerender } = render(field(""));
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "A name or a gene ID" });
    fireEvent.submit(input);
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "NAA38" } });
    fireEvent.submit(input);
    expect(window.location.pathname + window.location.search).toBe("/names?organism=homo_sapiens&name=NAA38");
    rerender(field("HTT"));
    expect(input.value).toBe("HTT");
  });

  it("keeps what is typed and not sent while another page is open, for the question it was typed over", () => {
    const field = (value: string) => <LookUp organism="homo_sapiens" placeholder="HTT" value={value} />;
    const typed = () => screen.getByRole<HTMLInputElement>("textbox", { name: "A name or a gene ID" });
    const first = render(field("TAZ"));
    fireEvent.change(typed(), { target: { value: "SEPT2" } });
    first.unmount();
    const back = render(field("TAZ"));
    expect(typed().value).toBe("SEPT2");
    back.rerender(field("HTT"));
    expect(typed().value).toBe("HTT");
  });
});
