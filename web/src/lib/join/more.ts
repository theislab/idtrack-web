// The lists of a join after the first two: each is converted as any list is (lib/list/run.ts), one after the other, to
// what the two were converted to, and stands with its answers as long as the join does. A list that this browser
// converted before comes with the answers it has, and with the genes chosen in its ties.
import { UnexpectedAnswerError, type AnyRequestError } from "../../api/client";
import type { JoinRequest } from "../../api/types";
import { rangeArgument, type ListDate } from "../list/date";
import type { Chosen } from "../list/outcome";
import { convertedBefore, keepRun } from "../list/keep";
import { askedOf, BROWSER, convertRest, newId, notBegun, type Engine, type ListRun, type ListTaken } from "../list/run";
import { askUntilAnswered } from "../recovery";
import { referencesOfSymbols } from "./copies";
import { symbolsLeft, type ManyList } from "./many";
import type { OwnList } from "./own";
import { holdsIds, rowsOfList } from "./parts";
import { SIDES, type JoinRows, type References } from "./pairs";
import {
  changeJoin,
  digestOf,
  forgetJoin,
  goOnJoining,
  joinOf,
  setFollower,
  startJoin,
  stopJoin,
  type AddedList,
  type JoinAnswer,
  type JoinBounds,
  type JoinRun,
} from "./run";

/** What a further list is, and where it is read. */
export interface GivenList {
  own: OwnList;
  list: ListTaken;
  from: ListRun["ask"]["from"];
  /** The date found from it, where it is read by that. */
  date: ListDate | null;
  /** The genes chosen in its ties, where it was converted before. */
  chosen?: Chosen;
}

const working = new Map<string, AbortController>();

/** The rows of a join of two. */
export const joinRowsOf = (answer: JoinAnswer): JoinRows =>
  answer.made === "whole" ? answer.answer.data.join : answer.rows;

/** Every list of a join whose answers are there, the two of the form first. */
export function listsOf({ asked, answer, more }: Pick<JoinRun, "asked" | "answer" | "more">): ManyList[] {
  if (!answer) return [];
  const { table } = joinRowsOf(answer);
  return [
    ...SIDES.map((side) => ({ own: asked.own[side], rows: table.filter((row) => row.side === side) })),
    ...more
      .filter(({ run }) => run.state === "done")
      .map(({ own, run }) => ({ own, rows: rowsOfList("a", run, holdsIds(run.list.identifiers)) })),
  ];
}

/** Every gene on the reference sequence that a join knows, by its copies. */
export const referencesIn = ({ answer, moreReferences }: Pick<JoinRun, "answer" | "moreReferences">): References =>
  new Map([...(answer?.references ?? []), ...(moreReferences ?? [])]);

const sameDigest = (one: string | null, other: string | null) => one === null || other === null || one === other;

/** Convert what is not yet converted of the added lists, then ask for the genes that lie outside the reference. */
export async function convertMore(
  organism: string,
  id: number,
  bounds: JoinBounds,
  signal: AbortSignal,
  engine: Engine = BROWSER,
): Promise<void> {
  const { batch, digest } = bounds;
  const stopped = () => signal.aborted;
  const change = (name: string, next: ListRun) => {
    if (stopped()) return;
    changeJoin(organism, id, ({ more: before, pairing }) => {
      const more = before.map((one) => (one.run.id === name ? { ...one, run: next } : one));
      // The last list has come: the join is not finished before its genes are paired.
      return { more, pairing: more.every(({ run }) => run.state === "done") ? "asked" : pairing };
    });
  };
  // Another join may stand there by now.
  const own = () => {
    const join = joinOf(organism);
    return join?.id === id ? join : null;
  };
  const next = () => own()?.more.find(({ run }) => run.state !== "done");
  for (let one = next(); one; one = next()) {
    const { run } = one;
    const before =
      run.answered || digest === null ? null : await convertedBefore(organism, run.list.identifiers, run.ask, digest);
    if (stopped()) return;
    if (before) {
      const { answers, answered, digest: of, to, at, requests, searched } = before;
      change(run.id, {
        ...run,
        answers,
        answered,
        digest: of,
        to,
        at,
        requests,
        searched,
        state: "done",
        asked: null,
      });
      continue;
    }
    const begun: ListRun = { ...run, state: "running", error: null, waiting: null, asked: Date.now() };
    change(run.id, begun);
    const done = await convertRest(
      begun,
      bounds,
      signal,
      (now) => {
        change(run.id, now);
      },
      engine,
    );
    if (stopped()) return;
    if (done.state !== "done") return;
    const join = own();
    if (join?.answer && !sameDigest(done.digest, digestOf(join.answer))) {
      const error = new UnexpectedAnswerError(
        "The server has other data now. Try again, and every list is read anew.",
        200,
      );
      change(run.id, { ...done, ...notBegun(), state: "refused", error, asked: null });
      return;
    }
    void keepRun(done);
  }
  const join = own();
  if (!join?.answer || !join.more.length) return;
  changeJoin(organism, id, () => ({ pairing: "asked" }));
  const known = referencesIn(join);
  const symbols = symbolsLeft(listsOf(join), known);
  const found = await referencesOfSymbols(symbols, joinRowsOf(join.answer).summary.to_release, batch, (body) =>
    askUntilAnswered(
      () => askedOf(engine.ask, organism, body, signal),
      signal,
      () => undefined,
    ),
  );
  if (stopped()) return;
  changeJoin(organism, id, () => ({
    moreReferences: new Map([...known, ...(found ?? [])]),
    pairing: found ? "known" : "unknown",
  }));
}

