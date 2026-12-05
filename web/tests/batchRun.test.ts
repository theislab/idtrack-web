// @vitest-environment jsdom
// A batch held outside its page: asked with every path and again without them when the server will not send them,
// kept for the session once (never again on a later render), asked again by itself only where waiting is the
// remedy, going on while its page is gone; and the rules read from the answer's paths and the names' lanes.
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnreachableError, type Answer } from "../src/api/client";
import type { BatchRequest, BatchResponse, ConversionResult, NameMatch } from "../src/api/types";
import { decodeFile } from "../src/lib/batchList";
import { exampleKind, exampleSets, exampleWords } from "../src/lib/batchExamples";
import { copyGroups, halves, mergeParts, planParts } from "../src/lib/batchParts";
import { batchRun, cancelBatch, resetBatchRuns, retryBatch, setBatchAsker, startBatch } from "../src/lib/batchRun";
import { batchRows, crossedOf, eventsWords, filterRows, summaryOf } from "../src/lib/batchTable";
import { useFocusMove } from "../src/lib/focus";
import { groupByGene, turnsOf } from "../src/lib/nameGroups";
import { nextAskOf } from "../src/lib/useRequest";
import { readVocabulary } from "../src/lib/vocabulary";
import { conversions, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

const body = (identifiers: string[]): Required<BatchRequest> => ({
  identifiers,
  from_release: null,
  to_release: null,
  to_database: null,
  from_database: null,
  explain: true,
  inference: true,
  read_copies: true,
});

function answerOf(results: ConversionResult[]): Answer<BatchResponse> {
  const args = {
    from_release: null,
    to_release: null,
    to_database: null,
    from_database: null,
    explain: true,
    inference: true,
    read_copies: true,
  };
  const data = { organism: "sus_scrofa", arguments: args, count: results.length, results };
  return { data, raw: JSON.stringify(data), requestId: "r1", serverTiming: "app;dur=1.5" };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const refusal = (status: number, code: string, retryAfter: number | null, argument: string | null = null) =>
  new ApiError(status, { code, message: `${code}.`, request_id: "x", argument } as never, retryAfter);
const results = (JSON.parse(fixture("sus_scrofa", "batch_json").raw) as BatchResponse).results;

beforeEach(() => {
  resetBatchRuns();
  window.sessionStorage.clear();
});
afterEach(() => {
  setBatchAsker(null);
  vi.useRealTimers();
});

describe("a batch's run", () => {
  it("asks with every path, and is kept for the session once", async () => {
    const asked: BatchRequest[] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request);
      return Promise.resolve(answerOf(results));
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    startBatch("sus_scrofa", { ...body(["A"]), explain: false }, null);
    expect(batchRun("sus_scrofa").run.state).toBe("loading");
    await settle();
    expect(asked[0]?.explain).toBe(true);
    const run = batchRun("sus_scrofa");
    expect(run.run.state).toBe("done");
    const writes = () => setItem.mock.calls.filter(([key]) => key.includes("batch.result.sus_scrofa")).length;
    // Not while the answer is drawn: a second after it came, at the browser's next idle moment.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(writes()).toBe(0);
    await vi.waitFor(
      () => {
        expect(writes()).toBe(1);
      },
      { timeout: 6000 },
    );
    // Reading the run again (any later render) writes nothing more.
    for (let i = 0; i < 5; i++) batchRun("sus_scrofa");
    expect(writes()).toBe(1);
    setItem.mockRestore();
  });

  it("asks again without the paths when the server will not send them, and says so", async () => {
    const asked: boolean[] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request.explain);
      if (request.explain)
        return Promise.reject(
          new ApiError(
            422,
            { code: "response_too_large", message: "The answer has 99 bytes.", request_id: "x" } as never,
            null,
          ),
        );
      return Promise.resolve(answerOf(results));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await settle();
    await settle();
    expect(asked).toEqual([true, false]);
    const run = batchRun("sus_scrofa");
    expect(run.run.state).toBe("done");
    expect(run.run.state === "done" ? run.run.request.explain : null).toBe(false);
    expect(run.pathsRefused?.code).toBe("response_too_large");
  });

  it("is asked again by itself when the browser is back online, and never otherwise", async () => {
    let calls = 0;
    setBatchAsker(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new UnreachableError("no answer")) : Promise.resolve(answerOf(results));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await settle();
    const failed = batchRun("sus_scrofa").run;
    expect(failed.state).toBe("failed");
    // Its statement says what will happen (components/ErrorPanel.tsx reads the plan kept with the failure).
    if (failed.state === "failed") expect(nextAskOf(failed.error)).toEqual({ by: "connection" });
    expect(calls).toBe(1);
    window.dispatchEvent(new Event("online"));
    await settle();
    await settle();
    expect(calls).toBe(2);
    expect(batchRun("sus_scrofa").run.state).toBe("done");
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(calls).toBe(2);
  });

  it("keeps a refusal that is no matter of waiting, until the person asks again", async () => {
    let calls = 0;
    setBatchAsker(() => {
      calls += 1;
      return Promise.reject(
        new ApiError(422, { code: "invalid_request", message: "No.", request_id: "x" } as never, null),
      );
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await settle();
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(calls).toBe(1);
    retryBatch("sus_scrofa");
    await settle();
    expect(calls).toBe(2);
  });

  it("asks a refusal that names its wait again once by itself, then leaves it to the person", async () => {
    vi.useFakeTimers();
    let calls = 0;
    setBatchAsker(() => {
      calls += 1;
      return Promise.reject(refusal(503, "server_busy", 2));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(batchRun("sus_scrofa").retry?.state).toBe("waiting");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
    const run = batchRun("sus_scrofa");
    expect(run.run.state).toBe("failed");
    expect(run.retry?.state).toBe("asked");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
  });

  it("asks a rate limit of search seconds again once, never more", async () => {
    vi.useFakeTimers();
    let calls = 0;
    setBatchAsker(() => {
      calls += 1;
      return Promise.reject(refusal(429, "rate_limited", 1));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(2);
  });

  it("waits out a refusal for time with the paths still asked, and asks without them only at the person's word", async () => {
    vi.useFakeTimers();
    const asked: boolean[] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request.explain);
      if (asked.length < 3) return Promise.reject(refusal(503, "request_budget_exceeded", 1));
      return Promise.resolve(answerOf(results));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await vi.advanceTimersByTimeAsync(0);
    // No second request at once: the refusal is about time, not the paths.
    expect(asked).toEqual([true]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toEqual([true, true]);
    expect(batchRun("sus_scrofa").run.state).toBe("failed");
    retryBatch("sus_scrofa", true);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual([true, true, false]);
    const run = batchRun("sus_scrofa");
    expect(run.run.state).toBe("done");
    expect(run.pathsRefused).toEqual({
      code: "request_budget_exceeded",
      message: "request_budget_exceeded.",
      chosen: true,
    });
  });

  it("asks without the paths at once where the refusal names them", async () => {
    const asked: boolean[] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request.explain);
      if (request.explain) return Promise.reject(refusal(503, "request_budget_exceeded", 5, "explain"));
      return Promise.resolve(answerOf(results));
    });
    startBatch("sus_scrofa", body(["A"]), null);
    await settle();
    await settle();
    expect(asked).toEqual([true, false]);
    expect(batchRun("sus_scrofa").pathsRefused?.chosen).toBeUndefined();
  });

  it("asks after a wait only while the tab is shown", async () => {
    vi.useFakeTimers();
    let calls = 0;
    setBatchAsker(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(refusal(503, "server_busy", 1)) : Promise.resolve(answerOf(results));
    });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    startBatch("sus_scrofa", body(["A"]), null);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(1);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(2);
    expect(batchRun("sus_scrofa").run.state).toBe("done");
    visibility.mockRestore();
  });

  it("goes on for its organism while another organism's batch runs", async () => {
    const pending: ((a: Answer<BatchResponse>) => void)[] = [];
    setBatchAsker(() => new Promise((resolve) => pending.push(resolve)));
    startBatch("homo_sapiens", body(["A"]), null);
    startBatch("sus_scrofa", body(["B"]), null);
    pending[0]?.(answerOf(results));
    pending[1]?.(answerOf(results));
    await settle();
    expect(batchRun("homo_sapiens").run.state).toBe("done");
    expect(batchRun("sus_scrofa").run.state).toBe("done");
    expect(batchRun("homo_sapiens").seen).toBe(false);
  });
});

/** The fixture's first result, a stand-in for any identifier's answer. */
function firstResult(): ConversionResult {
  const one = results[0];
  if (!one) throw new Error("the fixture holds no result");
  return one;
}

describe("a list over one request's bound", () => {
  /** An answer of a part: one result per identifier, its query the identifier, from the graph `digest`. */
  const partAnswer = (ids: string[], id: string, digest = "g1"): Answer<BatchResponse> => {
    const one = firstResult();
    const answer = answerOf(ids.map((q) => ({ ...one, query_id: q })));
    return { ...answer, requestId: id, graphDigest: digest };
  };

  it("ties copies into groups through chains, as IDTrack's NUMBERED_SUFFIX does, and never splits a group", () => {
    const list = ["TP53", "BRCA1", "TP53-1", "INS", "TP53-1-2", "INS.2", "X_1", "ENSG1.5", "ENSG1"];
    expect(copyGroups(list)).toEqual([
      ["TP53", "TP53-1", "TP53-1-2"],
      ["BRCA1"],
      ["INS", "INS.2"],
      ["X_1"],
      ["ENSG1.5", "ENSG1"],
    ]);
    const plan = planParts(list, 4);
    expect(plan.parts).toEqual([
      ["TP53", "TP53-1", "TP53-1-2", "BRCA1"],
      ["INS", "INS.2", "X_1"],
      ["ENSG1.5", "ENSG1"],
    ]);
    expect(planParts(list, 2).tooLarge).toEqual(["TP53", "TP53-1", "TP53-1-2"]);
    expect(halves(["A", "A-1", "B", "C"])).toEqual([
      ["A", "A-1"],
      ["B", "C"],
    ]);
    expect(halves(["A", "A-1"])).toBe(null);
  });

  it("puts the parts' answers back in the order of the list", () => {
    const one = firstResult();
    const answer = (ids: string[]) => ({ ...answerOf(ids.map((q) => ({ ...one, query_id: q }))).data });
    const merged = mergeParts(
      [
        { identifiers: ["A", "A-1", "C"], answer: answer(["A", "A-1", "C"]) },
        { identifiers: ["B"], answer: answer(["B"]) },
      ],
      ["A", "B", "A-1", "C"],
    );
    expect(merged.results.map((r) => r.query_id)).toEqual(["A", "B", "A-1", "C"]);
    expect(merged.count).toBe(4);
  });

  it("asks each part in turn without the paths, keeps every request id, and answers in the list's order", async () => {
    const asked: BatchRequest[] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request);
      return Promise.resolve(partAnswer(request.identifiers, `r${String(asked.length)}`));
    });
    startBatch("sus_scrofa", body(["A", "B", "A-1", "C", "D"]), null, { bound: 2 });
    for (let i = 0; i < 6; i++) await settle();
    expect(asked.map((r) => r.identifiers)).toEqual([["A", "A-1"], ["B", "C"], ["D"]]);
    expect(asked.every((r) => !r.explain)).toBe(true);
    const run = batchRun("sus_scrofa");
    expect(run.run.state).toBe("done");
    expect(run.parts?.map((p) => p.requestId)).toEqual(["r1", "r2", "r3"]);
    const done = run.run.state === "done" ? run.run : null;
    expect(done?.answer.data.results.map((r) => r.query_id)).toEqual(["A", "B", "A-1", "C", "D"]);
    expect(JSON.parse(done?.answer.raw ?? "[]")).toHaveLength(3);
  });

  it("refuses an answer of two graphs", async () => {
    let n = 0;
    setBatchAsker((_organism, request) => {
      n += 1;
      return Promise.resolve(partAnswer(request.identifiers, `r${String(n)}`, n === 1 ? "g1" : "g2"));
    });
    startBatch("sus_scrofa", body(["A", "B"]), null, { bound: 1 });
    for (let i = 0; i < 6; i++) await settle();
    const run = batchRun("sus_scrofa").run;
    expect(run.state).toBe("failed");
    expect(run.state === "failed" ? run.error.message : "").toContain("graph changed");
  });

  it("waits out a part's named wait once, then stops; Try again goes on from that part", async () => {
    vi.useFakeTimers();
    const asked: string[][] = [];
    let refuse = 2;
    setBatchAsker((_organism, request) => {
      asked.push(request.identifiers);
      if (request.identifiers[0] === "B" && refuse > 0) {
        refuse -= 1;
        return Promise.reject(refusal(429, "rate_limited", 3));
      }
      return Promise.resolve(partAnswer(request.identifiers, `r${String(asked.length)}`));
    });
    startBatch("sus_scrofa", body(["A", "B", "C"]), null, { bound: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual([["A"], ["B"]]);
    const waiting = batchRun("sus_scrofa").run;
    expect(waiting.state === "loading" ? waiting.progress?.waitUntil : null).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(3_100);
    // Asked again once after the wait, refused again: the run stops there, the first part kept.
    expect(asked).toEqual([["A"], ["B"], ["B"]]);
    const stopped = batchRun("sus_scrofa").run;
    expect(stopped.state).toBe("failed");
    expect(stopped.state === "failed" ? stopped.progress : null).toEqual({ answered: 1, total: 3, waitUntil: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(3);
    retryBatch("sus_scrofa", false, 1);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked.slice(3)).toEqual([["B"], ["C"]]);
    expect(batchRun("sus_scrofa").run.state).toBe("done");
  });

  it("sends a part refused for time again in halves, groups kept whole", async () => {
    vi.useFakeTimers();
    const asked: string[][] = [];
    setBatchAsker((_organism, request) => {
      asked.push(request.identifiers);
      if (request.identifiers.length > 2) return Promise.reject(refusal(503, "request_budget_exceeded", 1));
      return Promise.resolve(partAnswer(request.identifiers, `r${String(asked.length)}`));
    });
    startBatch("sus_scrofa", body(["A", "A-1", "B", "C", "D"]), null, { bound: 4 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.slice(0, 2)).toEqual([
      ["A", "A-1", "B", "C"],
      ["A", "A-1", "B", "C"],
    ]);
    expect(asked.slice(2)).toEqual([["A", "A-1"], ["B", "C"], ["D"]]);
    expect(batchRun("sus_scrofa").run.state).toBe("done");
  });

  it("is cancelled at once and asks nothing more", async () => {
    const asked: string[][] = [];
    const pending: (() => void)[] = [];
    setBatchAsker((_organism, request, signal) => {
      asked.push(request.identifiers);
      return new Promise((resolve, reject) => {
        pending.push(() => {
          resolve(partAnswer(request.identifiers, "r"));
        });
        signal.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    });
    startBatch("sus_scrofa", body(["A", "B", "C"]), null, { bound: 1 });
    await settle();
    pending[0]?.();
    await settle();
    await settle();
    cancelBatch("sus_scrofa");
    await settle();
    const run = batchRun("sus_scrofa").run;
    expect(run.state).toBe("cancelled");
    expect(run.state === "cancelled" ? run.progress.answered : -1).toBe(1);
    expect(asked).toEqual([["A"], ["B"]]);
  });

  it("restores a list in parts kept for the session", async () => {
    setBatchAsker((_organism, request) => Promise.resolve(partAnswer(request.identifiers, "r")));
    startBatch("sus_scrofa", body(["A", "B", "A-1"]), null, { bound: 2 });
    for (let i = 0; i < 6; i++) await settle();
    await vi.waitFor(
      () => {
        expect(window.sessionStorage.length).toBeGreaterThan(0);
      },
      { timeout: 6000 },
    );
    resetBatchRuns();
    const restored = batchRun("sus_scrofa");
    expect(restored.parts).toHaveLength(2);
    expect(restored.run.state === "done" ? restored.run.answer.data.results.map((r) => r.query_id) : []).toEqual([
      "A",
      "B",
      "A-1",
    ]);
  });
});

describe("a view's move of focus", () => {
  it("is the same function at every render", () => {
    const { result, rerender } = renderHook(() => useFocusMove());
    const first = result.current;
    rerender();
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("what the best paths crossed", () => {
  const all = conversions();
  const byName = (name: string) => all.find((c) => c.entry.name === name)?.result;
  it("reads splits, merges, replacements and assembly changes from the steps, in Ensembl's direction", () => {
    const both = byName("convert_step_reason_split_and_merge");
    const replaced = byName("convert_step_reason_replaced");
    const handoff = byName("convert_handoff");
    expect(both && crossedOf(both)?.kinds.has("split")).toBe(true);
    expect(both && crossedOf(both)?.kinds.has("merge")).toBe(true);
    expect(replaced && crossedOf(replaced)?.kinds.has("replaced")).toBe(true);
    expect(handoff && crossedOf(handoff)?.kinds.has("handoff")).toBe(true);
    for (const { result } of all) {
      const crossed = crossedOf(result);
      if (!result.path) expect(crossed).toBeNull();
      for (const e of crossed?.events ?? []) expect(e.old).toBeLessThanOrEqual(e.new);
    }
    // Each step by IDTrack's step reason: a step that both split and merged is one reason, or a split and a merge.
    expect(both ? eventsWords(crossedOf(both)) : "").toMatch(/split_and_merge \d+->\d+|split \d+->\d+; merge \d+->\d+/);
  });

  it("counts every row once per kind, and filters by a kind", () => {
    const rows = batchRows(
      all.map((c) => c.result),
      vocabulary,
    );
    const summary = summaryOf(rows);
    expect(summary.paths).toBe(rows.every((r) => !r.result.candidates.length || r.crossed !== null));
    for (const [kind, n] of summary.crossings) {
      expect(filterRows(rows, { statuses: new Set(), crossings: new Set([kind]) })).toHaveLength(n);
    }
    const either = rows.filter(
      (r) => (r.crossed?.kinds.has("split") ?? false) || (r.crossed?.kinds.has("merge") ?? false),
    ).length;
    expect(summary.splitOrMerge).toBe(either);
    for (const [release, n] of summary.eventRows) {
      expect(n).toBe(rows.filter((r) => r.crossed?.events.some((e) => e.new === release)).length);
    }
  });

  it("names the other genes a converted answer leads to, never the best one", () => {
    const rows = batchRows(
      all.map((c) => c.result),
      vocabulary,
    );
    for (const row of rows) {
      for (const gene of row.otherGenes) expect(row.genes).not.toContain(gene);
      const others = new Set(row.result.candidates.filter((c) => !c.best).map((c) => c.gene));
      if (!row.result.no_target) for (const gene of row.otherGenes) expect(others.has(gene)).toBe(true);
    }
  });
});

describe("a name that becomes a synonym", () => {
  const match = (database: string, synonym: boolean, gene: string, releases: number[]): NameMatch => ({
    name: "SEPT9",
    database,
    synonym,
    gene,
    releases,
  });
  it("turns where the name lane ends the release before its synonym lane begins, in one database only", () => {
    const groups = groupByGene([
      match("HGNC Symbol", false, "ENSG1.17", [90, 91, 92, 93, 94, 95, 96, 97]),
      match("HGNC Symbol", true, "ENSG1.18", [98, 99, 100]),
      match("EntrezGene", true, "ENSG1.18", [98, 99]),
      match("UniProt", false, "ENSG1.17", [90, 91]),
      match("UniProt", true, "ENSG1.18", [95, 96]),
    ]);
    const turns = groups.flatMap(turnsOf);
    expect(turns).toEqual([{ database: "HGNC Symbol", release: 98, version: "ENSG1.18" }]);
  });
});

describe("a file's encoding", () => {
  const utf32 = (text: string, little: boolean) => {
    const codes = [0xfeff, ...Array.from(text, (c) => c.codePointAt(0) ?? 0)];
    const view = new DataView(new ArrayBuffer(codes.length * 4));
    codes.forEach((c, i) => view.setUint32(i * 4, c, little));
    return view.buffer;
  };
  it("reads UTF-32 by its mark, before UTF-16's", () => {
    const le = decodeFile(utf32("INS\nTP53\n", true));
    expect(le).toEqual({ ok: true, text: "INS\nTP53\n", encoding: "UTF-32LE" });
    const be = decodeFile(utf32("Ä1", false));
    expect(be).toEqual({ ok: true, text: "Ä1", encoding: "UTF-32BE" });
    const truncated = decodeFile(utf32("INS", true).slice(0, 10));
    expect(truncated.ok).toBe(false);
  });
});

describe("the examples", () => {
  it("are the Convert page's sets with their settings, each of more than one identifier", () => {
    const showcase = {
      organism: "x",
      content_digest: null,
      checked_on: null,
      cases: [],
      journeys: [
        {
          query: { identifier: "A", from_release: 50, to_release: null, final_database: "HGNC Symbol", explain: true },
        },
        {
          query: { identifier: "B", from_release: 50, to_release: null, final_database: "HGNC Symbol", explain: true },
        },
        { query: { identifier: "C", from_release: 60, to_release: null, final_database: null, explain: true } },
        { query: { identifier: "D", from_release: null, to_release: 48, final_database: null, explain: true } },
        { query: { identifier: "E", from_release: null, to_release: 48, final_database: null, explain: true } },
      ],
    } as never;
    const sets = exampleSets(showcase);
    expect(sets.map((s) => s.identifiers)).toEqual([
      ["A", "B"],
      ["D", "E"],
    ]);
    expect(sets[0] ? exampleWords(sets[0], 115) : "").toBe("read at 50 · to 115 · in HGNC Symbol");
    expect(sets[1] ? exampleWords(sets[1], 115) : "").toBe(
      "read where it holds at the target · to 48 · as Ensembl genes",
    );
  });

  it("names a set by the scheme of its identifiers, and a set of several schemes as identifiers", () => {
    const set = (identifiers: string[]) => ({ identifiers, from: null, to: null, database: null });
    expect(exampleKind(set(["TP53", "SEPT9"]))).toBe("2 names");
    expect(exampleKind(set(["ENSG00000141510.5", "ENSG00000184640"]))).toBe("2 Ensembl gene ids");
    expect(exampleKind(set(["ENSSSCG00000040723.1", "ENSSSCG00000000001"]))).toBe("2 Ensembl gene ids");
    expect(exampleKind(set(["NM_000546.6", "NP_000537"]))).toBe("2 RefSeq accessions");
    expect(exampleKind(set(["P04637", "Q9Y6K9"]))).toBe("2 UniProt accessions");
    expect(exampleKind(set(["TP53", "NM_000546.6", "P04637"]))).toBe("3 identifiers");
  });
});
