// @vitest-environment jsdom
// A gene's page as one plate (lib/gene/, components/gene/) on recorded answers of the real api, the hardest of the human
// data among them: the most names, the most symbols at once, the longest symbol and name, a single release, gaps, gene
// IDs before and after it. Whatever the answer says is drawn or in the tables, at each of its releases, and nothing
// else; no text meets another at any width; a long group folds and says what it holds; the drawing is read by keyboard,
// and as tables by whoever does not see it.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DatabasesResponse, GeneLife } from "../src/api/types";
import { GenePlate } from "../src/components/gene/GenePlate";
import { pictureOfGene } from "../src/components/gene/pictureOfGene";
import { textWidth } from "../src/components/figure/labels";
import { assemblyBands } from "../src/lib/assemblyBands";
import { layoutGene, placesOnRule, type GeneLayout } from "../src/lib/gene/layout";
import { geneGroups, geneModel, lastPlaces, type GeneModel, type GroupKey } from "../src/lib/gene/model";
import { PLACES_HEIGHT } from "../src/lib/gene/places";
import { FEW, ROWS } from "../src/lib/gene/rows";
import { geneTables, tableText } from "../src/lib/gene/tables";
import { STYLE, type LifeMark } from "../src/lib/life/marks";
import { kindsOfDatabases } from "../src/lib/nameRows";
import { assemblyNames } from "../src/lib/pathReading";
import { NO_VOCABULARY } from "../src/lib/vocabulary";
import { description, fixture } from "./fixtures";
import cut from "./fixtures/gene_life_cut.json" with { type: "json" };

afterEach(cleanup);

const human = description("homo_sapiens");
const bands = assemblyBands(human);
const { databases } = JSON.parse(fixture("homo_sapiens", "databases").raw) as DatabasesResponse;
const kinds = kindsOfDatabases(databases);
const NAMES = [
  "gene_renamed",
  "gene_split_and_merged",
  "gene_most_names",
  "gene_symbols_at_once",
  "gene_one_release",
  "gene_with_gaps",
  "gene_long_symbol",
  "gene_long_name",
] as const;
const WIDTHS = [1552, 1232, 852, 640, 358, 288];
const ALL: ReadonlySet<GroupKey> = new Set(["symbols", "names", "synonyms", "ids"]);
const NONE: ReadonlySet<GroupKey> = new Set();

const answerOf = (name: (typeof NAMES)[number]) => JSON.parse(fixture("homo_sapiens", name).raw) as GeneLife;
function modelOf(gene: GeneLife, version: string | null = null): GeneModel {
  const model = geneModel(gene, { bands, kinds, version });
  if (!model) throw new Error(`no life of ${gene.gene}`);
  return model;
}
const laidOut = (gene: GeneLife, width: number, open = NONE, version: string | null = null): GeneLayout =>
  layoutGene(modelOf(gene, version), { width, releases: human.releases, bands, open });

type TextMark = Extract<LifeMark, { type: "text" }>;
const wordsOf = (marks: readonly LifeMark[]) => marks.filter((m): m is TextMark => m.type === "text");
const boxOf = (mark: TextMark) => {
  const { size = 12, mono = false, weight = 400 } = STYLE[mark.role];
  const width = mono ? mark.text.length * size * 0.6 : textWidth(mark.text, size, "sans", weight);
  return { text: mark.text, x0: mark.x, x1: mark.x + width, y0: mark.y - size * 0.74, y1: mark.y + size * 0.22 };
};
/** The texts of a part of the plate that touch, that leave its frame, or that an upright line passes through. */
function faults(marks: readonly LifeMark[], width: number, height: number, top = -1): string[] {
  const all = wordsOf(marks).map(boxOf);
  const met = all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 && b.y0 < a.y1)
      .map((b) => `${a.text} | ${b.text}`),
  );
  const out = all.filter((b) => b.x0 < -0.5 || b.x1 > width + 1 || b.y0 < top || b.y1 > height + 1).map((b) => b.text);
  const struck = marks.flatMap((m) =>
    m.type === "line" && m.role === "assembly"
      ? all
          .filter(
            (b) =>
              m.x1 > b.x0 + 0.5 &&
              m.x1 < b.x1 - 0.5 &&
              Math.min(m.y1, m.y2) < b.y1 - 1 &&
              b.y0 + 1 < Math.max(m.y1, m.y2),
          )
          .map((b) => `a line through ${b.text}`)
      : [],
  );
  return [...met, ...out, ...struck];
}

