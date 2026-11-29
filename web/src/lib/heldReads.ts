// The reads a list's answer asks after it came (what an identifier that converts to nothing was, the names beside each
// gene, where the list comes from): each a group of the list's identifiers, asked as one request and held on its own.
// One rule keeps them inside a client's allowance and makes every one of them end:
// - **one at a time**: the page's held reads wait in one queue, and a read is sent when the one before it answered;
// - **held**: an answered read is kept (by its key) while a view shows it, so that asking again asks only what is
//   missing, and a view drawn again reads it from here;
// - **a named wait once**: a refusal that names its wait (`Retry-After`, at most AUTO_RETRY_MAX_SECONDS) and a read that
//   found no server are asked again once, after that wait (or the first backoff step) and while the tab is shown;
// - **then stated**: refused again, the read is stated with its refusal, and while a view shows a read the server
//   refused, no other read is sent (`stopped`): nothing more is asked of a server that refused, until the person asks
//   again (`retry`). A refusal of the request itself (any other answer) is stated at once and the queue goes on.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  answersGeneration,
  ApiError,
  isAbort,
  isRequestError,
  TimeoutError,
  UnexpectedAnswerError,
  UnreachableError,
  type AnyRequestError,
  onAnswersGeneration,
  type Answer,
} from "../api/client";
import { beginWait } from "./pending";
import { waitsToRetry } from "./useRequest";

/** The longest named wait a held read waits out by itself (longer: the person decides). */
const AUTO_RETRY_MAX_SECONDS = 120;
/** The wait before a read that found no server and named none is asked again (the first step of useRequest's). */
const UNREACHABLE_WAIT_SECONDS = 5;
/** The answered reads kept once no view shows them (the oldest go first). */
const KEPT_UNUSED = 64;

export interface HeldRead<T> {
  /** What is asked, whole (the organism, the body): two reads of one key are one read. */
  key: string;
  ask: (signal: AbortSignal) => Promise<Answer<T>>;
}

export type HeldState<T> =
  | { state: "queued" }
  | { state: "asking" }
  /** Refused with a named wait: asked again once at `until` (ms since the epoch). */
  | { state: "waiting"; until: number }
  | { state: "done"; answer: Answer<T> }
  /** Refused, or found no server, after its one wait (or refused for itself): stated; asked again only by `retry`. */
  | { state: "refused"; error: AnyRequestError }
  /** Not sent: the server refused another read, and nothing more is asked until `retry`. */
  | { state: "stopped" };

interface Entry {
  state: HeldState<unknown>;
  ask: (signal: AbortSignal) => Promise<Answer<unknown>>;
  users: number;
  controller: AbortController | null;
}

const entries = new Map<string, Entry>();
const queue: string[] = [];
let running = false;
let version = 0;
const listeners = new Set<() => void>();

function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function setState(entry: Entry, state: HeldState<unknown>): void {
  entry.state = state;
  changed();
}

function asRequestError(error: unknown): AnyRequestError {
  if (isRequestError(error)) return error;
  return new UnexpectedAnswerError(error instanceof Error ? error.message : String(error), 0);
}

/** The wait after which a failed read is asked again by itself (its one wait), or null: stated at once. */
function waitOf(error: AnyRequestError): number | null {
  if (error instanceof UnreachableError && !error.offline)
    return error.retryAfter !== null && error.retryAfter <= AUTO_RETRY_MAX_SECONDS
      ? error.retryAfter
      : UNREACHABLE_WAIT_SECONDS;
  if (waitsToRetry(error) && (error.retryAfter ?? 0) <= AUTO_RETRY_MAX_SECONDS) return error.retryAfter ?? 0;
  return null;
}

/** A failure that says the server takes no more of this client now (its allowance, its load, no server at all). */
export const refusesMore = (error: AnyRequestError): boolean =>
  error instanceof UnreachableError || (error instanceof ApiError && (error.status === 429 || error.status === 503));

/** While a view shows a read the server refused (or one not sent for it), no read is sent. */
function halted(): boolean {
  for (const e of entries.values())
    if (e.users > 0 && (e.state.state === "stopped" || (e.state.state === "refused" && refusesMore(e.state.error))))
      return true;
  return false;
}

/** Wait until `until` and the tab is shown; false when the read is no longer wanted meanwhile. */
function waitShown(until: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    let timer = 0;
    const done = (value: boolean) => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
      signal.removeEventListener("abort", stop);
      resolve(value);
    };
    const shown = () => {
      if (document.visibilityState === "visible") done(true);
    };
    const stop = () => {
      done(false);
    };
    signal.addEventListener("abort", stop);
    timer = window.setTimeout(
      () => {
        document.addEventListener("visibilitychange", shown);
        shown();
      },
      Math.max(0, until - Date.now()),
    );
  });
}

/** A promise that rejects when `signal` aborts (never resolves). */
function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const stop = () => {
      reject(new DOMException("The read is no longer wanted.", "AbortError"));
    };
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
}

/** When a failure came (its wait is counted from it). */
const receivedAt = (error: AnyRequestError) =>
  error instanceof ApiError || error instanceof UnreachableError ? error.receivedAt : Date.now();

