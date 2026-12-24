// Who had a name (lib/answer/record.ts): the one record of a text, and every sentence that the pages of an answer, of a
// list and of the name itself make of it.
import { describe, expect, it } from "vitest";
import type { GenesNamedResponse } from "../src/api/types";
import {
  aloneAt,
  briefOf,
  heldLines,
  heldWhen,
  holderOf,
  leadOf,
  nameSaid,
  othersOf,
  recordOf,
  recordOfName,
  type NameRecord,
} from "../src/lib/answer/record";
import { textOf } from "../src/lib/answer/said";
import { datesOf } from "../src/lib/releaseDates";
import { releasesResponse } from "./fixtures";
import { bearer, gift, had, NCBI, result, type HadBy } from "./listResults";

const dates = datesOf(releasesResponse());
const SYMBOLS: Record<string, string> = { "ENSG1.1": "ONE", "ENSG2.1": "TWO", "ENSG3.1": "THREE", "ENSG4.1": "FOUR" };
function named(record: HadBy, symbols = SYMBOLS, synonymsUntil: Record<string, number> = {}): NameRecord {
  const genes = Object.entries(symbols).map(([gene, symbol]) => ({ gene, symbol }));
  return recordOfName(
    "NAME",
    { had_by: record, genes: [{ genes }], last_release: 116 } as unknown as GenesNamedResponse,
    { began: 48, synonymsUntil },
  );
}
const allSaid = (record: HadBy, symbols = SYMBOLS) => nameSaid(named(record, symbols), dates).map(textOf);
const said = (record: HadBy, symbols = SYMBOLS) => allSaid(record, symbols)[0];

describe("a synonym that ends where the data hold no more of its database", () => {
  const until = { [NCBI]: 87 };
  const at = (last: number) => had(bearer("ENSG1", [gift("synonym", [[60, last]], NCBI)]));

  it("was not given up: the sentence says what ended", () => {
    expect(nameSaid(named(at(87), SYMBOLS, until), dates).map(textOf)[0]).toBe(
      "NCBI listed NAME as a synonym of ONE (ENSG1) at releases 60 to 87 (2010 to 2016), the last with NCBI synonyms.",
    );
    expect(nameSaid(named(at(80), SYMBOLS, until), dates).map(textOf)[0]).toBe(
      "NCBI listed NAME as a synonym of ONE (ENSG1) at releases 60 to 80 (2010 to 2015).",
    );
  });

  it("is not called a name of once, nor one of today", () => {
    const lead = (last: number) => {
      const record = named(at(last), SYMBOLS, until);
      return leadOf(record, record.holders, []);
    };
    expect(lead(87)).toBe("Also listed for ONE");
    expect(lead(80)).toBe("Also once a name of ONE");
  });

  it("is a symbol of once where the gene had it as one", () => {
    const both = had(bearer("ENSG1", [gift("symbol", [[48, 80]]), gift("synonym", [[60, 87]], NCBI)]));
    const record = named(both, SYMBOLS, until);
    expect(leadOf(record, record.holders, [])).toBe("Also once the symbol of ONE");
  });
});

