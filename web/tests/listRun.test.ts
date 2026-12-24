// The engine of a list: every name answered once, whatever the server does on the way.
import { describe, expect, it } from "vitest";
import { ApiError, UnreachableError, type Answer } from "../src/api/client";
import type { BatchRequest, BatchResponse, ErrorBody, GenesResponse } from "../src/api/types";
import type { Waiting } from "../src/lib/recovery";
import { answeredOf } from "../src/lib/list/outcome";
import { askedOf, bodyOf, convertRest, idsOf, isAuthorityNumber, type Engine, type ListRun } from "../src/lib/list/run";
import { bearer, certainty, gift, had, result } from "./listResults";

const names = (n: number) => Array.from({ length: n }, (_, i) => `GENE${String(i)}`);

function runOf(identifiers: string[]): ListRun {
  return {
    id: "x",
    organism: "homo_sapiens",
    list: { name: null, identifiers, table: null, lines: null },
    ask: { from: 75, to: null, database: null, source: null, inference: true },
    date: null,
    state: "running",
    answers: new Map(),
    answered: 0,
    different: new Set(identifiers).size,
    waiting: null,
    asked: null,
    error: null,
    requests: [],
    searched: 0,
    full: null,
    digest: null,
    to: null,
    at: null,
    chosen: {},
    more: [],
    shown: null,
    adding: null,
    again: null,
    renewed: false,
  };
}

const refusal = (status: number, code: string, retryAfter: number | null = null) =>
  new ApiError(status, { code, message: `It is ${code}.` } as unknown as ErrorBody, retryAfter);

/** A server that answers after `ms` a name, unless `fault` throws. */
function server(
  fault: (names: string[], nth: number) => void = () => undefined,
  { ms = 1, digest = (): string => "d1" } = {},
) {
  const asked: string[][] = [];
  const waits: Waiting[] = [];
  let clock = 0;
  const engine: Engine = {
    now: () => clock,
    wait: (waiting) => {
      waits.push(waiting);
      return Promise.resolve();
    },
    genes: (_, { genes, to_databases: [database = ""] }) =>
      Promise.resolve({
        data: { genes: [...genes].map((gene) => ({ gene, read_as: gene, ids: { [database]: [`ID of ${gene}`] } })) },
        requestId: null,
        graphDigest: "d1",
      } as unknown as Answer<GenesResponse>),
    ask: (_, body: BatchRequest) => {
      const identifiers = [...body.identifiers];
      asked.push(identifiers);
      clock += ms * identifiers.length;
      fault(identifiers, asked.length);
      return Promise.resolve({
        data: { results: identifiers.map((id) => result(id, [["ENSG00000000001.1", id]])) },
        requestId: `r${String(asked.length)}`,
        graphDigest: digest(),
      } as unknown as Answer<BatchResponse>);
    },
  };
  return { engine, asked, waits };
}

const RELEASES = [48, 75, 116];
const convert = (run: ListRun, engine: Engine, bound = 1000, told: ListRun[] = []) =>
  convertRest(
    run,
    { batch: bound, releases: RELEASES, synonyms_until: {} },
    new AbortController().signal,
    (next) => {
      told.push({ ...next });
    },
    engine,
  );

