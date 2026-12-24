// The section through an organism's gene IDs and the home's rings laid flat under it (lib/explore/section.ts, flat.ts,
// sectionWords.ts), on the api's recorded counts of the five organisms: long histories and short ones, one with a single
// change of its assembly.
import { describe, expect, it } from "vitest";
import type { HistoryResponse, LayersResponse, ReleasesResponse } from "../src/api/types";
import { pictureOfOrganism } from "../src/components/explore/pictureOfOrganism";
import { organismName } from "../src/lib/organismNames";
import { releaseScale } from "../src/components/figure/releases";
import { assemblyBands } from "../src/lib/assemblyBands";
import { largestOf, layoutFlat, placeLabels, shareOf } from "../src/lib/explore/flat";
import { layersOn } from "../src/lib/explore/plate";
import { layoutSection, placeWords, sectionOf, type Section } from "../src/lib/explore/section";
import {
  changeOf,
  largestSentence,
  layerForms,
  layerNote,
  linesTsv,
  releaseLines,
  releaseNote,
  releaseTitle,
  stillListed,
} from "../src/lib/explore/sectionWords";
import { marksOf, ringsOf } from "../src/lib/hero/rings";
import { groupedInteger } from "../src/lib/numbers";
import type { ReleaseDates } from "../src/lib/releaseDates";
import { description, fixture } from "./fixtures";

const ALL = ["homo_sapiens", "mus_musculus", "macaca_mulatta", "macaca_fascicularis", "sus_scrofa"];
const read = (organism: string, name: string): unknown => JSON.parse(fixture(organism, name).raw);
const dates: ReleaseDates = new Map(
  (read("homo_sapiens", "releases") as ReleasesResponse).releases.map((r) => [r.release, r]),
);

function of(organism: string) {
  const layers = read(organism, "layers") as LayersResponse;
  const history = read(organism, "history") as HistoryResponse;
  const graph = description(organism);
  return { layers, history, graph, section: sectionOf(layers), model: ringsOf(history, graph) };
}

/** The drawing of an organism on a rule of `width` px, its listed gene IDs `high` px at most. */
function drawn(organism: string, width = 1023, high = 306) {
  const held = of(organism);
  const scale = releaseScale(held.graph.releases, 0, width);
  const perId = high / Math.max(...held.section.listed);
  const lines = assemblyBands(held.graph)
    .slice(1)
    .map((band) => scale.x(band.first - 0.5));
  return { ...held, scale, perId, lines, layout: layoutSection(held.section, { scale, perId }) };
}

/** A section told by hand: each layer its gene IDs at each release from its own on. */
function told(releases: number[], layers: number[][]): Section {
  return sectionOf({
    releases,
    genes: layers.reduce((sum, layer) => sum + (layer[0] ?? 0), 0),
    layers: layers.map((layer, i) => ({
      release: releases[i] ?? 0,
      created: layer[0] ?? 0,
      listed: [...Array<number>(i).fill(0), ...layer],
    })),
  });
}

/** The heights a path of level steps runs at, as `[x from, x to, y]`. */
function levels(d: string): [number, number, number][] {
  const out: [number, number, number][] = [];
  let [x, y] = [0, 0];
  for (const [, command, rest = ""] of d.matchAll(/([MHV])([^MHVZ]*)/g)) {
    const values = rest.split(",").map(Number);
    if (command === "M") [x = 0, y = 0] = values;
    if (command === "V") y = values[0] ?? 0;
    if (command === "H") {
      out.push([x, values[0] ?? 0, y]);
      x = values[0] ?? 0;
    }
  }
  return out;
}

