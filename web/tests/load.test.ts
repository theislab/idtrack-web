// The server's load: its state rule and the words of it, how long an answer takes, and when the page asks /status (every
// 5 s while the card is open, every 15 s else, never while the tab is hidden).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnexpectedAnswerError, UnreachableError, type Answer } from "../src/api/client";
import type { StatusResponse } from "../src/api/types";
import {
  answerTimes,
  BUSY_SHARE,
  CLOSED_INTERVAL_MS,
  isStale,
  LATE_MS,
  loadState,
  type LoadState,
  MEMORY_SHARE,
  memoryShare,
  monitorState,
  occupancy,
  OPEN_INTERVAL_MS,
  SAVING_INTERVAL_MS,
  STATE_SENTENCES,
  STATE_WORDS,
  stateSentence,
  STATUS_TIMEOUT_MS,
  workWaiting,
} from "../src/lib/load";
import { KNOCK_MS, LoadStore } from "../src/lib/loadStore";

const RAW = readFileSync(join(import.meta.dirname, "fixtures", "status_answer.json"), "utf8");
/** A real answer of /status (the five graphs, two workers). */
const recorded = (): StatusResponse => JSON.parse(RAW) as StatusResponse;

function withLoad(change: (s: StatusResponse) => void): StatusResponse {
  const s = recorded();
  change(s);
  return s;
}

const STATES = Object.keys(STATE_WORDS) as LoadState[];

describe("the work waiting", () => {
  it("counts each request once: the shared queue, the workers' own threads and the listen queue are apart", () => {
    const status = withLoad((s) => {
      s.requests.searches_queued = 31;
      s.requests.searches_waiting = 0;
      s.requests.connections_waiting = 0;
    });
    expect(workWaiting(status)).toBe(31);
    expect(loadState(status)).toBe("saturated");
    status.requests.searches_waiting = 2;
    status.requests.connections_waiting = 3;
    expect(workWaiting(status)).toBe(36);
    status.requests.connections_waiting = null;
    expect(workWaiting(status)).toBe(33);
  });
});

