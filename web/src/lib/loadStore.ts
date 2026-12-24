// What the page knows of the server's load: one store for the masthead's "Server busy" and the card "Server load". It asks
// `/status` every 5 s while the card is open, a search would wait or no server answers, every 15 s else (every minute
// where the visitor asks to save data), never while the tab is hidden, and only while something shows it. A request that has waited longer than LATE_MS makes the reading late;
// one unanswered after STATUS_TIMEOUT_MS is given up; a refusal's Retry-After is waited before the next ask. A read that
// finds no server has the store ask at once (`readFailed`), so that the masthead does not say for another quarter of a
// minute that all is well. While something waits for the server to answer again (`onAnswer`), `/health`, which costs the
// server nothing, is asked every second or two, and whatever waits is told of the first answer of either.
import { useSyncExternalStore } from "react";
import { ApiError, api, isRequestError, UnexpectedAnswerError, type Answer } from "../api/client";
import type { StatusResponse } from "../api/types";
import {
  CLOSED_INTERVAL_MS,
  LATE_MS,
  OPEN_INTERVAL_MS,
  savesData,
  SAVING_INTERVAL_MS,
  searchWouldWait,
  STATUS_TIMEOUT_MS,
  type FailureKind,
} from "./load";
import { firstOf } from "./signals";

export interface LoadSnapshot {
  /** The last answer of `/status`, when one came. */
  latest: { status: StatusResponse; receivedAt: number } | null;
  /** The last request failed: why, in words, when, and how: refused (the api's own refusal, a 429 or 503 of /status),
   *  unreadable (an answer the page cannot read: not JSON, or not of the document's form) or unreachable (no answer
   *  at all, or none within STATUS_TIMEOUT_MS). `retryAt`: the next ask waits for the refusal's Retry-After. */
  failure: { message: string; at: number; kind: FailureKind; retryAt: number | null } | null;
  /** A request of /status on its way for longer than LATE_MS: since when it was sent. */
  late: { since: number } | null;
  /** A search would wait (`searchWouldWait`) by the last answer and by the one before it. */
  busy: boolean;
  /** The card stands open. */
  open: boolean;
}

type Fetcher = (signal: AbortSignal) => Promise<Answer<StatusResponse>>;

/** The least time between two asks that failed reads bring about (a page of several figures fails several at once). */
const READ_FAILED_APART_MS = 2000;
/** The pause between two asks whether a server that was away is back, in ms, and as much again by chance, so that the
 *  pages that wait for it do not all ask at one moment. */
export const KNOCK_MS = 1000;

/** The ask was given up after STATUS_TIMEOUT_MS. */
class StatusTimeout extends Error {}

function failureText(error: unknown): string {
  if (error instanceof StatusTimeout) return `/status did not answer within ${STATUS_TIMEOUT_MS / 1000} s.`;
  if (error instanceof ApiError) return `The API answered ${error.status} ${error.body.code}: ${error.body.message}`;
  if (isRequestError(error)) return error.message;
  return error instanceof Error ? error.message : String(error);
}

function failureKind(error: unknown): FailureKind {
  if (error instanceof ApiError) return "refused";
  if (error instanceof UnexpectedAnswerError) return "unreadable";
  return "unreachable";
}

export class LoadStore {
  private snapshot: LoadSnapshot = { latest: null, failure: null, late: null, busy: false, open: false };
  private readonly listeners = new Set<() => void>();
  private readonly answered = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lateTimer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private lastAsked = 0;
  private knocking: AbortController | null = null;
  private readonly fetcher: Fetcher;
  private readonly now: () => number;
  private readonly hidden: () => boolean;
  private readonly saving: () => boolean;
  private readonly knock: (signal: AbortSignal) => Promise<unknown>;

  constructor(
    fetcher: Fetcher = (signal) => api.status(signal),
    now: () => number = () => Date.now(),
    hidden: () => boolean = () => typeof document !== "undefined" && document.visibilityState === "hidden",
    saving: () => boolean = savesData,
    knock: (signal: AbortSignal) => Promise<unknown> = (signal) => api.health(signal),
  ) {
    this.fetcher = fetcher;
    this.now = now;
    this.hidden = hidden;
    this.saving = saving;
    this.knock = knock;
  }

  getSnapshot = (): LoadSnapshot => this.snapshot;

  /** Call `listener` after each answer of the server from now on; while anything listens, the server is asked. */
  onAnswer = (listener: () => void): (() => void) => {
    this.answered.add(listener);
    if (!this.knocking) void this.untilHeard();
    return () => {
      this.answered.delete(listener);
      if (this.answered.size === 0) {
        this.knocking?.abort();
        this.knocking = null;
      }
    };
  };

  private tellAnswered(): void {
    for (const listener of [...this.answered]) listener();
  }