describe("the section", () => {
  it("holds every gene ID of an organism, listed or gone, as its history counts them", () => {
    for (const organism of ALL) {
      const { layers, history, section } = of(organism);
      const last = section.releases.length - 1;
      expect(section.listed, organism).toEqual(history.releases.map((r) => r.genes_active));
      expect((section.listed[last] ?? 0) + (section.gone[last] ?? 0)).toBe(layers.genes);
      expect(section.layers.reduce((sum, l) => sum + l.now, 0)).toBe(section.listed[last]);
    }
    const human = of("homo_sapiens").section;
    expect([human.listed.at(-1), human.gone.at(-1)]).toEqual([87_735, 39_585]);
  });

  it("draws the listed over the ground and the gone under it, at one scale", () => {
    const section = told([1, 2, 3], [[10, 8, 4], [6, 6], [0]]);
    const layout = layoutSection(section, { scale: releaseScale([1, 2, 3], 0, 30), perId: 2, head: 5 });
    expect(layout.ground).toBe(5 + 14 * 2);
    expect(levels(layout.listed)).toEqual([
      [0, 10, 33 - 20],
      [10, 20, 33 - 28],
      [20, 30, 33 - 20],
    ]);
    expect(levels(layout.gone)).toEqual([
      [0, 10, 33],
      [10, 20, 33 + 4],
      [20, 30, 33 + 12],
    ]);
    expect(layout.height).toBe(33 + 12);
    // The second layer lies on the first, over the releases from its own on.
    expect(layout.spanAt(1, 2)).toEqual({ top: 33 - 20, bottom: 33 - 8 });
    expect(layout.areas[1]?.listed.startsWith("M10,")).toBe(true);
    expect(layout.areas[1]?.gone).toBe("");
    expect(layout.areas[2]).toEqual({ listed: "", gone: "" });
  });

  it("stands whole under the page's head on a sheet held across, however much is retired", () => {
    const releases = Array.from({ length: 20 }, (_, i) => 97 + i);
    // Every gene ID of the first release is retired in the second, and as many begin.
    const renewed = told(releases, [[500, ...Array<number>(19).fill(0)], Array<number>(19).fill(500)]);
    for (const section of [...ALL.map((organism) => of(organism).section), renewed]) {
      const scale = releaseScale(section.releases, 200, 950);
      const { layout } = layersOn(section, { gutter: 200, scale, low: true }, { dates, lines: [] });
      expect(layout.height).toBeGreaterThan(280);
      expect(layout.height).toBeLessThan(286);
    }
  });

  it("gives an edge of its own only to a layer that can be seen, over the ground and under it", () => {
    const section = told([1, 2, 3], [[1000, 900, 900], [3, 0], [500]]);
    const edges = (perId: number) =>
      layoutSection(section, { scale: releaseScale([1, 2, 3], 0, 30), perId }).between.map((e) => e.release);
    expect(edges(1)).toEqual([1, 1, 2, 2, 3]);
    expect(edges(0.1)).toEqual([1, 1, 3]);
  });

  it("begins where a graph's releases begin, on a rule that is longer", () => {
    const { section } = of("macaca_fascicularis");
    const scale = releaseScale(description("homo_sapiens").releases, 0, 690);
    const layout = layoutSection(section, { scale, perId: 0.001 });
    expect(layout.x0).toBe((91 - 48) * 10);
    expect(layout.x1).toBe(690);
  });
});