describe("a list on its way", () => {
  it("asks a date of a file in the form the API reads, and answers it under its own name", async () => {
    const { engine, asked } = server();
    const end = await convert(runOf(["TP53", "2016-09-08", "8-Sep"]), engine);
    expect(asked).toEqual([["TP53", "8-Sep", "8-Sep"]]);
    expect([...end.answers.keys()]).toEqual(["TP53", "2016-09-08", "8-Sep"]);
  });

  it("is asked in parts sized by how long they take, each name once, and told as it comes", async () => {
    const quick = server();
    const told: ListRun[] = [];
    const list = [...names(3000), ...names(10)];
    const end = await convert(runOf(list), quick.engine, 1000, told);
    expect(end).toMatchObject({ state: "done", answered: 3000, to: 116, digest: "d1" });
    expect(quick.asked.map((a) => a.length)).toEqual([200, 400, 800, 1000, 600]);
    expect(told.map((t) => t.answered)).toEqual([200, 600, 1400, 2400, 3000, 3000]);
    const slow = server(undefined, { ms: 40 });
    await convert(runOf(names(400)), slow.engine);
    expect(slow.asked.map((a) => a.length)).toEqual([200, 100, 75, 25]);
  });

  it("asks first for the names a person sees first, each beside its copies", async () => {
    const { engine, asked } = server();
    const list = [...names(300), "INS", "INS-1"];
    const order = ["INS-1", "GENE299", "GENE7"];
    await convertRest(
      runOf(list),
      { batch: 1000, releases: RELEASES, synonyms_until: {} },
      new AbortController().signal,
      () => undefined,
      engine,
      order,
    );
    expect(asked[0]?.slice(0, 6)).toEqual(["INS", "INS-1", "GENE299", "GENE7", "GENE0", "GENE1"]);
    expect(new Set(asked.flat()).size).toBe(302);
  });

  it("knows the last release of the data, also where it converts back in time", async () => {
    const { engine } = server();
    const back = result("MEG8", [["ENSG00000225746.8", "MEG8"]], {
      to_release: 90,
      read_at: { first: 90, last: 90 },
      read_at_given: null,
      symbols: { "ENSG00000258399.4": "MIR493HG" },
      certainty: certainty("to_decide", ["named_longest"], { "ENSG00000258399.4": ["named_longest"] }),
      had_by: had(
        bearer("ENSG00000258399", [gift("symbol", [[65, 88]])], ["ENSG00000258399.4"]),
        bearer("ENSG00000225746", [gift("symbol", [[89, 116]])], ["ENSG00000225746.8"]),
      ),
    });
    const ask: Engine["ask"] = () =>
      Promise.resolve({
        data: { results: [back] },
        requestId: null,
        graphDigest: "d1",
      } as unknown as Answer<BatchResponse>);
    const { answers } = await convert(runOf(["MEG8"]), { ...engine, ask });
    const said = answers
      .get("MEG8")
      ?.cautions.map(({ text }) => text)
      .join(" ");
    expect(said).toContain("since release 89");
    expect(said).not.toContain("89 to 116");
  });

  it("waits out a busy and a lost server, longer each time, and never ends for it", async () => {
    const { engine, waits, asked } = server((_, nth) => {
      if (nth <= 3) throw refusal(503, "server_busy", 2);
      if (nth <= 9) throw new UnreachableError("gone");
    });
    const end = await convert(runOf(names(50)), engine);
    expect(end).toMatchObject({ state: "done", answered: 50 });
    expect(asked).toHaveLength(10);
    // The server's own wait first; a wait refused again is longer than it.
    expect(waits.map((w) => w.seconds)).toEqual([2, 5, 10, 40, 60, 60, 60, 60, 60]);
    expect(waits.map((w) => w.why).slice(2, 4)).toEqual(["busy", "gone"]);
  });

  it("takes one silence for a lost connection, and gives a line that stays silent less at once", async () => {
    const silent = new UnreachableError("no answer", null, false, null, true);
    const { engine, asked, waits } = server((_, nth) => {
      if (nth === 2 || (nth >= 4 && nth <= 6)) throw silent;
    });
    const end = await convert(runOf(names(1000)), engine);
    expect(end).toMatchObject({ state: "done", answered: 1000 });
    // The part that was lost is asked again as it was; after the second silence in a row half of it, and so on; the
    // first answer brings the pace back.
    expect(asked.map((a) => a.length)).toEqual([200, 400, 400, 400, 400, 200, 100, 200, 100]);
    expect(waits.map((w) => w.why)).toEqual(["gone", "gone", "gone", "gone"]);
  });

  it("says when its part was asked, and nothing while it waits", async () => {
    const { engine } = server((_, nth) => {
      if (nth === 1) throw new UnreachableError("gone");
    });
    const told: ListRun[] = [];
    await convert(runOf(names(50)), engine, 1000, told);
    expect(told.map((t) => [t.state, t.waiting?.why ?? null, t.asked !== null])).toEqual([
      ["running", "gone", false],
      ["running", null, true],
      ["running", null, true],
      ["done", null, false],
    ]);
  });

  it("asks for less where a request is too much, and finds the one name that cannot be answered", async () => {
    const { engine, asked } = server((ids) => {
      if (ids.length > 60) throw refusal(503, "request_budget_exceeded", 5);
      if (ids.includes("GENE7")) throw refusal(500, "internal_error");
    });
    const end = await convert(runOf(names(200)), engine);
    expect(end).toMatchObject({ state: "done", answered: 200 });
    expect([...end.answers.values()].filter((a) => a.kind === "failed").map((a) => a.id)).toEqual(["GENE7"]);
    expect(asked.length).toBeLessThan(25);
  });

  it("stops at a refusal of what it asks, and goes on from there", async () => {
    let refused = true;
    const { engine } = server((_, nth) => {
      if (nth === 2 && refused) throw refusal(400, "unknown_release");
    });
    const end = await convert(runOf(names(500)), engine);
    expect(end).toMatchObject({ state: "refused", answered: 200 });
    expect(end.error).toBeInstanceOf(ApiError);
    refused = false;
    const more = server();
    expect(await convert({ ...end, state: "running" }, more.engine)).toMatchObject({ state: "done", answered: 500 });
    expect(more.asked.flat()).not.toContain("GENE0");
  });

  it("begins again, once, where the server changes its data on the way", async () => {
    let digest = "d1";
    const { engine, asked } = server(
      (_, nth) => {
        if (nth === 2) digest = "d2";
      },
      { digest: () => digest },
    );
    const end = await convert(runOf(names(500)), engine);
    expect(end).toMatchObject({ state: "done", answered: 500, digest: "d2", renewed: true });
    expect(asked.flat().filter((id) => id === "GENE0")).toHaveLength(2);
  });

  it("keeps an item and its copies in one request, and a group past the bound with the item in each part", async () => {
    const { engine, asked } = server();
    const copies = Array.from({ length: 25 }, (_, i) => `INS-${String(i + 1)}`);
    const end = await convert(runOf([...names(3), "INS", ...copies]), engine, 10);
    expect(end.answered).toBe(29);
    expect(asked.filter((a) => a.some((id) => id.startsWith("INS-"))).every((a) => a.includes("INS"))).toBe(true);
    expect(asked.every((a) => a.length <= 10)).toBe(true);
  });

  it("does nothing more once it is stopped", async () => {
    const controller = new AbortController();
    const { engine, asked } = server(() => {
      controller.abort();
    });
    const end = await convertRest(
      runOf(names(500)),
      { batch: 1000, releases: RELEASES, synonyms_until: {} },
      controller.signal,
      () => undefined,
      engine,
    );
    expect(asked).toHaveLength(1);
    expect(end.answered).toBe(0);
  });
});

