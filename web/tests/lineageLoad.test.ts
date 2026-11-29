// @vitest-environment jsdom
// Every wait for a layout of the lineages ends: a worker that never answers is stopped within its bound and the page
// lays the answer out itself; an answer no longer wanted makes no worker.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineagesResponse } from "../src/api/types";
import { layoutLineages } from "../src/lib/explore/lineageLayout";

const body: LineagesResponse = {
  organism: "sus_scrofa",
  content_digest: "0".repeat(64),
  releases: [10, 11, 12, 13],
  genes: 5,
  families: 3,
  focus_families: 1,
  ids: ["A", "B", "C", "D"],
  family_starts: [0, 2, 3],
  active: [[[10, 11]], [[12, 13]], [[10, 13]], [[11, 13]]],
  versions: [[11], [], [12, 13], []],
  edges: [[0, 1, 11, 12, 0.9]],
};

vi.mock("../src/lib/explore/lineageWorker.ts?worker&url", () => ({ default: "/assets/lineageWorker.js" }));
vi.mock("../src/api/client", () => ({
  api: {
    lineages: () =>
      Promise.resolve({ data: body, raw: JSON.stringify(body), requestId: null, serverTiming: null }),
    lineageOf: () => Promise.reject(new Error("not asked")),
  },
}));

/** A worker that loads and never answers, as a page.route stub would serve it. */
class SilentWorker {
  static made = 0;
  static stopped = 0;
  constructor() {
    SilentWorker.made++;
  }
  addEventListener(): void {
    // It listens, and never answers.
  }
  postMessage(): void {
    // The ask is taken, and nothing comes back.
  }
  terminate(): void {
    SilentWorker.stopped++;
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  SilentWorker.made = 0;
  SilentWorker.stopped = 0;
});

describe("the lineages' loader", () => {
  it("stops a worker that never answers within its bound and lays the answer out on the page", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", SilentWorker);
    const { loadLineageLayout, workerBound } = await import("../src/lib/explore/lineageLoad");
    let settled = false;
    const laid = loadLineageLayout("sus_scrofa", 4000, [], new AbortController().signal, false).then((a) => {
      settled = true;
      return a;
    });
    await vi.advanceTimersByTimeAsync(workerBound(JSON.stringify(body).length) - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    const answer = await laid;
    expect(SilentWorker.made).toBe(1);
    expect(SilentWorker.stopped).toBe(1);
    expect(answer.data.ids).toEqual(layoutLineages(body).ids);
    expect([...answer.data.top]).toEqual([...layoutLineages(body).top]);
    // The bound: 8 s up to a million characters, and as much again for each million more.
    expect(workerBound(10)).toBe(8000);
    expect(workerBound(3_000_000)).toBe(24_000);
  });

  it("makes no worker for an answer no longer wanted", async () => {
    vi.stubGlobal("Worker", SilentWorker);
    const { loadLineageLayout } = await import("../src/lib/explore/lineageLoad");
    const stop = new AbortController();
    stop.abort();
    await expect(loadLineageLayout("sus_scrofa", 4000, [], stop.signal, false)).rejects.toThrow();
    expect(SilentWorker.made).toBe(0);
  });
});
