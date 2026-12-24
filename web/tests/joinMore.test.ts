// @vitest-environment jsdom
// The lists of a join after the first two (lib/join/more.ts): each is converted once and to what the two were, with the
// genes chosen in its ties, and the join is made when all of them are answered and paired.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, type Answer } from "../src/api/client";
import type { BatchRequest, BatchResponse, JoinRequest, JoinResponse } from "../src/api/types";
import { NO_BESIDES } from "../src/lib/join/beside";
import { joinMany, outsideLeft, type ManyRow } from "../src/lib/join/many";
import {
  addedOf,
  goOnWithAll,
  leaveAll,
  listsOf,
  referencesIn,
  removeList,
  stageOf,
  stopAll,
  type GivenList,
} from "../src/lib/join/more";
import { ownOf } from "../src/lib/join/own";
import { joinOf, startJoin, type JoinBounds } from "../src/lib/join/run";
import { readList } from "../src/lib/list/read";
import { takenOf } from "../src/lib/list/taken";
import { REPORTS } from "./joinReports";
import { certainty, result } from "./listResults";

const HUMAN = "homo_sapiens";
const BOUNDS: JoinBounds = {
  join: 1000,
  batch: 1000,
  readings: 3000,
  releases: [75, 98, 116],
  synonyms_until: {},
  digest: "d1",
};
const report = REPORTS.names;
const { to_release: to } = report.summary;
const listed = (side: string) => report.table.filter((row) => row.side === side);
const ofB = (query: string) => listed("b").find((row) => row.query === query);

