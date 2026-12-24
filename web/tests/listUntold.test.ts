// A part that the API adds to an answer can be kept back by a fault of the server (`not_added`): IDTrack's answer is whole
// then, and the page says that the rest is not known, and never that there is none. Each part is put away in turn from
// recorded answers, as the API's own test puts it away (api/tests/test_not_added.py).
import { describe, expect, it } from "vitest";
import human from "../src/generated/example_answers/homo_sapiens.list.json" with { type: "json" };
import type { Answer } from "../src/api/client";
import type { BatchRequest, BatchResponse, ConversionResult, GenesResponse, GraphDescription } from "../src/api/types";
import { NO_DATES } from "../src/lib/releaseDates";
import { answersJson, columnText, lookupText, methodsText, recordOf, sheetsOf } from "../src/lib/list/export";
import { geneSetOf, geneSetWords } from "../src/lib/list/geneSet";
import {
  answeredOf,
  countsOf,
  genesOf,
  inView,
  isNoted,
  isToDecide,
  isUntold,
  KINDS,
  linesOfRow,
  type Answered,
} from "../src/lib/list/outcome";
import { ownText } from "../src/lib/list/ownTable";
import { toldAgain, type Engine, type ListRun } from "../src/lib/list/run";
import { againWords, happened, ledeOf, lookWords, nowOf, resultSentence } from "../src/lib/list/words";
import { rowsOfList } from "../src/lib/join/parts";
import { conversions, description } from "./fixtures";
import { certainty, listRun, result } from "./listResults";

const JUDGED = ["had_by", "other_meanings", "symbols_read", "symbol_of", "y_copies", "certainty"];
/** By what fails: every field that is missing without it. */
const PARTS: Record<string, readonly string[]> = {
  matches: JUDGED,
  had_by: ["had_by", "other_meanings", "y_copies", "certainty"],
  symbols_read: ["symbols_read", "y_copies", "certainty"],
  certainty: ["certainty"],
  form: ["form"],
  current_version: ["current_version"],
  symbols: ["certainty", "symbols", "display_names"],
  authority_ids: ["authority_ids"],
  "path.lives": ["path.lives"],
};
const EMPTY: Record<string, unknown> = {
  had_by: null,
  other_meanings: [],
  symbols_read: [],
  symbol_of: [],
  y_copies: [],
  certainty: null,
  form: null,
  current_version: null,
  symbols: {},
  display_names: {},
  authority_ids: {},
};

function without(answer: ConversionResult, missing: readonly string[]): ConversionResult {
  const emptied = Object.fromEntries(missing.filter((field) => field in EMPTY).map((field) => [field, EMPTY[field]]));
  return {
    ...answer,
    ...emptied,
    ...(missing.includes("symbols") ? { candidates: answer.candidates.map((c) => ({ ...c, symbol: null })) } : {}),
    ...(missing.includes("path.lives") && answer.path ? { path: { ...answer.path, lives: [] } } : {}),
    not_added: [...missing],
  };
}

/** Recorded answers of every kind, each identifier once. */
const ANSWERS = [
  ...new Map(
    [...(human.results as unknown as ConversionResult[]), ...conversions().map(({ result }) => result)].map(
      (answer) => [answer.query_id, answer],
    ),
  ).values(),
];
/** What the record says of a name: which other genes had it, and when it was seen last. */
const OF_THE_RECORD = ["other_release", "last_seen", "symbol_of_others"];
const WHOLE = listRun(ANSWERS);
const HUMAN: GraphDescription = description("homo_sapiens");
const AT = { to: 116, last: 116, dates: NO_DATES };
const take = (run: ListRun) => ({ run, description: HUMAN, version: null, site: "https://example.org" });

/** Every count of a list against the rows it counts. */
function addsUp(run: ListRun): void {
  const rows = [...run.answers.values()];
  const counts = countsOf(rows, run.chosen);
  const { one, open, ties, lost, failed, untold, ids, kinds } = counts;
  const without = untold.one + untold.several + untold.none;
  expect(one + open + ties + lost + failed + without).toBe(counts.all);
  expect(ids.one + ids.several + ids.none).toBe(one + open + untold.one);
  expect(without).toBe(kinds.untold);
  expect(KINDS.reduce((sum, kind) => sum + kinds[kind], counts.chosen)).toBe(rows.length);
  const shown = (view: Parameters<typeof inView>[1]) => rows.filter((row) => inView(row, view, run.chosen)).length;
  expect(Object.fromEntries(KINDS.map((kind) => [kind, shown(kind)]))).toEqual(kinds);
  expect([shown("decide"), shown("know")]).toEqual([counts.decide, counts.know]);
}