describe("the words on the layers", () => {
  const measure = (text: string) => text.length * 6.4;
  const wordsOf = (organism: string, width?: number, high?: number) => {
    const { section, layout, lines } = drawn(organism, width, high);
    return { layout, lines, section, words: placeWords(section, layout, layerForms(dates), lines, measure) };
  };

  it("name the largest layers and how much of each is still listed", () => {
    const { words } = wordsOf("homo_sapiens");
    expect(words.map((w) => w.text)).toEqual([
      "2007, release 48: 72\u202f% still listed",
      "2009, release 55: 73\u202f% still listed",
      "release 76: 76\u202f% still listed",
      "2024, release 113: over 99\u202f% still listed",
    ]);
  });

  it("stand in their own layer or on the paper before it, touch no other and stay on the rule", () => {
    for (const organism of ALL)
      for (const [width, high] of [
        [1551, 306],
        [1023, 306],
        [636, 306],
        [358, 210],
      ] as const) {
        const { words, layout, section } = wordsOf(organism, width, high);
        expect(words.length, `${organism} at ${String(width)}`).toBeGreaterThan(0);
        words.forEach((w, k) => {
          const left = w.x - measure(w.text);
          expect(left, w.text).toBeGreaterThanOrEqual(0);
          expect(w.x).toBeLessThanOrEqual(width);
          const i = section.releases.indexOf(w.release);
          section.releases.forEach((r, j) => {
            const [a, b] = [layout.scale.x(r) - layout.scale.step / 2, layout.scale.x(r) + layout.scale.step / 2];
            if (b <= left || a >= w.x) return;
            const span = layout.spanAt(i, j);
            const outer = layout.spanAt(section.layers.length - 1, j).top;
            const inside = w.y - 5.5 >= span.top && w.y + 5.5 <= span.bottom;
            expect(inside || w.y + 5.5 <= outer, `${organism} ${w.text} at ${String(r)}`).toBe(true);
          });
          for (const o of words.slice(k + 1))
            expect(Math.abs(o.y - w.y) >= 11 || o.x < left || o.x - measure(o.text) > w.x, w.text).toBe(true);
        });
      }
  });

  it("have one form, and a shorter one only for a layer without the room", () => {
    const texts = (organism: string, width?: number, high?: number) =>
      wordsOf(organism, width, high).words.map((w) => w.text);
    expect(texts("sus_scrofa")).toEqual([
      "2009, release 56: 54\u202f% still listed",
      "2012, release 67: 33\u202f% still listed",
      "2017, release 90: 52\u202f% still listed",
      "2019, release 98: 40\u202f% still listed",
      "release 107",
    ]);
    // On a phone the release alone, with no year.
    expect(texts("homo_sapiens", 358, 210)[0]).toBe("release 48: 72\u202f% still listed");
  });

  it("stand clear of their layer's edges along all their width", () => {
    for (const organism of ALL)
      for (const [width, high] of [
        [1289, 306],
        [1023, 306],
        [358, 210],
      ] as const) {
        const { words, layout, section } = wordsOf(organism, width, high);
        for (const w of words) {
          const i = section.releases.indexOf(w.release);
          const half = layout.scale.step / 2;
          // On the paper before its layer it stands over the drawing's outer edge.
          if (w.x < layout.scale.x(w.release) - half) continue;
          section.releases.forEach((r, j) => {
            if (layout.scale.x(r) + half <= w.x - measure(w.text) || layout.scale.x(r) - half >= w.x) return;
            const { top, bottom } = layout.spanAt(i, j);
            const said = `${organism} at ${String(width)}: ${w.text} at ${String(r)}`;
            expect(Math.min(w.y - top, bottom - w.y), said).toBeGreaterThanOrEqual(w.text.includes(",") ? 7.5 : 6.5);
          });
        }
      }
  });

  it("never say that all are listed of a layer that lost one", () => {
    expect(stillListed({ created: 20, now: 20 })).toBe("all still listed");
    expect(stillListed({ created: 1000, now: 999 })).toBe("over 99\u202f% still listed");
    expect(stillListed({ created: 1000, now: 1 })).toBe("under 1\u202f% still listed");
    expect(stillListed({ created: 20, now: 0 })).toBe("none still listed");
  });

  it("name the release, and its year only where the api dates it", () => {
    const { section } = of("homo_sapiens");
    const layer = section.layers.find((l) => l.release === 113);
    if (!layer) throw new Error("no layer");
    const named = (known: typeof dates) => layerForms(known).forms.map((form) => form(layer).split(":")[0]);
    expect(named(dates)).toEqual(["2024, release 113", "release 113"]);
    expect(named(new Map())).toEqual(["release 113", "release 113"]);
    expect(layerForms(dates).bare(layer)).toBe("release 113");
  });
});

