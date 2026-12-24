// What the site does about a question that got no answer, one rule for every question it asks: one identifier, a part of
// a list, a list's date, a join, a file.
//
// What passes is waited out for as long as the question stands, and the question is then asked again by itself: a
// browser without a network until its connection returns; a server that does not answer, or that has no room, for longer
// each time (STEPS), or for the time it names (`Retry-After`). A server that was away is asked again as soon as it
// answers anything, which the load monitor hears first (lib/loadStore.ts). Nothing is asked of a server while the tab is
// hidden, but for a wait that is the visitor's own share of it. Whatever else fails is the question's own fault or the
// server's, which no waiting mends: the person decides.
//
// The plan of a failure is kept with it (`nextAskOf`), and what a page says will happen next is read from there, so that
// no page promises what is not planned.
import {
  ApiError,
  browserOffline,
  isAbort,
  isRequestError,
  UnexpectedAnswerError,
  UnreachableError,
  type AnyRequestError,
} from "../api/client";
import { loadStore } from "./loadStore";

/** Why a question waits, and until when it does. */
export interface Waiting {
  /** The browser has no network; no answer came; the server has no room now; the visitor's own share of the server is
   *  used up; the server failed and is asked once more. */
  why: "offline" | "gone" | "busy" | "share" | "fault";
  /** Why, in a sentence. */
  said: string;
  /** The wait in seconds and its end (`Date.now()`); null: only the connection's return ends it. */
  seconds: number | null;
  until: number | null;
  /** The question failed before this too. */
  again: boolean;
}

/** The waits after one failure and the next, in seconds; the last again and again. */
const STEPS = [5, 10, 20, 40, 60] as const;
const stepOf = (nth: number): number => STEPS[Math.min(nth, STEPS.length - 1)] ?? 60;

/** How long a question is on its way before the page says that no answer has come yet, in ms. */
export const QUIET_MS = 8000;
export const NO_ANSWER_YET = "No answer has come yet. If none comes, it is asked again by itself.";
/** Said in its place while the part of the page that draws the answer has not come (lib/lazyPart.ts): the answer itself
 *  may be there, or may be missing too. */
export const NOT_WHOLE_YET = "The answer has not come whole yet. What is missing is asked for again by itself.";

/** What of the visitor's own share is used up, as the refusal names it. */
export const SHARES: Record<NonNullable<ApiError["body"]["allowance"]>, string> = {
  search_seconds: "Your share of the server’s search time is used up.",
  searches: "Your share of the server’s searches is used up.",
  reads: "Your share of the server’s requests is used up.",
  concurrent_searches: "The server is still answering your other searches.",
};

/** Whether a failure passes while the question stays as it is: no answer, one that broke off, a question that did not
 *  arrive in time, a server without room. (What a search took too long for is not among them: it asks for less.) */
export function passes(error: AnyRequestError): boolean {
  if (error instanceof UnreachableError) return true;
  if (!(error instanceof ApiError)) return false;
  return error.status === 408 || error.status === 429 || error.body.code === "server_busy";
}

/** Whether the server failed in itself, or answered in another form than its document's. */
const isFault = (error: AnyRequestError): boolean =>
  error instanceof UnexpectedAnswerError || (error instanceof ApiError && error.status >= 500);

/** What happens after a failure, the `nth` in a row of its question (from 0): when it is asked again by itself, or null
 *  where the person decides. `faults`: how often a server's fault is asked again, where nobody can press for it. */
export function planOf(error: AnyRequestError, nth: number, faults = 0): Waiting | null {
  const waits = (why: Waiting["why"], said: string, seconds: number): Waiting => ({
    why,
    said,
    seconds,
    until: Date.now() + seconds * 1000,
    again: nth > 0,
  });
  if (error instanceof UnreachableError && error.offline)
    return { why: "offline", said: "This browser is offline.", seconds: null, until: null, again: nth > 0 };
  if (!passes(error))
    return isFault(error) && nth < faults ? waits("fault", "The server failed.", stepOf(nth + 1)) : null;
  // The first wait is as long as the server says; one refused again waits as if nothing was named, or longer.
  const named = error instanceof UnexpectedAnswerError ? null : error.retryAfter;
  const seconds = named === null ? stepOf(nth) : Math.max(named, nth ? stepOf(nth - 1) : 0);
  if (error instanceof UnreachableError) return waits("gone", "The server does not answer.", seconds);
  const { allowance } = (error as ApiError).body;
  if (allowance) return waits("share", SHARES[allowance], seconds);
  if ((error as ApiError).status === 408)
    return waits("gone", "The question did not reach the server in time.", seconds);
  return waits("busy", "The server is busy.", seconds);
}