describe("a date that no symbol was made into", () => {
  const ask = (known: Record<string, string>) => {
    const asked: string[][] = [];
    const engine: Engine["ask"] = (_, body) => {
      asked.push([...body.identifiers]);
      const results = body.identifiers.map((id) => ({
        ...result(id, [], { status: "not_found" }),
        other_readings: known[id]
          ? [
              {
                graph_id: known[id],
                match: "exact",
                reason: "spreadsheet_date",
                genes: ["ENSG00000184702.22"],
                releases: [],
              },
            ]
          : [],
      }));
      return Promise.resolve({
        data: { results },
        requestId: null,
        graphDigest: "d1",
      } as unknown as Answer<BatchResponse>);
    };
    return { asked, engine };
  };
  const body = (identifiers: string[]) => bodyOf(runOf(identifiers).ask, identifiers, null);

  it("is asked with the releases that its whole list fits, which a part of the list cannot tell", () => {
    const { ask: setting } = runOf([]);
    const fits = (first: number, last: number) => bodyOf(setting, ["TP53"], { range: { first, last } }).list_releases;
    expect([fits(48, 51), fits(75, 75), body(["TP53"]).list_releases]).toEqual(["48-51", 75, null]);
    expect(bodyOf(setting, ["TP53"], { range: null }).list_releases).toBeNull();
  });

  it("is asked as the date that it is in the other calendar, and says so where that one has a symbol", async () => {
    const { asked, engine } = ask({ "Sep-05": "SEPT5", "Mar-01": "MARCH1" });
    const names = ["Aug-01", "Mar-01", "Jun-01", "TP53"];
    const { data } = await askedOf(engine, "homo_sapiens", body(names), new AbortController().signal);
    expect(asked).toEqual([names, ["Sep-05", "Jul-05"]]);
    const rows = data.results.map((result) => answeredOf(result));
    expect(rows.map((row) => row.id)).toEqual(names);
    expect(rows.map((row) => row.readings.map(({ as }) => as))).toEqual([["SEPT5"], ["MARCH1"], [], []]);
    expect(rows.map((row) => row.cautions.map(({ lead }) => lead))).toEqual([
      ["In Excel’s other calendar Sep-05"],
      [],
      [],
      [],
    ]);
  });

  it("asks nothing more of a list without one", async () => {
    const { asked, engine } = ask({ "Mar-01": "MARCH1" });
    await askedOf(engine, "homo_sapiens", body(["Mar-01", "TP53"]), new AbortController().signal);
    expect(asked).toHaveLength(1);
  });
});