describe("the rings laid flat", () => {
  it("count what the home's rings count, by its units", () => {
    for (const organism of ALL) {
      const { model, scale } = drawn(organism);
      const layout = layoutFlat(model, { scale, pitch: 2 });
      model.rings.forEach((ring, k) => {
        const runs = layout.columns[k]?.runs;
        const ticks = (d = "") => (d.match(/M/g) ?? []).length;
        expect(ticks(runs?.created)).toBe(marksOf(ring.created, model.unit));
        expect(ticks(runs?.retired)).toBe(marksOf(ring.retired, model.unit));
        expect(ticks(runs?.fans)).toBe(marksOf(ring.fans, model.fanUnit));
      });
    }
  });

  it("are drawn smaller where the whole has a height to keep, with the same ticks, and never larger", () => {
    for (const organism of ALL) {
      const { model, scale } = drawn(organism);
      const free = layoutFlat(model, { scale, pitch: 2, head: 8 });
      const low = layoutFlat(model, { scale, pitch: 2, head: 8, most: 300 });
      expect(low.height).toBeLessThanOrEqual(Math.min(free.height, 300) + 1e-6);
      expect(free.scale).toBe(1);
      expect(low.scale).toBeLessThanOrEqual(1);
      const ticks = ({ columns }: typeof low) =>
        columns.map(({ runs }) => Object.values(runs).map((d) => d.split("M").length));
      expect(ticks(low)).toEqual(ticks(free));
    }
  });

  it("cut the last tick to the rest and make every tenth longer, up for new and down for retired", () => {
    const { model, scale } = drawn("homo_sapiens");
    const layout = layoutFlat(model, { scale, pitch: 2 });
    const column = layout.columns[55 - 48];
    const lengths = [...(column?.runs.created ?? "").matchAll(/M([\d.]+),([\d.]+)H([\d.]+)/g)].map(
      ([, x, y, to]) => [Number(to) - Number(x), Number(y)] as const,
    );
    const [first, tenth, last] = [lengths[0]?.[0] ?? 0, lengths[9]?.[0] ?? 0, lengths.at(-1)?.[0] ?? 0];
    expect(tenth / first).toBeCloseTo(1.75, 1);
    expect(last / first).toBeCloseTo(0.54, 1);
    expect(lengths.every(([, y]) => y < layout.ground)).toBe(true);
    expect(lengths.at(-1)?.[1]).toBeGreaterThanOrEqual(0);
    expect(column?.foot).toBeLessThanOrEqual(layout.height);
  });

  it("name the releases that changed the most, never one that is small beside them", () => {
    const largest = (organism: string) => largestOf(of(organism).model).map((r) => r.release);
    expect(largest("homo_sapiens")).toEqual([55, 76, 113]);
    expect(largest("mus_musculus")).toEqual([68, 103, 113]);
    expect(largest("macaca_mulatta")).toEqual([86, 98]);
    expect(largest("macaca_fascicularis")).toEqual([103]);
    expect(largest("sus_scrofa")).toEqual([90, 98, 107]);
  });

  it("say what part of the history those made", () => {
    const sentence = (organism: string) => {
      const { model } = of(organism);
      return largestSentence(model, largestOf(model));
    };
    expect(sentence("homo_sapiens")).toBe(
      "Three of 69 releases brought 40\u202f% of the new gene IDs and 56\u202f% of the splits and merges.",
    );
    expect(sentence("macaca_fascicularis")).toBe(
      "One of 26 releases brought 96\u202f% of the new gene IDs and all the splits and merges.",
    );
    // A graph of one release changed nothing.
    const { model } = of("homo_sapiens");
    const one = { ...model, rings: model.rings.slice(0, 1) };
    expect(largestOf(one)).toEqual([]);
    expect(largestSentence(one, [])).toBeNull();
    expect(shareOf(one, [])).toEqual({ created: null, fans: null });
  });

  it("place their words beside their ticks, over no others", () => {
    for (const organism of ALL)
      for (const width of [1551, 1023, 636]) {
        const { model, scale, lines } = drawn(organism, width);
        const layout = layoutFlat(model, { scale, pitch: 2, head: 8 });
        const size = { width: 190, height: 57 };
        const largest = largestOf(model).map((r) => r.release);
        const labels = placeLabels(layout, largest, () => size, lines);
        expect(labels.length, `${organism} at ${String(width)}`).toBeGreaterThan(0);
        for (const label of labels) {
          const [a, b] = label.anchor === "start" ? [label.x, label.x + 190] : [label.x - 190, label.x];
          expect(a).toBeGreaterThanOrEqual(0);
          expect(b).toBeLessThanOrEqual(width);
          for (const c of layout.columns)
            if (c.x0 < b && c.x1 > a && c.release !== label.release)
              expect(
                label.y + 57,
                `${organism} ${String(label.release)} over ${String(c.release)}`,
              ).toBeLessThanOrEqual(c.top);
        }
      }
    const { model, scale, lines } = drawn("mus_musculus");
    const layout = layoutFlat(model, { scale, pitch: 2, head: 8 });
    expect(
      placeLabels(layout, [68, 103, 113], () => ({ width: 190, height: 57 }), lines).map((l) => l.release),
    ).toEqual([68, 103, 113]);
  });
});

