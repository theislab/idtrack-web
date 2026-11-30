// A batch a person started, held outside the page that started it: one run per organism, which goes on when the page
// is left (an organism switch, a row's path) and is kept for the session the moment its answer comes (once, never again
// on a later render). A batch is a pure function of its body, so a run that failed because nothing answered is asked
// again by itself when the browser is back online or the tab is shown again; a refusal that names its wait
// (`Retry-After`) is asked again by itself once, after the wait and while the tab is shown, and a refusal of that one
// automatic ask is left to the person (the run says when it was asked and that it was refused again). A busy server is
// never asked again and again by its own page.
//
// The batch is asked with every path (`explain`), so that the table, its evidence and the figure of what the paths
// crossed read one answer, and the api's JSON saved is that answer. Where the server refuses the paths themselves (the
// answer would be larger than it sends, or its refusal names `explain` as the argument to change), the batch is asked
// once more without them, as the api's own message advises, and the run says so. A refusal for time (the server busy,
// or the request out of its budget) is not a refusal of the paths: it is waited out once like any other, and only the
// person may then ask without the paths.
//
// A list of more different identifiers than one request takes (`batch_max`) is asked as the API page's recipe asks it
// (lib/batchParts.ts): its groups of copies kept whole, requests of at most the bound sent one after another, without
// the paths (a row's path is asked when the row is opened). Each request waits out a refusal that names its wait once,
// as a whole batch does; one refused for time again is sent in halves, groups kept whole; any other refusal stops the
// run where it is, and Try again goes on from that request. Every answer must come from one graph (its
// `Idtrack-Graph-Digest`); the results are put back in the order of the list, and every request id is kept.
import { useSyncExternalStore } from "react";
import {
  api,
  ApiError,
  isAbort,
  isRequestError,
  UnexpectedAnswerError,
  UnreachableError,
  type Answer,
  type AnyRequestError,
} from "../api/client";
import type { BatchRequest, BatchResponse } from "../api/types";
import type { BatchSource } from "./batchExport";
import { halves, mergeParts, planParts } from "./batchParts";
import { isRecord, readDraft, writeDraft } from "./drafts";
import { keepPlan, waitsToRetry } from "./useRequest";
import { whenIdle } from "./idle";

/** The longest wait of `Retry-After` after which a batch is asked again by itself (longer: the person decides). */
const AUTO_RETRY_MAX_SECONDS = 120;

/** One request of a list asked in parts: how many identifiers it held and what the answer said of itself. */
export interface PartAnswer {
  identifiers: number;
  requestId: string | null;
  serverTiming: string | null;
  /** The graph that answered (`Idtrack-Graph-Digest`). */
  graphDigest: string | null;
  answeredAt: string;
}

/** Where a list asked in parts stands: the requests answered and their number, and the time (ms since the epoch)
 *  until which a refusal's wait is waited out, where one is. */
export interface PartsProgress {
  answered: number;
  total: number;
  waitUntil: number | null;
}

type BatchRunState =
  | { state: "idle" }
  | {
      state: "loading";
      request: Required<BatchRequest>;
      startedAt: number;
      /** A list asked in parts: how far it is. */
      progress: PartsProgress | null;
    }
  | { state: "done"; request: Required<BatchRequest>; answer: Answer<BatchResponse>; answeredAt: string }
  | { state: "failed"; request: Required<BatchRequest>; error: AnyRequestError; progress: PartsProgress | null }
  /** The person cancelled a list asked in parts. */
  | { state: "cancelled"; request: Required<BatchRequest>; progress: PartsProgress };

/** Why a batch was answered without its paths: the server refused them (its code and message), or the person asked
 *  without them after a refusal for time (`chosen`, with that refusal's code and message). */
export interface PathsRefused {
  code: string;
  message: string;
  chosen?: boolean;
}

/** The one automatic ask of a refused batch: waiting for the time the api named (until when, in ms since the epoch),
 *  or sent (when, ISO 8601). */
type AutoRetry = { state: "waiting"; until: number } | { state: "asked"; at: string };

