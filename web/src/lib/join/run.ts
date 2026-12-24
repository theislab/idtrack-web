// A join being made: one for each organism, held outside the page that started it, so that it goes on while another page
// is shown and its answer is still there when the page is come back to.
//
// Lists the server joins in one request are joined by it. Where it refuses them, or they are longer than it takes, both
// are converted here as any list is (lib/list/run.ts), one after the other and each where the join would have read it,
// and joined by gene in the browser (./parts.ts). The lives of what the plate then draws one by one are asked of the
// server's own join, which is short enough again.
//
// What passes is waited out as for any question (lib/recovery.ts): by a list as a list does, and by a join in one request
// as a failure with its plan, from which it goes on by itself.
import { useSyncExternalStore } from "react";
import { api, ApiError, isAbort, UnexpectedAnswerError, type Answer, type AnyRequestError } from "../../api/client";
import { coveredBy } from "../answer/record";
import type { BatchRequest, JoinedIdentifier, JoinRequest, JoinResponse } from "../../api/types";
import { rangeArgument, rangeOfArgument } from "../list/date";
import { failureOf } from "../list/failure";
import { convertedBefore } from "../list/keep";
import {
  askedOf,
  isAuthorityNumber,
  BROWSER,
  convertRest,
  hasUntold,
  notBegun,
  type Engine,
  type ListBounds,
  type ListRun,
} from "../list/run";
import { asRequestError, askUntilAnswered } from "../recovery";
import { askAlso, type Also } from "./also";
import { asksCertainty, askTenures, atDateIn, otherRangeOf, type AtDate } from "./atDate";
import { withBeside } from "./beside";
import type { AskedJoin } from "./form";
import { referencesOf } from "./copies";
import type { OwnList } from "./own";
import { joinPairs, SIDES, type JoinRows, type References, type Side } from "./pairs";
import { bothOf, drawnOf, rowsOfParts, type Parts } from "./parts";

/** What the server joins in one request, beside what a list is converted within. */
export interface JoinBounds extends ListBounds {
  join: number;
  readings: number;
  /** The build of the data that the server answers from; null: it does not say. */
  digest: string | null;
}

/** A join made in one request, or one of lists converted in parts: its rows, the pairs the plate draws one by one, and
 *  the lives of their identifiers. */
export type JoinAnswer =
  | {
      made: "whole";
      answer: Answer<JoinResponse>;
      references: References | null;
      /** What the names of a list that is read as today were at its date, and which were another gene's. */
      tenures: readonly JoinedIdentifier[];
      /** It was told until when the identifiers were their genes'. */
      followed: boolean;
      atDate: AtDate;
      /** The other genes that names of the lists had or have too; null: it could not be told. */
      also: Also | null;
    }
  | {
      made: "parts";
      rows: JoinRows;
      references: References | null;
      drawn: ReadonlySet<string>;
      each: readonly JoinedIdentifier[];
      followed: boolean;
      digest: string | null;
      /** Why: a list is longer than one request joins; genes are chosen in the ties of one, which a request does not
       *  take; one holds numbers of a name authority, which are read as their genes in a list alone; or the request was
       *  too much for another reason, as where the lists fit many releases. */
      why: "long" | "chosen" | "numbers" | "much";
    };

export interface JoinRun {
  /** The run's own name, which its address holds: no other has it, also after a reload. */
  id: number;
  organism: string;
  asked: AskedJoin;
  /** The two lists where they are converted in parts; null: one request. */
  parts: Parts | null;
  state: "running" | "stopped" | "failed" | "done";
  /** Why it failed; where that passes it has a plan (lib/recovery.ts, `nextAskOf`), and the join goes on by it. It is
   *  kept while the join is asked again, so that its notice, and the button pressed in it, stay until there is news. */
  error: AnyRequestError | null;
  answer: JoinAnswer | null;
  /** When it was answered (ISO 8601). */
  at: string | null;
  /** The lists added to the two, each converted where it was read (./more.ts). */
  more: readonly AddedList[];
  /** The genes on the reference sequence of those that the lists together leave outside it, as far as they are known. */
  moreReferences: References | null;
  /** Whether these are known. Until they are, two lists may hold one gene that the join does not see, so its counts are
   *  not yet those it will have: `asked`, the join is still made; `unknown`, they could not be had, which its page, its
   *  files and its sentence say. */
  pairing: "asked" | "known" | "unknown";
}

/** A list joined to the two of the form: its own table, and how it is converted. */
export interface AddedList {
  own: OwnList;
  run: ListRun;
}

