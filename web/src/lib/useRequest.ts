// A request's state for a view: idle, loading, done or failed; a newer request cancels the one before it.
//
// One recovery rule for every read, where waiting is the remedy. A read that found no server (nothing answered, or a
// gateway answered in the api's place) and a refusal that names its wait (`Retry-After` of a rate limit or a busy
// server) are asked again by themselves while the tab is shown and the browser online: after the wait the answer names
// (`Retry-After`, up to AUTO_RETRY_MAX_SECONDS), else on a backoff of 5, 10, 20 and 40 s, then every 60 s. A refusal is
// waited out once: refused again right after, the read waits for the person. A read that
// found no server is also asked again at once when the server answers again (the load monitor's next answer of
// `/status`), when the browser is back online and when the tab is shown again. The plan of each failure is kept with it
// (`nextAskOf`), so that what a page says will happen next is what happens. Every other failure (a refusal of the
// request itself, an answer of another form, no answer in time) waits for the person.
import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  answersGeneration,
  onAnswersGeneration,
  ApiError,
  isAbort,
  isRequestError,
  UnexpectedAnswerError,
  UnreachableError,
  type AnyRequestError,
  type Answer,
} from "../api/client";
import { loadStore } from "./loadStore";
import { beginWait } from "./pending";

/** The longest wait of `Retry-After` after which a read is asked again by itself (longer: the person decides). */
const AUTO_RETRY_MAX_SECONDS = 120;

/** A refusal the api asks to repeat after a wait it names. */
export function waitsToRetry(error: AnyRequestError): error is ApiError {
  return error instanceof ApiError && (error.status === 429 || error.status === 503) && error.retryAfter !== null;
}

/** The waits of a read that found no server and named none, in seconds: the n-th failure in a row waits the n-th
 *  (the last one again after it). */
const BACKOFF_SECONDS = [5, 10, 20, 40, 60] as const;

/** What happens next after a failure: asked again after a wait (`seconds`, counted from the failure), when the
 *  browser's connection returns (it is offline), when the server answers again (its wait is longer than this page
 *  waits by itself), or not by itself (null: the person asks again). */
/** What happens next after a failure: asked again after a wait, when the connection or the server returns, by a press
 *  of the figure's own button (`press`: the figure offers it), or by a reload (null). */
export type NextAsk =
  { by: "wait"; seconds: number } | { by: "connection" } | { by: "server" } | { by: "press"; label: string } | null;

/** The plan of a failure, the `failures`-th in a row of its read (the rule above). */
export function planOf(error: AnyRequestError, failures: number): NextAsk {
  if (error instanceof UnreachableError) {
    if (error.offline) return { by: "connection" };
    if (error.retryAfter !== null)
      return error.retryAfter <= AUTO_RETRY_MAX_SECONDS ? { by: "wait", seconds: error.retryAfter } : { by: "server" };
    const step = BACKOFF_SECONDS[Math.min(Math.max(failures, 1), BACKOFF_SECONDS.length) - 1] ?? 60;
    return { by: "wait", seconds: step };
  }
  // A refusal is waited out once: refused again, the person decides (a busy server is not asked again and again).
  if (failures <= 1 && waitsToRetry(error) && (error.retryAfter ?? 0) <= AUTO_RETRY_MAX_SECONDS)
    return { by: "wait", seconds: error.retryAfter ?? 0 };
  return null;
}

/** The plan of each failure a read met, kept with the failure. */
const plans = new WeakMap<AnyRequestError, NextAsk>();

/** What happens after this failure, as its read planned it (null: nothing by itself, or not a read's failure). */
export function nextAskOf(error: AnyRequestError): NextAsk {
  return plans.get(error) ?? null;
}

/** Keep the plan of a failure that is asked again by a rule of its own (a batch, lib/batchRun.ts), so that what its
 *  statement says will happen next is what happens. */
export function keepPlan(error: AnyRequestError, next: NextAsk): void {
  plans.set(error, next);
}

/** "it is asked again in 10 s", and the like: what happens next, in words (the subject is the read). */
export function nextAskWords(next: NextAsk): string {
  if (next === null) return "reload the page to ask again";
  if (next.by === "connection") return "it is asked again when the connection returns";
  if (next.by === "server") return "it is asked again when the server answers";
  if (next.by === "press") return `press ${next.label} to ask again`;
  return `it is asked again in ${String(next.seconds)} s`;
}

export type RequestState<T> =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "done"; answer: Answer<T> }
  | { state: "failed"; error: AnyRequestError };

function asRequestError(error: unknown): AnyRequestError {
  if (isRequestError(error)) return error;
  return new UnexpectedAnswerError(error instanceof Error ? error.message : String(error), 0);
}

/** Keep the latest value of a callback without making it a dependency. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Run `load` whenever `key` changes (null: nothing to load), and again when the server's graphs change (a new
 *  generation of the answers held, api/client.ts). The state is the answer of the current key only. `fresh` is true on
 *  a retry: the answer is asked of the api again even when one is held. The object returned is the same from one
 *  render to the next until the state changes, so that what a view builds from it (a layout, a renderer) is built once
 *  per answer. */
