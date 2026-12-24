// @vitest-environment jsdom
// What the home's second plate says of the six ways at a release (lib/ways/readings.ts): every sentence, at every
// release, held against the record itself, counted here anew from the genes and the names it holds and not from the
// counts the sentences are written from; and where each reading leads (lib/ways/leads.ts).
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Years } from "../src/components/home/Years";
import { OrganismsProvider } from "../src/lib/organisms";
import { DRAWN, LAST, WAYS, type DrawnName } from "../src/lib/ways/drawn";
import { leadOf } from "../src/lib/ways/leads";
import { readingAt } from "../src/lib/ways/readings";

const { releases, dates } = DRAWN;
const yearOf = (release: number) => String(dates[releases.indexOf(release)]?.[0]);
const at = (names: readonly DrawnName[], release: number) =>
  names.find(([, from, to]) => from <= release && release <= to)?.[0];
const plain = (text: string) => text.replaceAll("\u202f", "");
const WORDS = ["no", "one", "two", "three"];

describe("a reading, at every release", () => {
  it("covers all 69", () => {
    expect(releases).toHaveLength(69);
    expect([releases[0], LAST]).toEqual([48, 116]);
  });

  it("of one identifier gives the name of then, the name of today, and the year it changed", () => {
    for (const release of releases) {
      const { claim, more } = readingAt("one", release);
      const then = at(DRAWN.one.names, release);
      const now = at(DRAWN.one.names, LAST);
      const changed = releases.find((r) => at(DRAWN.one.names, r) === now) ?? 0;
      if (then === now) {
        expect(claim).toBe(`${String(now)}, as today`);
        expect(more).toBe(`the same gene was ${String(at(DRAWN.one.names, changed - 1))} until ${yearOf(changed)}`);
      } else {
        expect(claim).toBe(`${String(then)} is ${String(now)} today`);
        expect(more).toBe(`one gene, renamed in ${yearOf(changed)}`);
      }
    }
  });

  it("of a list counts the names in use, and says on which side of its years the release lies", () => {
    const [first, last] = DRAWN.list.written;
    for (const release of releases) {
      const used = DRAWN.list.names.filter(([, runs]) => runs.some(([from, to]) => from <= release && release <= to));
      const { claim, more } = readingAt("list", release);
      expect(claim).toBe(used.length === 30 ? "All 30 names in use" : `${String(used.length)} of 30 names in use`);
      if (release < first) expect(more).toBe("too few: it was written later");
      else if (release > last) expect(more).toBe("too few: it was written earlier");
      else expect(more).toMatch(/^(so|nearly all:) it was written 2014 to 2017$/);
      expect(more.startsWith("so")).toBe(used.length === 30);
      // "Too few" is said only where fewer names are in use than anywhere inside the window.
      if (more.startsWith("too few")) expect(used.length).toBeLessThan(Math.min(...DRAWN.list.inUse.slice(first - 48, last - 47))); // prettier-ignore
    }
    expect([yearOf(first), yearOf(last)]).toEqual(["2014", "2017"]);
  });

  it("of two lists counts the pairs equal names make, those of two genes, and those the history makes", () => {
    for (const release of releases) {
      const named = DRAWN.two.genes.filter(({ names }) => at(names, release) !== undefined);
      const partner = (name: string | undefined) => DRAWN.two.genes.find(({ names }) => at(names, LAST) === name);
      const byName = named.filter(({ names }) => partner(at(names, release)));
      const wrong = byName.filter((gene) => partner(at(gene.names, release)) !== gene);
      const { claim, more } = readingAt("two", release);
      const all = named.length;
      expect(claim).toBe(byName.length === all ? `All ${String(all)} pair by name` : `${String(byName.length)} of ${String(all)} pair by name`); // prettier-ignore
      expect(wrong.length).toBeLessThan(2);
      expect(more).toBe(
        byName.length === all
          ? "with a list of today: no name has changed since"
          : `with a list of today${wrong.length ? ", one wrongly" : ""}; by gene, all ${String(all)}`,
      );
    }
  });

  it("of a name counts the genes that have it, and names what the first is called today", () => {
    const [first, second] = DRAWN.name.genes;
    expect([first?.now, second?.now]).toEqual(["TMIGD3", "ADORA3"]);
    for (const release of releases) {
      const [a, b] = DRAWN.name.genes.map(({ asked }) => asked.some(([from, to]) => from <= release && release <= to));
      const { claim, more } = readingAt("name", release);
      if (a && b) expect([claim, more]).toEqual(["ADORA3 names two genes", "one of them is TMIGD3 today"]);
      else if (a) expect([claim, more]).toEqual(["ADORA3 names one gene", "that gene is TMIGD3 today"]);
      else expect([claim, more]).toEqual(["ADORA3 names another gene", "the one before it is TMIGD3 today"]);
    }
  });

  it("of an organism gives the IDs listed and those retired", () => {
    releases.forEach((release, i) => {
      const { claim, more } = readingAt("organism", release);
      expect(plain(claim)).toBe(`${String(DRAWN.organism.listed[i])} human gene IDs`);
      const gone = DRAWN.organism.gone[i];
      expect(plain(more)).toBe(gone ? `${String(gone)} retired by then` : "none retired yet");
    });
  });

  it("of how IDs change counts the IDs that came of the first, and dates its first split", () => {
    for (const release of releases) {
      const held = DRAWN.change.ids.filter(({ from, to }) => from <= release && release <= to).length;
      const { claim, more } = readingAt("change", release);
      expect(claim.toLowerCase()).toBe(`${String(WORDS[held])} gene id${held === 1 ? "" : "s"}`);
      const split = releases.find((r) => r > (DRAWN.change.ids[0]?.to ?? 0)) ?? 0;
      expect(more).toBe(held === 1 ? `it splits in ${yearOf(split)}` : "split from the one of 2007");
    }
  });
});

describe("where a reading leads", () => {
  it("is an answer of the examples' organism, one identifier at the release in hand", () => {
    expect(leadOf("one", 84)).toBe("/convert?organism=homo_sapiens&id=GNB2L1&from=84");
    expect(leadOf("one", 100)).toBe("/convert?organism=homo_sapiens&id=RACK1&from=100");
    for (const way of WAYS) expect(leadOf(way, 60)).toContain("homo_sapiens");
  });
});

describe("the plate as the build draws it", () => {
  const html = renderToString(
    <OrganismsProvider>
      <Years />
    </OrganismsProvider>,
  );
  it("stands at its opening release with every reading and every way, and holds no style of its own", () => {
    expect(html).toContain("March 2016");
    for (const way of WAYS) expect(plain(html)).toContain(plain(readingAt(way, 84).claim));
    expect(html.match(/<h3/g)).toHaveLength(6);
    expect(html).not.toMatch(/\sstyle="/);
  });
});