describe("what is said", () => {
  const human = of("homo_sapiens");

  it("a layer says what it brought, what is left of it, and its count where the pointer is", () => {
    expect(layerNote(human.section, 7, null, dates)).toEqual({
      title: "Release 55, July 2009",
      lines: ["15\u202f854 new gene IDs.", "Release 116 lists 11\u202f626; 4\u202f228 are retired."],
    });
    const listed = human.layers.layers[7]?.listed[42] ?? 0;
    expect(layerNote(human.section, 7, 42, dates).lines[1]).toBe(
      `Release 90 listed ${listed.toLocaleString("en-US").replace(",", "\u202f")} of them.`,
    );
    expect(layerNote(human.section, 0, null, dates).lines[0]).toBe("32\u202f561 gene IDs, where the data begin.");
  });

  it("a release says what it lists and what changed, and the IDs that came back where some did", () => {
    expect(releaseNote(human.model, 7, human.layers, dates)).toEqual({
      title: "Release 55, July 2009",
      lines: [
        `${(human.section.listed[7] ?? 0).toLocaleString("en-US").replace(",", "\u202f")} gene IDs listed, now on GRCh37.`,
        "15\u202f854 new, 9\u202f004 retired, 1\u202f169 splits and merges.",
      ],
    });
    expect(releaseNote(human.model, 0, human.layers, dates).lines[1]).toBe("The data begin here.");
    expect(releaseNote(human.model, 105 - 48, human.layers, dates).lines.at(-1)).toBe("3 gene IDs came back.");
    expect(releaseTitle(55, new Map())).toBe("Release 55");
  });

  it("a release's words name the assembly that began with it", () => {
    const words = (release: number) => {
      const ring = human.model.rings.find((r) => r.release === release);
      return ring ? changeOf(human.model, ring) : null;
    };
    expect(words(76)).toEqual({ counts: "5\u202f446 new, 6\u202f285 retired", assembly: "with GRCh38" });
    expect(words(113)?.assembly).toBeNull();
  });
});

describe("the table", () => {
  it("holds a row a release, whose numbers follow from one another", () => {
    for (const organism of ALL) {
      const { section, model, layers, history } = of(organism);
      const lines = releaseLines(section, model, layers, history, dates);
      expect(lines.map((l) => l.release)).toEqual(section.releases);
      lines.forEach((line, j) => {
        const before = lines[j - 1];
        if (!before) return;
        expect(line.listed, `${organism} ${String(line.release)}`).toBe(
          before.listed + line.first + line.returned - (line.retired ?? 0),
        );
        expect(line.gone).toBe(before.gone + (line.retired ?? 0) - line.returned);
      });
      expect(lines.reduce((sum, l) => sum + l.first, 0)).toBe(layers.genes);
    }
  });

  it("is written as text with one name a column, nothing where nothing is known", () => {
    const { section, model, layers, history } = of("macaca_fascicularis");
    const text = linesTsv(releaseLines(section, model, layers, history, dates), 116);
    const rows = text.trimEnd().split("\n");
    expect(rows).toHaveLength(27);
    expect(rows[0]).toBe(
      "release\tpublished\tassembly\tlisted\tgone\tfirst_listed\tfirst_listed_in_116\tretired\tcame_back\tsplits\tmerges",
    );
    expect(rows[1]).toBe("91\t2017-12\tMacaca_fascicularis_5.0\t28592\t0\t28592\t19800\t\t0\t\t");
  });
});