describe("what became of a name", () => {
  it("is told of one gene by what the name is to it, and by whom", () => {
    expect(said(had(bearer("ENSG1", [gift("symbol", [[48, 116]])])), { "ENSG1.1": "NAME" })).toBe(
      "NAME is the symbol of ENSG1.",
    );
    expect(said(had(bearer("ENSG1", [gift("symbol", [[48, 97]]), gift("synonym", [[98, 116]], NCBI)])))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 48 to 97 (2007 to 2019), and is another name of it now.",
    );
    expect(said(had(bearer("ENSG1", [gift("synonym", [[60, 116]], NCBI)])))).toBe(
      "NCBI lists NAME as a synonym of ONE (ENSG1).",
    );
    expect(said(had(bearer("ENSG1", [gift("identifier", [[60, 116]], "RefSeq mRNA")])))).toBe(
      "NAME is a RefSeq mRNA ID of ONE (ENSG1).",
    );
  });

  it("is told of every release at which a gene had it, whatever it was there", () => {
    const of = (...gifts: ReturnType<typeof gift>[]) => said(had(bearer("ENSG1", gifts)));
    const name = (first: number, last: number) => gift("name", [[first, last]], NCBI);
    const symbol = (first: number, last: number) => gift("symbol", [[first, last]]);
    expect(of(symbol(77, 79), name(74, 87))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 77 to 79 (2014 to 2015), and a name of it at releases 74 to 87 (2013 to 2016).",
    );
    expect(of(symbol(48, 87), name(48, 89))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 48 to 87 (2007 to 2016), and a name of it until release 89 (May 2017).",
    );
    expect(of(symbol(77, 87), name(74, 80))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 77 to 87 (2014 to 2016), and a name of it from release 74 (December 2013).",
    );
    expect(of(symbol(77, 79), name(74, 116))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 77 to 79 (2014 to 2015), and has been a name of it since release 74 (2013).",
    );
    expect(of(symbol(77, 79), name(77, 79))).toBe(
      "NAME was the symbol of ONE (ENSG1) at releases 77 to 79 (2014 to 2015).",
    );
    // What was never its symbol is told of all its databases at once.
    expect(of(name(60, 70), gift("synonym", [[65, 80]]))).toBe(
      "NCBI and HGNC gave the name NAME to ONE (ENSG1) at releases 60 to 80 (2010 to 2015).",
    );
  });

  it("is told of several gene IDs of a gene together, from the first release of one to the last of another", () => {
    const older = (gene: string, ...gifts: ReturnType<typeof gift>[]) => bearer(gene, gifts, ["ENSG1.1"]);
    const both = (last: number) =>
      said(
        had(
          older("ENSG8", gift("symbol", [[60, 62]]), gift("name", [[60, 62]], NCBI)),
          older("ENSG9", gift("symbol", [[70, 75]]), gift("name", [[70, last]], NCBI)),
        ),
      );
    expect(both(80)).toBe(
      "NAME was the symbol of ENSG8 and ENSG9 between releases 60 and 75 (2010 and 2014), and a name of them between releases 60 and 80 (2010 and 2015), which lead to ONE (ENSG1). That gene has had it under two gene IDs.",
    );
    expect(both(75)).toBe(
      "NAME was the symbol of ENSG8 and ENSG9 between releases 60 and 75 (2010 and 2014), which lead to ONE (ENSG1). That gene has had it under two gene IDs.",
    );
  });

  it("is told of an older gene ID by what that ID had alone", () => {
    const older = (gene: string, ...gifts: ReturnType<typeof gift>[]) => bearer(gene, gifts, ["ENSG1.1"]);
    expect(
      said(had(older("ENSG8", gift("symbol", [[60, 62]])), older("ENSG9", gift("name", [[70, 80]], NCBI)))),
    ).toMatch(/^NAME was the symbol of ENSG8 at releases 60 to 62 \([^)]+\), which leads to ONE \(ENSG1\)\./);
  });

  it("names both genes of a symbol that went from one to another, the gene of today first", () => {
    const moved = had(bearer("ENSG2", [gift("symbol", [[48, 60]])]), bearer("ENSG1", [gift("symbol", [[62, 116]])]));
    expect(said(moved, { ...SYMBOLS, "ENSG1.1": "NAME" })).toBe(
      "NAME has been the symbol of ENSG1 since release 62 (2011); it was the symbol of TWO (ENSG2) at releases 48 to 60 (2007 to 2010).",
    );
  });

  it("says no beginning of a name that a gene has had since the data begin", () => {
    const both = had(bearer("ENSG1", [gift("symbol", [[48, 116]])]), bearer("ENSG2", [gift("symbol", [[70, 116]])]));
    expect(said(both)).toBe(
      "NAME is the symbol of ONE (ENSG1); it has been the symbol of TWO (ENSG2) since release 70 (2013).",
    );
  });

  it("says where an ID leads that ended, and that one leads nowhere", () => {
    const ended = had(
      bearer("ENSG8", [gift("symbol", [[48, 60]])], ["ENSG1.1"]),
      bearer("ENSG9", [gift("symbol", [[70, 70]])], []),
    );
    expect(said(ended)).toBe(
      "NAME was the symbol of ENSG8 at releases 48 to 60 (2007 to 2010), which leads to ONE (ENSG1); it was the symbol of ENSG9 at release 70 (January 2013), which leads to no gene of release 116.",
    );
  });

  it("counts the genes that it does not name, and names no gene of a text that names a kind", () => {
    const many = ["ENSG1", "ENSG2", "ENSG3", "ENSG4"].map((gene, i) =>
      bearer(gene, [gift("symbol", [[50 + 10 * i, 55 + 10 * i]])]),
    );
    expect(said(had(...many))).toMatch(/; and 2 more genes had it\.$/);
    expect(said({ count: 812, genes: [] })).toBe("812 gene IDs have had the name: it names a kind of gene, not one.");
    expect(said(had())).toBe("No gene of this data has the name, in any letter case.");
  });

  it("counts gene IDs of one symbol as one gene", () => {
    const copies = ["ENSG1", "ENSG2", "ENSG3", "ENSG4"].map((gene) =>
      bearer(gene, [gift("symbol", [[50, 60]])], [`${gene}.1`]),
    );
    const symbols = Object.fromEntries(copies.map(({ gene }) => [`${gene}.1`, "ONE"]));
    expect(said(had(...copies), symbols)).toBe(
      "NAME was the symbol of ONE under 4 gene IDs at releases 50 to 60 (2008 to 2010).",
    );
    const record = named(had(...copies), symbols);
    expect(leadOf(record, record.holders, ["ONE"])).toBe("Also once under 4 other gene IDs of ONE");
    expect(leadOf(record, record.holders, ["TWO"])).toBe("Also once the symbol of 4 other gene IDs");
    const apart = named(had(...copies), { ...symbols, "ENSG4.1": "TWO" });
    expect(leadOf(apart, apart.holders, ["ONE"])).toBe("Also once the symbol of TWO");
  });

  it("is one gene where its ID was replaced, and says so", () => {
    const one = had(
      bearer("ENSG8", [gift("symbol", [[48, 60]])], ["ENSG1.1"]),
      bearer("ENSG1", [gift("symbol", [[61, 116]])]),
    );
    expect(said(one, { "ENSG1.1": "NAME" })).toBe(
      "NAME is the symbol of ENSG1. That gene has had it under two gene IDs.",
    );
  });

  it("is said in less where the room is small: without the years, then by its genes alone", () => {
    const moved = had(
      bearer("ENSG1", [gift("symbol", [[48, 97]])]),
      bearer("ENSG2", [gift("symbol", [[98, 116]])]),
      bearer("ENSG3", [gift("synonym", [[98, 116]], NCBI)]),
    );
    expect(allSaid(moved)).toEqual([
      "NAME has been the symbol of TWO (ENSG2) since release 98 (2019); it was the symbol of ONE (ENSG1) at releases 48 to 97 (2007 to 2019); NCBI lists it as a synonym of THREE (ENSG3).",
      "NAME has been the symbol of TWO (ENSG2) since release 98; it was the symbol of ONE (ENSG1) at releases 48 to 97; NCBI lists it as a synonym of THREE (ENSG3).",
      "NAME is the symbol of TWO (ENSG2) and has been a name of ONE (ENSG1) and THREE (ENSG3).",
    ]);
  });
});

