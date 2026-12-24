// @vitest-environment jsdom
// A connection that dies without a word: a request is given up once nothing was heard of it for longer than the server
// takes to answer, by the server's own bounds, and the next one goes on another connection (api/client.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, UnreachableError } from "../src/api/client";
import { fixture } from "./fixtures";

/** The requests sent, each unanswered until the test answers it; one that is given up ends as the browser ends it. */
let sent: { init: RequestInit; answer: (response: Response) => void }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  vi.stubGlobal(
    "fetch",
    (_: string, init: RequestInit) =>
      new Promise<Response>((answer, reject) => {
        sent.push({ init, answer });
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What came of a request after these many ms: null while it is waited for. */
function outcome(request: Promise<unknown>) {
  let end: unknown = null;
  request.then(
    () => (end = "answered"),
    (error: unknown) => (end = error),
  );
  return async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    return end;
  };
}
const json = { "content-type": "application/json", "x-request-id": "r" };
const silent = expect.objectContaining({ name: "UnreachableError", silent: true, offline: false }) as unknown;

describe("a request that nothing is heard of", () => {
  it("is given up once the server's longest wait and work are over, as the server gives them", async () => {
    const after = outcome(api.health());
    expect(await after(39_900)).toBeNull();
    expect(await after(200)).toEqual(silent);
    const limits = JSON.parse(fixture("homo_sapiens", "limits").raw) as Record<string, unknown>;
    const reading = outcome(api.limits());
    sent
      .at(-1)
      ?.answer(new Response(JSON.stringify({ ...limits, queue_seconds: 2, request_seconds: 3 }), { headers: json }));
    expect(await reading(0)).toBe("answered");
    const shorter = outcome(api.health());
    expect(await shorter(9900)).toBeNull();
    expect(await shorter(200)).toEqual(silent);
  });

  it("is given the time its question needs to go up", async () => {
    const identifiers = Array.from({ length: 1000 }, (_, i) => `ENSG${String(i).padStart(11, "0")}`);
    const after = outcome(api.dating("sus_scrofa", { identifiers, each_identifier: true }));
    expect(await after(11_000)).toBeNull();
    expect(await after(3000)).toEqual(silent);
  });

  it("is given up as soon as the browser says that its network is back", async () => {
    const after = outcome(api.health());
    expect(await after(100)).toBeNull();
    window.dispatchEvent(new Event("online"));
    expect(await after(0)).toEqual(silent);
  });

  it("is given up when its answer stops half way, and not while more of it comes", async () => {
    const sends: ReadableStreamDefaultController<Uint8Array>[] = [];
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        sends.push(controller);
      },
    });
    const after = outcome(api.health());
    const { init, answer } = sent.at(-1) ?? {};
    init?.signal?.addEventListener("abort", () => {
      sends[0]?.error(new DOMException("aborted", "AbortError"));
    });
    answer?.(new Response(body, { headers: json }));
    for (const part of ["{", '"status"', ":"]) {
      expect(await after(19_000)).toBeNull();
      sends[0]?.enqueue(new TextEncoder().encode(part));
    }
    expect(await after(19_900)).toBeNull();
    expect(await after(200)).toEqual(silent);
  });

  it("is followed by one on another connection", async () => {
    const modes: (string | undefined)[] = [];
    for (let nth = 0; nth < 3; nth++) {
      const after = outcome(api.health());
      modes.push(sent.at(-1)?.init.credentials);
      expect(await after(60_000)).toBeInstanceOf(UnreachableError);
    }
    expect(modes[1]).not.toBe(modes[0]);
    expect(modes[2]).toBe(modes[0]);
  });
});
