// How long a list on its way still takes: by the time its names took so far, and by the visitor's own share of the
// server's search time, for which a long list has to pause (`GET /limits`; the `RateLimit` header of every answer).
import type { LimitsResponse } from "../../api/types";
import type { ListRun } from "./run";

export type Counted = Pick<
  ListRun,
  "state" | "answered" | "different" | "waiting" | "asked" | "searched" | "requests" | "full"
>;

/** From this many answered requests on a time is told: the first says too little of the others. */
const TOLD_FROM = 2;

/** When the visitor's balance of search time is full again (`Date.now()`), as an answer's `RateLimit` header says it:
 *  from it the balance of any later moment follows. Null: the header names none. */
export function fullAgain(header: string | null | undefined): number | null {
  const seconds = /"search_seconds";[^,]*\bt=(\d+)/.exec(header ?? "")?.[1];
  return seconds === undefined ? null : Date.now() + Number(seconds) * 1000;
}

/** When a list will be answered (`Date.now()`), from the moment its next part is asked or was; null where it cannot be
 *  told: before its second part is answered, or while it waits for what nobody can tell the end of. */
export function endOf(run: Counted, limits: LimitsResponse | null): number | null {
  const { state, answered, different, waiting, asked, searched, requests, full } = run;
  const timed = requests.filter(({ took }) => took !== undefined);
  const start = waiting ? (waiting.why === "share" ? waiting.until : null) : asked;
  const left = different - answered;
  if (state !== "running" || start === null || timed.length < TOLD_FROM || left <= 0) return null;
  const sum = (of: (one: (typeof timed)[number]) => number) => timed.reduce((all, one) => all + of(one), 0);
  const each = sum(({ took = 0 }) => took) / sum(({ identifiers }) => identifiers);
  // The last part is asked as soon as the balance is not below zero, whatever it needs.
  const size = timed.at(-1)?.identifiers ?? left;
  const unpaused = left % size || size;
  return start + Math.max(left * each, pausesFor(Math.max(0, left - unpaused)) + Math.min(left, unpaused) * each);

  /** How long the share takes to give the search time that so many names need, ms. */
  function pausesFor(names: number): number {
    if (!limits?.allowances_enforced || !limits.rate_search_seconds || full === null) return 0;
    const back = limits.rate_search_seconds / 60;
    const balance = limits.rate_search_burst_seconds - back * Math.max(0, (full - (start ?? 0)) / 1000);
    const needed = (names * searched) / answered / 1000;
    return Math.max(0, (needed - balance) / back) * 1000;
  }
}

/* The time as it is said: coarsely, so that it does not jump with every part. */

/** The steps of a time in seconds: tens below a minute, half minutes below five, then minutes, then five of them. */
const stepAt = (seconds: number): number => (seconds < 60 ? 10 : seconds < 300 ? 30 : seconds < 1200 ? 60 : 300);

/** A time on its step. One that was said stands until the time is well past it, on either side: a time that grows is
 *  said too. */
export function onItsStep(seconds: number, said: number | null): number {
  if (said !== null && Math.abs(seconds - said) <= 0.75 * stepAt(said)) return said;
  const step = stepAt(seconds);
  return Math.round(seconds / step) * step;
}

/** A time on its step, in words: "about 40 seconds", "about 1½ minutes", "a few seconds". */
export function timeWords(seconds: number): string {
  if (seconds < 10) return "a few seconds";
  if (seconds < 60) return `about ${String(seconds)} seconds`;
  const minutes = Math.floor(seconds / 60);
  const half = seconds % 60 ? "½" : "";
  return `about ${String(minutes)}${half} ${minutes === 1 && !half ? "minute" : "minutes"}`;
}