/** The upright parts of a link's path (`M`, `H`, `V`, `Q`, each with its coordinates). */
function uprightsOf(d: string): { x: number; y0: number; y1: number }[] {
  const parts: { x: number; y0: number; y1: number }[] = [];
  let [x, y] = [0, 0];
  for (const [, move, given = ""] of d.matchAll(/([MHVQ])([^MHVQ]*)/g)) {
    const at = given
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (move === "V") {
      const [to = y] = at;
      parts.push({ x, y0: Math.min(y, to), y1: Math.max(y, to) });
      y = to;
    } else if (move === "H") x = at[0] ?? x;
    else [x, y] = [at.at(-2) ?? x, at.at(-1) ?? y];
  }
  return parts;
}

/** The releases of an inclusive run. */
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("what the plate draws", () => {
  it("is every name at every release at which a database gives it, once, as what it is there", () => {
    for (const name of NAMES)
      for (const width of WIDTHS) {
        const gene = answerOf(name);
        const model = modelOf(gene);
        const { head } = laidOut(gene, width);
        const drawn = new Map<string, string>();
        const put = (key: string, what: string) => {
          expect(drawn.has(key), `${name} at ${String(width)}: ${key} twice`).toBe(false);
          drawn.set(key, what);
        };
        const under = new Set(head.hidden.map((run) => `${run.name}|${String(run.from)}`));
        for (const run of model.life.lanes[model.lane]?.names ?? [])
          if (!under.has(`${run.name}|${String(run.from)}`))
            for (const r of span(run.from, run.to)) put(`${run.name}|${String(r)}`, "symbol");
        for (const row of geneGroups(model.names, head.hidden).flatMap(({ rows }) => rows))
          for (const run of row.runs) for (const r of span(run.from, run.to)) put(`${row.name}|${String(r)}`, run.kind);
        // What the answer says of each: a symbol before a name, a name before a synonym alone.
        const told = new Map<string, string>();
        const symbols = new Set(
          gene.lives[0]?.names.flatMap((n) =>
            n.releases.flatMap(([a, b]) => span(a, b).map((r) => `${n.name}|${String(r)}`)),
          ),
        );
        for (const { name: said, synonym, releases } of gene.names)
          for (const r of releases) {
            const key = `${said}|${String(r)}`;
            if (symbols.has(key)) told.set(key, "symbol");
            else if (!synonym || !told.has(key)) told.set(key, synonym ? "synonym" : "name");
          }
        expect([...drawn].sort(), `${name} at ${String(width)}`).toEqual([...told].sort());
      }
  });

  it("holds each symbol over the line or in a row under it, never in both", () => {
    const gene = answerOf("gene_symbols_at_once");
    for (const width of WIDTHS) {
      const { head } = laidOut(gene, width);
      const under = new Set(head.hidden.map(({ name }) => name));
      const over = new Set(wordsOf(head.marks).map(({ text }) => text));
      expect(under.size).toBeGreaterThan(10);
      for (const name of under) expect(over.has(name), `${name} at ${String(width)}`).toBe(false);
    }
  });

  it("reads of one gene: its symbols, versions, other names, synonyms and IDs", () => {
    const { head, groups } = laidOut(answerOf("gene_renamed"), 1232);
    const said = (role: string) =>
      wordsOf(head.marks)
        .filter((m) => m.role === role)
        .map(({ text }) => text);
    expect([...said("symbol-large"), ...said("symbol-large-now")]).toEqual(["GNB2L1", "RACK1"]);
    expect(said("version")).toEqual(expect.arrayContaining(["3", "4", "5", "6", "7", "8", "11", "12", "14"]));
    expect(groups.map(({ words, points }) => [words, points.map(({ row }) => row.name).sort()])).toEqual([
      ["Other names", ["GNB2L1", "LOC100289627", "LOC643534", "SNORD95", "SNORD96A"]],
      ["Synonyms", ["GNB2-RS1", "Gnb2-rs1", "H12.3", "HLC-7", "PIG21", "RACK1", "U95", "U96A"]],
      ["In other databases", ["100289627", "10399", "619570", "619571", "643534", "647756", "OTTHUMG00000163380"]],
    ]);
    // The former symbol after the change: a name in one database until 87, then a synonym alone.
    const former = groups[0]?.points.find(({ row }) => row.name === "GNB2L1")?.row;
    expect(former?.runs).toEqual([
      { from: 85, to: 87, kind: "name" },
      { from: 88, to: 116, kind: "synonym" },
    ]);
    expect(former?.database).toBe("Vega gene and 1 more");
  });

  it("sets its symbols as large as the present one and most releases allow, and a short-lived one small over them", () => {
    const gene = answerOf("gene_renamed");
    const [life] = gene.lives;
    if (!life) throw new Error("no life");
    const large = (names: [string, number, number][], width = 1232) => {
      const named = names.map(([name, a, b]) => ({
        name,
        database: "HGNC Symbol",
        releases: [[a, b]] as [number, number][],
      }));
      const { head } = laidOut({ ...gene, lives: [{ ...life, names: named }] }, width);
      return wordsOf(head.marks).flatMap(({ role, text }) =>
        /^(symbol|name)/.test(role) ? [`${text} ${role.replace("-now", "")}`] : [],
      );
    };
    expect(
      large([
        ["HD", 48, 49],
        ["HTT", 50, 116],
      ]),
    ).toEqual(["HD name", "HTT symbol-large"]);
    // The present one always stands in the row, at the size its band allows.
    expect(
      large([
        ["LONGNAME1", 48, 109],
        ["NEW", 110, 116],
      ]),
    ).toEqual(["LONGNAME1 symbol-large", "NEW symbol-large"]);
    expect(
      large([
        ["LONGNAME1", 48, 112],
        ["LONGN2", 113, 116],
      ]),
    ).toEqual(["LONGNAME1 symbol-text", "LONGN2 symbol-text"]);
    // All of them on one row, where that leaves them larger than any other name.
    const three: [string, number, number][] = [
      ["LSM8", 48, 56],
      ["NAA38", 57, 75],
      ["LSM8", 76, 116],
    ];
    expect(large(three)).toEqual(["LSM8 symbol-large", "NAA38 symbol-large", "LSM8 symbol-large"]);
    expect(large(three, 560)).toEqual(["LSM8 symbol-middle", "NAA38 symbol-middle", "LSM8 symbol-middle"]);
  });

  it("marks the version the address names", () => {
    const { head } = laidOut(answerOf("gene_renamed"), 1232, NONE, "ENSG00000204628.13");
    expect(
      wordsOf(head.marks)
        .filter((m) => m.role === "version-asked")
        .map(({ text }) => text),
    ).toEqual(["13"]);
  });

  it("marks whichever version the address names, at every width, over no link that leaves the line there", () => {
    // A gene that passes into others at 76, its last version one of a few releases before.
    const passed = answerOf("gene_split_and_merged");
    const place = passed.versions[0]?.places ?? [];
    const late = [72, 73, 74, 75].map((from): GeneLife => {
      const runs: [number, number][] = [
        [62, from - 1],
        [from, 75],
      ];
      return {
        ...passed,
        versions: runs.map((run, i) => ({
          gene: `${passed.gene}.${String(i + 1)}`,
          active: [run],
          non_reference: [],
          places: place,
        })),
        lives: passed.lives.map((life, i) =>
          i ? life : { ...life, versions: runs.map((run, i) => ({ version: i + 1, active: [run] })) },
        ),
      };
    });
    for (const gene of [...NAMES.map(answerOf), ...late])
      for (const width of WIDTHS) {
        for (const { gene: asked } of gene.versions) {
          const { head } = laidOut(gene, width, NONE, asked);
          const at = `${asked} at ${String(width)}`;
          const marked = wordsOf(head.marks).filter((m) => m.role === "version-asked");
          expect(new Set(marked.map(({ text }) => text)), at).toEqual(new Set([asked.split(".")[1]]));
          const links = head.marks.flatMap((m) =>
            m.type === "path" && m.entry?.includes("link") ? uprightsOf(m.d) : [],
          );
          const struck = marked
            .map(boxOf)
            .some((b) => links.some(({ x, y0, y1 }) => x > b.x0 && x < b.x1 && y0 < b.y1 && y1 > b.y0));
          expect(struck, at).toBe(false);
          expect(faults(head.marks, width, head.height), at).toEqual([]);
        }
      }
  });
});