function work({ organism, id }: JoinRun, bounds: JoinBounds): void {
  working.get(organism)?.abort();
  const controller = new AbortController();
  working.set(organism, controller);
  void convertMore(organism, id, bounds, controller.signal);
}

/** A further list as it is asked: to the release and in the database of the first two. */
export function addedOf(
  organism: string,
  request: Pick<JoinRequest, "to_release" | "to_database">,
  { own, list, from, date, chosen = {} }: GivenList,
): AddedList {
  return {
    own,
    run: {
      id: newId(),
      organism,
      list,
      ask: {
        from,
        to: request.to_release ?? null,
        database: request.to_database ?? null,
        source: null,
        inference: true,
      },
      date,
      different: new Set(list.identifiers).size,
      chosen,
      ...notBegun(),
      asked: null,
    },
  };
}

// The lists that follow the first two are converted once these are joined.
setFollower((join, bounds) => {
  if (join.more.length) work(join, bounds);
});

export function removeList(organism: string, id: string, bounds: JoinBounds): void {
  const join = joinOf(organism);
  if (!join) return;
  working.get(organism)?.abort();
  const next = changeJoin(organism, join.id, ({ more: held, pairing }) => {
    const more = held.filter(({ run }) => run.id !== id);
    return { more, pairing: more.length ? pairing : "known" };
  });
  // What fewer lists leave outside the reference sequence was asked for with the more.
  if (next?.more.length && (next.pairing !== "known" || pendingOf(next.more))) work(next, bounds);
}

/** How far a join is with all of its lists: it is done when every list is answered and its genes are paired. */
export function stageOf({ state, error, more, pairing }: JoinRun): Pick<JoinRun, "state" | "error"> {
  if (state !== "done") return { state, error };
  const pending = pendingOf(more)?.one.run;
  if (pending) return { state: pending.state === "refused" ? "failed" : pending.state, error: pending.error };
  return { state: pairing === "asked" ? "running" : "done", error: null };
}

/** Go on with a join that was stopped or failed, or whose genes could not be paired: what is answered of its lists is
 *  kept, unless the server has other data by now. */
export function goOnWithAll(organism: string, bounds: JoinBounds): void {
  const join = joinOf(organism);
  if (!join) return;
  if (join.state !== "done") {
    goOnJoining(organism, bounds);
    return;
  }
  if (pendingOf(join.more)?.error instanceof UnexpectedAnswerError) {
    const more = join.more.map((one) => ({ ...one, run: { ...one.run, ...notBegun(), asked: null } }));
    startJoin(organism, join.asked, bounds, { more, anew: true });
    return;
  }
  if (pendingOf(join.more) || join.pairing === "unknown") work(join, bounds);
}

/** The lists or what is asked of them have changed: a join of what stood there before is no longer made, nor offered. One
 *  that is done stays. */
export function leaveAll(organism: string): void {
  const join = joinOf(organism);
  if (!join || stageOf(join).state === "done") return;
  working.get(organism)?.abort();
  forgetJoin(organism);
}

export function stopAll(organism: string): void {
  const join = joinOf(organism);
  if (join?.state !== "done") {
    stopJoin(organism);
    return;
  }
  working.get(organism)?.abort();
  changeJoin(organism, join.id, ({ more }) => ({
    more: more.map((one) =>
      one.run.state === "running" ? { ...one, run: { ...one.run, state: "stopped", waiting: null, asked: null } } : one,
    ),
  }));
}

/** The list on its way or refused, which the page speaks of. */
export const pendingOf = (
  more: readonly AddedList[],
): { at: number; one: AddedList; error: AnyRequestError | null } | null => {
  const at = more.findIndex(({ run }) => run.state !== "done");
  const one = more[at];
  return one ? { at, one, error: one.run.error } : null;
};

/** The release or range a list is read at, as it is asked. */
export const fromOf = (range: Parameters<typeof rangeArgument>[0] | null): ListRun["ask"]["from"] =>
  range && rangeArgument(range);
