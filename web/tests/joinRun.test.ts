// @vitest-environment jsdom
// A join made in one request, and one made in parts (lib/join/run.ts, parts.ts): the pairs of a recorded join, made here
// of the answers of its identifiers one by one, are held to those of IDTrack's report of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnreachableError, type Answer, type AnyRequestError } from "../src/api/client";
import type { BatchResponse, ErrorBody, JoinRequest, JoinResponse, JoinRow } from "../src/api/types";
import { bridgeOf, banksOf } from "../src/lib/join/bridge";
import { NO_BESIDES } from "../src/lib/join/beside";
import { joinPairs, type JoinPairs } from "../src/lib/join/pairs";
import { makeJoin, type JoinBounds, type JoinRun, type JoinServer } from "../src/lib/join/run";
import type { Engine, ListRun } from "../src/lib/list/run";
import { nextAskOf } from "../src/lib/recovery";
import { oneGene, pairsOf, REPORTS, type JoinReport, type Recorded } from "./joinReports";
import { result } from "./listResults";

const BOUNDS: JoinBounds = {
  join: 1000,
  batch: 1000,
  readings: 3000,
  releases: Array.from({ length: 69 }, (_, i) => 48 + i),
  synonyms_until: {},
  digest: "d1",
};

const cells = (text: string) => (text ? text.split(";") : []);

/** An identifier's own answer, as its row of the report holds it. */
function answerOf(row: JoinRow) {
  const [genes, names] = [cells(row.gene), row.symbol.split(";")];
  const [first, last] = row.read_at.split("-").map(Number);
  return {
    ...result(
      row.query,
      genes.map((gene, i) => [gene, names[i] ?? null]),
      {
        status: row.status as "converted",
        route: (row.route || null) as null,
        match: (row.match || null) as null,
        graph_id: row.read_as || null,
      },
    ),
    read_at: first === undefined || !row.read_at ? null : { first, last: last ?? first },
  };
}

/** A server that knows the identifiers of a report. `digests`: of its answers, one after another, the last again. */
function serverOf(report: JoinReport, { digests = ["d1"] }: { digests?: string[] } = {}) {
  const lists: { identifiers: string[]; from: unknown }[] = [];
  const joins: JoinRequest[] = [];
  const refusals: AnyRequestError[] = [];
  const engine: Engine = {
    now: () => 0,
    wait: () => Promise.resolve(),
    genes: () => Promise.reject(new Error("A join asks no gene for its IDs.")),
    ask: (_, body) => {
      lists.push({ identifiers: [...body.identifiers], from: body.from_release });
      // The same name can stand in both lists and be read at another release in each.
      const known = report.table.filter((row) => String(body.from_release) === sideAt(report, row.side));
      return Promise.resolve({
        data: {
          results: body.identifiers.map((id) => {
            const row = known.find((r) => r.query === id);
            if (!row) throw new Error(id);
            return { ...answerOf(row), to_release: report.summary.to_release };
          }),
        },
        requestId: null,
        graphDigest: digests[Math.min(lists.length, digests.length) - 1] ?? null,
      } as unknown as Answer<BatchResponse>);
    },
  };
  const server: JoinServer = {
    engine,
    before: () => Promise.resolve(null),
    join: (_, body) => {
      joins.push(body);
      const refused = refusals.shift();
      if (refused) return Promise.reject(refused);
      return Promise.resolve({ data: { join: report, each_identifier: [] } } as unknown as Answer<JoinResponse>);
    },
  };
  return { server, lists, joins, refusals };
}
const sideAt = (report: JoinReport, side: string) => String(report.summary.sides[side]?.read_at ?? null);

function runOf(report: JoinReport): JoinRun {
  const list = (side: "a" | "b") => report.table.filter((row) => row.side === side).map((row) => row.query);
  const request: JoinRequest = {
    a: list("a"),
    b: list("b"),
    from_release_a: report.summary.sides["a"]?.read_at ?? null,
    from_release_b: report.summary.sides["b"]?.read_at ?? null,
    each_identifier: true,
    certainty: false,
  };
  const own = { name: null, title: null, lines: [], cells: [], columns: [], decimals: "." } as const;
  return {
    id: 1,
    organism: "homo_sapiens",
    asked: { request, dates: { a: null, b: null }, own: { a: own, b: own }, besides: NO_BESIDES },
    parts: null,
    state: "running",
    error: null,
    answer: null,
    at: null,
    more: [],
    moreReferences: null,
    pairing: "known",
  };
}
const ask = (
  run: JoinRun,
  server: JoinServer,
  bounds: Partial<JoinBounds> = {},
  signal = new AbortController().signal,
) => makeJoin(run, { ...BOUNDS, ...bounds }, signal, () => undefined, server);

function partsOf(run: JoinRun) {
  if (run.answer?.made !== "parts") throw new Error(`${run.state} ${run.error?.message ?? ""}`);
  return run.answer;
}