describe("the state rule", () => {
  it("is ok while fewer than 70 % of the search threads work, below 90 % of the memory limit, with no search waiting", () => {
    expect(loadState(recorded())).toBe("ok");
    // The machine's cores are not the server's room: a share of them decides nothing.
    expect(loadState(withLoad((s) => (s.cpu.share_of_available = 0.99)))).toBe("ok");
    const one = withLoad((s) => {
      s.requests.search_threads = 6;
      s.requests.searches_running = 3;
    });
    expect(occupancy(one)).toBe(0.5);
    expect(loadState(one)).toBe("ok");
  });

  it("never reads ok while requests fail, and says how many did", () => {
    const failing = withLoad((s) => (s.requests.faults_last_300_seconds = 30));
    expect(workWaiting(failing)).toBe(0);
    expect(loadState(failing)).toBe("failing");
    expect(`${STATE_WORDS.failing}. ${stateSentence("failing", failing)}`).toBe(
      "Answers fail. 30 requests failed in the last 5 minutes.",
    );
    // It outranks work that waits: what fails is worse than what is slow.
    failing.requests.searches_waiting = 4;
    failing.requests.faults_last_300_seconds = 1;
    expect(loadState(failing)).toBe("failing");
    expect(stateSentence("failing", failing)).toBe("1 request failed in the last 5 minutes.");
    // Failures of an hour ago no longer decide the state.
    const mended = withLoad((s) => (s.requests.faults = 30));
    expect(loadState(mended)).toBe("ok");
    expect(stateSentence("ok", mended)).toBe(STATE_SENTENCES.ok);
  });

  it("is busy from 70 % of the search threads at work", () => {
    const full = withLoad((s) => {
      s.requests.search_threads = 3;
      s.requests.searches_running = 3;
    });
    expect(loadState(full)).toBe("busy");
    const three = withLoad((s) => {
      s.requests.search_threads = 9;
      s.requests.searches_running = 6;
    });
    expect(loadState(three)).toBe("ok");
    three.requests.searches_running = 7;
    expect(loadState(three)).toBe("busy");
  });

  it("reads memory near its bound from 90 % of the limit (PSS), the VM's steady footprint below it", () => {
    const memory = withLoad((s) => {
      s.memory.limit_bytes = 1000;
      s.memory.pss_bytes = 899;
    });
    expect(loadState(memory)).toBe("ok");
    memory.memory.pss_bytes = 900;
    expect(memoryShare(memory)).toBe(0.9);
    expect(loadState(memory)).toBe("memory");
    // SETUP's steady footprint of three workers under a 12 GiB bound: 11,079,015,424 bytes, 86 % of it.
    const steady = withLoad((s) => {
      s.memory.limit_bytes = 12 * 2 ** 30;
      s.memory.pss_bytes = 11_079_015_424;
    });
    expect(loadState(steady)).toBe("ok");
  });

  it("is saturated while a search waits, whatever the shares", () => {
    expect(loadState(withLoad((s) => (s.requests.searches_waiting = 1)))).toBe("saturated");
    expect(
      loadState(
        withLoad((s) => {
          s.requests.searches_waiting = 2;
          s.cpu.share_of_available = 0.95;
        }),
      ),
    ).toBe("saturated");
  });

  it("does not use a share the server could not measure", () => {
    const unmeasured = withLoad((s) => {
      s.cpu.share_of_available = null;
      s.memory.pss_bytes = null;
      s.workers_alive = 0;
    });
    expect(memoryShare(unmeasured)).toBeNull();
    expect(loadState(unmeasured)).toBe("ok");
  });

  it("reads the failure's kind after a failed request, waiting before the first answer, late while one waits", () => {
    expect(monitorState(null, null)).toBe("waiting");
    expect(monitorState(null, "unreachable")).toBe("unreachable");
    expect(monitorState({ status: recorded() }, "unreachable")).toBe("unreachable");
    expect(monitorState({ status: recorded() }, null)).toBe("ok");
    expect(monitorState({ status: recorded() }, "refused")).toBe("refused");
    expect(monitorState({ status: recorded() }, "unreadable")).toBe("unreadable");
    expect(monitorState({ status: recorded() }, null, true)).toBe("late");
    // Late needs an earlier answer to be late about: before any, the reading is still on its way.
    expect(monitorState(null, null, true)).toBe("waiting");
  });

  it("says every state in a word or two and one clause, and leaves the times to the line under it", () => {
    expect(STATES.map((s) => STATE_WORDS[s]).filter((w) => w.split(" ").length > 2)).toEqual([]);
    for (const state of STATES) {
      expect(STATE_SENTENCES[state], state).not.toMatch(/last answer|\d\d:\d\d/);
      expect(STATE_SENTENCES[state].split(/\s+/).length, state).toBeLessThanOrEqual(10);
    }
    expect(`${STATE_WORDS.ok}. ${STATE_SENTENCES.ok}`).toBe("OK. No work waits.");
  });

  it("is written out in the README: every word, and the shares and the wait it turns at", () => {
    const readme = readFileSync(join(import.meta.dirname, "..", "..", "README.md"), "utf8");
    const from = readme.indexOf("| Word | When |");
    const rows = readme.slice(from, readme.indexOf("\n\n", from)).split("\n").slice(2);
    const words = rows.flatMap((row) => (row.split("|")[1] ?? "").split(",").map((word) => word.trim()));
    expect(words.sort()).toEqual(Object.values(STATE_WORDS).sort());
    const when = (state: LoadState) => rows.find((row) => row.includes(STATE_WORDS[state])) ?? "";
    expect(when("busy")).toContain(`${String(BUSY_SHARE * 100)} %`);
    expect(when("memory")).toContain(`${String(MEMORY_SHARE * 100)} %`);
    expect(when("late")).toContain(`${String(LATE_MS / 1000)} s`);
  });

  it("holds a reading for old while it is late, refused, unreadable or without an answer", () => {
    expect(STATES.filter(isStale)).toEqual(["late", "refused", "unreadable", "unreachable"]);
  });

  it("counts connections in the listen queue as work that waits", () => {
    const queued = withLoad((s) => {
      s.requests.searches_waiting = 0;
      s.requests.connections_waiting = 3;
    });
    expect(workWaiting(queued)).toBe(3);
    expect(loadState(queued)).toBe("saturated");
    const unread = withLoad((s) => {
      s.requests.searches_waiting = 0;
      s.requests.connections_waiting = null;
    });
    expect(workWaiting(unread)).toBe(0);
    expect(loadState(unread)).toBe("ok");
  });

  it("adds the three disjoint counts of waiting work once each", () => {
    // 31 searches in the queue the workers share, none in the kernel's queue or for a worker's own thread: 31 wait.
    const handedOff = withLoad((s) => {
      s.requests.searches_waiting = 0;
      s.requests.searches_queued = 31;
      s.requests.connections_waiting = 0;
    });
    expect(workWaiting(handedOff)).toBe(31);
    const all = withLoad((s) => {
      s.requests.searches_waiting = 2;
      s.requests.searches_queued = 5;
      s.requests.connections_waiting = 1;
    });
    expect(workWaiting(all)).toBe(8);
  });
});