let digest = "d1";
const asked: BatchRequest[] = [];
beforeEach(() => {
  digest = "d1";
  asked.length = 0;
  vi.spyOn(api, "join").mockImplementation(() =>
    Promise.resolve({
      data: { join: { ...report, provenance: { ...report.provenance, graph_digest: "d1" } }, each_identifier: [] },
    } as unknown as Answer<JoinResponse>),
  );
  vi.spyOn(api, "batch").mockImplementation((_, body) => {
    asked.push(body);
    return Promise.resolve({
      data: { results: body.identifiers.map((id) => ({ ...answer(id), to_release: to })) },
      requestId: null,
      graphDigest: digest,
    } as unknown as Answer<BatchResponse>);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** What the server answers of an identifier of list B, of a tie, and of one it does not hold. */
function answer(id: string) {
  const row = ofB(id);
  const genes =
    id === "TIE"
      ? listed("b")
          .slice(0, 2)
          .map((r) => r.gene)
      : row?.gene
        ? [row.gene]
        : [];
  return result(
    id,
    genes.map((gene) => [gene, "S"]),
    { status: genes.length > 1 ? "tie" : genes.length ? "converted" : "not_found" },
  );
}

const given = (text: string) => {
  const reading = readList(text);
  return { own: ownOf(reading, "c.txt"), list: takenOf(reading, "c.txt"), from: 98, date: null };
};
const begin = (request: Partial<JoinRequest> = {}, more: readonly GivenList[] = []) => {
  const lists = { a: listed("a").map((r) => r.query), b: listed("b").map((r) => r.query) };
  const whole = {
    ...lists,
    from_release_a: null,
    from_release_b: null,
    each_identifier: true,
    certainty: false,
    ...request,
  };
  startJoin(
    HUMAN,
    {
      request: whole,
      dates: { a: null, b: null },
      own: { a: ownOf(readList(lists.a.join("\n"))), b: ownOf(readList(lists.b.join("\n"))) },
      besides: NO_BESIDES,
    },
    BOUNDS,
    { more: more.map((one) => addedOf(HUMAN, whole, one)) },
  );
};
const stage = () => {
  const run = joinOf(HUMAN);
  return run && stageOf(run).state;
};
const finished = () =>
  vi.waitFor(() => {
    expect(stage()).toBe("done");
  });
const join = async (request?: Partial<JoinRequest>, more?: readonly GivenList[]) => {
  begin(request, more);
  await finished();
};
const joined = (): readonly ManyRow[] => {
  const run = joinOf(HUMAN);
  if (!run) throw new Error("no join");
  return joinMany(listsOf(run), referencesIn(run)).rows;
};
const inAll = () => joined().filter(({ kind, lists }) => kind === "gene" && lists === 3).length;

/** The first names of list B whose genes list A has too. */
const common = () =>
  joinMany([...listsOf({ asked: joinOf(HUMAN)?.asked as never, answer: joinOf(HUMAN)?.answer ?? null, more: [] })])
    .rows.filter((row) => row.lists === 2 && row.kind === "gene" && row.by[1]?.[0]?.genes.length === 1)
    .flatMap((row) => row.by[1]?.[0]?.query ?? []);

describe("a list that follows the first two of a join", () => {
  it("is converted alone, to what the two were converted to, and counted with them", async () => {
    await join({ to_release: to });
    const names = common().slice(0, 3);
    const third = given(["NOWHERE", ...names].join("\n"));
    await join({ to_release: to }, [third]);
    expect(asked.map(({ identifiers, from_release, to_release }) => [identifiers, from_release, to_release])).toEqual([
      [["NOWHERE", ...names], 98, to],
    ]);
    expect(inAll()).toBe(3);
    // The first two were not asked again, nor is any list that is joined again as it was; for another release all are.
    expect(api.join).toHaveBeenCalledTimes(1);
    await join({ to_release: to }, [third, given(names.slice(0, 2).join("\n"))]);
    expect([vi.mocked(api.join).mock.calls.length, asked.length, joinOf(HUMAN)?.more.length]).toEqual([1, 2, 2]);
    await join({ to_release: 100 }, [third]);
    expect(api.join).toHaveBeenCalledTimes(2);
    expect(asked.map((body) => body.to_release)).toEqual([to, to, 100]);
    removeList(HUMAN, joinOf(HUMAN)?.more[0]?.run.id ?? "", BOUNDS);
    expect(joinOf(HUMAN)).toMatchObject({ more: [], pairing: "known" });
  });

  it("keeps the gene chosen in its tie, also where it is converted again", async () => {
    const reading = readList("name\tn\nTIE\t1");
    const genes = listed("b")
      .slice(0, 2)
      .map((r) => r.gene);
    const chosen = { TIE: genes[1] ?? "" };
    const list = { own: ownOf(reading, "old.tsv"), list: takenOf(reading, "old.tsv"), from: null, date: null };
    const genesOfC = () =>
      joined()
        .filter((row) => row.by[2]?.length)
        .map((row) => row.genes);
    await join({}, [{ ...list, chosen }]);
    expect(genesOfC()).toEqual([[genes[1]]]);
    expect(joinOf(HUMAN)?.more[0]?.own).toMatchObject({ name: "old.tsv", title: "name", cells: ["TIE"], lines: [2] });
    await join({}, [list]);
    expect(asked).toHaveLength(2);
    expect(genesOfC().flat().sort()).toEqual([...genes].sort());
  });

  /** A list C with `id`, the ID of a copy, on a haplotype, of a gene of list A; `reference`: what is told of its
   *  symbol. */
  const withCopy = (id: string, reference: () => Promise<Answer<BatchResponse>>) => {
    const gene = listed("a").find((row) => row.gene && !row.gene.includes(";"))?.gene ?? "";
    vi.mocked(api.batch).mockImplementation((_, body) => {
      if (body.identifiers.includes("COPIED")) return reference();
      const notes = [{ code: "outside_reference", tone: "warning", text: "", genes: [], releases: [] }] as never;
      const copy = result(id, [[id, "COPIED"]], {
        notes,
        certainty: certainty("noted", ["note"]),
      });
      return Promise.resolve({ data: { results: [{ ...copy, to_release: to }] }, graphDigest: "d1" } as never);
    });
    begin({}, [given(id)]);
    return gene;
  };
  const holdingC = () => joined().find((row) => row.by[2]?.length);

  it("finishes the join only once its genes outside the reference sequence are paired", async () => {
    let tell: (answer: Answer<BatchResponse>) => void = () => undefined;
    const reference = new Promise<Answer<BatchResponse>>((done) => {
      tell = done;
    });
    const gene = withCopy("ENSG_COPY1", () => reference);
    await vi.waitFor(() => {
      expect(joinOf(HUMAN)?.more[0]?.run.state).toBe("done");
    });
    expect([joinOf(HUMAN)?.pairing, stage()]).toEqual(["asked", "running"]);
    const told = { ...result("COPIED", [[gene, "COPIED"]]), alternative_locus_genes: ["ENSG_COPY1"], to_release: to };
    tell({ data: { results: [told] }, graphDigest: "d1" } as never);
    await finished();
    expect(joinOf(HUMAN)?.pairing).toBe("known");
    expect(holdingC()).toMatchObject({ genes: [gene] });
    expect(holdingC()?.lists).toBeGreaterThan(1);
  });

  it("says that genes could not be paired where the reference sequence could not be asked", async () => {
    withCopy("ENSG_COPY2", () =>
      Promise.reject(new ApiError(400, { code: "bad_request", message: "No.", request_id: "r1" } as never, null)),
    );
    await finished();
    expect(holdingC()?.lists).toBe(1);
    const run = joinOf(HUMAN);
    if (!run) throw new Error("no join");
    expect(run.pairing).toBe("unknown");
    expect(outsideLeft(listsOf(run), referencesIn(run)).map(({ query }) => query)).toEqual(["ENSG_COPY2"]);
  });

  it("is refused where the server has other data by now, and then every list is read anew", async () => {
    await join();
    const names = common().slice(0, 2).join("\n");
    vi.mocked(api.join).mockClear();
    digest = "d2";
    begin({}, [given(names)]);
    await vi.waitFor(() => {
      expect(stage()).toBe("failed");
    });
    const run = joinOf(HUMAN);
    expect(run?.more[0]?.run).toMatchObject({ state: "refused", answered: 0 });
    expect(run && stageOf(run).error?.message).toContain("The server has other data now.");
    expect(api.join).not.toHaveBeenCalled();
    digest = "d1";
    goOnWithAll(HUMAN, BOUNDS);
    await finished();
    expect(api.join).toHaveBeenCalledTimes(1);
    expect(inAll()).toBe(2);
  });

  it("is stopped with the join, and gone on with", async () => {
    await join();
    const names = common().slice(0, 2).join("\n");
    const answers = vi.mocked(api.batch).getMockImplementation();
    vi.mocked(api.batch).mockImplementation(() => new Promise(() => undefined));
    begin({}, [given(names)]);
    await vi.waitFor(() => {
      expect(joinOf(HUMAN)?.more[0]?.run.state).toBe("running");
    });
    stopAll(HUMAN);
    expect(stage()).toBe("stopped");
    vi.mocked(api.batch).mockImplementation(answers ?? (() => Promise.reject(new Error("no answers"))));
    goOnWithAll(HUMAN, BOUNDS);
    await finished();
    expect(inAll()).toBe(2);
    // Other lists in the form leave a join that is done where it is, and drop one that is not.
    const id = joinOf(HUMAN)?.id;
    leaveAll(HUMAN);
    expect(joinOf(HUMAN)?.id).toBe(id);
    vi.mocked(api.batch).mockImplementation(() => new Promise(() => undefined));
    begin({}, [given(`${names}\nNOWHERE`)]);
    leaveAll(HUMAN);
    expect(joinOf(HUMAN)).toBeNull();
  });
});
