// A join in an address (lib/join/share.ts): what is opened is read as the lists that were sent were.
import { describe, expect, it } from "vitest";
import { besidesOf } from "../src/lib/join/beside";
import { BY_DATE, joinBody, joinListOf, NO_JOIN_SETTINGS, type JoinSettings } from "../src/lib/join/form";
import type { AddedList } from "../src/lib/join/run";
import { holdsJoin, packJoin, unpackJoin } from "../src/lib/join/share";
import { readList } from "../src/lib/list/read";
import { NO_LIST, type ListSource } from "../src/lib/list/source";
import { notBegun } from "../src/lib/list/run";

const read = ({ text, choice, name }: ListSource = NO_LIST) => joinListOf(readList(text, choice), choice, name);

/** The join of two texts, as its form asks for it. */
function askedOf(a: string, b: string, settings: JoinSettings = NO_JOIN_SETTINGS) {
  const lists = { a: joinListOf(readList(a, {}), {}, "a.tsv"), b: joinListOf(readList(b, {}), {}, null) };
  return {
    request: joinBody(lists.a, lists.b, settings),
    dates: { a: null, b: null },
    own: { a: lists.a.own, b: lists.b.own },
    besides: besidesOf(lists.a.reading, lists.b.reading),
  };
}

const opened = async (asked: ReturnType<typeof askedOf>, more: readonly AddedList[] = []) => {
  const fragment = await packJoin({ organism: "homo_sapiens", asked, more });
  expect(fragment).toMatch(/^#join=[\w-]+$/);
  expect(holdsJoin(fragment)).toBe(true);
  const shared = await unpackJoin(fragment);
  if (!shared) throw new Error("The address holds no join.");
  return shared;
};

describe("a join in an address", () => {
  it("asks the same as the join it was made of", async () => {
    const settings = {
      lists: [{ written: "74-75", chosen: {} }, BY_DATE],
      toRelease: "110",
      toDatabase: "HGNC Symbol",
    };
    const asked = askedOf("gene\tcounts\nSEPT2\t12\nTP53\t0.5\nTP53\t3", "SEPTIN2\nTP53\n7157", settings);
    expect(asked.request.counts_a).toEqual([12, 0.5, 3]);
    const shared = await opened(asked);
    expect(shared.settings).toEqual(settings);
    const [a, b] = [read(shared.sources[0]), read(shared.sources[1])];
    expect(joinBody(a, b, shared.settings)).toEqual(asked.request);
    expect([a.own.name, b.own.name]).toEqual(["a.tsv", null]);
    expect([a.reading.question, b.reading.question]).toEqual([null, null]);
  });

  it("compares the same columns where one list gives names and the other gene IDs", async () => {
    const asked = askedOf(
      "gene_id\tgene_name\nENSG00000141510\tTP53\nENSG00000204628\tRACK1\nENSG00000168385\tSEPTIN2",
      "TP53\nGNB2L1\nSEPTIN2",
    );
    expect(asked.besides.a?.cells).toEqual(["TP53", "RACK1", "SEPTIN2"]);
    const { sources } = await opened(asked);
    expect(besidesOf(read(sources[0]).reading, read(sources[1]).reading).a).toEqual(asked.besides.a);
  });

  it("holds the lists added to the two, with the genes chosen in them", async () => {
    const of = (from: number | null, dated: boolean): AddedList => {
      const { own } = joinListOf(readList("TTTY11\n1234\n5678", { numbers: true }), {}, "c.txt");
      const date = { range: null, assembly: null, readAt: null, datable: false, sentence: "", sampled: null };
      return {
        own,
        run: {
          id: "x",
          organism: "homo_sapiens",
          list: { name: null, identifiers: ["TTTY11", "1234", "5678"], table: null, lines: null },
          ask: { from, to: null, database: null, source: null, inference: true },
          date: dated ? { ...date, allInUse: false, requestId: null } : null,
          different: 3,
          chosen: { TTTY11: "ENSG00000180910" },
          ...notBegun(),
          asked: null,
        },
      };
    };
    const asked = { ...askedOf("TP53", "TP53"), chosen: { b: { TP53: "ENSG00000141510" } } };
    const { sources, settings } = await opened(asked, [of(null, true), of(75, false), of(null, false)]);
    const [first, second, ...more] = settings.lists;
    expect([first?.chosen, second?.chosen]).toEqual([{}, { TP53: "ENSG00000141510" }]);
    expect(more.map(({ written }) => written)).toEqual(["infer", "75", ""]);
    expect(more[0]?.chosen).toEqual({ TTTY11: "ENSG00000180910" });
    expect(sources[2]?.name).toBe("c.txt");
    expect(sources.slice(2).map((one) => read(one).identifiers)).toEqual(Array(3).fill(["TTTY11", "1234", "5678"]));
  });

  it("is nothing where it is cut, or something else", async () => {
    const fragment = await packJoin({ organism: "homo_sapiens", asked: askedOf("TP53\nINS", "TP53"), more: [] });
    expect(await unpackJoin(fragment.slice(0, -4))).toBeNull();
    expect(await unpackJoin("#join=%%")).toBeNull();
    expect(await unpackJoin(fragment.replace("#join=", "#list="))).toBeNull();
  });
});
