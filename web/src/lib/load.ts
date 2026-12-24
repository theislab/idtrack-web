// The server's load (`GET /api/v1/status`) for the masthead's "Server busy" and the card "Server load": the state rule and
// the words for it, and how long an answer takes now.
import type { StatusResponse } from "../api/types";
import { groupedInteger, plural } from "./numbers";

/** The share of the search threads at work from which the server reads as busy. */
export const BUSY_SHARE = 0.7;
/** The share of the memory limit from which the server's footprint reads as near its bound: the room left before the
 *  kernel would end a worker is then a tenth of the bound. */
export const MEMORY_SHARE = 0.9;

export type LoadState =
  "ok" | "busy" | "memory" | "saturated" | "failing" | "late" | "refused" | "unreadable" | "unreachable" | "waiting";

/** Whether a state's values are the last answer's, not current. */
export function isStale(state: LoadState): boolean {
  return state === "late" || state === "refused" || state === "unreadable" || state === "unreachable";
}

/** A request of /status still unanswered after this long makes the reading late: its values are then the last
 *  answer's, said to be old (below the open interval, so that a late answer is told before the next ask is due). */
export const LATE_MS = 4_000;
/** A request of /status unanswered after this long is given up (the reading is then unreachable). */
export const STATUS_TIMEOUT_MS = 30_000;

/** What each state says of the server now, in one clause after its word (README.md, "The server's load", has the rule of
 *  each; the times and the retry are said in a line of their own). */
export const STATE_SENTENCES: Record<LoadState, string> = {
  ok: "No work waits.",
  busy: "Most search threads work; the next searches may wait.",
  memory: "Little room is left before a worker is ended.",
  saturated: "Work waits for a free worker.",
  failing: "Requests failed in the last 5 minutes.",
  late: "/status has not answered yet.",
  refused: "/status answered with a refusal.",
  unreadable: "/status answered with something this page cannot read.",
  unreachable: "No answer from /status.",
  waiting: "The first answer of /status is on its way.",
};

/** The state's clause for the answer read: of a failing server, how many requests failed. */
export function stateSentence(state: LoadState, status: StatusResponse | null): string {
  const failed = status?.requests.faults_last_300_seconds ?? 0;
  if (state !== "failing" || failed === 0) return STATE_SENTENCES[state];
  return `${plural(failed, "request")} failed in the last 5 minutes.`;
}

export const STATE_WORDS: Record<LoadState, string> = {
  ok: "OK",
  busy: "Busy",
  memory: "Memory high",
  saturated: "Saturated",
  failing: "Answers fail",
  late: "Late",
  refused: "Refused",
  unreadable: "Unreadable",
  unreachable: "Unreachable",
  waiting: "Reading",
};

/** All the work waiting: the sum of the three places the api counts apart. They never overlap, so each request counts
 *  once: searches in the queues the workers share, searches waiting for a search thread of their own worker, and
 *  connections in the kernel's listen queue (one that is `null`, not read, counts nothing). */
export function workWaiting({ requests }: StatusResponse): number {
  return requests.searches_waiting + (requests.searches_queued ?? 0) + (requests.connections_waiting ?? 0);
}

/** The share of the memory limit the server's processes hold (their PSS summed), or `null` where either is unknown. */
export function memoryShare(status: StatusResponse): number | null {
  const { pss_bytes: pss, limit_bytes: limit } = status.memory;
  if (pss === null || limit === null || limit <= 0) return null;
  return pss / limit;
}

/** The share of the search threads of the workers alive that are at work now, or `null` with none alive. */
export function occupancy(status: StatusResponse): number | null {
  const { searches_running: running, search_threads: threads } = status.requests;
  return threads > 0 ? running / threads : null;
}

/** Whether a search sent now would wait: work waits already, or every search thread is at work. The masthead says
 *  "Server busy" while it holds. */
export function searchWouldWait(status: StatusResponse): boolean {
  return workWaiting(status) > 0 || (occupancy(status) ?? 0) >= 1;
}

/** Which state an answer of `/status` shows. A request that failed wins over all: a server that answers nothing may have
 *  no work at all. Then saturated over the memory's bound, which wins over busy; a share the api could not measure is
 *  not used. */
export function loadState(status: StatusResponse): "ok" | "busy" | "memory" | "saturated" | "failing" {
  if (status.requests.faults_last_300_seconds > 0) return "failing";
  if (workWaiting(status) > 0) return "saturated";
  const memory = memoryShare(status);
  if (memory !== null && memory >= MEMORY_SHARE) return "memory";
  const searching = occupancy(status);
  if (searching !== null && searching >= BUSY_SHARE) return "busy";
  return "ok";
}

/** A time of the latency as a bound: whole milliseconds, or seconds to one decimal, rounded up, never parted from its unit. */
function within(ms: number): string {
  return ms > 1000
    ? `${(Math.ceil(ms / 100) / 10).toFixed(1)}\u00a0s`
    : `${String(Math.max(1, Math.ceil(ms)))}\u00a0ms`;
}

/** How long an answer takes now, in one sentence: the half and the 95 in 100 of the most recent requests (at most
 *  1,000, of the last minutes: `latency` of the answer). */
export function answerTimes({ requests: { latency } }: StatusResponse): string {
  const { count, p50_ms: half, p95_ms: most } = latency;
  if (count === 0 || half === null || most === null)
    return `No request ended in the last ${plural(Math.round(latency.window_seconds / 60), "minute")}.`;
  if (count === 1) return `The last request was answered within ${within(most)}.`;
  return `Half of the last ${groupedInteger(count)} requests were answered within ${within(half)}, 95 in 100 within ${within(most)}.`;
}

/** The polling intervals: while the card is open or a search would wait, else (nothing while the tab is hidden), and
 *  else where the visitor asks to save data. */
export const OPEN_INTERVAL_MS = 5_000;
export const CLOSED_INTERVAL_MS = 15_000;
export const SAVING_INTERVAL_MS = 60_000;

/** The visitor has asked the browser to save data (Chromium tells it; elsewhere it is not known, and not so). */
export const savesData = (): boolean =>
  typeof navigator !== "undefined" &&
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** How the last request of /status failed: refused (the api's own refusal), unreadable (an answer this page cannot
 *  read) or unreachable (no answer at all). */
export type FailureKind = "refused" | "unreadable" | "unreachable";

/** The state shown: the failure's after a failed request, reading before any answer, late while a
 *  request has waited longer than `LATE_MS`, else the last answer's. */
export function monitorState(
  latest: { status: StatusResponse } | null,
  failure: FailureKind | null,
  late = false,
): LoadState {
  if (failure) return failure;
  if (!latest) return "waiting";
  if (late) return "late";
  return loadState(latest.status);
}

/** A time of the browser's clock, hours to seconds. */
export function clock(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