describe("the layout of the plate", () => {
  it("lets no two texts touch, keeps each inside its frame, and lets no assembly's line through one", () => {
    for (const name of NAMES)
      for (const width of WIDTHS)
        for (const open of [NONE, ALL]) {
          const gene = answerOf(name);
          const layout = laidOut(gene, width, open);
          const parts = [layout.head, ...layout.groups];
          for (const { marks, height } of parts)
            expect(faults(marks, width, height), `${name} at ${String(width)}`).toEqual([]);
          // The places keep the pitch of the assemblies' names, whose foot they follow.
          const places = placesOnRule(modelOf(gene), layout.scale, layout.gutter);
          expect(faults(places, width, PLACES_HEIGHT, -5), `${name} at ${String(width)}`).toEqual([]);
        }
  });

  it("stands each name's line at its releases on the scale of the rule, and its first word where the name began", () => {
    const { groups, scale } = laidOut(answerOf("gene_renamed"), 1232);
    const [names] = groups;
    const line = names?.marks.find((m) => m.type === "rect" && m.role === "name-strip" && m.of === "names:SNORD95");
    if (line?.type !== "rect") throw new Error("no line");
    expect(line.x).toBeCloseTo(scale.x(67) - scale.step / 2, 6);
    expect(line.x + line.width).toBeCloseTo(scale.x(78) + scale.step / 2, 6);
    expect(wordsOf(names?.marks ?? []).find(({ text }) => text === "SNORD95")?.x).toBeCloseTo(line.x, 6);
  });

  it("folds a group of many rows to those held longest, and says how many it holds", () => {
    const gene = answerOf("gene_most_names");
    for (const width of WIDTHS) {
      const pitch = width < 560 ? 44 : 32;
      const names = laidOut(gene, width).groups.find(({ key }) => key === "names");
      const whole = laidOut(gene, width, ALL).groups.find(({ key }) => key === "names");
      if (!names || !whole) throw new Error("no names");
      expect(names.folds && whole.folds).toBe(true);
      expect(names.height).toBeLessThanOrEqual(ROWS * pitch + 60);
      expect(names.count).toBe(`the ${String(names.shown)} held longest, of ${String(names.total)}`);
      expect([whole.shown, whole.count]).toEqual([whole.total, ""]);
      const held = (rows: typeof names.points) =>
        rows.map(({ row }) => row.runs.reduce((n, { from, to }) => n + to - from + 1, 0));
      const shown = new Set(names.points.map(({ row }) => row.name));
      const rest = whole.points.filter(({ row }) => !shown.has(row.name));
      expect(Math.min(...held(names.points))).toBeGreaterThanOrEqual(Math.max(...held(rest)));
      // A press that would show two rows more is no press.
      for (const group of laidOut(answerOf("gene_long_name"), width).groups)
        if (!group.folds) expect(group.height).toBeLessThanOrEqual((ROWS + FEW) * pitch + 60);
    }
  });

  it("gives a finger rows of 44 px, and nothing between two of them", () => {
    for (const { points, height } of laidOut(answerOf("gene_long_name"), 358).groups) {
      const tops = [...new Set(points.map(({ area }) => area.y))].sort((a, b) => a - b);
      for (const [i, top] of tops.entries()) if (i) expect(top - (tops[i - 1] ?? 0)).toBe(44);
      for (const { area } of points) expect([area.height, area.y + area.height <= height]).toEqual([44, true]);
    }
  });
});