const plans = new WeakMap<AnyRequestError, Waiting>();

/** What was planned after this failure (null: nothing happens by itself); once it is asked again, that it is asked now. */
export const nextAskOf = (error: AnyRequestError): Waiting | null => plans.get(error) ?? null;

/** When a question that waits is asked again, as the end of a sentence: "asked again in 10 s". */
export function againWords({ why, seconds }: Pick<Waiting, "why" | "seconds">): string {
  if (seconds === null) return "asked again when the connection returns";
  if (seconds <= 0) return "asked again now";
  return `asked again in ${String(seconds)} s${why === "gone" ? ", or as soon as the server answers" : ""}`;
}

/** What a button says that was pressed and waits for the answer to a question of its own. */
export const waitsForWords = ({ why }: Waiting): string =>
  why === "offline" ? "Waiting for the connection…" : "Waiting for the server…";

/** The wait itself: it ends when its time is over, and the wait for a connection or a server that was away as soon as
 *  there is a sign of it (the browser's own, an answer to the load monitor, the person back at the page); or when the
 *  signal is aborted. */
export function untilAgain({ why, until, again }: Waiting, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const away = why === "offline" || why === "gone";
    const begun = Date.now();
    let due = until;
    let timer = 0;
    /** The server answered, whatever the browser says of its network. */
    let heard = false;
    const go = () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", shown);
      signal.removeEventListener("abort", go);
      unheard();
      resolve();
    };
    const look = () => {
      window.clearTimeout(timer);
      if (due === null) return;
      const left = due - Date.now();
      if (left > 0) timer = window.setTimeout(look, left);
      else if ((heard || !browserOffline()) && (why === "share" || document.visibilityState === "visible")) go();
    };
    const online = () => {
      if (away) due = Date.now();
      look();
    };
    const shown = () => {
      if (away && !browserOffline() && document.visibilityState === "visible") due = Date.now();
      look();
    };
    // A server that answers everything but this question is asked it no more often than the first step.
    const answered = () => {
      heard = true;
      due = Math.min(due ?? Infinity, begun + (again ? stepOf(0) * 1000 : 0));
      look();
    };
    const unheard = away ? loadStore.onAnswer(answered) : () => undefined;
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", shown);
    signal.addEventListener("abort", go);
    if (signal.aborted) {
      go();
      return;
    }
    if (away) loadStore.readFailed();
    look();
  });
}

/** Ask a question until it has its answer, or a failure that no waiting mends, which is thrown. `ask` is told whether the
 *  question was asked before; `told` hears of every failure that is waited out with its plan, and null as the question is
 *  asked again. */
export async function askUntilAnswered<T>(
  ask: (again: boolean) => Promise<T>,
  signal: AbortSignal,
  told: (waits: { error: AnyRequestError; waiting: Waiting } | null) => void = () => undefined,
  faults = 0,
): Promise<T> {
  for (let nth = 0; ; nth++) {
    try {
      return await ask(nth > 0);
    } catch (thrown) {
      if (signal.aborted || isAbort(thrown)) throw thrown;
      const error = asRequestError(thrown);
      const waiting = planOf(error, nth, faults);
      if (!waiting) throw error;
      plans.set(error, waiting);
      told({ error, waiting });
      await untilAgain(waiting, signal);
      signal.throwIfAborted();
      plans.set(error, { ...waiting, seconds: 0, until: null });
      told(null);
    }
  }
}

/** What a request threw, as one of the failures the site tells apart. */
export const asRequestError = (error: unknown): AnyRequestError =>
  isRequestError(error) ? error : new UnexpectedAnswerError(error instanceof Error ? error.message : String(error), 0);