describe("the picture of an organism's gene IDs", () => {
  const pictureOf = (organism: string) => {
    const { section, model, graph } = of(organism);
    return {
      section,
      model,
      source: pictureOfOrganism(section, model, graph, {
        dates,
        address: "https://example.org/organisms/x",
        idtrack: "0.2.0",
      }),
    };
  };
  const textsOf = (svg: string) => [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1] ?? "");

  it.each(ALL)("holds its rule, its two drawings and its sums in the space of its frame (%s)", async (organism) => {
    const { section, model, source } = pictureOf(organism);
    const { svg, width, height } = await source.draw("");
    const texts = textsOf(svg);
    const last = section.releases.length - 1;
    for (const count of [section.listed[last], section.gone[last]]) expect(texts).toContain(groupedInteger(count ?? 0));
    for (const words of [
      "New",
      "Retired",
      "What each release changed",
      `${String(model.unit)} gene IDs`,
      String(section.releases[last]),
    ])
      expect(texts).toContain(words);
    // Its headline sets the species in italics.
    expect(svg).toContain(
      `>Every gene ID of <tspan font-style="italic">${organismName(organism)}</tspan> by the release`,
    );
    // Nothing of the page is needed, and nothing stands outside the picture.
    expect(svg).not.toMatch(/class=|var\(--|NaN|undefined/);
    const at = [...svg.matchAll(/<g id="(?:rule|drawing)" transform="translate\(\d+ ([\d.]+)\)">([^]*?)<\/g>/g)];
    expect(at).toHaveLength(2);
    for (const [, top = "", marks = ""] of at)
      for (const [, x = "", y = ""] of marks.matchAll(/<(?:text x|line x1)="([-\d.]+)" y1?="([-\d.]+)"/g)) {
        expect(Number(x)).toBeGreaterThanOrEqual(0);
        expect(Number(x)).toBeLessThan(width - 40);
        expect(Number(top) + Number(y)).toBeLessThan(height - 40);
      }
  });

  /** A history in which every release changes a gene ID or two. */
  const quiet = () => {
    const { section, history, graph } = of("homo_sapiens");
    const releases = history.releases.map((r) => ({ ...r, created: 2 }));
    const transitions = history.transitions.map((t) => ({ ...t, retired: 1, one_to_many: 1, many_to_one: 0 }));
    const model = ringsOf({ ...history, releases, transitions }, graph);
    return pictureOfOrganism(section, model, graph, { dates, address: "", idtrack: null });
  };

  it.each([...ALL, "a quiet history"])("lets no words of its gutter stand on others (%s)", async (organism) => {
    const { svg } = await (ALL.includes(organism) ? pictureOf(organism).source : quiet()).draw("");
    const drawing = svg.split('<g id="drawing"')[1] ?? "";
    const heights = [...drawing.matchAll(/<text x="(?:0|20)" y="([\d.]+)" text-anchor="start"/g)].map((m) =>
      Number(m[1]),
    );
    heights.sort((a, b) => a - b);
    expect(heights.length).toBeGreaterThanOrEqual(8);
    heights.slice(1).forEach((y, i) => {
      expect(y - (heights[i] ?? 0)).toBeGreaterThanOrEqual(18);
    });
  });

  it("has a caption that says what a layer and a tick are, with the whole counts", async () => {
    const { source } = pictureOf("homo_sapiens");
    expect(await source.caption()).toBe(
      "The gene IDs of Homo sapiens in Ensembl’s releases 48 (2007) to 116 (2026), all 127\u202f320, from IDTrack 0.2.0. Above, each layer is the gene IDs that one release listed first, the oldest at the line: over the line those a release lists, under it those retired since. 87\u202f735 gene IDs are listed at release 116, 39\u202f585 are retired. Below, what each release changed: a tick for every 100 gene IDs, new over the line and retired under it, and beside them one for every 10 splits and merges. Three of 69 releases brought 40\u202f% of the new gene IDs and 56\u202f% of the splits and merges.",
    );
    expect(source.name).toBe("idtrack_homo_sapiens_ensembl116_gene_ids");
  });
});