describe("the Key of the plate", () => {
  it("has nine lines at most, one for each kind of mark the drawing holds", () => {
    for (const name of NAMES) {
      const { container, unmount } = render(
        <GenePlate
          gene={answerOf(name)}
          model={modelOf(answerOf(name))}
          description={human}
          version={null}
          request="/api/v1/organisms/homo_sapiens/genes/x"
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Key" }));
      const lines = container.querySelectorAll(".fig-legend > *").length;
      expect(lines, name).toBeGreaterThan(2);
      expect(lines, name).toBeLessThanOrEqual(9);
      fireEvent.click(screen.getByRole("button", { name: "Key" }));
      unmount();
    }
  });
});

describe("the places on the rule", () => {
  const placed = (gene: GeneLife, width: number) => {
    const { scale, gutter } = laidOut(gene, width);
    return wordsOf(placesOnRule(modelOf(gene), scale, gutter));
  };

  it("are the last of each assembly: its region with the strand, its first base and its last", () => {
    const all = placed(answerOf("gene_renamed"), 1232);
    expect(all.filter((m) => m.role === "place").map(({ text }) => text.replaceAll(/\s/g, " "))).toEqual([
      "5 reverse",
      "180 596 536",
      "180 603 512",
      "5 reverse",
      "180 663 909",
      "180 675 096",
      "5 reverse",
      "181 235 391",
      "181 248 096",
    ]);
    expect(all.filter((m) => m.role === "place-label").map(({ text }) => text)).toEqual([
      "Region and strand",
      "First base",
      "Last base",
    ]);
  });

  it("say nothing of an assembly on which the gene was not listed", () => {
    expect(lastPlaces(answerOf("gene_one_release"), bands).map(({ band }) => band.name)).toEqual(["NCBI36"]);
    expect(lastPlaces(answerOf("gene_split_and_merged"), bands).map(({ band }) => band.name)).toEqual(["GRCh37"]);
  });

  it("are left to the table where their words have no room, a region being never cut", () => {
    const narrow = placed(answerOf("gene_renamed"), 358).filter((m) => m.role === "place");
    expect(narrow).toHaveLength(6);
    const region = (width: number) =>
      placed(answerOf("gene_long_symbol"), width).find(({ text }) => text.startsWith("NT_"));
    expect(region(852)).toBeUndefined();
    expect(region(1552)?.text).toMatch(/^NT_\d{6} (−|reverse)$/);
  });

  it("prefer the reference sequence where a gene has both there", () => {
    const gene = answerOf("gene_one_release");
    const [version] = gene.versions;
    const place = version?.places[0];
    if (!version || !place) throw new Error("no place");
    const both = { versions: [{ ...version, places: [{ ...place, region: "PATCH", reference: false }, place] }] };
    expect(lastPlaces(both, bands).map((p) => p.place.region)).toEqual([place.region]);
  });
});

describe("the tables", () => {
  const tablesOf = (gene: GeneLife, version: string | null = null) =>
    geneTables(gene, modelOf(gene).names, {
      assemblies: assemblyNames(human.assemblies),
      vocabulary: NO_VOCABULARY,
      version,
    });
  const table = (gene: GeneLife, key: string, version: string | null = null) => {
    const found = tablesOf(gene, version).find((t) => t.key === key);
    if (!found) throw new Error(`no table ${key}`);
    return found;
  };
  const read = (rows: ReturnType<typeof table>["rows"]) => rows.map(({ cells }) => cells.map(({ value }) => value));

  it("hold every name and ID of every database, with its releases", () => {
    for (const name of NAMES) {
      const gene = answerOf(name);
      const said = [...table(gene, "names").rows, ...table(gene, "ids").rows].map(({ key }) => key);
      expect(new Set(said).size).toBe(said.length);
      expect(new Set(said)).toEqual(new Set(gene.names.map((n) => `${n.name}|${n.database}|${String(n.synonym)}`)));
    }
    expect(read(table(answerOf("gene_renamed"), "names").rows)).toContainEqual([
      "GNB2L1",
      "Vega gene",
      "name",
      "76–87",
    ]);
  });

  it("hold the symbols, the versions and the places, the version asked for marked", () => {
    const gene = answerOf("gene_renamed");
    expect(read(table(gene, "symbols").rows)).toEqual([
      ["GNB2L1", "HGNC Symbol", "48–84"],
      ["RACK1", "HGNC Symbol", "85–116"],
    ]);
    const versions = table(gene, "versions", "ENSG00000204628.13").rows;
    expect(versions).toHaveLength(12);
    expect(versions.filter((row) => row.marked).map((row) => row.key)).toEqual(["ENSG00000204628.13"]);
    expect(read(table(gene, "places").rows).at(-1)?.slice(0, 5)).toEqual([
      "GRCh38",
      "5",
      181235391,
      181248096,
      "reverse",
    ]);
  });

  it("hold the events, each other gene ID the way to its page", () => {
    const { rows } = table(answerOf("gene_split_and_merged"), "events");
    expect(rows.map(({ cells }) => cells.flatMap((c) => (c.gene ? [c.gene] : [])))).toEqual([
      ["ENSG00000179074"],
      ["ENSG00000204245"],
      ["ENSG00000276119"],
      ["ENSG00000277556"],
    ]);
    expect(rows[0]?.cells[0]?.value).toBe("61 → 62");
  });

  it("are copied with a number as a number, a line a row", () => {
    const lines = tableText(table(answerOf("gene_renamed"), "places")).split("\n");
    expect(lines[0]).toBe("Assembly\tRegion\tFirst base\tLast base\tStrand\tReleases\tVersions");
    expect(lines.at(-1)).toMatch(/^GRCh38\t5\t181235391\t181248096\treverse\t/);
  });
});

describe("the plate on the page", () => {
  const show = (name: (typeof NAMES)[number], version: string | null = null) => {
    const gene = answerOf(name);
    return render(
      <GenePlate
        gene={gene}
        model={modelOf(gene, version)}
        description={human}
        version={version}
        request="/api/v1/organisms/homo_sapiens/genes/x"
      />,
    );
  };

  it("offers its tables before the drawing, puts them in its place, and gives the drawing back", () => {
    const { container } = show("gene_split_and_merged");
    const [first] = container.querySelectorAll("button");
    if (!first) throw new Error("no press");
    expect(first.textContent).toBe("Read the drawing as tables");
    fireEvent.click(first);
    expect(container.querySelector(".life")).toBeNull();
    expect(document.activeElement?.textContent).toBe("ENSG00000255800 as tables");
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Symbols",
      "Versions of the ID",
      "Places",
      "Names",
      "In other databases",
      "Events with other gene IDs",
    ]);
    const events = screen.getByRole("region", { name: "Events with other gene IDs" });
    expect(within(events).getByRole("link", { name: "ENSG00000276119.1" }).getAttribute("href")).toBe(
      "/organisms/homo_sapiens/genes/ENSG00000276119",
    );
    fireEvent.click(screen.getByRole("button", { name: "As a drawing" }));
    expect(container.querySelector(".life")).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("Read the drawing as tables");
  });

  it("says a table that holds nothing in a sentence", () => {
    show("gene_one_release");
    fireEvent.click(screen.getByRole("button", { name: "As a table" }));
    expect(screen.getByText("The gene has no official symbol in this data.")).toBeTruthy();
    expect(screen.getByText("Ensembl records no event that joins it to another gene ID.")).toBeTruthy();
  });

  it("opens a folded group at a press, and folds it again", () => {
    show("gene_most_names");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toContain("Other names");
    const names = screen.getByRole("region", { name: "Other names" });
    const press = within(names).getByRole("button", { name: /^Other names: all \d+$/ });
    const few = within(names).getAllByRole("img").length;
    expect([few, press.getAttribute("aria-expanded")]).toEqual([12, "false"]);
    fireEvent.click(press);
    expect(press.getAttribute("aria-expanded")).toBe("true");
    expect(`Other names: all ${String(within(names).getAllByRole("img").length)}`).toBe(
      press.getAttribute("aria-label"),
    );
    fireEvent.click(press);
    expect(within(names).getAllByRole("img")).toHaveLength(few);
  });

  it("is walked with the arrow keys through its groups, each name with what every database says of it", () => {
    const { container } = show("gene_renamed");
    const rows = [...container.querySelectorAll<SVGGElement>(".gene-rows .life__hit")];
    expect(rows).toHaveLength(20);
    expect(rows.filter((row) => row.getAttribute("tabindex") === "0")).toHaveLength(1);
    act(() => {
      rows[0]?.focus();
    });
    for (const [i, row] of rows.entries()) {
      expect(document.activeElement).toBe(row);
      expect(row.getAttribute("aria-label")).toMatch(/: releases? \d/);
      const note = container.querySelector(".fig-note");
      expect(
        row.getAttribute("aria-label")?.startsWith(`${note?.querySelector(".fig-note__title")?.textContent ?? "-"}:`),
      ).toBe(true);
      if (i < rows.length - 1) fireEvent.keyDown(row, { key: "ArrowDown" });
    }
  });

  it("names in its Key each mark it draws, and what each date means", () => {
    show("gene_renamed");
    fireEvent.click(screen.getByRole("button", { name: "Key" }));
    const key = screen.getByRole("region", { name: /^Key of the figure/ });
    expect(
      within(key)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "a symbol of the gene, as HGNC Symbol gives it",
      "another name or ID of the gene, not the symbol",
      "only a synonym of the gene",
      "a gene ID, where Ensembl lists it",
      "a new version of the ID",
      "a press opens more",
      "another assembly",
    ]);
  });

  it("links the gene IDs its events join, and not its own", () => {
    const { container } = show("gene_split_and_merged");
    const ids = [...container.querySelectorAll(".life__gene")];
    expect(ids.map((id) => [id.textContent, id.querySelector("a")?.getAttribute("href") ?? null])).toEqual(
      ["179074", "204245", null, "276119", "277556"].map((n) =>
        n === null ? ["ENSG00000255800", null] : [`ENSG00000${n}`, `/organisms/homo_sapiens/genes/ENSG00000${n}`],
      ),
    );
  });
});

