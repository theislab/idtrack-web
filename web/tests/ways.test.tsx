// The drawings of the six ways (components/ways/WayDrawing.tsx) and what they are drawn from (lib/ways/): the record is
// of the site's examples and agrees with their recorded answers, every drawing stands at every release with its marks
// inside its box, and what is drawn is what is counted beside it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LayersResponse, ReleasesResponse } from "../src/api/types";
import { WayDrawing } from "../src/components/ways/WayDrawing";
import examples from "../src/generated/examples.json";
import dated from "../src/generated/example_answers/homo_sapiens.list.json";
import {
  becomeAt,
  beginOf,
  calledAt,
  countAt,
  DRAWN,
  endOf,
  inUseAt,
  LAST,
  LIST_NAMED,
  listRows,
  middleOf,
  namedAt,
  pairRows,
  WAYS,
  wordAt,
} from "../src/lib/ways/drawn";
import { datesOf, organismOf, untrueIn } from "../src/lib/ways/record";
import { fixture } from "./fixtures";

const human = examples.organisms.homo_sapiens;
/** The two lists of their key, which are others than those of the page (the api's data have them, with their counts). */
const { two } = (
  JSON.parse(
    readFileSync(join(import.meta.dirname, "../../api/idtrack_web_api/example_data/homo_sapiens.json"), "utf8"),
  ) as {
    ways: {
      two: {
        a: string[];
        b: string[];
        answer: Record<"by_name" | "by_history", { pairs: number; another_gene: number }>;
      };
    };
  }
).ways;
const read = (name: string): unknown => JSON.parse(fixture("homo_sapiens", name).raw);
const { releases } = DRAWN;

describe("the record of the ways", () => {
  it("is of the examples and of their graph", () => {
    expect(DRAWN.checked_on).toBe(human.checked_on);
    expect(DRAWN.list.names.map(([id]) => id)).toEqual(human.lists[0]?.identifiers);
    expect(DRAWN.two.genes.map((gene) => calledAt(gene, DRAWN.two.read[0]))).toEqual(two.a);
    expect(DRAWN.two.genes.map((gene) => calledAt(gene, DRAWN.two.read[1]))).toEqual(two.b);
  });

  it("agrees with what is recorded of the list and of the two lists", () => {
    const { range, years, found } = dated.dating.dating;
    expect(DRAWN.list.written).toEqual([range.first, range.last]);
    expect(DRAWN.list.years).toEqual(years);
    expect(Math.max(...DRAWN.list.inUse)).toBe(found);
    // Of the list of the first example release and the names of today: the same counts as of the two example lists.
    const { by_name, by_history } = two.answer;
    const [named, byName, wrong, byGene] = countAt(DRAWN.two.joined, DRAWN.two.read[0]) ?? [];
    expect([named, byName, wrong, byGene]).toEqual([
      two.a.length,
      by_name.pairs,
      by_name.another_gene,
      by_history.pairs,
    ]);
  });

  it("holds the layers and the dates the api gives", () => {
    expect(DRAWN.organism).toEqual(organismOf(read("layers") as LayersResponse));
    expect(DRAWN.dates).toEqual(datesOf(read("releases") as ReleasesResponse, releases));
  });
});

/** The record as a server that agrees with it answers, `ENSG…` for an ID's version, and changed by `answer` for one release. */
function served(answer: { at: number; became: string[] } | null) {
  const covers = (from: number, to: number, release: number) => from <= release && release <= to;
  const result = (query: string, gene: string[], symbols: Record<string, string>, fallback = false) => ({
    ...{ query_id: query, match: "exact", read_at_fallback: fallback, symbols },
    candidates: gene.map((target) => ({ best: true, target: `${target}.1` })),
  });
  const reply = (path: string, body?: unknown) => {
    const url = new URL(path, "http://server");
    const release = Number(url.searchParams.get("to_release") ?? url.searchParams.get("release"));
    if (path.endsWith("/history"))
      return { releases: releases.map((r, i) => ({ release: r, genes_active: DRAWN.organism.listed[i] })) };
    if (path.includes("/genes-named"))
      return { matches: namedAt(release).map(({ gene }) => ({ gene: `${gene}.2`, synonym: false })) };
    if (path.includes("/convert?")) {
      if (url.searchParams.get("identifier") === DRAWN.change.ids[0]?.gene)
        return result("", release === answer?.at ? answer.became : becomeAt(release).map(({ gene }) => gene), {});
      return result("", [DRAWN.one.gene], { [`${DRAWN.one.gene}.3`]: calledAt(DRAWN.one, release) ?? "" });
    }
    const { identifiers, to_release: at } = body as { identifiers: string[]; to_release: number };
    return {
      results: identifiers.map((id) => {
        const row = DRAWN.list.names.find(([name]) => name === id);
        const gene = DRAWN.two.genes.find((g) => g.gene === id || calledAt(g, at) === id);
        const inUse = row?.[1].some(([from, to]) => covers(from, to, at)) ?? false;
        const symbol = gene && calledAt(gene, at);
        return result(id, gene ? [gene.gene] : [], gene && symbol ? { [gene.gene]: symbol } : {}, !inUse && !gene);
      }),
    };
  };
  return <T,>(path: string, body?: unknown) => Promise.resolve(reply(path, body) as T);
}

