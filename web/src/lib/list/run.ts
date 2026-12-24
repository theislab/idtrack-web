// A list being converted: one for each organism, held outside the page that started it, so that it goes on while another
// page is shown. The list is sent in requests, one after another, each sized so that it is answered in a few seconds; the
// answers are shown as they come and kept in the browser as they come (./keep.ts), so that a page that is loaded again
// goes on where it stopped.
//
// Nothing that passes ends a list. A busy server, a lost connection, a server that restarts and a share of the server that
// is used up are waited out for as long as the page is open (lib/recovery.ts). A part that fails in itself is sent again in
// halves until the one identifier it fails on is found, which is then said on its row. A request the server refuses for
// what it asks (an unknown release) ends the run and is said. Every answer has to come from one build of the data
// (`Idtrack-Graph-Digest`): where the server changes it on the way, the list begins again, once.
//
// IDTrack reads `INS-1` beside `INS` as a copy of it, so a name and its copies go in one request (./parts.ts): each then
// has the answer one request of the whole list would give it.
import { useSyncExternalStore } from "react";
import {
  api,
  ApiError,
  isAbort,
  UnexpectedAnswerError,
  UnreachableError,
  type Answer,
  type AnyRequestError,
} from "../../api/client";
import type { BatchRequest, BatchResponse, GenesRequest, GenesResponse } from "../../api/types";
import { rangeArgument, type ListDate } from "./date";
import { asRequestError, planOf, untilAgain, type Waiting } from "../recovery";
import { searchMs } from "../serverTiming";
import { firstOf } from "../signals";
import { fullAgain } from "./allowance";
import { failureOf } from "./failure";
import { listBegins } from "./onItsWay";
import type { Decimals } from "./numeric";
import { coveredBy } from "../answer/record";
import {
  answeredOf,
  besideOf,
  isUntold,
  unanswered,
  withIds,
  withoutVersion,
  type Answered,
  type Asked,
  type Chosen,
} from "./outcome";
import { copyGroups } from "./parts";
import { inOtherCalendar, shownDate, type Separator } from "./read";