describe("the picture of a plate", () => {
  it("holds every text of the drawing, its groups' titles, its places, its source and its address", async () => {
    const gene = answerOf("gene_most_names");
    const model = modelOf(gene);
    const source = pictureOfGene(model, human, {
      open: NONE,
      opened: null,
      dates: new Map(),
      address: "https://example.org/organisms/homo_sapiens/genes/ENSG00000273730",
      symbols: "HGNC Symbol",
      idtrack: () => Promise.resolve("0.2.0"),
    });
    expect(source.name).toBe("idtrack_ENSG00000273730");
    const { svg, height } = await source.draw("");
    const page = new DOMParser().parseFromString(svg, "image/svg+xml");
    const lines = [...page.querySelectorAll("text")].map((t) => t.textContent);
    const { head, groups } = laidOut(gene, 1184);
    for (const { text } of [...wordsOf(head.marks), ...groups.flatMap(({ marks }) => wordsOf(marks))])
      expect(lines).toContain(text);
    for (const { words } of groups) expect(lines).toContain(words);
    expect(lines).toContain("GL000220.1 forward");
    expect(lines.at(-1)).toBe("https://example.org/organisms/homo_sapiens/genes/ENSG00000273730");
    expect(lines.at(-2)).toMatch(/^Human · Ensembl 48 to 116 · IDTrack 0\.2\.0 · graph [0-9a-f]{8}$/);
    expect(height).toBeGreaterThan(groups.reduce((sum, group) => sum + group.height, head.height));
    expect(await source.caption()).toContain("thin grey line, only a synonym of the gene");
  });
});

describe("a gene of another graph", () => {
  it("is drawn from the names of its own, whatever the graph's databases", () => {
    const pig = description("sus_scrofa");
    const gene = cut as unknown as GeneLife;
    const model = geneModel(gene, {
      bands: assemblyBands(pig),
      kinds: { accessions: new Set(["EntrezGene"]), beyond: new Set() },
      version: null,
    });
    if (!model) throw new Error("no life");
    const { head, groups } = layoutGene(model, {
      width: 1232,
      releases: pig.releases,
      bands: assemblyBands(pig),
      open: NONE,
    });
    expect(head.height).toBeGreaterThan(0);
    expect(groups.length).toBeGreaterThan(0);
  });
});