describe("the other genes of an answer", () => {
  const answer = (record: HadBy, more: object = {}) =>
    result("NAME", [["ENSG1.1", "ONE"]], { had_by: record, symbols: SYMBOLS, to_release: 116, ...more });
  const recordOfIt = (record: HadBy, more: object = {}) => {
    const given = answer(record, more);
    const found = recordOf(given, { began: 48 });
    if (!found) throw new Error("no record");
    return { found, others: othersOf(given, found) };
  };

  it("are none of the answer's, nor its copies on another sequence or on Y", () => {
    const all = had(
      bearer("ENSG1", [gift("symbol", [[48, 60]])]),
      bearer("ENSG2", [gift("symbol", [[48, 116]])]),
      bearer("ENSG3", [gift("symbol", [[48, 116]])]),
      bearer("ENSG4", [gift("synonym", [[48, 116]])]),
    );
    const apart = { alternative_locus_genes: ["ENSG2.1", "LRG_1.1"], y_copies: ["ENSG3.1"] };
    const others = (symbols: object) => recordOfIt(all, { ...apart, symbols }).others.map((one) => one.ids);
    expect(others({ ...SYMBOLS, "ENSG2.1": "ONE" })).toEqual([["ENSG4"]]);
    // A symbol of its own says that it is another gene, though it lies on a haplotype.
    expect(others(SYMBOLS)).toEqual([["ENSG2"], ["ENSG4"]]);
  });

  it("are called what they are: now or once, by a symbol, a name or an ID", () => {
    let asked: NameRecord["asked"] = null;
    const lead = (...given: ReturnType<typeof gift>[]) => {
      const { found, others } = recordOfIt(had(bearer("ENSG1", [gift("symbol", [[48, 60]])]), bearer("ENSG2", given)));
      return leadOf({ ...found, asked }, others, []);
    };
    expect(lead(gift("symbol", [[48, 116]]))).toBe("Also the symbol of TWO");
    expect(lead(gift("symbol", [[48, 80]]))).toBe("Also once the symbol of TWO");
    expect(lead(gift("synonym", [[48, 116]]))).toBe("Also a name of TWO");
    expect(lead(gift("synonym", [[48, 80]]))).toBe("Also once a name of TWO");
    expect(lead(gift("identifier", [[48, 80]], NCBI))).toBe("Also once an ID of TWO");
    // At the release asked a table can mean it: that is said first.
    asked = { first: 75, last: 75 };
    expect(lead(gift("symbol", [[48, 116]]))).toBe("Also the symbol of TWO, at release 75 too");
    expect(lead(gift("symbol", [[48, 80]]))).toBe("Also the symbol of TWO at release 75");
    expect(lead(gift("symbol", [[48, 70]]))).toBe("Also once the symbol of TWO");
    // It was the symbol at another release than that one.
    expect(lead(gift("symbol", [[77, 79]]), gift("name", [[74, 87]], NCBI))).toBe("Also a name of TWO at release 75");
    asked = { first: 72, last: 77 };
    expect(lead(gift("synonym", [[60, 74]]))).toBe("Also a name of TWO within releases 72 to 77");
  });

  it("are told at the release asked before those that had the text at others", () => {
    const { found, others } = recordOfIt(
      had(
        bearer("ENSG1", [gift("symbol", [[48, 116]])]),
        bearer("ENSG2", [gift("name", [[48, 60]])]),
        bearer("ENSG3", [gift("name", [[70, 80]])]),
      ),
    );
    expect(leadOf({ ...found, asked: { first: 75, last: 75 } }, others, [])).toBe("Also a name of THREE at release 75");
    expect(leadOf({ ...found, asked: null }, others, [])).toBe("Also once a name of TWO and THREE");
  });

  it("are told in the second half of a sentence, now or then", () => {
    const { found } = recordOfIt(
      had(bearer("ENSG2", [gift("symbol", [[62, 116]])]), bearer("ENSG3", [gift("synonym", [[48, 80]])])),
    );
    const brief = (gene: string, asked = false) => {
      const holder = holderOf(found, gene);
      return holder && textOf(briefOf(found, holder, asked ? { asked: "NAME" } : null));
    };
    expect(brief("ENSG2.1")).toBe("it is now the symbol of TWO");
    expect(brief("ENSG3.1")).toBe("at releases 48 to 80 it was a synonym of THREE");
    expect(brief("ENSG3.1", true)).toBe("NAME was once a synonym of THREE");
  });

  it("are asked for at a release at which the text was theirs alone", () => {
    const { found, others } = recordOfIt(
      had(
        bearer("ENSG1", [gift("symbol", [[70, 116]])]),
        bearer("ENSG2", [gift("symbol", [[48, 75]])]),
        bearer("ENSG3", [gift("synonym", [[71, 73]])]),
      ),
    );
    expect(others.map((one) => aloneAt(found).get(one))).toEqual([69, undefined]);
  });
});