/** What is said of a pair, but the lives of its identifiers. */
const said = ({ pairs, alone, genes, exact }: JoinPairs) => ({
  pairs: pairs.map((p) => [
    p.key,
    p.meeting,
    p.ground,
    ...[p.a, p.b].flatMap((f) => [f.genes, f.symbol, f.status, f.readAt, f.reportClass === "merged_in_list"]),
  ]),
  alone: [alone.a, alone.b].map((list) => list.map((f) => [f.key, f.status])),
  genes,
  exact,
});

describe("a join made in parts", () => {
  it.each(["names", "mixed", "ids_and_names", "nothing_shared", "ids"] as Recorded[])(
    "pairs the rows of the recorded join %s as IDTrack's report does",
    async (name) => {
      const { server, lists } = serverOf(REPORTS[name]);
      const { rows, each } = partsOf(await ask(runOf(REPORTS[name]), server, { join: 0 }));
      expect(said(joinPairs(rows, each))).toEqual(said(pairsOf(name)));
      expect(lists.length).toBeGreaterThan(0);
    },
  );

  it("is made where the lists are too long for one request, or the server says that they are too much", async () => {
    const whole = serverOf(REPORTS.names);
    expect((await ask(runOf(REPORTS.names), whole.server)).answer?.made).toBe("whole");
    expect(whole.lists).toEqual([]);
    const long = serverOf(REPORTS.names);
    expect((await ask(runOf(REPORTS.names), long.server, { join: 19 })).answer).toMatchObject({
      made: "parts",
      why: "long",
    });
    // A request takes no gene chosen in a tie: each list is converted then, and the choice stands in its rows.
    const run = runOf(REPORTS.names);
    const [row] = REPORTS.names.table;
    const picked = { ...run, asked: { ...run.asked, chosen: { a: { [row?.query ?? ""]: row?.gene ?? "" } } } };
    expect((await ask(picked, serverOf(REPORTS.names).server)).answer).toMatchObject({ made: "parts", why: "chosen" });
    // Nor does it read the number of a gene at its name authority, which a list does.
    const [first, ...others] = REPORTS.names.table;
    if (!first) throw new Error("no row");
    const numbered = { ...REPORTS.names, table: [{ ...first, query: "HGNC:1101" }, ...others] };
    const { server, joins } = serverOf(numbered);
    expect((await ask(runOf(numbered), server)).answer).toMatchObject({ made: "parts", why: "numbers" });
    expect(joins.every(({ a, b }) => a.length + b.length < numbered.table.length)).toBe(true);
    // Only the lives of what is drawn are asked of the server's join.
    expect(long.joins.map(({ each_identifier }) => each_identifier)).toEqual([true]);
    const refusal = (status: number, code: string) =>
      new ApiError(status, { code, message: "" } as unknown as ErrorBody, null);
    for (const error of [refusal(413, "too_many_readings"), refusal(503, "request_budget_exceeded")]) {
      const refusing = serverOf(REPORTS.names);
      refusing.refusals.push(error);
      expect((await ask(runOf(REPORTS.names), refusing.server)).answer).toMatchObject({ made: "parts", why: "much" });
    }
    const failing = serverOf(REPORTS.names);
    failing.refusals.push(refusal(500, "internal_error"));
    expect(await ask(runOf(REPORTS.names), failing.server)).toMatchObject({ state: "failed", parts: null });
  });

  it("does not convert again a list that this browser has converted, asked the same of the same data", async () => {
    const { server, lists } = serverOf(REPORTS.names);
    let first = null as ListRun | null;
    await makeJoin(
      runOf(REPORTS.names),
      { ...BOUNDS, join: 1 },
      new AbortController().signal,
      (run) => {
        first = run.parts?.a.state === "done" ? run.parts.a : first;
      },
      server,
    );
    const converted = lists.splice(0);
    const asked: unknown[] = [];
    const again = await ask(
      runOf(REPORTS.names),
      {
        ...server,
        before: (organism, identifiers, { from }, digest) => {
          asked.push([organism, identifiers.length, from, digest]);
          return Promise.resolve(asked.length === 1 ? first : null);
        },
      },
      { join: 1 },
    );
    expect(partsOf(again).made).toBe("parts");
    expect(asked).toEqual([
      ["homo_sapiens", 20, "75", "d1"],
      ["homo_sapiens", 20, "98", "d1"],
    ]);
    expect(lists.length).toBeLessThan(converted.length);
    expect(lists.every(({ from }) => from === "98")).toBe(true);
  });

  it("asks the lives of the identifiers it draws, and is answered without them", async () => {
    const { server, joins, refusals } = serverOf(REPORTS.names);
    refusals.push(new ApiError(500, { code: "internal_error", message: "" } as unknown as ErrorBody, null));
    const { rows, drawn, each } = partsOf(await ask(runOf(REPORTS.names), server, { join: 19 }));
    expect(each).toEqual([]);
    const { pairs } = joinPairs(rows, each);
    const history = pairs.filter((p) => p.meeting === "history");
    expect(history.every((p) => drawn.has(p.key))).toBe(true);
    expect(joins[0]?.a).toEqual(expect.arrayContaining(history.slice(0, 5).map((p) => p.a.query)));
    expect(joins[0]).toMatchObject({ from_release_a: "75", each_identifier: true });
  });

  it("draws no more lines than the server tells the lives of, and counts the others", async () => {
    const { server } = serverOf(REPORTS.names);
    const { rows, drawn } = partsOf(await ask(runOf(REPORTS.names), server, { join: 1, readings: 6 }));
    const joined = joinPairs(rows, null);
    const banks = banksOf(rows.summary, BOUNDS.releases);
    const [all, some] = [bridgeOf(joined, banks), bridgeOf(joined, banks, drawn)];
    const linesOf = ({ knots }: typeof all) => knots.reduce((n, knot) => n + knot.rows.length, 0);
    expect(linesOf(some)).toBe(3);
    expect(some.more).toBe(linesOf(all) - 3);
    expect(all.more).toBe(0);
    // A gene that hundreds of rows name would fill the plate alone: it is left to the file.
    const many = oneGene(REPORTS.names, 20);
    const one = partsOf(await ask(runOf(many), serverOf(many).server, { join: 1 }));
    expect(one.drawn.size).toBe(0);
  });

  it("goes on where it was stopped, and says what the server refuses", async () => {
    const controller = new AbortController();
    const { server, lists } = serverOf(REPORTS.names);
    let last = runOf(REPORTS.names);
    await makeJoin(
      last,
      { ...BOUNDS, join: 1, batch: 5 },
      controller.signal,
      (run) => {
        last = run;
        if (run.parts?.a.answered === 10) controller.abort();
      },
      server,
    );
    expect(last.parts?.a.answered).toBe(10);
    const before = lists.length;
    const { answer } = await ask({ ...last, state: "running" }, server, { join: 1, batch: 5 });
    expect(answer?.made).toBe("parts");
    expect(lists.slice(before).flatMap(({ identifiers }) => identifiers)).toHaveLength(30);

    const refusing: JoinServer = {
      ...server,
      engine: {
        now: () => 0,
        wait: () => Promise.resolve(),
        genes: () => Promise.reject(new Error("A join asks no gene for its IDs.")),
        ask: () =>
          Promise.reject(new ApiError(422, { code: "unknown_release", message: "" } as unknown as ErrorBody, null)),
      },
    };
    expect(await ask(runOf(REPORTS.names), refusing, { join: 1 })).toMatchObject({
      state: "failed",
      error: { status: 422 },
    });
  });

  it("reads both lists from one build of the data", async () => {
    const changed = serverOf(REPORTS.names, { digests: ["d1", "d2"] });
    expect(partsOf(await ask(runOf(REPORTS.names), changed.server, { join: 1 })).digest).toBe("d2");
    expect(changed.lists).toHaveLength(3);
    const changing = serverOf(REPORTS.names, { digests: ["d1", "d2", "d3"] });
    expect((await ask(runOf(REPORTS.names), changing.server, { join: 1 })).error?.message).toMatch(/changed its data/);
  });
});

