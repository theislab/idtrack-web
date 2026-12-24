// A request's state for a view: idle, loading, done or failed; a newer request cancels the one before it. What passes is
// waited out and asked again by itself (lib/recovery.ts). Its failure then stands, with its plan (`nextAskOf`), until there
// is an answer or another failure, since nobody pressed: the notice stays, with the focus in it, and only what happens
// next changes. A press gives way to "loading".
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
  isAbort,
  onAnswersGeneration,
  preloaded,
  type AnyRequestError,
  type Answer,
} from "../api/client";
import { beginWait } from "./pending";
import { asRequestError, askUntilAnswered } from "./recovery";

export type RequestState<T> =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "done"; answer: Answer<T> }
  | { state: "failed"; error: AnyRequestError };

/** Keep the latest value of a callback without making it a dependency. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Ask with the sign of a wait (lib/pending.ts; none where the view says the wait in its own place, `aside`) for as long
 *  as each asking is on its way, not while it is waited out; the function that takes the sign away when nobody waits for
 *  it any more, and the answer. `failed` hears of each failure
 *  that is waited out, and of the same one again as its plan is carried out. */
function withSign<T>(
  load: (again: boolean) => Promise<Answer<T>>,
  signal: AbortSignal,
  failed: (error: AnyRequestError) => void,
  faults: number,
  aside = false,
) {
  let done: () => void = () => undefined;
  let last: AnyRequestError | null = null;
  const answer = askUntilAnswered(
    (again) => {
      if (!aside) done = beginWait();
      return load(again).finally(done);
    },
    signal,
    (waits) => {
      last = waits?.error ?? last;
      if (last && !signal.aborted) failed(last);
    },
    faults,
  );
  return {
    answer,
    leave: () => {
      done();
    },
  };
}

/** Run `load` whenever `key` changes (null: nothing to load), and again when the server's graphs change (a new
 *  generation of the answers held, api/client.ts). The state is the answer of the current key only. `fresh` is true on
 *  a retry: the answer is asked of the api again even when one is held. `faults`: how often a server's fault is asked
 *  again by itself, where the view has no press for it. `first`: the answer the page brought with it, from which the
 *  view's first drawing is made. `aside`: a part of the page that says its own wait in its place, so that the page's
 *  one sign stays with what was asked. The object returned is the same from one render to the next until
 *  the state changes, so that what a view builds from it (a layout, a renderer) is built once per answer. */
export function useRequest<T>(
  asked: string | null,
  load: (signal: AbortSignal, fresh: boolean) => Promise<Answer<T>>,
  { faults = 0, first, aside = false }: { faults?: number; first?: () => Answer<T> | null; aside?: boolean } = {},
): RequestState<T> & { retry: () => void } {
  const generation = useSyncExternalStore(onAnswersGeneration, answersGeneration, answersGeneration);
  const key = asked === null ? null : `${asked}\u0000${String(generation)}`;
  const [settled, setSettled] = useState<{ key: string; attempt: number; state: RequestState<T> } | null>(() => {
    const answer = key === null ? null : first?.();
    return key !== null && answer ? { key, attempt: 0, state: { state: "done", answer } } : null;
  });
  // The retries of the current key: a new key starts again at its first attempt (asked without `fresh`).
  const [tries, setTries] = useState<{ key: string | null; n: number }>({ key, n: 0 });
  if (tries.key !== key) setTries({ key, n: 0 });
  const attempt = tries.key === key ? tries.n : 0;
  const latest = useLatest(load);
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    const failed = (error: AnyRequestError) => {
      setSettled({ key, attempt, state: { state: "failed", error } });
    };
    const asking = withSign((again) => latest.current(signal, again || attempt > 0), signal, failed, faults, aside);
    asking.answer.then(
      (answer) => {
        if (signal.aborted) return;
        // What an answer draws (a figure's model, a long table) is drawn as a transition: the page keeps answering a
        // press or a key while it is made.
        startTransition(() => {
          setSettled((was) =>
            was?.key === key && was.attempt === attempt && was.state.state === "done" && was.state.answer === answer
              ? was
              : { key, attempt, state: { state: "done", answer } },
          );
        });
      },
      (error: unknown) => {
        if (!signal.aborted && !isAbort(error)) failed(asRequestError(error));
      },
    );
    return () => {
      asking.leave();
      controller.abort();
    };
  }, [key, attempt, latest, faults, aside]);
  const retry = useCallback(() => {
    setTries((t) => ({ key, n: (t.key === key ? t.n : 0) + 1 }));
  }, [key]);
  const current = key !== null && settled?.key === key && settled.attempt === attempt ? settled.state : null;
  const phase = key === null ? "idle" : current ? null : "loading";
  const state = useMemo<RequestState<T>>(
    () => current ?? (phase === "idle" ? { state: "idle" } : { state: "loading" }),
    [current, phase],
  );
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}

/** A request started by an action (a join, a file): the last one wins, the earlier is cancelled. `initial` is the state
 *  to start in (an answer kept from an earlier visit of the page). */
export function useAction<T, A extends unknown[]>(
  run: (signal: AbortSignal, ...args: A) => Promise<Answer<T>>,
  initial: RequestState<T> = { state: "idle" },
) {
  const [state, setState] = useState<RequestState<T>>(initial);
  const inHand = useRef<{ leave: () => void; args: A } | null>(null);
  const latest = useLatest(run);
  const leave = useCallback(() => {
    inHand.current?.leave();
  }, []);
  useEffect(() => leave, [leave]);
  const start = useCallback(
    (...args: A) => {
      leave();
      const controller = new AbortController();
      const { signal } = controller;
      const failed = (error: AnyRequestError) => {
        setState({ state: "failed", error });
      };
      setState({ state: "loading" });
      const asking = withSign(() => latest.current(signal, ...args), signal, failed, 0);
      inHand.current = {
        args,
        leave: () => {
          asking.leave();
          controller.abort();
        },
      };
      asking.answer.then(
        (answer) => {
          if (!signal.aborted) setState({ state: "done", answer });
        },
        (error: unknown) => {
          if (!signal.aborted && !isAbort(error)) failed(asRequestError(error));
        },
      );
    },
    [latest, leave],
  );
  const reset = useCallback(() => {
    leave();
    setState({ state: "idle" });
  }, [leave]);
  /** Ask the same again, now. */
  const retry = useCallback(() => {
    if (inHand.current) start(...inHand.current.args);
  }, [start]);
  return { ...state, start, retry, reset };
}

/** One of the reads every view shares, held from the first drawing on where the page brought it. */
export function useShared<T>(
  name: string,
  ask: (options: { signal: AbortSignal; fresh: boolean }) => Promise<Answer<T>>,
) {
  return useRequest(name, (signal, fresh) => ask({ signal, fresh }), { first: () => preloaded<T>(`/${name}`) });
}