describe("a gene's number at its name authority", () => {
  /** What the api answers: a symbol and a gene ID with the gene and its number, a number with its form alone. */
  const GENES: Record<string, { gene: string; number: string }> = {
    BRCA2: { gene: "ENSG00000139618.19", number: "HGNC:1101" },
    // The symbol was given to another gene, which has another number.
    AGAP10: { gene: "ENSG00000230869.1", number: "HGNC:23659" },
  };
  const SYMBOLS: Record<string, string[]> = {
    "HGNC:1101": ["BRCA2"],
    "HGNC:23462": ["AGAP10"],
    "HGNC:7": [],
    "HGNC:8": ["A", "B"],
  };
  const server = () => {
    const asked: BatchRequest[] = [];
    const engine: Engine["ask"] = (_, body) => {
      asked.push(body);
      const results = body.identifiers.map((id) => {
        const found = GENES[id] ?? Object.values(GENES).find(({ gene }) => gene.startsWith(`${id}.`));
        return found
          ? {
              ...result(id, [[found.gene, id]]),
              graph_id: id,
              authority_ids: { [found.gene]: { database: "HGNC", id: found.number } },
            }
          : {
              ...result(id, [], { status: "not_found" }),
              form: SYMBOLS[id] ? { code: "authority_number", identifiers: SYMBOLS[id] } : null,
            };
      });
      return Promise.resolve({
        data: { results },
        requestId: null,
        graphDigest: "d1",
      } as unknown as Answer<BatchResponse>);
    };
    return { asked, engine };
  };
  const signal = new AbortController().signal;

  it("is answered with the gene that has it, whenever the list was written", async () => {
    const { asked, engine } = server();
    const names = ["TP53", "HGNC:1101", "HGNC:23462", "HGNC:7", "HGNC:8"];
    const old = { ...runOf(names).ask, from: 60, to: 100, database: "EntrezGene" };
    const { data } = await askedOf(
      engine,
      "homo_sapiens",
      bodyOf(old, names, { range: { first: 58, last: 62 } }),
      signal,
    );
    expect(
      asked.map(({ identifiers, from_release, to_release, to_database, list_releases }) => [
        identifiers,
        from_release,
        to_release,
        to_database,
        list_releases,
      ]),
    ).toEqual([
      [names, 60, 100, "EntrezGene", "58-62"],
      // The gene is found as it is today, then asked as the list is, but at no release of the list.
      [["BRCA2", "AGAP10"], null, null, null, null],
      [["ENSG00000139618"], null, 100, "EntrezGene", null],
    ]);
    const rows = data.results.map((one) => answeredOf(one));
    expect(rows.map(({ id }) => id)).toEqual(names);
    expect(rows.map(({ best }) => best.map(({ gene, number }) => [gene, number]))).toEqual([
      [],
      [["ENSG00000139618.19", "HGNC:1101"]],
      [],
      [],
      [],
    ]);
    expect(rows[1]?.as).toBe("ENSG00000139618");
  });

  it("is asked no further where the list was said to hold the identifiers of a database", async () => {
    const { asked, engine } = server();
    const body = { ...bodyOf(runOf(["HGNC:1101"]).ask, ["HGNC:1101"], null), from_database: "HGNC Symbol" };
    await askedOf(engine, "homo_sapiens", body, signal);
    expect(asked).toHaveLength(1);
  });

  it("is told by its form, as the API reads it", () => {
    for (const number of [
      "HGNC:1101",
      "hgnc:1101",
      "HGNC 1101",
      "HGNC_1101",
      "HGNC ID: 1101",
      "MGI:98834",
      "MGI:MGI:98834",
    ])
      expect(isAuthorityNumber(number), number).toBe(true);
    for (const text of ["1101", "HGNC", "BRCA2", "OMIM:113705", "LOC1101", "HGNC:BRCA2"])
      expect(isAuthorityNumber(text), text).toBe(false);
  });
});