/** What a join asks of the server. */
export interface JoinServer {
  join: (organism: string, body: JoinRequest, signal: AbortSignal) => Promise<Answer<JoinResponse>>;
  /** How the requests of a list converted in parts are made. */
  engine: Engine;
  /** A list that was converted before, asked the same. */
  before: typeof convertedBefore;
}
const SERVER: JoinServer = {
  join: (organism, body, signal) => api.join(organism, body, signal),
  engine: BROWSER,
  before: convertedBefore,
};

const runs = new Map<string, JoinRun>();
const working = new Map<string, AbortController>();
const listeners = new Set<() => void>();

function set(run: JoinRun): void {
  runs.set(run.organism, run);
  for (const listener of listeners) listener();
}

export function useJoinRun(organism: string): JoinRun | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => runs.get(organism) ?? null,
    () => null,
  );
}

/** Whether a refused join can be made in parts: it is too much for one request. */
const isTooMuch = (error: AnyRequestError) =>
  failureOf(error) === "smaller" || (error instanceof ApiError && error.status === 413);

/** The lists as they are converted in parts, each read where the join reads it: at the release typed, or at the date
 *  found from it. */
function partsOf(organism: string, { request, dates, chosen }: AskedJoin): Parts {
  const of = (side: Side): ListRun => {
    const identifiers = request[side];
    const asked = request[side === "a" ? "from_release_a" : "from_release_b"];
    const range = rangeOfArgument(dates[side]?.readAt);
    return {
      id: `join-${side}`,
      organism,
      list: { name: null, identifiers, table: null, lines: null },
      ask: {
        from: asked === "infer" ? range && rangeArgument(range) : (asked ?? null),
        to: request.to_release ?? null,
        database: request.to_database ?? null,
        source: null,
        inference: true,
      },
      date: dates[side],
      different: new Set(identifiers).size,
      chosen: chosen?.[side] ?? {},
      ...notBegun(),
      asked: null,
    };
  };
  return { a: of("a"), b: of("b") };
}

/** The lists with the answers that this browser has of them already: such a list is not converted again. */
async function notAgain(parts: Parts, { digest }: JoinBounds, { before }: JoinServer): Promise<Parts> {
  const of = async (run: ListRun): Promise<ListRun> => {
    const kept = digest === null ? null : await before(run.organism, run.list.identifiers, run.ask, digest);
    // Its answers do not tell of its date where it was converted without one.
    if (!kept || (run.date?.range && !kept.date)) return run;
    const { answers, answered, digest: own, to, at, requests, searched } = kept;
    return { ...run, answers, answered, digest: own, to, at, requests, searched };
  };
  return { a: await of(parts.a), b: await of(parts.b) };
}

/** Convert what is not yet answered of both lists: both from one build of the data. */
async function convertParts(
  begun: Parts,
  bounds: ListBounds,
  signal: AbortSignal,
  tell: (parts: Parts) => void,
  engine: Engine,
): Promise<Parts> {
  let parts = begun;
  const convert = async (side: Side) => {
    const change = (run: ListRun) => {
      parts = { ...parts, [side]: run };
      tell(parts);
    };
    const from: ListRun = { ...parts[side], state: "running", error: null, asked: Date.now() };
    change(from);
    change(await convertRest(from, bounds, signal, change, engine));
    return !signal.aborted && parts[side].state === "done";
  };
  if (!(await convert("a")) || !(await convert("b"))) return parts;
  if (parts.a.digest === parts.b.digest) return parts;
  // The server changed its data between the two: the first is read again.
  parts = { ...parts, a: { ...parts.a, ...notBegun() } };
  if (!(await convert("a")) || parts.a.digest === parts.b.digest) return parts;
  const error = new UnexpectedAnswerError("The server changed its data twice while the lists were read.", 200);
  return { ...parts, b: { ...parts.b, state: "refused", error } };
}

/** Asks identifiers as a list does, and waits out what passes. */
const asker =
  (organism: string, signal: AbortSignal, engine: Engine) =>
  (body: Required<BatchRequest>): ReturnType<Engine["ask"]> =>
    askUntilAnswered(
      () => askedOf(engine.ask, organism, body, signal),
      signal,
      () => undefined,
    );

