// @vitest-environment jsdom
// The form of two to eight lists (components/join/useJoinLists.ts): lists laid in, added and left out; an earlier list
// given back as a table; and what the identifiers of a list are called (lib/join/kinds.ts).
import { describe, expect, it } from "vitest";
import { filled, isEmptyAt, without, withPlace, type HeldForm } from "../src/components/join/useJoinLists";
import { BY_DATE, joinListOf, NO_JOIN_SETTINGS } from "../src/lib/join/form";
import { kindOf } from "../src/lib/join/kinds";
import { sourceOfTaken } from "../src/lib/list/ofNames";
import { readList } from "../src/lib/list/read";
import { NO_LIST, type ListSource } from "../src/lib/list/source";
import { takenOf } from "../src/lib/list/taken";

const list = (text: string): ListSource => ({ ...NO_LIST, text });
const EMPTY: HeldForm = { sources: [NO_LIST, NO_LIST], settings: NO_JOIN_SETTINGS };
const texts = ({ sources }: HeldForm) => sources.map(({ text }) => text);

describe("the lists of the form", () => {
  it("fill its empty places in their order, then new ones, up to eight", () => {
    const first = filled(EMPTY, [list("A")]);
    expect(texts(first.form)).toEqual(["A", ""]);
    const more = filled(first.form, ["B", "C", "D"].map(list));
    expect([texts(more.form), more.form.settings.lists.length, more.left]).toEqual([["A", "B", "C", "D"], 4, []]);
    const all = filled(more.form, ["E", "F", "G", "H", "I", "J"].map(list));
    expect(texts(all.form)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
    expect(all.left.map(({ text }) => text)).toEqual(["I", "J"]);
    expect(withPlace(all.form)).toBe(all.form);
  });

  it("move up with what is said of each where one is left out, and stay two at least", () => {
    const { form } = filled(EMPTY, ["A", "B", "C"].map(list));
    const said = { written: "75", chosen: { X: "g1" } };
    const dated = { ...form, settings: { ...form.settings, lists: [BY_DATE, BY_DATE, said] } };
    const two = without(dated, 1);
    expect([texts(two), two.settings.lists]).toEqual([
      ["A", "C"],
      [BY_DATE, said],
    ]);
    const one = without(two, 0);
    expect([texts(one), one.settings.lists]).toEqual([
      ["C", ""],
      [said, BY_DATE],
    ]);
    expect([isEmptyAt(one, 0), isEmptyAt(one, 1)]).toEqual([false, true]);
  });

  it("take an earlier list back as the table it was, each identifier on its line", () => {
    const text = 'gene\tFC\tnote\nTP53\t1.5\t"a\tb"\n\nMYC\t-2\t\nTP53\t3\tx';
    const taken = takenOf(readList(text), "old.tsv");
    const source = sourceOfTaken(taken);
    const again = takenOf(readList(source.text, source.choice), source.name);
    expect(source.name).toBe("old.tsv");
    expect(again.identifiers).toEqual(taken.identifiers);
    expect(again.lines).toEqual(taken.lines);
    const { own } = joinListOf(readList(source.text, source.choice), source.choice, source.name);
    expect(own.columns.map(({ title, cells }) => [title, cells])).toEqual([
      ["FC", ["1.5", "-2", "3"]],
      ["note", ["a b", "", "x"]],
    ]);
  });
});

describe("what the identifiers of a list are called", () => {
  it.each([
    [["ENSG00000141510.18", "ENSG00000136997"], "Ensembl gene IDs"],
    [["ENST00000269305", "ENST00000377970"], "Ensembl transcript IDs"],
    [["7157", "4609"], "NCBI gene IDs"],
    [["HGNC:11998", "HGNC:7553"], "HGNC IDs"],
    [["NM_000546.6", "NM_002467"], "RefSeq accessions"],
    [["P04637", "P01106"], "UniProt accessions"],
    [["1007_s_at", "1053_at"], "probe set IDs"],
    [["TP53", "MYC"], "gene names"],
  ])("%j are %s", (identifiers, words) => {
    expect(kindOf(identifiers).many).toBe(words);
  });
});