const named = ({ best }: Answered) => best.map(({ gene, ids }) => [gene, ids]);

describe("a part of an answer that a fault kept back", () => {
  it("is put away from answers of every kind", () => {
    expect(ANSWERS.length).toBeGreaterThan(60);
    const kinds = new Set(ANSWERS.map((answer) => answeredOf(answer).kind));
    for (const kind of ["same", "renamed", "other", "moved", "found", "tie", "lost"] as const)
      expect(kinds.has(kind), kind).toBe(true);
    const codes = new Set(ANSWERS.map((answer) => answer.certainty?.code ?? null));
    expect([...codes].sort()).toEqual([null, "noted", "settled", "to_decide"].sort());
  });

  it.each(Object.entries(PARTS))("%s: every row is counted once, and none says what is not known", (_, missing) => {
    for (const answer of ANSWERS) {
      const id = answer.query_id;
      const [row, was] = [answeredOf(without(answer, missing)), WHOLE.answers.get(id)];
      if (!was) throw new Error(`no row of ${id}`);
      const run = { ...WHOLE, answers: new Map(WHOLE.answers).set(id, row) };
      addsUp(run);
      // IDTrack's own answer stands.
      expect(named(row), id).toEqual(named(was));
      // What is warned of beside the whole answer's own is a note of IDTrack, or stands in the record of the name: the page
      // passes over it where it knows the answer to be settled, and says it of a rival where it can name one.
      const known = [...was.cautions, ...answer.notes].map(({ code }) => code);
      const more = row.cautions.map(({ code }) => code).filter((code) => !known.includes(code));
      expect(["untold", ...OF_THE_RECORD], id).toEqual(expect.arrayContaining(more));
      if (!missing.includes("certainty") || ["apart", "failed"].includes(was.kind)) {
        // Whether a name was its gene's symbol stands in the lives: without them it is another name of the gene, or one
        // whose gene has another ID, as it is.
        const less =
          missing.includes("path.lives") && was.kind === "renamed" ? ["renamed", "other", "moved"] : [was.kind];
        expect(less, id).toContain(row.kind);
        expect(row.certainty, id).toEqual(was.certainty);
        continue;
      }
      expect(isUntold(row), id).toBe(true);
      expect([isToDecide(row, {}), isNoted(row, {})], id).toEqual([false, false]);
      const words = happened(row, run);
      expect(words, id).toContain("how sure is not known");
      if (missing.includes("symbols")) {
        expect(words, id).not.toContain("official symbol");
        expect(JSON.stringify(nowOf(row, run)), id).not.toContain("without an official symbol");
      }
      expect(rowsOfList("a", listRun([without(answer, missing)]), false)[0]?.untold, id).toEqual({
        date: false,
        name: missing.includes("symbols") && row.best.length > 0,
      });
    }
  });

  it("is said of all rows at once", () => {
    for (const [part, missing] of Object.entries(PARTS)) {
      const run = listRun(ANSWERS.map((answer) => without(answer, missing)));
      addsUp(run);
      const counts = countsOf([...run.answers.values()], {});
      const lede = ledeOf(run, counts, AT, [...run.answers.values()]).join(" ");
      expect(lede.includes("could not be told"), part).toBe(missing.includes("certainty"));
      if (missing.includes("certainty")) expect([counts.one, counts.decide, counts.know], part).toEqual([0, 0, 0]);
    }
  });
});

const GENE = (n: number) => `ENSG0000000000${String(n)}.1`;
const FAULT = { certainty: null, not_added: ["certainty"] };
const NAMELESS = { ...FAULT, symbols: {}, not_added: ["certainty", "symbols", "display_names"] };
/** Five names: two are settled, and of three it is not known how sure they are: one gene, a tie, and none. */
const FIVE = [
  result("AAA", [[GENE(1), "AAA"]]),
  result("BBB", [[GENE(2), "BBB2"]], { change: "renamed" }),
  result("CCC", [[GENE(3), null]], NAMELESS),
  result(
    "DDD",
    [
      [GENE(4), "DDD"],
      [GENE(5), "EEE"],
    ],
    FAULT,
  ),
  result("FFF", [], FAULT),
];

