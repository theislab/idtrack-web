// The home's rings as a plate of the documentation and as the picture taken from there (lib/explore/disc.ts,
// components/docs/pictureOfRings.ts), on the api's recorded history of five organisms: its words stand clear of each
// other and within the drawing, its rings are drawn as at home, its Key names every mark, and its picture explains
// itself.
import { describe, expect, it } from "vitest";
import type { GeneLife, HistoryResponse } from "../src/api/types";
import { pictureOfRings } from "../src/components/docs/pictureOfRings";
import { widthOf } from "../src/components/figure/rule";
import { discDrawing, discKeyOf } from "../src/lib/explore/disc";
import { historyOfGene } from "../src/lib/hero/histories";
import { discOf, ringsOf, strokesOf } from "../src/lib/hero/rings";
import { STYLE } from "../src/lib/life/marks";
import { groupedInteger } from "../src/lib/numbers";
import { dateOf, datesOf } from "../src/lib/releaseDates";
import { description, fixture, releasesResponse } from "./fixtures";

const ALL = ["homo_sapiens", "mus_musculus", "macaca_mulatta", "macaca_fascicularis", "sus_scrofa"];
const SIDES = [288, 358, 640, 880];
const read = (organism: string, name: string): unknown => JSON.parse(fixture(organism, name).raw);
const dates = datesOf(releasesResponse());
const yearOf = (release: number) => dateOf(dates, release)?.year ?? null;

function of(organism: string) {
  const model = ringsOf(read(organism, "history") as HistoryResponse, description(organism));
  // The gene followed is recorded of the human graph alone.
  const human = organism === "homo_sapiens";
  return {
    model,
    followed: human
      ? historyOfGene(
          read(organism, "gene_renamed") as GeneLife,
          ["HGNC Symbol"],
          model.rings.map((r) => r.release),
        )
      : null,
  };
}

const drawings = ALL.flatMap((organism) => {
  const { model, followed } = of(organism);
  return SIDES.map((side) => ({
    name: `${organism} at ${String(side)}`,
    model,
    followed,
    drawing: discDrawing(model, followed, side, yearOf),
  }));
});

describe("the rings as a plate", () => {
  it("write their first and their last release with its year, every word whole within the drawing and clear of the others", () => {
    for (const { name, model, drawing } of drawings) {
      const { left, top, width, height, marks } = drawing;
      const boxes = marks.flatMap((m) => {
        if (m.type !== "text" || m.along !== undefined) return [];
        const [wide, high] = [widthOf(m.text, m.role), (STYLE[m.role].size ?? 11) * 0.72];
        const x = m.anchor === "end" ? m.x - wide : m.anchor === "middle" ? m.x - wide / 2 : m.x;
        return [{ text: m.text, x0: x, x1: x + wide, y0: m.y - high, y1: m.y }];
      });
      const ends = [model.rings[0]?.release, model.rings.at(-1)?.release].map(String);
      expect(
        boxes.map(({ text }) => text),
        name,
      ).toEqual(expect.arrayContaining(ends));
      expect(
        boxes.map(({ text }) => text),
        name,
      ).toContain(String(yearOf(Number(ends[1]))));
      boxes.forEach((a, i) => {
        expect(a.x0, `${name}: ${a.text}`).toBeGreaterThanOrEqual(-left);
        expect(a.x1, `${name}: ${a.text}`).toBeLessThanOrEqual(width - left);
        expect(a.y0, `${name}: ${a.text}`).toBeGreaterThanOrEqual(-top);
        expect(a.y1, `${name}: ${a.text}`).toBeLessThanOrEqual(height - top);
        for (const b of boxes.slice(i + 1))
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, `${name}: ${a.text} | ${b.text}`).toBe(
            false,
          );
      });
    }
  });

  it("draw a ring for each release, in the weight and the ink it has at home", () => {
    for (const { name, model, drawing } of drawings) {
      const { left, width } = drawing;
      const rings = drawing.marks.flatMap((m) => (m.type === "circle" && m.role !== "read" ? [m] : []));
      expect(rings, name).toHaveLength(model.rings.length);
      for (const { r } of rings) expect(r, name).toBeLessThanOrEqual(Math.min(left, width - left));
      const { lines } = strokesOf(discOf(model, 320), false);
      for (const [role, line] of [
        ["ring", "plain"],
        ["ring-tenth", "index"],
        ["ring-end", "end"],
      ] as const)
        expect(STYLE[role], role).toMatchObject(lines[line]);
    }
  });

  it("have a Key that names each of their marks, and none they do not draw", () => {
    for (const { name, model, drawing } of drawings) {
      const key = new Set<string>(discKeyOf(model, drawing.marks).map(({ lights }) => lights));
      const drawn = new Set(
        drawing.marks.flatMap((m): readonly string[] =>
          m.type === "text" || ["ground", "path-ground", "arc-ground"].includes(m.role) ? [] : (m.entry ?? [m.role]),
        ),
      );
      expect([...drawn].sort(), name).toEqual([...key].sort());
    }
  });
});

describe("the picture of the rings", () => {
  const { model, followed } = of("homo_sapiens");
  const source = pictureOfRings(model, followed, description("homo_sapiens"), {
    dates,
    address: "https://example.org/docs/graph#rings",
    idtrack: () => Promise.resolve("0.2.0"),
  });

  it("carries its headline with the species in italics, its Key, its words, its source and its address", async () => {
    const { svg } = await source.draw("");
    expect(svg).toContain(`>Every Ensembl release of <tspan font-style="italic">Homo sapiens</tspan>, one ring each<`);
    for (const { text } of discKeyOf(model, discDrawing(model, followed, 880, yearOf).marks))
      expect(svg).toContain(`>${text}<`);
    expect(svg).toContain(`one mark for ${groupedInteger(model.unit)}`);
    expect(svg).toMatch(/>Human · Ensembl \d+ \(\d{4}\) to \d+ \(\d{4}\) · IDTrack 0\.2\.0 · graph [0-9a-f]{8}</);
    expect(svg).toContain(">https://example.org/docs/graph#rings<");
    // An assembly's name runs along its ring, on a path that is there.
    for (const [, id = ""] of svg.matchAll(/<textPath xlink:href="#([^"]+)"/g))
      expect(svg).toContain(`<path id="${id}"`);
    // The assemblies' names, and what happened to the gene at the rim.
    expect(svg.match(/<textPath/g)?.length).toBe(model.assemblies.length + 1);
  });
});