describe("the check of the record against a server", () => {
  it("finds nothing where the server says the same, and names the release and the ID where it does not", async () => {
    expect(await untrueIn(served(null), DRAWN)).toEqual([]);
    const [own, ...into] = DRAWN.change.ids.map(({ gene }) => gene);
    const untrue = await untrueIn(served({ at: 84, became: [...into, "ENSG00000000001"] }), DRAWN);
    expect(untrue).toEqual(["change at 84: answered and not drawn: ENSG00000000001"]);
    const lost = await untrueIn(served({ at: 60, became: [] }), DRAWN);
    expect(lost).toEqual([`change at 60: drawn and not answered: ${own ?? ""}`]);
  });
});

describe("what is true at a release", () => {
  it("is what equal names and the record give, at every one", () => {
    for (const release of releases) {
      const then = DRAWN.two.genes.map((gene) => calledAt(gene, release));
      const now = DRAWN.two.genes.map((gene) => calledAt(gene, LAST));
      const [named, byName, wrong, byGene] = countAt(DRAWN.two.joined, release) ?? [];
      expect(then.filter((name) => name !== null)).toHaveLength(named ?? -1);
      expect(then.filter((name) => name !== null && now.includes(name))).toHaveLength(byName ?? -1);
      expect(then.filter((name, i) => name !== null && now.includes(name) && now[i] !== name)).toHaveLength(
        wrong ?? -1,
      );
      expect(byGene).toBeLessThanOrEqual(named ?? 0);
      expect(DRAWN.list.names.filter((name) => inUseAt(name, release))).toHaveLength(
        countAt(DRAWN.list.inUse, release) ?? -1,
      );
      expect(namedAt(release).length).toBeGreaterThan(0);
      expect(becomeAt(release).length).toBeGreaterThan(0);
    }
  });
});

describe("the drawings", () => {
  const place = /\b(?:x|x1|x2|cx|y|y1|y2|cy)="(-?[\d.]+)%"/g;
  it.each(WAYS)("draws %s inside its box at every release, as a key and as a row", (way) => {
    for (const rich of [false, true])
      for (const at of [null, ...releases]) {
        const markup = renderToStaticMarkup(<WayDrawing way={way} at={at} rich={rich} />);
        const places = [...markup.matchAll(place)].map((m) => Number(m[1]));
        expect(places.length).toBeGreaterThan(4);
        expect(Math.min(...places)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...places)).toBeLessThanOrEqual(100);
        expect(markup).not.toMatch(/NaN|undefined|Infinity/);
      }
  });

  it("puts the release in hand at one place in all of them", () => {
    const at = `${String(Math.round(middleOf(84) * 1e5) / 1e3)}%`;
    for (const way of WAYS.filter((w) => w !== "list"))
      expect(renderToStaticMarkup(<WayDrawing way={way} at={84} rich />)).toContain(`"${at}"`);
  });

  it("writes the names of a list clear of the window it was written in", () => {
    const [first, last] = DRAWN.list.written;
    expect(LIST_NAMED).toHaveLength(8);
    for (const row of LIST_NAMED) {
      const at = wordAt(row) ?? NaN;
      expect(at >= endOf(last) || at < beginOf(first), row[0]).toBe(true);
    }
  });

  it("draws a name that two gene IDs have had, one of them at least at every release", () => {
    expect(DRAWN.name.genes).toHaveLength(2);
    for (const release of releases) expect(namedAt(release).length).toBeGreaterThan(0);
  });

  it("crosses out the pair that one name makes of two genes, and only where it does", () => {
    const wrong = (at: number) => renderToStaticMarkup(<WayDrawing way="two" at={at} rich />).includes("wd-wrong");
    for (const release of releases) expect(wrong(release)).toBe((countAt(DRAWN.two.joined, release)?.[2] ?? 0) > 0);
    expect(pairRows(4)).toHaveLength(4);
    // The gene of *One identifier* stands on the key beside it, and not here too.
    expect(DRAWN.two.genes.map(({ gene }) => gene)).toContain(DRAWN.one.gene);
    expect(pairRows(DRAWN.two.genes.length).map(({ gene }) => gene)).not.toContain(DRAWN.one.gene);
    // Nor one that *A list* names beside it; and the two that one name joins wrongly stand at the head of every size.
    const listed = LIST_NAMED.map(([name]) => name);
    for (const most of [4, 8]) {
      const drawn = pairRows(most).map((gene) => calledAt(gene, DRAWN.two.read[0]) ?? "");
      expect(drawn.filter((name) => listed.includes(name))).toEqual([]);
      for (const gene of pairRows(most)) for (const release of releases) expect(calledAt(gene, release)).not.toBeNull();
      const [first] = pairRows(most);
      expect(first && calledAt(first, LAST)).toBe(drawn[1]);
    }
    expect(listRows(12)).toHaveLength(12);
  });
});