describe("a list with such rows", () => {
  const run = listRun(FIVE);
  const counts = countsOf([...run.answers.values()], {});

  it("counts them apart from what is settled and from what is to decide, where there are any", () => {
    expect(counts).toMatchObject({ all: 5, one: 2, open: 0, ties: 0, lost: 0, decide: 0 });
    expect(counts.untold).toEqual({ one: 1, several: 1, none: 1 });
    expect(ledeOf(run, counts, AT, [...run.answers.values()])).toEqual(
      expect.arrayContaining([
        "At least one of them has another name now.",
        "For three answers, how sure they are could not be told.",
      ]),
    );
    const whole = listRun(FIVE.slice(0, 2));
    const said = ledeOf(whole, countsOf([...whole.answers.values()], {}), AT).join(" ");
    expect(said).not.toContain("could not be told");
  });

  it("does not say of a row that it leads to no gene, nor that its gene has no symbol", () => {
    const noun = { one: "name", many: "names" };
    const only = (...results: ConversionResult[]) => countsOf([...listRun(results).answers.values()], {});
    const [, , nameless, tie, none] = FIVE;
    if (!nameless || !tie || !none) throw new Error("five answers");
    expect(resultSentence(only(nameless), noun, "today")).toBe("Today this name leads to one gene.");
    expect(resultSentence(only(tie), noun, "today")).toBe("Today this name leads to several genes.");
    expect(resultSentence(only(none), noun, "today")).toBe("Today this name leads to no gene.");
    expect(resultSentence(only(nameless, tie), noun, "today")).toBe(
      "Today none of the 2 names is known to lead to one gene.",
    );
    expect(lookWords(only(nameless, tie, none), [], {})).toBe("");
    expect([...run.answers.values()].map((row) => happened(row, run))).toEqual([
      "",
      "renamed",
      "its name is not known · how sure is not known",
      "tie of 2 genes · how sure is not known",
      "no gene · how sure is not known",
    ]);
  });

  it("writes not_known in every table and copy, never an empty cell, and explains the word", () => {
    const own = ownText({ ...run, list: { ...run.list, name: "x.csv" } })
      .trim()
      .split("\n")
      .map((line) => line.split(",").at(-1));
    expect(own).toEqual(["idtrack_certainty", "settled", "settled", "not_known", "not_known", "not_known"]);
    const [, answers, record] = sheetsOf(take(run));
    const at = answers?.rows[0]?.indexOf("certainty") ?? -1;
    expect(answers?.rows.slice(1).map((cells) => cells[at])).toEqual([
      "settled",
      "settled",
      "not_known",
      "not_known",
      "not_known",
    ]);
    expect(JSON.stringify(record?.rows)).toMatch(/certainty: [^"]*not_known where a fault of the server/);
    expect(answersJson(take(run))).toContain('"certainty": "not_known"');
    expect(recordOf(take(run))).toMatchObject({ one_gene: 2, left_to_decide: 0, certainty_not_known: 3 });
    expect(lookupText(run, "python")).toContain(`"CCC": "${GENE(3)}",  # how sure is not known`);
    expect(columnText(run, "names").split("\n")).toEqual(["AAA", "BBB2", "", "DDD;EEE", ""]);
  });

  it("leaves them out of a gene set, and says so in it and for a methods section", () => {
    const set = geneSetOf(run);
    expect(set).toEqual({ genes: ["AAA", "BBB2"], open: 0, untold: 2, without: 1 });
    expect(geneSetWords(set)).toBe("2 genes; left out: 2 of unknown certainty, 1 without a gene");
    expect(methodsText(take(run))).toContain(
      "3 led to one gene each (for 1 of them how sure it is could not be told), 1 to several genes and 1 to none",
    );
  });

  it("counts a gene that a person chose in one of them as chosen", () => {
    const chosen = { DDD: GENE(4) };
    const now = listRun(FIVE, { chosen });
    addsUp(now);
    expect(countsOf([...now.answers.values()], chosen)).toMatchObject({ one: 3, chosen: 1 });
    const row = now.answers.get("DDD");
    expect(row && genesOf(row, chosen).map(({ gene }) => gene)).toEqual([GENE(4)]);
  });

  it("says in an opened row what the whole answer tells by now", () => {
    const [, , , , given] = FIVE;
    const row = run.answers.get("FFF");
    if (!given || !row) throw new Error("no row");
    const codes = (answer: ConversionResult) => linesOfRow(row, answer, NO_DATES, {}).map(({ code }) => code);
    expect(codes(given)).toContain("untold");
    expect(codes({ ...given, not_added: [] })).not.toContain("untold");
  });
});

describe("asking again for such rows", () => {
  const BOUNDS = { batch: 1000, releases: [75, 116], synonyms_until: {} };
  const signal = () => new AbortController().signal;
  const engineOf = (results: Record<string, ConversionResult>, digest = "abc") => {
    const asked: string[][] = [];
    const engine: Engine = {
      now: () => 0,
      wait: () => Promise.resolve(),
      ask: (_, { identifiers }: BatchRequest) => {
        asked.push([...identifiers]);
        const data = { results: identifiers.map((id) => results[id] ?? result(id, [])) };
        return Promise.resolve({ data, requestId: "r2", graphDigest: digest } as unknown as Answer<BatchResponse>);
      },
      genes: (_, { genes, to_databases: [database = ""] }) =>
        Promise.resolve({
          data: { genes: [...genes].map((gene) => ({ gene, ids: { [database]: [`ID of ${gene}`] } })) },
          requestId: null,
          graphDigest: digest,
        } as unknown as Answer<GenesResponse>),
    };
    return { engine, asked };
  };
  const TOLD = {
    CCC: result("CCC", [[GENE(3), "CCC"]]),
    DDD: result("DDD", [
      [GENE(4), "DDD"],
      [GENE(5), "EEE"],
    ]),
    FFF: result("FFF", [], { certainty: certainty("to_decide", ["symbol_today"], { [GENE(6)]: ["symbol_today"] }) }),
  };

  it("asks for them alone, and puts what is told in their place", async () => {
    const run = listRun(FIVE);
    const { engine, asked } = engineOf(TOLD);
    const told = await toldAgain(run, BOUNDS, signal(), engine);
    expect(asked).toEqual([["CCC", "DDD", "FFF"]]);
    expect([...told.answers.keys()]).toEqual([...run.answers.keys()]);
    const now = { ...run, ...told };
    addsUp(now);
    expect(countsOf([...told.answers.values()], {})).toMatchObject({ one: 3, ties: 1, lost: 1, decide: 2 });
    expect(told.requests).toHaveLength(2);
    // The list before it is as it was: the page and the browser's store tell the two apart.
    expect([...run.answers.values()].filter(isUntold)).toHaveLength(3);
  });

  it("gives an added column the IDs of the genes that are named only now", async () => {
    const more = [{ database: "EntrezGene", ids: new Map([[GENE(3), ["3"]]]) }];
    const { engine } = engineOf(TOLD);
    const told = await toldAgain(listRun(FIVE, { more }), BOUNDS, signal(), engine);
    expect(told.more[0]?.ids.get(GENE(3))).toEqual(["3"]);
    expect(told.more[0]?.ids.get(GENE(6))).toEqual([`ID of ${GENE(6)}`]);
  });

  it("leaves a row as it is that is kept back again, or that is not answered at all", async () => {
    const run = listRun(FIVE);
    const still = {
      ...TOLD,
      CCC: FIVE[2] ?? TOLD.CCC,
      DDD: { ...TOLD.DDD, status: "error" as const, answer_genes: [] },
    };
    const told = await toldAgain(run, BOUNDS, signal(), engineOf(still).engine);
    expect([...told.answers.values()].filter(isUntold).map(({ id }) => id)).toEqual(["CCC", "DDD"]);
    expect(told.answers.get("DDD")).toEqual(run.answers.get("DDD"));
  });

  it("mixes no answers of two builds of the data", async () => {
    await expect(toldAgain(listRun(FIVE), BOUNDS, signal(), engineOf(TOLD, "new").engine)).rejects.toThrow(
      "The server has other data now",
    );
  });

  it("says what is asked, that it is, and that it was in vain", () => {
    const idle = { asking: false, waiting: null, error: null };
    expect(againWords(null, 1)).toBe(
      "A fault of the server kept back how sure 1 answer is. The answers themselves are whole.",
    );
    expect(againWords({ ...idle, asking: true }, 3)).toBe("Asking again for 3 rows…");
    expect(againWords(idle, 3)).toContain("this time either");
  });
});