/** The lives of the identifiers that the plate draws; none where they cannot be had, and its lines say less. */
async function livesOf(
  { a, b }: Parts,
  rows: JoinRows,
  references: References | null,
  asked: AskedJoin,
  bounds: JoinBounds,
  ask: (body: JoinRequest) => Promise<Answer<JoinResponse>>,
): Promise<{ drawn: ReadonlySet<string>; each: readonly JoinedIdentifier[]; followed: boolean }> {
  const joined = joinPairs(withBeside(rows, asked.besides), null, references ?? undefined);
  const drawn = drawnOf(joined, rows, bounds);
  const pairs = joined.pairs.filter((pair) => drawn.has(pair.key));
  const named = (side: Side) => [...new Set(pairs.map((pair) => pair[side].query))].slice(0, bounds.join);
  if (!pairs.length) return { drawn, each: [], followed: true };
  const body: JoinRequest = {
    a: named("a"),
    b: named("b"),
    // A name that is read as today is asked of at the date of its list, where it was its gene's own.
    from_release_a: otherRangeOf(asked, "a", rows.summary.to_release)?.last ?? a.ask.from,
    from_release_b: otherRangeOf(asked, "b", rows.summary.to_release)?.last ?? b.ask.from,
    to_release: a.ask.to,
    each_identifier: true,
    certainty: false,
  };
  const each = await ask(body).then(
    ({ data }) => data.each_identifier,
    () => null,
  );
  return { drawn, each: each ?? [], followed: each !== null };
}

/** Make a join, or go on with one. `tell` is given it at every change. */
export async function makeJoin(
  start: JoinRun,
  bounds: JoinBounds,
  signal: AbortSignal,
  tell: (run: JoinRun) => void,
  server: JoinServer = SERVER,
): Promise<JoinRun> {
  let run = start;
  const change = (next: Partial<JoinRun>) => {
    run = { ...run, ...next };
    if (!signal.aborted) tell(run);
    return run;
  };
  const { organism, asked } = run;
  const stopped = () => signal.aborted;
  const askList = asker(organism, signal, server.engine);
  // The answers of the lists are let go: what is shown and saved of them is in the rows.
  const done = (answer: JoinAnswer) =>
    change({ state: "done", answer, parts: null, error: null, at: new Date().toISOString() });
  const long = SIDES.some((side) => asked.request[side].length > bounds.join);
  const chosen = SIDES.some((side) => Object.keys(asked.chosen?.[side] ?? {}).length > 0);
  const numbers = SIDES.some((side) => asked.request[side].some(isAuthorityNumber));
  if (!run.parts && !long && !chosen && !numbers) {
    try {
      const request = asksCertainty(asked) ? { ...asked.request, certainty: true } : asked.request;
      const answer = await askUntilAnswered(
        () => server.join(organism, request, signal),
        signal,
        (waits) => {
          change(waits ? { state: "failed", error: waits.error } : { state: "running" });
        },
      );
      const { join, certainty } = answer.data;
      const atDate = atDateIn(asked, certainty, join.summary.to_release);
      const joined = joinPairs(withBeside(join, asked.besides), null);
      const [references, also, tenures] = await Promise.all([
        referencesOf(join, bounds.batch, askList),
        askAlso(
          partsOf(organism, asked),
          certainty,
          { batch: bounds.batch, digest: answer.graphDigest ?? null, covered: coveredBy(bounds) },
          askList,
        ),
        askTenures(asked, joined, join.summary, bounds.join, (body) =>
          server.join(organism, body, signal).then(({ data }) => data.each_identifier),
        ).catch(() => null),
      ]);
      const followed = answer.data.each_identifier !== null && tenures !== null;
      if (stopped()) return run;
      return done({ made: "whole", answer, references, also, tenures: tenures ?? [], followed, atDate });
    } catch (thrown) {
      if (stopped() || isAbort(thrown)) return run;
      const error = asRequestError(thrown);
      if (!isTooMuch(error)) return change({ state: "failed", error });
    }
  }
  const begun = run.parts ?? (await notAgain(partsOf(organism, asked), bounds, server));
  if (stopped()) return run;
  const before = bothOf(begun).answered;
  const tellParts = (parts: Parts) => {
    const { answered, waiting } = bothOf(parts);
    change({ parts, error: answered > before || waiting ? null : run.error });
  };
  tellParts(begun);
  const parts = await convertParts(begun, bounds, signal, tellParts, server.engine);
  if (stopped()) return run;
  const refused = SIDES.map((side) => parts[side]).find((one) => one.state !== "done");
  if (refused) return change({ parts, state: "failed", error: refused.error });
  const rows = rowsOfParts(parts);
  const references = await referencesOf(rows, bounds.batch, askList);
  if (stopped()) return run;
  const lives = await livesOf(parts, rows, references, asked, bounds, (body) =>
    askUntilAnswered(
      () => server.join(organism, body, signal),
      signal,
      (waits) => {
        const waiting = waits?.waiting ?? null;
        tellParts({ ...parts, b: { ...parts.b, waiting, asked: waiting ? null : Date.now() } });
      },
    ),
  );
  if (stopped()) return run;
  return done({
    made: "parts",
    rows,
    references,
    ...lives,
    digest: parts.a.digest,
    why: long ? "long" : chosen ? "chosen" : numbers ? "numbers" : "much",
  });
}