/** Ask one read: once, and once more after the wait its refusal names; its state set at each step. */
async function askOne(entry: Entry): Promise<void> {
  const controller = new AbortController();
  entry.controller = controller;
  const { signal } = controller;
  try {
    for (let waited = false; ; waited = true) {
      setState(entry, { state: "asking" });
      const done = beginWait();
      try {
        // A read no view shows any more is let go at once, whether or not its request heeds the signal.
        const answer = await Promise.race([entry.ask(signal), aborted(signal)]);
        if (!signal.aborted) setState(entry, { state: "done", answer });
        return;
      } catch (error) {
        if (signal.aborted || isAbort(error)) return;
        const failure = asRequestError(error);
        const wait = waited ? null : waitOf(failure);
        if (wait === null) {
          setState(entry, { state: "refused", error: failure });
          return;
        }
        const until = receivedAt(failure) + wait * 1000;
        setState(entry, { state: "waiting", until });
      } finally {
        done();
      }
      if (entry.state.state === "waiting" && !(await waitShown(entry.state.until, signal))) return;
    }
  } finally {
    entry.controller = null;
  }
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      const entry = entries.get(key);
      if (entry?.state.state !== "queued") continue;
      if (halted()) setState(entry, { state: "stopped" });
      else await askOne(entry);
    }
  } finally {
    running = false;
  }
}

function enqueue(entry: Entry, key: string): void {
  setState(entry, { state: "queued" });
  if (!queue.includes(key)) queue.push(key);
  void pump();
}

/** A view no longer shows a read: one still waiting leaves the queue (an asked one is cancelled); of the answered ones
 *  no view shows, the oldest beyond KEPT_UNUSED go. */
function release(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.users -= 1;
  if (entry.users > 0) return;
  if (entry.state.state !== "done") {
    const at = queue.indexOf(key);
    if (at >= 0) queue.splice(at, 1);
    entry.controller?.abort();
    entries.delete(key);
    changed();
    return;
  }
  const unused = [...entries].filter(([, e]) => e.users === 0 && e.state.state === "done");
  for (const [old] of unused.slice(0, Math.max(0, unused.length - KEPT_UNUSED))) entries.delete(old);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => version;

const QUEUED: HeldState<never> = { state: "queued" };

/** The held reads of a view, each with its state (in the order given), and `retry`: every read that is stated
 *  (refused or not sent) is asked again, one at a time, each with its one wait again. */
export function useHeldReads<T>(asked: readonly HeldRead<T>[]): { states: HeldState<T>[]; retry: () => void } {
  const seen = useSyncExternalStore(subscribe, snapshot, snapshot);
  // A new generation of the server's graphs (api/client.ts) is a new read of each.
  const generation = useSyncExternalStore(onAnswersGeneration, answersGeneration, answersGeneration);
  const reads = asked.map((r) => ({ ...r, key: `${String(generation)}\u0000${r.key}` }));
  const joined = reads.map((r) => r.key).join("\u0001");
  useEffect(() => {
    for (const read of reads) {
      const held = entries.get(read.key);
      if (held) held.users += 1;
      else {
        const entry: Entry = { state: QUEUED, ask: read.ask, users: 1, controller: null };
        entries.set(read.key, entry);
        enqueue(entry, read.key);
      }
    }
    return () => {
      // Released after the next render's reads are held, so that a read both renders show keeps its state.
      queueMicrotask(() => {
        for (const read of reads) release(read.key);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the reads are the same while their keys are
  }, [joined]);
  const states = useMemo(
    () => reads.map((read) => (entries.get(read.key)?.state ?? QUEUED) as HeldState<T>),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` changes whenever a held read does; the reads are the same while their keys are
    [joined, seen],
  );
  const retry = useCallback(() => {
    retryHeld(joined.split("\u0001"));
  }, [joined]);
  return { states, retry };
}

/** Ask again every stated read a view shows (refused or not sent), these first: one press asks again all that the
 *  server refused, since a read stated anywhere keeps every other from being sent. */
function retryHeld(first: readonly string[]): void {
  const stated = (e: Entry | undefined): e is Entry =>
    e !== undefined && e.users > 0 && (e.state.state === "refused" || e.state.state === "stopped");
  const keys = [...new Set([...first, ...entries.keys()])];
  for (const key of keys) {
    const entry = entries.get(key);
    if (stated(entry)) {
      entry.state = QUEUED;
      if (!queue.includes(key)) queue.push(key);
    }
  }
  changed();
  void pump();
}

/** The state of a group of held reads as one: done when every one is, refused (with the first refusal) when none is
 *  still asked and one is stated, else pending (with the wait a refusal named, where one is waited out). */
export type HeldSummary =
  { state: "done" } | { state: "pending"; until: number | null } | { state: "refused"; error: AnyRequestError | null };

export function heldSummary(states: readonly HeldState<unknown>[]): HeldSummary {
  if (states.every((s) => s.state === "done")) return { state: "done" };
  const pending = states.filter((s) => s.state === "queued" || s.state === "asking" || s.state === "waiting");
  if (pending.length) {
    const waiting = pending.find((s) => s.state === "waiting");
    return { state: "pending", until: waiting?.state === "waiting" ? waiting.until : null };
  }
  const refused = states.find((s) => s.state === "refused");
  return { state: "refused", error: refused?.state === "refused" ? refused.error : null };
}

/** A held read's refusal in a row's words: "the server refused it (429)", "no answer from the server". */
export function refusalWords(error: AnyRequestError | null): string {
  if (error instanceof UnreachableError) return "no answer from the server";
  if (error instanceof TimeoutError) return "no answer in time";
  if (error instanceof ApiError) return `the server refused it (${String(error.status)})`;
  return error ? "the server's answer could not be read" : "the server refused the requests";
}

/** Forget every held read (tests). @internal */
export function resetHeldReads(): void {
  for (const entry of entries.values()) entry.controller?.abort();
  entries.clear();
  queue.splice(0);
  changed();
}