export interface BatchRun {
  /** Counts the runs of the organism: a page follows the run it started. */
  id: number;
  run: BatchRunState;
  source: BatchSource | null;
  /** The batch was answered without its paths, and why. */
  pathsRefused: PathsRefused | null;
  /** The person has seen the answer (on its organism's page). */
  seen: boolean;
  /** The automatic ask after a refusal that named its wait, where there is one. */
  retry: AutoRetry | null;
  /** A list asked in parts: each request, in the order sent (null: one request). */
  parts: PartAnswer[] | null;
}

/** A converted batch kept for the session: its request, the api's answer as sent, where its identifiers came from. */
interface KeptBatch {
  request: Required<BatchRequest>;
  raw: string;
  requestId: string | null;
  serverTiming: string | null;
  answeredAt?: string | null;
  source?: BatchSource | null;
  pathsRefused?: PathsRefused | null;
  /** A list asked in parts: each request; `raw` is then the answers as sent, in one JSON array. */
  parts?: PartAnswer[] | null;
}

/** The answer of a list asked in parts, from its answers as kept: each part's results matched to the identifiers sent
 *  in order (the parts were sent in the order of the groups, each group whole). */
function keptParts(kept: KeptBatch): BatchResponse {
  const answers = JSON.parse(kept.raw) as BatchResponse[];
  let at = 0;
  const parts = answers.map((answer) => {
    const identifiers = answer.results.map((r) => r.query_id);
    at += identifiers.length;
    return { identifiers, answer };
  });
  if (at !== kept.request.identifiers.length) throw new Error("A kept list in parts does not match its request.");
  return mergeParts(parts, kept.request.identifiers);
}

const isKeptBatch = (value: unknown): value is KeptBatch =>
  isRecord(value) &&
  isRecord(value["request"]) &&
  Array.isArray(value["request"]["identifiers"]) &&
  typeof value["raw"] === "string" &&
  (value["requestId"] === null || typeof value["requestId"] === "string") &&
  (value["serverTiming"] === null || typeof value["serverTiming"] === "string");

const keyOf = (organism: string) => `batch.result.${organism}`;

const runs = new Map<string, BatchRun>();
const controllers = new Map<string, AbortController>();
const listeners = new Set<() => void>();
const recoveries = new Map<string, () => void>();
let counter = 0;

function emit(): void {
  for (const listener of listeners) listener();
}

function set(organism: string, next: BatchRun): void {
  runs.set(organism, next);
  emit();
}

/** The run of an organism: the one held, else the answer kept for the session (restored once), else none. */
export function batchRun(organism: string): BatchRun {
  const held = runs.get(organism);
  if (held) return held;
  const kept = readDraft(keyOf(organism), isKeptBatch);
  let restored: BatchRun = {
    id: 0,
    run: { state: "idle" },
    source: null,
    pathsRefused: null,
    seen: true,
    retry: null,
    parts: null,
  };
  if (kept) {
    try {
      const data = kept.parts?.length ? keptParts(kept) : (JSON.parse(kept.raw) as BatchResponse);
      restored = {
        id: 0,
        run: {
          state: "done",
          request: kept.request,
          answer: { data, raw: kept.raw, requestId: kept.requestId, serverTiming: kept.serverTiming },
          answeredAt: kept.answeredAt ?? "",
        },
        source: kept.source ?? null,
        pathsRefused: kept.pathsRefused ?? null,
        seen: true,
        retry: null,
        parts: kept.parts ?? null,
      };
    } catch {
      // A kept answer that no longer reads is forgotten.
    }
  }
  runs.set(organism, restored);
  return restored;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The run of an organism, kept up to date. */
export function useBatchRun(organism: string): BatchRun {
  return useSyncExternalStore(
    subscribe,
    () => batchRun(organism),
    () => batchRun(organism),
  );
}

/** Every run of another organism that is under way, or done and not yet seen (the page says where it is). */
export function useOtherRuns(organism: string): { organism: string; run: BatchRun }[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => otherRunsKey(organism),
    () => otherRunsKey(organism),
  );
  return snapshot
    ? snapshot.split("|").flatMap((part) => {
        const o = part.split(":")[0] ?? "";
        const run = runs.get(o);
        return run ? [{ organism: o, run }] : [];
      })
    : [];
}