function work(run: JoinRun, bounds: JoinBounds): void {
  working.get(run.organism)?.abort();
  const controller = new AbortController();
  working.set(run.organism, controller);
  set(run);
  void makeJoin(run, bounds, controller.signal, set).then((made) => {
    if (made.state !== "done" || controller.signal.aborted) return;
    follow(made, bounds);
  });
}

/** What is told of a join that has come: ./more.ts converts what was added to it. */
let follow: (run: JoinRun, bounds: JoinBounds) => void = () => undefined;
export function setFollower(follower: typeof follow): void {
  follow = follower;
}

/** The build of the data a join was made from. */
export const digestOf = (answer: JoinAnswer): string | null =>
  answer.made === "whole" ? (answer.answer.data.join.provenance.graph_digest ?? null) : answer.digest;

/** Join two lists, and those that follow them. What the join before this one was answered of the same lists, asked the
 *  same, is taken over, unless all is asked `anew`. */
export function startJoin(
  organism: string,
  asked: AskedJoin,
  bounds: JoinBounds,
  { more: added = [], anew = false }: { more?: readonly AddedList[]; anew?: boolean } = {},
): void {
  const before = anew ? undefined : (runs.get(organism) ?? former.get(organism));
  former.delete(organism);
  const more = added.map((one) => answeredIn(before?.more ?? [], one));
  const known = more.length ? "asked" : "known";
  const id = Math.max(Date.now(), (runs.get(organism)?.id ?? 0) + 1);
  const begun: JoinRun = {
    id,
    organism,
    asked,
    state: "running",
    parts: null,
    error: null,
    answer: null,
    at: null,
    more,
    moreReferences: null,
    pairing: known,
  };
  if (
    before?.state !== "done" ||
    !before.answer ||
    !isSameAsked(before.asked, asked, digestOf(before.answer), bounds)
  ) {
    work(begun, bounds);
    return;
  }
  working.get(organism)?.abort();
  const { answer, at, moreReferences } = before;
  const made: JoinRun = { ...begun, state: "done", answer, at, moreReferences };
  set(made);
  follow(made, bounds);
}

/** Whether two lists are asked as they were before, of the same build of the data. */
function isSameAsked(before: AskedJoin, now: AskedJoin, digest: string | null, bounds: JoinBounds): boolean {
  const of = ({ request, besides, chosen }: AskedJoin) => JSON.stringify([request, besides, chosen ?? {}]);
  return (digest === null || bounds.digest === null || digest === bounds.digest) && of(before) === of(now);
}

/** A further list with the answers that the join before has of it, asked the same; nothing of them was kept back by a
 *  fault. */
function answeredIn(before: readonly AddedList[], one: AddedList): AddedList {
  const asks = ({ run: { list, ask, chosen } }: AddedList) => JSON.stringify([list.identifiers, ask, chosen]);
  const own = asks(one);
  const same = before.find((old) => old.run.state === "done" && !hasUntold(old.run) && asks(old) === own);
  return same ? { own: one.own, run: { ...same.run, id: one.run.id, list: one.run.list, date: one.run.date } } : one;
}

/** Change what stands of a join, as long as it is that one. */
export function changeJoin(organism: string, id: number, change: (run: JoinRun) => Partial<JoinRun>): JoinRun | null {
  const run = runs.get(organism);
  if (run?.id !== id) return null;
  const next = { ...run, ...change(run) };
  set(next);
  return next;
}

/** The join of an organism, where there is one. */
export const joinOf = (organism: string): JoinRun | null => runs.get(organism) ?? null;

/** Go on with a join that was stopped, or that failed: what is answered of its lists is kept. */
export function goOnJoining(organism: string, bounds: JoinBounds): void {
  const run = runs.get(organism);
  if (run && run.state !== "running" && run.state !== "done") work({ ...run, state: "running" }, bounds);
}

export function stopJoin(organism: string): void {
  const run = runs.get(organism);
  working.get(organism)?.abort();
  if (run?.state !== "running") return;
  const { parts } = run;
  const at = { waiting: null, asked: null };
  const still = parts && { a: { ...parts.a, ...at }, b: { ...parts.b, ...at } };
  set({ ...run, parts: still, state: "stopped" });
}

/** The join last answered as far as its first two lists, whose answers another join of them takes over. */
const former = new Map<string, JoinRun>();

/** The join that stands is no longer wanted. */
export function forgetJoin(organism: string): void {
  working.get(organism)?.abort();
  const run = runs.get(organism);
  if (run?.answer) former.set(organism, run);
  runs.delete(organism);
  for (const listener of listeners) listener();
}