describe("how long an answer takes now", () => {
  const taking = (count: number, half: number | null, most: number | null) =>
    answerTimes(
      withLoad((s) => {
        Object.assign(s.requests.latency, { count, p50_ms: half, p95_ms: most, window_seconds: 300 });
      }),
    ).replace(/[\u202f\u00a0]/g, " ");

  it("is one sentence, each time a bound the requests kept to", () => {
    expect(taking(1000, 2.1, 118.4)).toBe(
      "Half of the last 1 000 requests were answered within 3 ms, 95 in 100 within 119 ms.",
    );
    expect(taking(40, 0.2, 1240)).toBe(
      "Half of the last 40 requests were answered within 1 ms, 95 in 100 within 1.3 s.",
    );
  });

  it("says when there was one request, or none", () => {
    expect(taking(1, 12, 12)).toBe("The last request was answered within 12 ms.");
    expect(taking(0, null, null)).toBe("No request ended in the last 5 minutes.");
  });
});

describe("the store asks /status", () => {
  let hidden = false;
  let saving = false;
  let now = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    saving = false;
    now = 1_000_000;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function make(
    answer: (signal?: AbortSignal) => Promise<Answer<StatusResponse>>,
    knock: () => Promise<unknown> = () => Promise.resolve(),
  ) {
    const fetcher = vi.fn(answer);
    const store = new LoadStore(
      fetcher,
      () => now,
      () => hidden,
      () => saving,
      knock,
    );
    return { store, fetcher };
  }

  const ok = () => Promise.resolve({ data: recorded(), raw: RAW, requestId: null, serverTiming: null });

  async function advance(ms: number) {
    now += ms;
    await vi.advanceTimersByTimeAsync(ms);
  }

  it("at once, then every 15 s while closed and every 5 s while open", async () => {
    const { store, fetcher } = make(ok);
    const stop = store.subscribe(() => undefined);
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await advance(CLOSED_INTERVAL_MS - 1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    // Opening right after an answer waits the open interval; opening later than that asks at once.
    store.setOpen(true);
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(3);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(4);
    store.setOpen(false);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(4);
    await advance(CLOSED_INTERVAL_MS - OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(5);
    await advance(OPEN_INTERVAL_MS + 1);
    store.setOpen(true);
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(6);
    stop();
    await advance(CLOSED_INTERVAL_MS * 4);
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  it("once a minute at rest where the visitor saves data, and as often as ever while the card is open", async () => {
    saving = true;
    const { store, fetcher } = make(ok);
    const stop = store.subscribe(() => undefined);
    await advance(0);
    await advance(SAVING_INTERVAL_MS - 1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    store.setOpen(true);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(3);
    stop();
  });

  it("calls the server busy after two answers in a row that find no search thread free, and asks sooner meanwhile", async () => {
    let searching = 0;
    let queued = 0;
    let fail = false;
    const { store, fetcher } = make(() => {
      if (fail) return Promise.reject(new UnreachableError("The API cannot be reached."));
      const status = recorded();
      status.requests = { ...status.requests, searches_running: searching, searches_queued: queued };
      return Promise.resolve({ data: status, raw: RAW, requestId: null, serverTiming: null });
    });
    const busy = () => store.getSnapshot().busy;
    const stop = store.subscribe(() => undefined);
    await advance(0);
    expect(busy()).toBe(false);
    // Every search thread is at work: a search sent now would wait. One answer that says so is a moment's work.
    searching = recorded().requests.search_threads;
    await advance(CLOSED_INTERVAL_MS);
    expect(busy()).toBe(false);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(busy()).toBe(true);
    // Work that waits is the same, whatever the threads do.
    searching = 0;
    queued = 1;
    await advance(OPEN_INTERVAL_MS);
    expect(busy()).toBe(true);
    // The first answer that finds a thread free takes the word away, and the pace is the quiet one again.
    queued = 0;
    await advance(OPEN_INTERVAL_MS);
    expect(busy()).toBe(false);
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(5);
    // Of a server that does not answer nothing is said here.
    queued = 1;
    await advance(CLOSED_INTERVAL_MS);
    await advance(OPEN_INTERVAL_MS);
    expect(busy()).toBe(true);
    fail = true;
    await advance(OPEN_INTERVAL_MS);
    expect(busy()).toBe(false);
    stop();
  });

  it("asks at once when a read of the page finds no server, and sooner until one answers", async () => {
    let fail = false;
    const { store, fetcher } = make(() => (fail ? Promise.reject(new UnreachableError("No answer.")) : ok()));
    store.readFailed();
    await advance(0);
    expect(fetcher).not.toHaveBeenCalled(); // nobody shows the load
    const stop = store.subscribe(() => undefined);
    await advance(0);
    store.readFailed(); // asked a moment ago
    await advance(1000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    fail = true;
    await advance(2000);
    for (let figure = 0; figure < 4; figure++) store.readFailed();
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().failure?.kind).toBe("unreachable");
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(3);
    fail = false;
    await advance(OPEN_INTERVAL_MS);
    expect(store.getSnapshot().failure).toBeNull();
    await advance(OPEN_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(4);
    stop();
  });

  it("asks the server's health every second or two while something waits for its return, and not after", async () => {
    let there = false;
    const knock = vi.fn(() => (there ? Promise.resolve() : Promise.reject(new UnreachableError("gone"))));
    const { store, fetcher } = make(ok, knock);
    const heard = vi.fn();
    await advance(KNOCK_MS * 4);
    expect(knock).not.toHaveBeenCalled();
    const over = store.onAnswer(heard);
    const second = store.onAnswer(() => undefined);
    await advance(KNOCK_MS * 20);
    expect(knock.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(knock.mock.calls.length).toBeLessThanOrEqual(20);
    expect(heard).not.toHaveBeenCalled();
    hidden = true;
    const asked = knock.mock.calls.length;
    await advance(KNOCK_MS * 10);
    expect(knock).toHaveBeenCalledTimes(asked);
    hidden = false;
    there = true;
    await advance(KNOCK_MS * 2);
    expect(heard).toHaveBeenCalled();
    over();
    second();
    const last = knock.mock.calls.length;
    await advance(KNOCK_MS * 10);
    expect(knock).toHaveBeenCalledTimes(last);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never while the tab is hidden, and again when it is shown", async () => {
    const { store, fetcher } = make(ok);
    const stop = store.subscribe(() => undefined);
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    hidden = true;
    store.visibilityChanged();
    await advance(CLOSED_INTERVAL_MS * 10);
    expect(fetcher).toHaveBeenCalledTimes(1);
    hidden = false;
    store.visibilityChanged();
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    stop();
  });

  it("says why when /status fails and keeps the last answer", async () => {
    let fail: Error | null = null;
    const { store } = make(() => (fail ? Promise.reject(fail) : ok()));
    const stop = store.subscribe(() => undefined);
    await advance(0);
    fail = new UnreachableError("The API cannot be reached.");
    await advance(CLOSED_INTERVAL_MS);
    const snapshot = store.getSnapshot();
    expect(snapshot.failure?.message).toBe("The API cannot be reached.");
    expect(snapshot.latest?.status.workers_alive).toBe(recorded().workers_alive);
    fail = new ApiError(
      404,
      {
        code: "not_found",
        message: "No such endpoint.",
        argument: null,
        allowed: null,
        details: null,
        request_id: "x",
      },
      null,
    );
    await advance(CLOSED_INTERVAL_MS);
    expect(store.getSnapshot().failure?.message).toBe("The API answered 404 not_found: No such endpoint.");
    fail = null;
    await advance(CLOSED_INTERVAL_MS);
    expect(store.getSnapshot().failure).toBeNull();
    stop();
  });

  it("marks the reading late while a request waits past LATE_MS, and never asks twice at once", async () => {
    let release: (() => void) | null = null;
    let slow = false;
    const { store, fetcher } = make(() =>
      slow
        ? new Promise<Answer<StatusResponse>>((resolve) => {
            release = () => {
              resolve({ data: recorded(), raw: RAW, requestId: null, serverTiming: null });
            };
          })
        : ok(),
    );
    const stop = store.subscribe(() => undefined);
    await advance(0);
    slow = true;
    await advance(CLOSED_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await advance(LATE_MS - 1);
    expect(store.getSnapshot().late).toBeNull();
    await advance(1);
    const since = store.getSnapshot().late?.since;
    expect(since).toBe(now - LATE_MS);
    // Opening the card while the request is on its way waits for it: no second request.
    store.setOpen(true);
    await advance(OPEN_INTERVAL_MS * 2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    (release as (() => void) | null)?.();
    await advance(0);
    expect(store.getSnapshot().late).toBeNull();
    stop();
  });

  it("gives a request up after STATUS_TIMEOUT_MS as unreachable", async () => {
    const { store } = make(
      (signal?: AbortSignal) =>
        new Promise<Answer<StatusResponse>>((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const stop = store.subscribe(() => undefined);
    await advance(STATUS_TIMEOUT_MS);
    const failure = store.getSnapshot().failure;
    expect(failure?.kind).toBe("unreachable");
    expect(failure?.message).toBe(`/status did not answer within ${STATUS_TIMEOUT_MS / 1000} s.`);
    stop();
  });

  it("waits a refusal's Retry-After before asking again, whatever asks", async () => {
    let refuse = false;
    const refusal = new ApiError(
      429,
      { code: "rate_limited", message: "Too many.", argument: null, allowed: null, details: null, request_id: "r" },
      40,
    );
    const { store, fetcher } = make(() => (refuse ? Promise.reject(refusal) : ok()));
    const stop = store.subscribe(() => undefined);
    await advance(0);
    refuse = true;
    await advance(CLOSED_INTERVAL_MS);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().failure?.kind).toBe("refused");
    refuse = false;
    store.setOpen(true);
    await advance(39_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await advance(1_000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(store.getSnapshot().failure).toBeNull();
    stop();
  });

  it("tells an answer it cannot read from no answer", async () => {
    const { store } = make(() => Promise.reject(new UnexpectedAnswerError("The API's answer is not valid JSON.", 200)));
    const stop = store.subscribe(() => undefined);
    await advance(0);
    expect(store.getSnapshot().failure?.kind).toBe("unreadable");
    expect(monitorState(null, store.getSnapshot().failure?.kind ?? null)).toBe("unreadable");
    stop();
  });
});