function otherRunsKey(organism: string): string {
  return [...runs.entries()]
    .filter(([o, r]) => o !== organism && (r.run.state === "loading" || (r.run.state === "done" && !r.seen)))
    .map(([o, r]) => `${o}:${String(r.id)}:${r.run.state}`)
    .join("|");
}

/** Mark the answer of an organism as seen (its page shows it). */
export function markSeen(organism: string): void {
  const run = runs.get(organism);
  if (run && !run.seen && run.run.state === "done") set(organism, { ...run, seen: true });
}

/** Whether a refusal of the batch with its paths is a refusal of the paths themselves, which the api advises to meet by
 *  asking without them: the answer larger than the server sends, or a refusal naming `explain` as the argument to
 *  change. A refusal for time (the server busy, the request's budget spent waiting or searching) is not: it is waited
 *  out, with the paths still asked. */
function refusesPaths(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.body.code === "response_too_large" || error.body.argument === "explain");
}

function asRequestError(error: unknown): AnyRequestError {
  if (isRequestError(error)) return error;
  return new UnexpectedAnswerError(error instanceof Error ? error.message : String(error), 0);
}

/** The api asked for a batch (a function so that tests may stand in for it). */
type Ask = (organism: string, body: BatchRequest, signal: AbortSignal) => Promise<Answer<BatchResponse>>;
let ask: Ask = (organism, body, signal) => api.batch(organism, body, signal);
/** Stand in for the api's batch (tests).
 *  @internal */
export function setBatchAsker(next: Ask | null): void {
  ask = next ?? ((organism, body, signal) => api.batch(organism, body, signal));
}

/** How a batch is started: by the person (the default), or by the page itself, once, after the wait a refusal named
 *  (`afterWait`: a refusal of it is then left to the person); with every path (the default) or, the person's choice
 *  after a refusal for time, without them (`withoutPaths`: the refusal it answers). A list of more identifiers than
 *  `bound` (the server's `batch_max`) is asked in parts; `resume` goes on with a list in parts where it stopped. */
interface StartOptions {
  afterWait?: boolean;
  withoutPaths?: PathsRefused;
  bound?: number;
  resume?: PartsPlan;
}

/** A list in parts as it is asked: the requests still to send, and those answered (with what each held). */
interface PartsPlan {
  waiting: string[][];
  answered: { identifiers: string[]; answer: Answer<BatchResponse>; answeredAt: string }[];
}

/** What every step of one run knows. */
interface RunContext {
  organism: string;
  id: number;
  controller: AbortController;
  request: Required<BatchRequest>;
  source: BatchSource | null;
  options: StartOptions;
  retry: AutoRetry | null;
}

/** Start a batch of an organism (the one before it, if still under way, is cancelled). */
export function startBatch(
  organism: string,
  request: Required<BatchRequest>,
  source: BatchSource | null,
  options: StartOptions = {},
): number {
  controllers.get(organism)?.abort();
  recoveries.get(organism)?.();
  recoveries.delete(organism);
  const controller = new AbortController();
  controllers.set(organism, controller);
  counter += 1;
  const id = counter;
  const retry: AutoRetry | null = options.afterWait ? { state: "asked", at: new Date().toISOString() } : null;
  const inParts = options.bound !== undefined && request.identifiers.length > options.bound;
  const first: Required<BatchRequest> = { ...request, explain: !inParts && !options.withoutPaths };
  const plan = inParts && options.bound !== undefined ? (options.resume ?? newPlan(first, options.bound)) : null;
  set(organism, {
    id,
    run: {
      state: "loading",
      request: first,
      startedAt: Date.now(),
      progress: plan ? progressOf(plan, null) : null,
    },
    source,
    pathsRefused: options.withoutPaths ?? null,
    seen: false,
    retry,
    parts: null,
  });
  const context: RunContext = { organism, id, controller, request: first, source, options, retry };
  void (plan ? askInParts(context, plan) : askWhole(context));
  return id;
}