describe("a join that gets no answer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Make a join, and what it told on the way: its state, whether it goes on by itself, and why its lists wait. */
  async function told(server: JoinServer, bounds: Partial<JoinBounds> = {}) {
    const states: string[] = [];
    const end = makeJoin(
      runOf(REPORTS.names),
      { ...BOUNDS, ...bounds },
      new AbortController().signal,
      ({ state, error, parts }) => {
        const why = parts?.a.waiting ?? parts?.b.waiting ?? (error && nextAskOf(error));
        const now = why ? `${state}, ${why.why}` : state;
        if (states.at(-1) !== now) states.push(now);
      },
      server,
    );
    await vi.advanceTimersByTimeAsync(120_000);
    return { states, end: await end };
  }
  const busy = () => new ApiError(503, { code: "server_busy", message: "" } as unknown as ErrorBody, 3);
  const silent = () => new UnreachableError("silent", null, false, null, true);

  it("fails with a plan, and is asked again by it", async () => {
    const { server, joins, refusals } = serverOf(REPORTS.names);
    refusals.push(busy(), silent());
    const { states, end } = await told(server);
    expect(states).toEqual(["failed, busy", "running, busy", "failed, gone", "running, gone", "done"]);
    expect(end.answer?.made).toBe("whole");
    expect(joins).toHaveLength(3);
  });

  it("waits for the lives of what it draws as for the rest", async () => {
    const { server, joins, refusals } = serverOf(REPORTS.names);
    refusals.push(busy());
    const { states, end } = await told(server, { join: 19 });
    expect(states).toEqual(["running", "running, busy", "running", "done"]);
    expect(end.answer?.made).toBe("parts");
    expect(joins).toHaveLength(2);
  });
});