export function useRequest<T>(
  asked: string | null,
  load: (signal: AbortSignal, fresh: boolean) => Promise<Answer<T>>,
): RequestState<T> & { retry: () => void } {
  const generation = useSyncExternalStore(onAnswersGeneration, answersGeneration, answersGeneration);
  const key = asked === null ? null : `${asked}\u0000${String(generation)}`;
  const [settled, setSettled] = useState<{ key: string; attempt: number; state: RequestState<T> } | null>(null);
  // The failures in a row of the current key (the backoff's step).
  const streak = useRef<{ key: string | null; failures: number }>({ key: null, failures: 0 });
  // The retries of the current key: a new key starts again at its first attempt (asked without `fresh`).
  const [tries, setTries] = useState<{ key: string | null; n: number }>({ key, n: 0 });
  if (tries.key !== key) setTries({ key, n: 0 });
  const attempt = tries.key === key ? tries.n : 0;
  const latest = useLatest(load);
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    // A request in hand is a wait of the page (lib/pending.ts): the masthead says so once it is older than 150 ms.
    const done = beginWait();
    latest
      .current(controller.signal, attempt > 0)
      .finally(done)
      .then(
        (answer) => {
          if (controller.signal.aborted) return;
          streak.current = { key, failures: 0 };
          // What an answer draws (a figure's model, a long table) is drawn as a transition: the page keeps answering a
          // press or a key while it is made.
          startTransition(() => {
            setSettled({ key, attempt, state: { state: "done", answer } });
          });
        },
        (error: unknown) => {
          if (controller.signal.aborted || isAbort(error)) return;
          const failure = asRequestError(error);
          const failures = (streak.current.key === key ? streak.current.failures : 0) + 1;
          streak.current = { key, failures };
          plans.set(failure, planOf(failure, failures));
          setSettled({ key, attempt, state: { state: "failed", error: failure } });
        },
      );
    return () => {
      done();
      controller.abort();
    };
  }, [key, attempt, latest]);
  const again = useCallback(() => {
    setTries((t) => ({ key, n: (t.key === key ? t.n : 0) + 1 }));
  }, [key]);
  // Asked again by the person: its failures are counted again from the first (a refusal is waited out once more).
  const retry = useCallback(() => {
    streak.current = { key, failures: 0 };
    again();
  }, [key, again]);
  const current = key !== null && settled?.key === key && settled.attempt === attempt ? settled.state : null;
  const phase = key === null ? "idle" : current ? null : "loading";
  const state = useMemo<RequestState<T>>(
    () => current ?? (phase === "idle" ? { state: "idle" } : { state: "loading" }),
    [current, phase],
  );
  const failure = state.state === "failed" ? state.error : null;
  useRecovery(failure, again);
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}

/** When a failure came (a wait is counted from it); a failure that does not say, now. */
function receivedAt(error: AnyRequestError): number {
  return error instanceof ApiError || error instanceof UnreachableError ? error.receivedAt : Date.now();
}

/** Ask again by itself as the failure's plan says (`nextAskOf`): after its wait, and, for a read that found no server,
 *  at once when the server answers again, the browser is back online or the tab is shown again; never while the tab
 *  is hidden or the browser offline (the ask then waits for them). */
function useRecovery(failure: AnyRequestError | null, retry: () => void): void {
  useEffect(() => {
    const next = failure ? nextAskOf(failure) : null;
    if (!failure || next === null) return;
    const unreachable = failure instanceof UnreachableError;
    let due = false;
    let asked = false;
    const ask = () => {
      if (asked || !due || document.visibilityState !== "visible" || !navigator.onLine) return;
      asked = true;
      retry();
    };
    // A sign that the way is open again: due at once for a read that found no server; else it only lets a wait that
    // ended meanwhile (the tab hidden, the browser offline) be asked now.
    const opened = () => {
      if (unreachable) due = true;
      ask();
    };
    const timer =
      next.by === "wait"
        ? window.setTimeout(
            () => {
              due = true;
              ask();
            },
            Math.max(0, receivedAt(failure) + next.seconds * 1000 - Date.now()),
          )
        : 0;
    window.addEventListener("online", opened);
    document.addEventListener("visibilitychange", opened);
    const stop = unreachable ? loadStore.onAnswer(opened) : () => undefined;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", opened);
      document.removeEventListener("visibilitychange", opened);
      stop();
    };
  }, [failure, retry]);
}

/** A request started by an action (a batch, an export): the last one wins, the earlier is cancelled. `initial` is
 *  the state to start in (an answer kept from an earlier visit of the page). */
export function useAction<T, A extends unknown[]>(
  run: (signal: AbortSignal, ...args: A) => Promise<Answer<T>>,
  initial: RequestState<T> = { state: "idle" },
) {
  const [state, setState] = useState<RequestState<T>>(initial);
  const controller = useRef<AbortController | null>(null);
  const latest = useLatest(run);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  const start = useCallback(
    (...args: A) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      setState({ state: "loading" });
      return latest.current(current.signal, ...args).then(
        (answer) => {
          if (!current.signal.aborted) setState({ state: "done", answer });
          return answer;
        },
        (error: unknown) => {
          if (current.signal.aborted || isAbort(error)) return null;
          setState({ state: "failed", error: asRequestError(error) });
          return null;
        },
      );
    },
    [latest],
  );
  const reset = useCallback(() => {
    controller.current?.abort();
    setState({ state: "idle" });
  }, []);
  return { ...state, start, reset };
}