/** The requests of a list in parts (a list of one group over the bound is refused by the page before it is asked). */
function newPlan(request: Required<BatchRequest>, bound: number): PartsPlan {
  const planned = planParts(request.identifiers, bound);
  return { waiting: planned.parts ?? [request.identifiers], answered: [] };
}

function progressOf(plan: PartsPlan, waitUntil: number | null): PartsProgress {
  return { answered: plan.answered.length, total: plan.answered.length + plan.waiting.length, waitUntil };
}

const isCurrent = (context: RunContext) =>
  runs.get(context.organism)?.id === context.id && !context.controller.signal.aborted;

/** Keep a run's answer for the session once, as it came (a full storage keeps it in memory only): written once the
 *  answer has been drawn (a second after it came) and the browser is idle, so that writing a large answer holds
 *  neither its first frames nor a press; on a browser that is never idle, at most `KEEP_WAIT_MS` later. */
function keep(context: RunContext, kept: KeptBatch): void {
  window.setTimeout(() => {
    whenIdle(() => {
      if (runs.get(context.organism)?.id === context.id) writeDraft(keyOf(context.organism), kept);
    }, KEEP_WAIT_MS);
  }, KEEP_AFTER_MS);
}

/** How long a kept answer waits for the browser to be idle before it is written all the same. */
const KEEP_WAIT_MS = 2000;

/** How long after an answer came it is kept for the session, at the browser's next idle moment. */
const KEEP_AFTER_MS = 1000;

/** A batch in one request, with every path, and once more without them where the server refuses the paths. */
async function askWhole(context: RunContext): Promise<void> {
  const { organism, id, controller, request, source, options, retry } = context;
  let body = request;
  let refused: PathsRefused | null = options.withoutPaths ?? null;
  try {
    let answer: Answer<BatchResponse>;
    try {
      answer = await ask(organism, body, controller.signal);
    } catch (error) {
      if (!body.explain || !refusesPaths(error)) throw error;
      refused = { code: error.body.code, message: error.body.message };
      body = { ...request, explain: false };
      if (isCurrent(context))
        set(organism, {
          id,
          run: { state: "loading", request: body, startedAt: Date.now(), progress: null },
          source,
          pathsRefused: refused,
          seen: false,
          retry,
          parts: null,
        });
      answer = await ask(organism, body, controller.signal);
    }
    if (!isCurrent(context)) return;
    const answeredAt = new Date().toISOString();
    keep(context, {
      request: body,
      raw: answer.raw,
      requestId: answer.requestId,
      serverTiming: answer.serverTiming,
      answeredAt,
      source,
      pathsRefused: refused,
    });
    set(organism, {
      id,
      run: { state: "done", request: body, answer, answeredAt },
      source,
      pathsRefused: refused,
      seen: false,
      retry,
      parts: null,
    });
  } catch (error) {
    failed(context, error, body, refused, null);
  }
}

/** A run that failed: said, and asked again by itself where waiting is the remedy (once after a named wait; a list in
 *  parts has waited at its request already). */
function failed(
  context: RunContext,
  error: unknown,
  body: Required<BatchRequest>,
  refused: PathsRefused | null,
  plan: PartsPlan | null,
): void {
  const { organism, id, controller, request, source, options, retry } = context;
  if (controller.signal.aborted || isAbort(error) || !isCurrent(context)) return;
  const failure = asRequestError(error);
  const wait =
    !plan && !options.afterWait && waitsToRetry(failure) && (failure.retryAfter ?? 0) <= AUTO_RETRY_MAX_SECONDS;
  set(organism, {
    id,
    run: { state: "failed", request: body, error: failure, progress: plan ? progressOf(plan, null) : null },
    source,
    pathsRefused: refused,
    seen: false,
    retry: wait ? { state: "waiting", until: failure.receivedAt + (failure.retryAfter ?? 0) * 1000 } : retry,
    parts: null,
  });
  if (plan) resumable.set(organism, { id, plan });
  recover({ organism, id, request, source, failure, wait, refused, options, plan });
}

