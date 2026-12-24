// @vitest-environment jsdom
// A list whose server went away goes on as soon as the server answers anything, a list whose server is busy when its
// wait is over: the waits of the page itself, not of a test's engine.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, UnreachableError, type Answer } from "../src/api/client";
import type { BatchResponse, ErrorBody } from "../src/api/types";
import { leaveRun, setKeeper, startRun } from "../src/lib/list/run";
import { loadStore } from "../src/lib/loadStore";
import { result } from "./listResults";

const PIG = "sus_scrofa";
const list = { name: null, identifiers: ["A"], table: null, lines: null };
const ask = { from: null, to: null, database: null, source: null, inference: true };
const answer = {
  data: { results: [result("A", [["ENSSSCG00000000001.1", "A"]])] },
  requestId: "r1",
  graphDigest: "d1",
} as unknown as Answer<BatchResponse>;

const BOUNDS = { batch: 1000, releases: [98, 116], synonyms_until: {} };

/** Start a list whose first request fails so; what the page then listens to, and how often it has asked. */
async function failing(error: Error) {
  const heard: (() => void)[] = [];
  const unheard = vi.fn();
  vi.spyOn(loadStore, "onAnswer").mockImplementation((listener) => {
    heard.push(listener);
    return unheard;
  });
  const monitor = vi.spyOn(loadStore, "readFailed").mockReturnValue(undefined);
  const batch = vi.spyOn(api, "batch").mockRejectedValueOnce(error).mockResolvedValue(answer);
  startRun(PIG, list, ask, null, BOUNDS);
  await vi.advanceTimersByTimeAsync(0);
  return { heard, unheard, monitor, batch };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  leaveRun(PIG);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the waits of a list", () => {
  it("writes down each part of its answers as it comes", async () => {
    const written: [number, string][] = [];
    setKeeper((run) => {
      written.push([run.answered, run.state]);
    });
    const both = { ...list, identifiers: Array.from({ length: 900 }, (_, i) => `GENE${String(i)}`) };
    const answered = (ids: readonly string[]) =>
      ({
        ...answer,
        data: { results: ids.map((id) => result(id, [["ENSSSCG00000000001.1", id]])) },
      }) as unknown as Answer<BatchResponse>;
    vi.spyOn(api, "batch")
      .mockImplementationOnce((_, { identifiers }) => Promise.resolve(answered(identifiers)))
      .mockImplementationOnce((_, { identifiers }) => Promise.resolve(answered(identifiers)))
      .mockRejectedValueOnce(new UnreachableError("offline", null, true));
    startRun(PIG, both, ask, null, BOUNDS);
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toEqual([
      [0, "running"],
      [200, "running"],
      [600, "running"],
    ]);
    setKeeper(() => undefined);
  });

  it("ends the wait for a server that went away when the server answers the monitor, which is asked at once", async () => {
    const { heard, unheard, monitor, batch } = await failing(new UnreachableError("no answer", 503));
    expect(monitor).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(batch).toHaveBeenCalledOnce();
    heard[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(batch).toHaveBeenCalledTimes(2);
    expect(unheard).toHaveBeenCalledOnce();
  });

  it("waits a busy server's time out, whatever the server answers meanwhile", async () => {
    const busy = { code: "server_busy", message: "Busy." } as unknown as ErrorBody;
    const { heard, monitor, batch } = await failing(new ApiError(503, busy, 5));
    expect([heard.length, monitor.mock.calls.length]).toEqual([0, 0]);
    await vi.advanceTimersByTimeAsync(4500);
    expect(batch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(batch).toHaveBeenCalledTimes(2);
  });
});
