// @vitest-environment jsdom
// A list's follow-up reads (lib/heldReads.ts) end on a server that refuses: one at a time, an answered read kept, a
// refusal that names its wait asked again once, then stated, and nothing more sent until the person asks again. And
// every other read of the site waits out a named refusal once (lib/useRequest.ts planOf).
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError, type Answer } from "../src/api/client";
import { heldSummary, refusalWords, resetHeldReads, useHeldReads, type HeldRead } from "../src/lib/heldReads";
import { planOf } from "../src/lib/useRequest";

afterEach(() => {
  resetHeldReads();
  vi.useRealTimers();
});

const refusal = () =>
  new ApiError(
    429,
    {
      code: "rate_limited",
      message: "Too many requests.",
      argument: null,
      allowed: null,
      details: null,
      request_id: "r",
    },
    0,
  );
const answer = <T,>(data: T): Answer<T> => ({ data, raw: "", requestId: "q", serverTiming: null });

/** Reads whose asks the test answers by hand, in the order they are sent. */
function manual(keys: readonly string[]) {
  const sent: { key: string; resolve: (v: Answer<string>) => void; reject: (e: unknown) => void }[] = [];
  const reads: HeldRead<string>[] = keys.map((key) => ({
    key,
    ask: () =>
      new Promise<Answer<string>>((resolve, reject) => {
        sent.push({ key, resolve, reject });
      }),
  }));
  return { reads, sent };
}

test("reads are sent one at a time, each when the one before it answered", async () => {
  const { reads, sent } = manual(["a", "b", "c"]);
  const { result } = renderHook(() => useHeldReads(reads));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(result.current.states.map((s) => s.state)).toEqual(["asking", "queued", "queued"]);
  act(() => sent[0]?.resolve(answer("A")));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map((s) => s.key)).toEqual(["a", "b"]);
  act(() => sent[1]?.resolve(answer("B")));
  await waitFor(() => expect(sent).toHaveLength(3));
  act(() => sent[2]?.resolve(answer("C")));
  await waitFor(() => expect(heldSummary(result.current.states).state).toBe("done"));
});

test("a refusal is asked again once; refused again, it is stated and nothing more is sent", async () => {
  const asks = vi.fn((key: string) => (key === "b" ? Promise.reject(refusal()) : Promise.resolve(answer(key))));
  const reads: HeldRead<string>[] = ["a", "b", "c", "d"].map((key) => ({ key, ask: () => asks(key) }));
  const { result } = renderHook(() => useHeldReads(reads));
  await waitFor(() =>
    expect(result.current.states.map((s) => s.state)).toEqual(["done", "refused", "stopped", "stopped"]),
  );
  // a once, b twice (its one wait), c and d never: at most two requests a read and none after a second refusal.
  expect(asks.mock.calls.map((c) => c[0])).toEqual(["a", "b", "b"]);
  const summary = heldSummary(result.current.states);
  expect(summary.state).toBe("refused");
  if (summary.state === "refused") expect(refusalWords(summary.error)).toBe("the server refused it (429)");
  // Nothing more is sent by itself.
  await new Promise((r) => setTimeout(r, 50));
  expect(asks).toHaveBeenCalledTimes(3);
  // Try again asks only what is missing: the answered read is kept.
  asks.mockImplementation((key: string) => Promise.resolve(answer(key)));
  act(() => result.current.retry());
  await waitFor(() => expect(heldSummary(result.current.states).state).toBe("done"));
  expect(asks.mock.calls.map((c) => c[0])).toEqual(["a", "b", "b", "b", "c", "d"]);
});

test("a view drawn again reads its answered reads from what is held, without asking", async () => {
  const asks = vi.fn((key: string) => Promise.resolve(answer(key)));
  const reads: HeldRead<string>[] = ["a", "b"].map((key) => ({ key, ask: () => asks(key) }));
  const first = renderHook(() => useHeldReads(reads));
  await waitFor(() => expect(heldSummary(first.result.current.states).state).toBe("done"));
  first.unmount();
  const second = renderHook(() => useHeldReads(reads));
  expect(heldSummary(second.result.current.states).state).toBe("done");
  expect(asks).toHaveBeenCalledTimes(2);
});

test("a read no view shows leaves the queue unsent", async () => {
  const { reads, sent } = manual(["a", "b"]);
  const { unmount } = renderHook(() => useHeldReads(reads));
  await waitFor(() => expect(sent).toHaveLength(1));
  unmount();
  await new Promise((r) => setTimeout(r, 20));
  expect(sent).toHaveLength(1);
});

test("every other read waits out a named refusal once, then waits for the person", () => {
  expect(planOf(refusal(), 1)).toEqual({ by: "wait", seconds: 0 });
  expect(planOf(refusal(), 2)).toBeNull();
});

test("a read both renders of a view hold keeps its state when another read joins them", async () => {
  const { reads, sent } = manual(["a", "b"]);
  const { result, rerender } = renderHook(({ n }: { n: number }) => useHeldReads(reads.slice(0, n)), {
    initialProps: { n: 1 },
  });
  await waitFor(() => expect(sent).toHaveLength(1));
  rerender({ n: 2 });
  await new Promise((r) => setTimeout(r, 20));
  // "a" is not asked again: it is still the one request in flight.
  expect(sent.map((s) => s.key)).toEqual(["a"]);
  act(() => sent[0]?.resolve(answer("A")));
  await waitFor(() => expect(sent.map((s) => s.key)).toEqual(["a", "b"]));
  act(() => sent[1]?.resolve(answer("B")));
  await waitFor(() => expect(heldSummary(result.current.states).state).toBe("done"));
});