/** Wait until `until` (ms since the epoch) and the tab is shown; rejects when the run is cancelled. */
function waitShown(until: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer = 0;
    const done = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
      signal.removeEventListener("abort", stop);
    };
    const shown = () => {
      if (document.visibilityState !== "visible") return;
      done();
      resolve();
    };
    const stop = () => {
      done();
      reject(new DOMException("The run was cancelled.", "AbortError"));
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

/** One request of a list in parts: a refusal that names its wait is waited out once (while the tab is shown) and the
 *  request asked again; refused for time again, it asks to be sent in halves; any other refusal stops the run. */
async function askPart(context: RunContext, part: string[], plan: PartsPlan): Promise<Answer<BatchResponse> | "halve"> {
  let waited = false;
  for (;;) {
    try {
      return await ask(context.organism, { ...context.request, identifiers: part }, context.controller.signal);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (waited && error.body.code === "request_budget_exceeded" && halves(part)) return "halve";
      if (waited || !waitsToRetry(error) || (error.retryAfter ?? 0) > AUTO_RETRY_MAX_SECONDS) throw error;
      waited = true;
      const until = error.receivedAt + (error.retryAfter ?? 0) * 1000;
      showProgress(context, plan, until);
      await waitShown(until, context.controller.signal);
      showProgress(context, plan, null);
    }
  }
}

function showProgress(context: RunContext, plan: PartsPlan, waitUntil: number | null): void {
  if (!isCurrent(context)) return;
  const held = runs.get(context.organism);
  if (held?.run.state !== "loading") return;
  set(context.organism, { ...held, run: { ...held.run, progress: progressOf(plan, waitUntil) } });
}

/** A list in parts: each request in turn, then one answer in the order of the list, from one graph. */
async function askInParts(context: RunContext, plan: PartsPlan): Promise<void> {
  const { organism, id, request, source, retry } = context;
  try {
    for (let part = plan.waiting[0]; part; part = plan.waiting[0]) {
      const answer = await askPart(context, part, plan);
      if (!isCurrent(context)) return;
      if (answer === "halve") plan.waiting.splice(0, 1, ...(halves(part) ?? [part]));
      else {
        plan.waiting.shift();
        plan.answered.push({ identifiers: part, answer, answeredAt: new Date().toISOString() });
      }
      showProgress(context, plan, null);
    }
    const graphs = [...new Set(plan.answered.flatMap((p) => (p.answer.graphDigest ? [p.answer.graphDigest] : [])))];
    if (graphs.length > 1)
      throw new UnexpectedAnswerError(
        `The server's graph changed while the list was converted: its ${String(plan.answered.length)} requests were answered by ${String(graphs.length)} graphs (${graphs.map((d) => d.slice(0, 12)).join(", ")}). Convert the list again.`,
        0,
      );
    const data = mergeParts(
      plan.answered.map((p) => ({ identifiers: p.identifiers, answer: p.answer.data })),
      request.identifiers,
    );
    // The answers as sent, each byte for byte, in one JSON array in the order they were asked.
    const raw = `[${plan.answered.map((p) => p.answer.raw).join(",")}]`;
    const answeredAt = new Date().toISOString();
    const parts: PartAnswer[] = plan.answered.map((p) => ({
      identifiers: p.identifiers.length,
      requestId: p.answer.requestId,
      serverTiming: p.answer.serverTiming,
      graphDigest: p.answer.graphDigest ?? null,
      answeredAt: p.answeredAt,
    }));
    const answer: Answer<BatchResponse> = {
      data,
      raw,
      requestId: null,
      serverTiming: null,
      graphDigest: graphs[0] ?? null,
    };
    keep(context, { request, raw, requestId: null, serverTiming: null, answeredAt, source, pathsRefused: null, parts });
    resumable.delete(organism);
    set(organism, {
      id,
      run: { state: "done", request, answer, answeredAt },
      source,
      pathsRefused: null,
      seen: false,
      retry,
      parts,
    });
  } catch (error) {
    failed(context, error, request, null, plan);
  }
}

/** Ask a failed batch again by itself where waiting is the remedy, as long as it is still the organism's run: when the
 *  browser is back online or the tab is shown again (nothing answered), or once after the wait a refusal named, when
 *  the tab is shown (`wait`). A run the person asked without the paths is asked so again; a list in parts goes on
 *  where it stopped. */
function recover({
  organism,
  id,
  request,
  source,
  failure,
  wait,
  refused,
  options: started,
  plan,
}: {
  organism: string;
  id: number;
  request: Required<BatchRequest>;
  source: BatchSource | null;
  failure: AnyRequestError;
  wait: boolean;
  refused: PathsRefused | null;
  options: StartOptions;
  plan: PartsPlan | null;
}): void {
  const stillFailed = () => {
    const run = runs.get(organism);
    return run?.id === id && run.run.state === "failed";
  };
  const options = (afterWait: boolean): StartOptions => ({
    afterWait,
    ...(refused?.chosen ? { withoutPaths: refused } : {}),
    ...(started.bound !== undefined ? { bound: started.bound } : {}),
    ...(plan ? { resume: plan } : {}),
  });
  if (failure instanceof UnreachableError) {
    // Said by the failure's statement: asked again when the browser is back online or the tab is shown again.
    keepPlan(failure, { by: "connection" });
    const again = () => {
      if (document.visibilityState === "visible" && navigator.onLine && stillFailed()) {
        stop();
        startBatch(organism, request, source, options(false));
      }
    };
    const stop = () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      recoveries.delete(organism);
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    recoveries.set(organism, stop);
    return;
  }
  if (!wait || !(failure instanceof ApiError)) return;
  const left = Math.max(0, failure.receivedAt + (failure.retryAfter ?? 0) * 1000 - Date.now());
  // After the wait, asked once: at once where the tab is shown, else when it is shown again.
  const again = () => {
    if (document.visibilityState !== "visible") return;
    stop();
    if (stillFailed()) startBatch(organism, request, source, options(true));
  };
  const timer = window.setTimeout(() => {
    document.addEventListener("visibilitychange", again);
    again();
  }, left);
  const stop = () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", again);
    recoveries.delete(organism);
  };
  recoveries.set(organism, stop);
}