  /** Ask whether the server answers, again and again, as long as anything waits to hear it; nothing while the tab is
   *  hidden (what waits asks by itself as the tab is shown). */
  private async untilHeard(): Promise<void> {
    const controller = new AbortController();
    this.knocking = controller;
    const { signal } = controller;
    while (this.knocking === controller) {
      await new Promise((resolve) => setTimeout(resolve, KNOCK_MS * (1 + Math.random())));
      if (this.knocking !== controller || this.hidden()) continue;
      try {
        await this.knock(firstOf(signal, AbortSignal.timeout(STATUS_TIMEOUT_MS)));
        this.tellAnswered();
      } catch {
        // Not yet.
      }
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  };

  /** The interval in force: shorter while the card is open, a search would wait, or no server answers; longer
   *  where the visitor asks to save data. */
  interval(): number {
    const { open, latest, failure } = this.snapshot;
    return open || failure?.kind === "unreachable" || (latest && searchWouldWait(latest.status))
      ? OPEN_INTERVAL_MS
      : this.saving()
        ? SAVING_INTERVAL_MS
        : CLOSED_INTERVAL_MS;
  }

  /** A read of the page found no server, or waits long for it: ask now, unless the store did a moment ago or is asking. */
  readFailed(): void {
    if (this.listeners.size && !this.controller && this.now() - this.lastAsked >= READ_FAILED_APART_MS)
      this.schedule(0);
  }

  setOpen(open: boolean): void {
    if (this.snapshot.open === open) return;
    this.set({ open });
    // Opening asks at once when the last answer is older than the open interval; closing slows the next ask.
    if (this.listeners.size) this.schedule(open && this.now() - this.lastAsked >= OPEN_INTERVAL_MS ? 0 : null);
  }

  /** The tab was hidden or shown (`visibilitychange`). */
  visibilityChanged = (): void => {
    if (!this.listeners.size) return;
    if (this.hidden()) this.clear();
    else this.schedule(this.now() - this.lastAsked >= this.interval() ? 0 : null);
  };

  private start(): void {
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.visibilityChanged);
    this.schedule(this.now() - this.lastAsked >= this.interval() ? 0 : null);
  }

  private stop(): void {
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.visibilityChanged);
    this.clear();
    this.clearLate();
    this.controller?.abort();
    this.controller = null;
    if (this.snapshot.late) this.set({ late: null });
  }

  private clearLate(): void {
    if (this.lateTimer !== null) clearTimeout(this.lateTimer);
    this.lateTimer = null;
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Ask after `delay` ms, or when the interval since the last ask has passed (`null`). */
  private schedule(delay: number | null): void {
    this.clear();
    if (this.hidden()) return;
    // A refusal's Retry-After holds whatever asks: opening the card, the tab shown again.
    const retryAt = this.snapshot.failure?.retryAt ?? null;
    const due = delay ?? Math.max(0, this.lastAsked + this.interval() - this.now());
    const wait = retryAt === null ? due : Math.max(due, retryAt - this.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.ask();
    }, wait);
  }

  private async ask(): Promise<void> {
    // One request at a time: a request on its way (late, perhaps) is waited for, never replaced.
    if (this.hidden() || !this.listeners.size || this.controller) return;
    const controller = new AbortController();
    this.controller = controller;
    const asked = this.now();
    this.lastAsked = asked;
    // Still unanswered after LATE_MS: the reading is late until an answer comes.
    this.clearLate();
    this.lateTimer = setTimeout(() => {
      this.lateTimer = null;
      if (this.controller !== controller) return;
      this.set({ late: { since: asked } });
    }, LATE_MS);
    const timeout = setTimeout(() => {
      controller.abort(new StatusTimeout());
    }, STATUS_TIMEOUT_MS);
    let retryAt: number | null = null;
    try {
      const answer = await this.fetcher(controller.signal);
      if (this.controller !== controller) return;
      const at = this.now();
      const before = this.snapshot.latest;
      this.set({
        busy: searchWouldWait(answer.data) && before !== null && searchWouldWait(before.status),
        latest: { status: answer.data, receivedAt: at },
        failure: null,
        late: null,
      });
      this.tellAnswered();
    } catch (error) {
      if (this.controller !== controller) return;
      const reason: unknown = controller.signal.aborted ? controller.signal.reason : error;
      if (controller.signal.aborted && !(reason instanceof StatusTimeout)) return;
      const at = this.now();
      // A refusal that names its wait is not asked again before it (Retry-After, in seconds).
      if (reason instanceof ApiError && reason.retryAfter !== null) retryAt = at + reason.retryAfter * 1000;
      this.set({
        busy: false,
        failure: { message: failureText(reason), at, kind: failureKind(reason), retryAt },
        late: null,
      });
    } finally {
      clearTimeout(timeout);
      if (this.controller === controller) {
        this.clearLate();
        this.controller = null;
      }
    }
    if (this.listeners.size) this.schedule(retryAt === null ? null : Math.max(retryAt - this.now(), this.interval()));
  }

  private set(change: Partial<LoadSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}

/** The page's one store. */
export const loadStore = new LoadStore();

export function useLoad(store: LoadStore = loadStore): LoadSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