describe("the table of a name", () => {
  it("has a line for each thing the name was to a gene: the answer's first, then those of today", () => {
    const record = named(
      had(
        bearer("ENSG2", [gift("symbol", [[48, 80]])]),
        bearer("ENSG3", [gift("synonym", [[48, 116]], NCBI), gift("symbol", [[50, 52]])]),
        bearer("ENSG1", [gift("name", [[90, 91]], "UniProtKB Gene Name")]),
      ),
    );
    const own = holderOf(record, "ENSG1.1");
    const lines = heldLines(record, own ? [own] : []);
    expect(lines.map(({ holder, kind, givers }) => [holder.ids[0], kind, ...givers])).toEqual([
      ["ENSG1", "name", "UniProt"],
      ["ENSG3", "symbol", "HGNC"],
      ["ENSG3", "synonym", "NCBI"],
      ["ENSG2", "symbol", "HGNC"],
    ]);
  });
});

describe("when a gene had a name", () => {
  it("is said by its releases, one gap at most, and by its first and last beyond that", () => {
    expect(heldWhen([75], dates)).toBe("at release 75 (February 2014)");
    expect(heldWhen([48, 49], dates)).toBe("at releases 48 and 49 (2007 to 2008)");
    expect(heldWhen([48, 49, 50, 60], dates)).toBe("at releases 48 to 50 and 60 (2007 to 2010)");
    expect(heldWhen([48, 50, 52, 60], dates)).toBe("between releases 48 and 60 (2007 and 2010)");
  });
});