/** The list in parts a failed run stopped in, by organism (Try again goes on from there). */
const resumable = new Map<string, { id: number; plan: PartsPlan }>();

/** Ask the organism's last batch again now (Try again): with every path, or without them where the person chooses so
 *  after a refusal for time (that refusal is then said beside the answer); a list in parts (`bound`) goes on from the
 *  request where it stopped. */
export function retryBatch(organism: string, withoutPaths = false, bound?: number): void {
  const run = runs.get(organism);
  if (!run || run.run.state === "idle") return;
  const request = run.run.request;
  const refusal = run.run.state === "failed" && run.run.error instanceof ApiError ? run.run.error.body : null;
  const stopped = resumable.get(organism);
  const resume = stopped?.id === run.id && run.run.state === "failed" ? stopped.plan : undefined;
  startBatch(organism, { ...request, explain: true }, run.source, {
    ...(withoutPaths
      ? { withoutPaths: { code: refusal?.code ?? "", message: refusal?.message ?? "", chosen: true } }
      : {}),
    ...(bound !== undefined ? { bound } : {}),
    ...(resume ? { resume } : {}),
  });
}

/** Cancel a list in parts under way: nothing more is asked, and what it answered is let go. */
export function cancelBatch(organism: string): void {
  const run = runs.get(organism);
  if (run?.run.state !== "loading" || !run.run.progress) return;
  controllers.get(organism)?.abort();
  resumable.delete(organism);
  set(organism, {
    ...run,
    run: { state: "cancelled", request: run.run.request, progress: run.run.progress },
    seen: true,
  });
}

/** Forget every run (tests).
 *  @internal */
export function resetBatchRuns(): void {
  for (const c of controllers.values()) c.abort();
  for (const stop of recoveries.values()) stop();
  controllers.clear();
  recoveries.clear();
  resumable.clear();
  runs.clear();
  emit();
}
