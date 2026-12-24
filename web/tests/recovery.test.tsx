// @vitest-environment jsdom
// The one rule of a question that got no answer (lib/recovery.ts): what is waited out, for how long, what ends a wait
// early, and that a view asks again by itself what it says it will.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnexpectedAnswerError, UnreachableError, type AnyRequestError } from "../src/api/client";
import type { ErrorBody } from "../src/api/types";
import { loadStore } from "../src/lib/loadStore";
import { againWords, nextAskOf, planOf, untilAgain, waitsForWords, type Waiting } from "../src/lib/recovery";
import { useAction, useRequest } from "../src/lib/useRequest";

const offline = () => new UnreachableError("offline", null, true);
const refusal = (status: number, body: Partial<ErrorBody>, retryAfter: number | null = null) =>
  new ApiError(status, body as ErrorBody, retryAfter);
const answer = <T,>(data: T) => ({ data, raw: "", requestId: null, serverTiming: null });

const planned = (error: AnyRequestError, nth = 0): Waiting => {
  const plan = planOf(error, nth);
  if (!plan) throw new Error("Nothing is planned.");
  return plan;
};

let heard: (() => void)[] = [];
let online = true;
let visible = true;

beforeEach(() => {
  vi.useFakeTimers();
  heard = [];
  online = visible = true;
  vi.spyOn(loadStore, "readFailed").mockReturnValue(undefined);
  vi.spyOn(loadStore, "onAnswer").mockImplementation((listener) => {
    heard.push(listener);
    return () => {
      heard = heard.filter((one) => one !== listener);
    };
  });
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (visible ? "visible" : "hidden"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const connection = (is: boolean) => {
  online = is;
  window.dispatchEvent(new Event(is ? "online" : "offline"));
};
const page = (seen: boolean) => {
  visible = seen;
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("the plan of a failure", () => {
  const seconds = (error: AnyRequestError) => [0, 1, 2, 3, 4, 5].map((nth) => planOf(error, nth)?.seconds);

  it("waits for longer each time, or first as long as the server names", () => {
    expect(seconds(new UnreachableError("gone"))).toEqual([5, 10, 20, 40, 60, 60]);
    expect(seconds(refusal(503, { code: "server_busy" }, 3))).toEqual([3, 5, 10, 20, 40, 60]);
    expect(seconds(refusal(429, { code: "rate_limited" }, 300))).toEqual([300, 300, 300, 300, 300, 300]);
  });

  it("tells a browser without a network, a server that is away or busy, and the visitor's own share", () => {
    expect(planOf(offline(), 0)).toMatchObject({ why: "offline", until: null });
    expect(planOf(new UnreachableError("gone"), 0)?.why).toBe("gone");
    expect(planOf(refusal(503, { code: "server_busy" }), 0)).toMatchObject({
      why: "busy",
      said: "The server is busy.",
    });
    expect(planOf(refusal(429, { code: "rate_limited", allowance: "search_seconds" }, 5), 0)).toMatchObject({
      why: "share",
      said: "Your share of the server’s search time is used up.",
    });
  });

  it("leaves to the person what no waiting mends, and asks again after a fault only where nobody can press", () => {
    const fault = refusal(500, { code: "internal_error" });
    for (const error of [
      refusal(400, { code: "unknown_release" }),
      refusal(503, { code: "request_budget_exceeded" }, 5),
      fault,
      new UnexpectedAnswerError("of another form", 200),
    ])
      expect(planOf(error, 0)).toBeNull();
    expect([0, 1].map((nth) => planOf(fault, nth, 1)?.seconds)).toEqual([10, undefined]);
  });

  it("is said as it is", () => {
    const words = (error: AnyRequestError) => againWords(planned(error));
    expect(words(offline())).toBe("asked again when the connection returns");
    expect(words(new UnreachableError("gone"))).toBe("asked again in 5 s, or as soon as the server answers");
    expect(words(refusal(503, { code: "server_busy" }, 7))).toBe("asked again in 7 s");
    expect(waitsForWords(planned(offline()))).toBe("Waiting for the connection…");
  });
});

describe("a wait", () => {
  /** Whether the wait after this failure is over. */
  const waitFor = (error: AnyRequestError, nth = 0) => {
    const state = { over: false };
    const leave = new AbortController();
    void untilAgain(planned(error, nth), leave.signal).then(() => {
      state.over = true;
    });
    const over = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      return state.over;
    };
    return { over, leave };
  };

  it("for the connection ends when it returns, not before and not later", async () => {
    connection(false);
    const { over } = waitFor(offline());
    expect(await over(600_000)).toBe(false);
    connection(true);
    expect(await over()).toBe(true);
  });

  it("for a server that was away ends as soon as it answers anything, or the connection or the person returns", async () => {
    for (const sign of [
      () => heard[0]?.(),
      () => {
        connection(true);
      },
      () => {
        page(false);
        page(true);
      },
    ]) {
      const { over } = waitFor(new UnreachableError("gone"), 4);
      expect(await over(6000)).toBe(false);
      sign();
      expect(await over()).toBe(true);
    }
    expect(heard).toHaveLength(0);
  });

  it("for a server that answers everything but this is no shorter than the first step", async () => {
    const { over } = waitFor(new UnreachableError("gone"), 3);
    heard[0]?.();
    expect(await over(4900)).toBe(false);
    expect(await over(200)).toBe(true);
  });

  it("for a busy server is as long as planned, and ends when the page is in view", async () => {
    const { over } = waitFor(refusal(503, { code: "server_busy" }, 5));
    page(false);
    page(true);
    expect(await over(4900)).toBe(false);
    page(false);
    expect(await over(60_000)).toBe(false);
    page(true);
    expect(await over()).toBe(true);
  });

  it("for the visitor's own share ends also while the page is not in view", async () => {
    const { over } = waitFor(refusal(429, { code: "rate_limited", allowance: "searches" }, 5));
    page(false);
    expect(await over(5100)).toBe(true);
  });

  it("ends when nobody waits any more", async () => {
    const { over, leave } = waitFor(offline());
    leave.abort();
    expect(await over()).toBe(true);
    expect(heard).toHaveLength(0);
  });
});

describe("a view's question", () => {
  it("says that it waits, and is asked again by itself when the connection returns", async () => {
    connection(false);
    const load = vi.fn((signal: AbortSignal, fresh: boolean) =>
      online ? Promise.resolve(answer([signal.aborted, fresh])) : Promise.reject(offline()),
    );
    const { result } = renderHook(() => useRequest("A", load));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.state === "failed" && nextAskOf(result.current.error)?.why).toBe("offline");
    await act(async () => {
      connection(true);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current).toMatchObject({ state: "done", answer: { data: [false, true] } });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("asks nothing more once the view has another question", async () => {
    const load = vi.fn((key: string) =>
      key === "A" ? Promise.reject(new UnreachableError("gone")) : Promise.resolve(answer(key)),
    );
    const { rerender } = renderHook(({ k }: { k: string }) => useRequest(k, () => load(k)), {
      initialProps: { k: "A" },
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    rerender({ k: "B" });
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(load.mock.calls.map(([key]) => key)).toEqual(["A", "B"]);
  });
});

describe("a question asked by a press", () => {
  const twice = () => {
    let fails = true;
    const run = vi.fn((signal: AbortSignal, what: string) => {
      const failed = fails;
      fails = false;
      return failed ? Promise.reject(new UnreachableError("gone")) : Promise.resolve(answer([signal.aborted, what]));
    });
    return run;
  };

  it("is asked again by itself, as it was asked", async () => {
    const run = twice();
    const { result } = renderHook(() => useAction(run));
    act(() => {
      result.current.start("both lists");
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.state === "failed" && nextAskOf(result.current.error)?.seconds).toBe(5);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(result.current).toMatchObject({ state: "done", answer: { data: [false, "both lists"] } });
  });

  it("is asked at once by a second press, and not again after it was left", async () => {
    const run = twice();
    const { result } = renderHook(() => useAction(run));
    act(() => {
      result.current.start("one");
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(async () => {
      result.current.retry();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current).toMatchObject({ state: "done", answer: { data: [false, "one"] } });
    const left = twice();
    const other = renderHook(() => useAction(left));
    act(() => {
      other.result.current.start("two");
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    act(() => {
      other.result.current.reset();
    });
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(left).toHaveBeenCalledOnce();
    expect(other.result.current.state).toBe("idle");
  });
});