/** Whether a text is written as a gene's number at its name authority (`HGNC:1101`), as the API tells its form. */
export const isAuthorityNumber = (text: string): boolean =>
  /^(?:[A-Z]+\s*:\s*)?(?:HGNC|MGI|RGD)(?:\s?ID)?[\s:#_]*\d+$/i.test(text.trim());

/** The digits of such a number: some releases write it with the authority's name, some without. */
const digitsOf = (number: string): string => /\d*$/.exec(number.trim())?.[0] ?? "";

/** Answer the numbers of a name authority (`HGNC:1101`) with their genes: the data gives a number to a gene and holds it
 *  as no identifier, so IDTrack finds none. A number names one gene for good, whenever the list was written: it is asked
 *  as the ID of the gene that has it today, found by the symbol the API gives for it. One whose symbol does not lead back
 *  to that very number stays as it is. */
async function withNumbers(
  results: Asked[],
  ask: Engine["ask"],
  organism: string,
  body: Required<BatchRequest>,
  signal: AbortSignal,
): Promise<Asked[]> {
  const numbers = results.flatMap(({ query_id: id, status, form }, i) => {
    const [symbol, ...more] = form?.code === "authority_number" ? form.identifiers : [];
    return status === "not_found" && symbol !== undefined && !more.length ? [{ i, id, symbol }] : [];
  });
  if (!numbers.length || body.from_database !== null) return results;
  const today = { ...body, from_release: null, list_releases: null, read_copies: false };
  const { data } = await ask(
    organism,
    { ...today, identifiers: numbers.map(({ symbol }) => symbol), to_release: null, to_database: null },
    signal,
  );
  const genes = numbers.flatMap(({ i, id }, k) => {
    const { answer_genes: held = [], authority_ids: ids = {} } = data.results[k] ?? {};
    const [gene, ...more] = held;
    if (gene === undefined || more.length || digitsOf(ids[gene]?.id ?? "") !== digitsOf(id)) return [];
    return [{ i, id, gene: withoutVersion(gene) }];
  });
  if (!genes.length) return results;
  const got = await ask(organism, { ...today, identifiers: genes.map(({ gene }) => gene) }, signal);
  const answered = [...results];
  genes.forEach(({ i, id }, k) => {
    const result = got.data.results[k];
    if (result) answered[i] = { ...result, query_id: id };
  });
  return answered;
}

/** The answers of a part of a list, each under the identifier as the list has it: a date is asked in the one form of its
 *  kind that the API reads, and a number of a name authority as its gene. */
export async function askedOf(
  ask: Engine["ask"],
  organism: string,
  body: Required<BatchRequest>,
  signal: AbortSignal,
): Promise<Answer<BatchResponse> & { data: { results: Asked[] } }> {
  const { identifiers } = body;
  const got = await ask(organism, { ...body, identifiers: identifiers.map(shownDate) }, signal);
  const results = got.data.results.map((result, i): Asked => {
    const id = identifiers[i] ?? "";
    return result.query_id === shownDate(id) ? { ...result, query_id: id } : result;
  });
  // A date that no symbol was made into, and that is one in Excel's other calendar, is asked as that one.
  const others = results.flatMap(({ query_id: id, status, other_readings: readings }, i) => {
    const other = status === "not_found" && !readings.length ? inOtherCalendar(id) : null;
    return other === null ? [] : [{ i, id, other }];
  });
  if (others.length) {
    const more = await ask(organism, { ...body, identifiers: others.map(({ other }) => shownDate(other)) }, signal);
    others.forEach(({ i, id, other }, k) => {
      const result = more.data.results[k];
      if (result?.other_readings.some(({ reason }) => reason === "spreadsheet_date"))
        results[i] = { ...result, query_id: id, other_calendar: other };
    });
  }
  return { ...got, data: { ...got.data, results: await withNumbers(results, ask, organism, body, signal) } };
}

/** The list as it was read: its names, and the table they stand in. */
export interface ListTaken {
  /** Its file, its set or its example; null for a pasted list. */
  name: string | null;
  identifiers: string[];
  /** The person's own table, where the list was a column of one, or lines of its own: its titles, and each identifier's
   *  row. */
  table: {
    header: string[] | null;
    column: number;
    rows: string[][];
    /** Its decimals stand after a comma (after a point, where nothing is said). */
    decimals?: Decimals;
    /** What parts its cells (null: it has one column). */
    separator?: Separator | null;
  } | null;
  /** Where the text has lines of its own: the line each identifier stood on, and every line from the first that holds
   *  data to the last, so that a column copied back stands beside the person's own. */
  lines: { of: number[]; all: number[] } | null;
  /** The rows that hold data and no identifier, which a file keeps in their place. */
  nameless?: { line: number; cells: string[] }[];
}

/** What is asked of every name of a list: `convert/batch`'s arguments by their short names. */
export interface ListAsk {
  from: number | string | null;
  to: number | null;
  database: string | null;
  source: string | null;
  inference: boolean;
}

/** What a list is converted within: the most one request takes, the data's releases, and up to which of them they hold
 *  the synonyms of a database. */
export interface ListBounds {
  batch: number;
  releases: readonly number[];
  synonyms_until: Readonly<Record<string, number>>;
}

export interface RequestMade {
  identifiers: number;
  requestId: string | null;
  /** How long its answer took to come, ms (none: a list kept before this was noted). */
  took?: number;
}

export interface ListRun {
  /** The run's own name, under which the browser keeps it. */
  id: string;
  organism: string;
  list: ListTaken;
  ask: ListAsk;
  /** The list's date as it was found, where the list was read by it. */
  date: ListDate | null;
  state: "running" | "done" | "stopped" | "refused";
  /** The answer of each different identifier; grown in place, `answered` its size. */
  answers: Map<string, Answered>;
  answered: number;
  different: number;
  /** Why nothing is asked just now, and until when. */
  waiting: Waiting | null;
  /** When the part that is on its way was asked (`Date.now()`); null while none is. */
  asked: number | null;
  error: AnyRequestError | null;
  requests: RequestMade[];
  /** The server's time for the answers of these requests, ms: what a visitor's share of it is charged. */
  searched: number;
  /** When the visitor's balance of search time is full again (`Date.now()`), as the last answer said it; null: it did
   *  not. */
  full: number | null;
  digest: string | null;
  /** The release the answers are at. */
  to: number | null;
  /** When the last answer came (ISO 8601). */
  at: string | null;
  /** The server's data were renewed on the way, and the list began again. */
  renewed: boolean;
  chosen: Chosen;
  /** What was added to the answers of a whole list: the IDs of its genes in more databases (`addIds`). */
  more: readonly MoreIds[];
  /** The added database whose IDs the table on the page shows; null: those of the database asked. */
  shown: string | null;
  /** The database whose IDs are on their way, or could not be had. */
  adding: { database: string; done: number; of: number; error: AnyRequestError | null } | null;
  /** The rows of which it was not told how sure they are, asked again (`askAgain`): on their way, `waiting` for the
   *  server, or come back; null once all of it is told, or where nobody asked. */
  again: { asking: boolean; waiting: Waiting | null; error: AnyRequestError | null } | null;
}

/** Whether a list has answers of which a fault of the server kept back how sure they are. */
export const hasUntold = ({ answers }: Pick<ListRun, "answers">): boolean => [...answers.values()].some(isUntold);

/** The IDs that the genes of a list have in one more database: per gene ID with version, as the answers hold it. */
export interface MoreIds {
  database: string;
  ids: ReadonlyMap<string, readonly string[]>;
}

/** `explain`: a row says what became of its name by the page's own rule, which reads it from the lives of its genes.
 *  `date`: that of the whole list, which a part of it cannot tell; a name that was another gene's then is left to
 *  decide. */
export const bodyOf = (
  ask: ListAsk,
  identifiers: string[],
  date: Pick<ListDate, "range"> | null,
): Required<BatchRequest> => ({
  identifiers,
  from_release: ask.from,
  to_release: ask.to,
  to_database: ask.database,
  from_database: ask.source,
  explain: true,
  inference: ask.inference,
  evidence: false,
  read_copies: true,
  list_releases: date?.range ? rangeArgument(date.range) : null,
});

/* The store */

const runs = new Map<string, ListRun>();
const working = new Map<string, AbortController>();
const listeners = new Set<() => void>();

function set(run: ListRun): void {
  runs.set(run.organism, run);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useListRun(organism: string): ListRun | null {
  return useSyncExternalStore(
    subscribe,
    () => runs.get(organism) ?? null,
    () => null,
  );
}

/** What a run tells as it grows, which ./keep.ts writes down. */
let keeper: (run: ListRun) => void = () => undefined;
export function setKeeper(keep: typeof keeper): void {
  keeper = keep;
}

/* The engine */

/** How long a request should take to be answered, in ms, and what it may hold. */
const ASKED_MS = 3000;
const FIRST = 200;
const LEAST = 50;
/** How many genes are given their IDs in one request, which takes a second or so. */
const GENES_AT_ONCE = 500;
/** How often a request that fails in itself is sent again before it is halved. */
const TRIES = 2;

export interface Engine {
  ask: (organism: string, body: BatchRequest, signal: AbortSignal) => Promise<Answer<BatchResponse>>;
  /** Wait until then, or until the person or the connection says to go on. */
  wait: (waiting: Waiting, signal: AbortSignal) => Promise<void>;
  /** The IDs of genes in databases. */
  genes: (organism: string, body: GenesRequest, signal: AbortSignal) => Promise<Answer<GenesResponse>>;
  now: () => number;
}

/** What waits: a list, and two that are joined, can at once. */
const hurried = new Set<() => void>();
/** Ask again at once rather than wait. */
export function askNow(): void {
  for (const go of hurried) go();
}

/** The engine of a list in the page. */
export const BROWSER: Engine = {
  ask: (organism, body, signal) => api.batch(organism, body, signal),
  genes: (organism, body, signal) => api.geneIds(organism, body, signal),
  now: () => performance.now(),
  wait: async (waiting, signal) => {
    const early = new AbortController();
    const go = () => {
      early.abort();
    };
    hurried.add(go);
    await untilAgain(waiting, firstOf(signal, early.signal));
    hurried.delete(go);
  },
};

/** Take from the groups what one request holds: groups whole, at most `size` identifiers, at least one group. */
function take(groups: string[][], size: number): string[][] {
  let count = 0;
  let n = 0;
  while (n < groups.length && (n === 0 || count + (groups[n]?.length ?? 0) <= size)) count += groups[n++]?.length ?? 0;
  return groups.splice(0, n);
}

/** A group of more copies than one request holds, in requests that each begin with the item they are copies of. */
function within(group: string[], bound: number): string[][] {
  const [base = "", ...copies] = group;
  if (group.length <= bound) return [group];
  const each = Math.max(1, bound - 1);
  return Array.from({ length: Math.ceil(copies.length / each) }, (_, i) => [
    base,
    ...copies.slice(i * each, (i + 1) * each),
  ]);
}

const wasSilent = (error: AnyRequestError): boolean => error instanceof UnreachableError && error.silent;

/** The wait before a part is asked again, which what is refused or too much never comes to. */
function waitAfter(error: AnyRequestError, nth: number): Waiting {
  const waiting = planOf(error, nth, TRIES);
  if (!waiting) throw error;
  return waiting;
}

/** The IDs that genes have in one database at the release a list was converted to. They are asked a part at a time, and
 *  the server is waited for as a list waits for it. */
export async function idsOf(
  { organism, ask, digest }: Pick<ListRun, "organism" | "ask" | "digest">,
  genes: readonly string[],
  database: string,
  signal: AbortSignal,
  engine: Engine,
  tell: (done: number) => void = () => undefined,
): Promise<MoreIds> {
  const ids = new Map<string, readonly string[]>();
  let nth = 0;
  for (let from = 0; from < genes.length;) {
    const part = genes.slice(from, from + GENES_AT_ONCE);
    try {
      const got = await engine.genes(organism, { genes: part, to_databases: [database], to_release: ask.to }, signal);
      if (digest !== null && got.graphDigest && got.graphDigest !== digest)
        throw new UnexpectedAnswerError("The server has other data now: convert the list again.", 200, got.requestId);
      for (const one of got.data.genes) ids.set(one.gene, Object.values(one.ids ?? {})[0] ?? []);
      from += part.length;
      nth = 0;
      tell(Math.min(from, genes.length));
    } catch (thrown) {
      if (signal.aborted || isAbort(thrown)) throw thrown;
      await engine.wait(waitAfter(asRequestError(thrown), nth++), signal);
    }
  }
  return { database, ids };
}

/** Answers in a database other than Ensembl's genes, with the IDs that the genes beside each have there: they are asked
 *  only where there are such genes. */
async function withBesides(
  rows: Answered[],
  run: Pick<ListRun, "organism" | "ask" | "digest">,
  engine: Engine,
  signal: AbortSignal,
): Promise<Answered[]> {
  const { database } = run.ask;
  if (database === null || database === "ensembl_gene") return rows;
  const genes = [...new Set(rows.flatMap((row) => besideOf(row).map(({ gene }) => gene)))];
  if (!genes.length) return rows;
  const { ids } = await idsOf(run, genes, database, signal, engine);
  return rows.map((row) => (besideOf(row).length ? withIds(row, ids) : row));
}

/** Convert what a run has not answered yet. `tell` is given the run at every change; `order`: the names as the page has
 *  them, where it is not the list's own order, so that those a person sees first are asked first. */
export async function convertRest(...asked: Parameters<typeof convertInParts>): Promise<ListRun> {
  const ends = listBegins();
  try {
    return await convertInParts(...asked);
  } finally {
    ends();
  }
}

async function convertInParts(
  start: ListRun,
  bounds: ListBounds,
  signal: AbortSignal,
  tell: (run: ListRun) => void,
  engine: Engine,
  order: readonly string[] = [],
): Promise<ListRun> {
  let run: ListRun = start;
  const { batch: bound } = bounds;
  const covered = coveredBy(bounds);
  const change = (next: Partial<ListRun>) => {
    run = { ...run, ...next };
    tell(run);
  };
  const at = new Map(order.map((id, i) => [id, i]));
  const rank = (group: readonly string[]) => Math.min(...group.map((id) => at.get(id) ?? order.length));
  const all = () =>
    copyGroups(run.list.identifiers)
      .toSorted((a, b) => rank(a) - rank(b))
      .flatMap((group) => within(group, bound));
  let groups = all().filter((g) => g.some((id) => !run.answers.has(id)));
  let size = Math.min(FIRST, bound);
  let waits = 0;
  let begunAgain = false;
  const stopped = () => signal.aborted;
  /** The most a request may hold: less once the server found one too much. */
  let most = bound;
  /** How often in a row a request failed in itself; and whether the name it fails on is being looked for, in halves. */
  let failures = 0;
  let looking = false;
  /** How often in a row nothing was heard of a request. */
  let silences = 0;
  const answer = (results: readonly Answered[]) => {
    for (const one of results) run.answers.set(one.id, one);
    return run.answers.size;
  };
  while (groups.length) {
    const asked = take(groups, size);
    const identifiers = asked.flat();
    const begun = engine.now();
    try {
      const got = await askedOf(engine.ask, run.organism, bodyOf(run.ask, identifiers, run.date), signal);
      if (stopped()) return run;
      const { results } = got.data;
      if (results.length !== identifiers.length)
        throw new UnexpectedAnswerError("The answer does not have a row for each name.", 200, got.requestId);
      const digest = got.graphDigest ?? null;
      if (run.digest !== null && digest !== null && digest !== run.digest) {
        if (begunAgain)
          throw new UnexpectedAnswerError("The server changed its data twice while the list was read.", 200);
        begunAgain = true;
        groups = all();
        const none = { answers: new Map<string, Answered>(), answered: 0, requests: [], searched: 0 };
        change({ ...none, digest, renewed: true, asked: Date.now() });
        continue;
      }
      const answered = answer(
        await withBesides(
          results.map((result) => answeredOf(result, covered)),
          { ...run, digest },
          engine,
          signal,
        ),
      );
      change({
        answered,
        digest: digest ?? run.digest,
        to: results[0]?.to_release ?? run.to,
        at: new Date().toISOString(),
        asked: Date.now(),
        requests: [
          ...run.requests,
          { identifiers: identifiers.length, requestId: got.requestId, took: engine.now() - begun },
        ],
        searched: run.searched + searchMs(got.serverTiming),
        full: fullAgain(got.rateLimit),
      });
      waits = 0;
      failures = 0;
      silences = 0;
      const pace = ASKED_MS / Math.max(1, engine.now() - begun);
      if (!looking) size = Math.round(Math.min(most, Math.max(LEAST, size * Math.min(2, Math.max(0.5, pace)))));
    } catch (thrown) {
      if (stopped() || isAbort(thrown)) return run;
      const error = asRequestError(thrown);
      const what = failureOf(error);
      if (what === "refused") {
        change({ state: "refused", error, asked: null });
        return run;
      }
      if (what === "again") failures++;
      const inHalves = what === "smaller" || looking || failures > TRIES;
      if (inHalves) {
        looking ||= what === "again";
        if (asked.length === 1) {
          const why = error instanceof ApiError ? error.body.message : "The server could not answer this name.";
          change({ answered: answer(identifiers.map((id) => unanswered(id, why))) });
          looking = false;
          size = Math.min(FIRST, most);
        } else {
          groups.unshift(...asked);
          size = Math.max(1, Math.floor(identifiers.length / 2));
          if (what === "smaller") most = Math.max(LEAST, size);
        }
        failures = 0;
        change({ asked: Date.now() });
        continue;
      }
      groups.unshift(...asked);
      // One silence is a lost connection and says nothing of the list. After a second a line this poor is given less at
      // once, until an answer comes.
      if (wasSilent(error) && silences++ > 0) size = Math.max(LEAST, Math.floor(identifiers.length / 2));
      const waiting = waitAfter(error, what === "wait" ? waits++ : failures - 1);
      change({ waiting, asked: null });
      await engine.wait(waiting, signal);
      if (stopped()) return run;
      change({ waiting: null, asked: Date.now() });
    }
  }
  change({ state: "done", asked: null });
  return run;
}

/** Go on with a run from where it stands. */
function work(run: ListRun, bounds: ListBounds, order?: readonly string[]): void {
  working.get(run.organism)?.abort();
  const controller = new AbortController();
  const { signal } = controller;
  working.set(run.organism, controller);
  const current = () => runs.get(run.organism)?.id === run.id && !signal.aborted;
  const tell = (next: ListRun) => {
    if (!current()) return;
    const before = runs.get(run.organism);
    // A choice made while the list is on its way stands.
    const now = { ...next, chosen: before?.chosen ?? next.chosen };
    set(now);
    // Each part is written down as it comes: a page can be closed or loaded again at any time.
    if (now.answers !== before?.answers || now.answered !== before.answered || now.state !== before.state) keeper(now);
  };
  void convertRest(run, bounds, signal, tell, BROWSER, order);
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** What a run holds before its first answer. */
export const notBegun = () => ({
  state: "running" as const,
  answers: new Map<string, Answered>(),
  answered: 0,
  waiting: null,
  asked: Date.now(),
  error: null,
  requests: [],
  searched: 0,
  full: null,
  digest: null,
  to: null,
  at: null,
  renewed: false,
  more: [],
  shown: null,
  adding: null,
  again: null,
});

export function startRun(
  organism: string,
  list: ListTaken,
  ask: ListAsk,
  date: ListDate | null,
  bounds: ListBounds,
  { chosen = {}, order }: { chosen?: Chosen; order?: readonly string[] | undefined } = {},
): ListRun {
  const run: ListRun = {
    id: newId(),
    organism,
    list,
    ask,
    date,
    different: new Set(list.identifiers).size,
    chosen,
    ...notBegun(),
  };
  set(run);
  // Written down before its first answer, so that a page loaded again finds it.
  keeper(run);
  work(run, bounds, order);
  return run;
}

/** Show a run that was kept, as it stands (`goOn` takes up one that was not finished). */
export function showRun(run: ListRun): void {
  if (runs.get(run.organism)?.id === run.id) return;
  working.get(run.organism)?.abort();
  set(run.state === "running" ? { ...run, state: "stopped", waiting: null, asked: null } : run);
}

export function goOn(organism: string, bounds: ListBounds): void {
  const run = runs.get(organism);
  if (!run || run.state === "running" || run.state === "done") return;
  const next: ListRun = { ...run, state: "running", error: null, waiting: null, asked: Date.now() };
  set(next);
  work(next, bounds);
}

export function stopRun(organism: string): void {
  const run = runs.get(organism);
  working.get(organism)?.abort();
  if (run?.state !== "running") return;
  const next: ListRun = { ...run, state: "stopped", waiting: null, asked: null };
  set(next);
  keeper(next);
}

/** Leave a run: the page is the empty form again (what was kept stays kept). */
export function leaveRun(organism: string): void {
  working.get(organism)?.abort();
  if (!runs.delete(organism)) return;
  for (const listener of listeners) listener();
}

/** Take one of the choices each of these rows leaves open, by its key, or none (null). */
export function choose(organism: string, picks: Iterable<readonly [id: string, key: string | null]>): void {
  const run = runs.get(organism);
  if (!run) return;
  const chosen = { ...run.chosen };
  for (const [id, key] of picks)
    if (key === null) Reflect.deleteProperty(chosen, id);
    else chosen[id] = key;
  const next = { ...run, chosen };
  set(next);
  keeper(next);
}

/** Every gene that the answers of a list can lead to, those beside an answer too. */
const genesIn = ({ answers }: Pick<ListRun, "answers">): string[] => [
  ...new Set([...answers.values()].flatMap((row) => [...row.best, ...besideOf(row)].map(({ gene }) => gene))),
];

/** The added IDs of a list with those of genes that its answers name since. */
async function withRest(
  more: MoreIds,
  genes: readonly string[],
  run: Pick<ListRun, "organism" | "ask" | "digest">,
  signal: AbortSignal,
  engine: Engine,
): Promise<MoreIds> {
  const rest = genes.filter((gene) => !more.ids.has(gene));
  if (!rest.length) return more;
  const { ids } = await idsOf(run, rest, more.database, signal, engine);
  return { ...more, ids: new Map([...more.ids, ...ids]) };
}

/** A converted list with the rows asked again of which it was not told how sure they are, and those alone (a copy of a
 *  name beside it, by which IDTrack reads it). A row that is still not told, or not answered, stays as it is. */
export async function toldAgain(
  run: ListRun,
  bounds: ListBounds,
  signal: AbortSignal,
  engine: Engine,
  tell: (waiting: Waiting | null) => void = () => undefined,
): Promise<Pick<ListRun, "answers" | "more" | "requests" | "searched" | "at">> {
  const left = (id: string) => {
    const row = run.answers.get(id);
    return row !== undefined && isUntold(row);
  };
  const identifiers = copyGroups(run.list.identifiers)
    .filter((group) => group.some(left))
    .flat();
  const part = await convertRest(
    { ...run, ...notBegun(), list: { ...run.list, identifiers }, different: identifiers.length, digest: run.digest },
    bounds,
    signal,
    ({ waiting }) => {
      tell(waiting);
    },
    engine,
  );
  if (part.error) throw part.error;
  if (part.digest !== run.digest)
    throw new UnexpectedAnswerError("The server has other data now: convert the list again.", 200);
  const told = (id: string): Answered | undefined => {
    const row = left(id) ? part.answers.get(id) : undefined;
    return row && row.kind !== "failed" ? row : undefined;
  };
  // Another map, by which the page and the browser's store know that rows have changed.
  const answers = new Map([...run.answers].map(([id, row]) => [id, told(id) ?? row]));
  const more = await Promise.all(run.more.map((one) => withRest(one, genesIn({ answers }), run, signal, engine)));
  return {
    answers,
    more,
    requests: [...run.requests, ...part.requests],
    searched: run.searched + part.searched,
    at: part.at ?? run.at,
  };
}

/** What asks again for rows of the lists of the page, by organism. */
const askers = new Map<string, AbortController>();

/** Ask again for the rows of a converted list of which it was not told how sure they are. */
export async function askAgain(organism: string, bounds: ListBounds): Promise<void> {
  const run = runs.get(organism);
  if (run?.state !== "done" || run.adding || run.again?.asking) return;
  askers.get(organism)?.abort();
  const controller = new AbortController();
  askers.set(organism, controller);
  const { signal } = controller;
  const change = (next: Partial<ListRun>) => {
    const now = runs.get(organism);
    if (now?.id !== run.id) controller.abort();
    if (!now || signal.aborted) return;
    set({ ...now, ...next });
  };
  const again = { asking: true, waiting: null, error: null };
  change({ again });
  try {
    const told = await toldAgain(run, bounds, signal, BROWSER, (waiting) => {
      change({ again: { ...again, waiting } });
    });
    // A column that was taken away meanwhile stays away.
    const held = runs.get(organism)?.more ?? [];
    const more = held.map((one) => told.more.find(({ database }) => database === one.database) ?? one);
    change({ ...told, more, again: hasUntold(told) ? { ...again, asking: false } : null });
    const now = runs.get(organism);
    if (now?.id === run.id) keeper(now);
  } catch (thrown) {
    if (!isAbort(thrown)) change({ again: { asking: false, waiting: null, error: asRequestError(thrown) } });
  }
}

/** What gives the lists of the page more columns, by organism. */
const adders = new Map<string, AbortController>();

/** Give a converted list the IDs of its genes in one more database, without converting it again. */
export async function addIds(organism: string, database: string): Promise<void> {
  const run = runs.get(organism);
  if (run?.state !== "done" || run.again?.asking || run.more.some((one) => one.database === database)) return;
  adders.get(organism)?.abort();
  const controller = new AbortController();
  adders.set(organism, controller);
  const { signal } = controller;
  const genes = genesIn(run);
  /** The run as it stands, unless another list took its place. */
  const change = (next: (now: ListRun) => Partial<ListRun>) => {
    const now = runs.get(organism);
    if (now?.id !== run.id || signal.aborted) return;
    const changed = { ...now, ...next(now) };
    set(changed);
    if (!changed.adding) keeper(changed);
  };
  const adding = { database, done: 0, of: genes.length, error: null };
  change(() => ({ adding }));
  try {
    const more = await idsOf(run, genes, database, signal, BROWSER, (done) => {
      change(() => ({ adding: { ...adding, done } }));
    });
    change((now) => ({ adding: null, more: [...now.more, more], shown: database }));
  } catch (thrown) {
    if (!isAbort(thrown)) change(() => ({ adding: { ...adding, error: asRequestError(thrown) } }));
  }
}

/** Take a column that was added away again, or one that could not be had. */
export function dropIds(organism: string, database: string): void {
  const run = runs.get(organism);
  if (!run) return;
  if (run.adding?.database === database) adders.get(organism)?.abort();
  const next = {
    ...run,
    more: run.more.filter((one) => one.database !== database),
    shown: run.shown === database ? null : run.shown,
    adding: run.adding?.database === database ? null : run.adding,
  };
  set(next);
  keeper(next);
}

/** Show the IDs of an added database in the table, or again those of the database asked (null). */
export function showIds(organism: string, database: string | null): void {
  const run = runs.get(organism);
  if (!run) return;
  const next = { ...run, shown: database };
  set(next);
  keeper(next);
}

/** The added IDs that a list's table shows now. */
export const shownIds = ({ more, shown }: Pick<ListRun, "more" | "shown">): MoreIds | null =>
  more.find(({ database }) => database === shown) ?? null;

/** The answers at the list's places, in its order; only those that have come. */
export function rowsOf(run: ListRun): { place: number; row: Answered }[] {
  return run.list.identifiers.flatMap((id, place) => {
    const row = run.answers.get(id);
    return row ? [{ place, row }] : [];
  });
}