describe("the IDs of genes beside an answer", () => {
  const of = (database: string | null) => {
    const { engine } = server();
    const rival = "ENSG00000000009.1";
    return convert(
      { ...runOf(["GENE0"]), ask: { ...runOf([]).ask, database } },
      {
        ...engine,
        ask: async (organism, body, signal) => {
          const got = await engine.ask(organism, body, signal);
          const [first] = got.data.results;
          const sure = certainty("to_decide", ["symbol_today"], { [rival]: ["symbol_today"] });
          return { ...got, data: { ...got.data, results: first ? [{ ...first, certainty: sure }] : [] } };
        },
      },
    );
  };

  it("are asked where another database is, so that a person can take such a gene there too", async () => {
    const [row] = [...(await of("EntrezGene")).answers.values()];
    expect(row?.certainty?.rivals[0]?.gene.ids).toEqual(["ID of ENSG00000000009.1"]);
    const [own] = [...(await of(null)).answers.values()];
    expect(own?.certainty?.rivals[0]?.gene.ids).toEqual(["ENSG00000000009.1"]);
  });

  it("are given for every gene of a list, a part at a time, and refused from another build of the data", async () => {
    const { engine, waits } = server();
    const genes = Array.from({ length: 1200 }, (_, i) => `ENSG${String(i)}.1`);
    const run = { ...runOf(["A"]), digest: "d1" };
    const parts: number[] = [];
    let failed = false;
    const flaky: Engine = {
      ...engine,
      genes: (...asked) => {
        if (parts.length === 1 && !failed) {
          failed = true;
          return Promise.reject(new UnreachableError("lost"));
        }
        return engine.genes(...asked);
      },
    };
    const { signal } = new AbortController();
    const { ids } = await idsOf(run, genes, "EntrezGene", signal, flaky, (done) => parts.push(done));
    expect(ids.size).toBe(1200);
    expect(ids.get("ENSG7.1")).toEqual(["ID of ENSG7.1"]);
    expect(parts).toEqual([500, 1000, 1200]);
    expect(waits).toHaveLength(1);
    await expect(idsOf({ ...run, digest: "d0" }, genes, "EntrezGene", signal, engine)).rejects.toThrow(/other data/);
  });
});
