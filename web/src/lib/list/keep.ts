// The lists a person converted, kept in this browser alone (IndexedDB, listed on the privacy page: lib/site/storage.ts):
// the last ones, whole, with the genes chosen in their ties, until they are forgotten here or the browser clears its
// storage. Where a browser keeps nothing (its storage refused, or full), the page of the list says so (`useUnkept`), and
// nothing else of it changes.
import { useSyncExternalStore } from "react";
import type { ReleaseRange } from "../values";
import { rangeOfArgument } from "./date";
import type { Answered } from "./outcome";
import { hasUntold, notBegun, setKeeper, type ListAsk, type ListRun, type ListTaken, type MoreIds } from "./run";

/** The database's name, as the privacy page lists it. */
export const DATABASE = "idtrack-lists";
/** The most lists kept: the oldest goes first. */
export const KEPT_MOST = 20;

/** What the page shows of a kept list without reading it whole. */
export interface KeptHead {
  id: string;
  organism: string;
  name: string | null;
  count: number;
  /** Its first names, to be known by. */
  first: string[];
  /** Where it was read (null: each as it means today), and whether that is the date found from it. */
  from: ReleaseRange | null;
  dated: boolean;
  to: number | null;
  /** When it was converted last (ISO 8601). */
  at: string;
  done: boolean;
}

/** A run without its list and its answers, which are kept apart: the list is written once, and the answers as they come,
 *  so that keeping a long list costs what is new of it. */
type Rest = Omit<ListRun, "list" | "answers" | "more">;
type Head = Omit<KeptHead, "from" | "dated"> & { run: Rest; form: number };

/** The form of the answers written down: another number for every change of `Answered`. A list kept with answers of
 *  another form is converted anew when it is opened, with the genes chosen in it. */
const FORM = 8;

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("heads", { keyPath: "id" });
      request.result.createObjectStore("lists");
      request.result.createObjectStore("answers");
    };
    request.onsuccess = () => {
      // A browser may close it while the page is open (its storage cleared, a phone short of room): then it is opened anew.
      request.result.onclose = () => {
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      reject(new Error("The browser keeps nothing here."));
    };
  });
  // Refused once, it is asked for again the next time: a person may have made room.
  opening.catch(() => {
    opening = null;
  });
  return opening;
}

/** The answers of a list: its keys are the list's and the place of a part's first answer. */
const answersOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

/** Where the IDs in more databases that were added to a list stand, beside the list. */
const moreOf = (id: string) => `${id}:more`;

interface Stores {
  heads: IDBObjectStore;
  lists: IDBObjectStore;
  answers: IDBObjectStore;
}

/** Do one thing with the stores; null where the browser refuses it. */
async function within<T>(mode: IDBTransactionMode, act: (stores: Stores) => IDBRequest<T> | null): Promise<T | null> {
  try {
    const open = await database();
    return await new Promise<T | null>((resolve, reject) => {
      const transaction = open.transaction(["heads", "lists", "answers"], mode);
      const store = (name: string) => transaction.objectStore(name);
      const request = act({ heads: store("heads"), lists: store("lists"), answers: store("answers") });
      transaction.oncomplete = () => {
        resolve(request?.result ?? null);
      };
      transaction.onabort = () => {
        reject(new Error("The browser did not keep it."));
      };
    });
  } catch {
    return null;
  }
}

/* The heads, as the page draws them */

let heads: readonly KeptHead[] = [];
let read = false;
const listeners = new Set<() => void>();
function tell(next: readonly KeptHead[]): void {
  heads = [...next].sort((a, b) => (a.at < b.at ? 1 : -1));
  for (const listener of listeners) listener();
}

async function readHeads(): Promise<void> {
  const held = await within("readonly", (stores) => stores.heads.getAll() as IDBRequest<Head[]>);
  tell(
    (held ?? []).map(({ run, ...head }) => ({
      ...head,
      from: rangeOfArgument(run.ask.from),
      dated: run.date !== null,
    })),
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The lists kept, the last converted first. */
export function useKeptLists(): readonly KeptHead[] {
  return useSyncExternalStore(
    (listener) => {
      if (!read) {
        read = true;
        void readHeads();
      }
      return subscribe(listener);
    },
    () => heads,
    () => heads,
  );
}

const headOf = (run: ListRun): Omit<Head, "run" | "form"> => ({
  id: run.id,
  organism: run.organism,
  name: run.list.name,
  count: run.list.identifiers.length,
  first: run.list.identifiers.slice(0, 3),
  to: run.to,
  at: run.at ?? new Date().toISOString(),
  done: run.state === "done",
});

/** Lists forgotten in this page: a run still on its way does not bring them back. */
const forgotten = new Set<string>();
/** How many of the answers of a run are given to the browser to write down. */
const written = new WeakMap<ListRun["answers"], number>();
/** How many of them the browser has written down. */
const kept = new WeakMap<ListRun["answers"], number>();

/** How many answers of a list this browser holds, so that a page says of no answer that it is kept before it is. */
export function useKeptAnswers({ answers }: ListRun): number {
  return useSyncExternalStore(
    subscribe,
    () => kept.get(answers) ?? 0,
    () => 0,
  );
}

/** The lists that this browser did not keep as they stand. */
const unkept = new Set<string>();

/** Whether this browser failed to write a list down as it stands, its answers or a gene chosen in it: it is then held by
 *  the page alone. */
export function useUnkept({ id }: ListRun): boolean {
  return useSyncExternalStore(
    subscribe,
    () => unkept.has(id),
    () => false,
  );
}

/** Per list what is to be written down once the writing before it has ended, so that a part is never kept without the
 *  parts before it: the newest state, which holds all between. */
const writing = new Map<string, ListRun | null>();

export async function keepRun(run: ListRun): Promise<void> {
  // A list refused before its first answer is nothing to come back to.
  if (forgotten.has(run.id) || (run.answered === 0 && run.state === "refused")) return;
  if (writing.has(run.id)) {
    writing.set(run.id, run);
    return;
  }
  writing.set(run.id, null);
  await writeDown(run);
  const next = writing.get(run.id);
  writing.delete(run.id);
  if (next) await keepRun(next);
}

async function writeDown(run: ListRun): Promise<void> {
  const { list, answers, more, ...rest } = run;
  const still = { error: null, waiting: null, asked: null, adding: null, again: null };
  const head: Head = { ...headOf(run), form: FORM, run: { ...rest, ...still } };
  const before = written.get(answers);
  const fresh = [...answers.values()].slice(before ?? 0);
  const all = answers.size;
  written.set(answers, all);
  const done = await within("readwrite", (stores) => {
    if (before === undefined) {
      stores.lists.put(list, run.id);
      stores.answers.delete(answersOf(run.id));
    }
    if (more.length) stores.lists.put(more, moreOf(run.id));
    else stores.lists.delete(moreOf(run.id));
    if (fresh.length) stores.answers.put(fresh, [run.id, before ?? 0]);
    return stores.heads.put(head);
  });
  if (done === null) {
    written.delete(answers);
    unkept.add(run.id);
    tell(heads);
    return;
  }
  unkept.delete(run.id);
  kept.set(answers, all);
  await readHeads();
  for (const old of heads.slice(KEPT_MOST)) await forget(old.id);
}

export async function forget(id: string): Promise<void> {
  forgotten.add(id);
  await within("readwrite", (stores) => {
    stores.lists.delete(id);
    stores.lists.delete(moreOf(id));
    stores.answers.delete(answersOf(id));
    stores.heads.delete(id);
    return null;
  });
  await readHeads();
}

export async function forgetAll(): Promise<void> {
  for (const head of heads) forgotten.add(head.id);
  await within("readwrite", (stores) => {
    stores.lists.clear();
    stores.answers.clear();
    stores.heads.clear();
    return null;
  });
  await readHeads();
}

/** A list that this browser converted before, whole: the same identifiers in the same order, asked the same, of the same
 *  build of the data, with nothing of its answers kept back by a fault. Null: there is none, and the list is to be converted. */
export async function convertedBefore(
  organism: string,
  identifiers: readonly string[],
  ask: ListAsk,
  digest: string,
): Promise<ListRun | null> {
  const held = await within("readonly", (stores) => stores.heads.getAll() as IDBRequest<Head[]>);
  const same = (own: ListAsk) =>
    String(own.from) === String(ask.from) &&
    own.to === ask.to &&
    own.database === ask.database &&
    own.source === ask.source &&
    own.inference === ask.inference;
  for (const { id, run, count, done, form, organism: of } of held ?? []) {
    if (!done || form !== FORM || of !== organism || count !== identifiers.length) continue;
    if (run.digest !== digest || !same(run.ask)) continue;
    const kept = await keptRun(id);
    if (!kept || kept.answers.size !== kept.different || hasUntold(kept)) continue;
    if (kept.list.identifiers.every((one, i) => one === identifiers[i])) return kept;
  }
  return null;
}

/** A kept list, whole; null where this browser does not hold it. */
export async function keptRun(id: string): Promise<ListRun | null> {
  const [head, list, parts, more] = await Promise.all([
    within("readonly", (stores) => stores.heads.get(id) as IDBRequest<Head | undefined>),
    within("readonly", (stores) => stores.lists.get(id) as IDBRequest<ListTaken | undefined>),
    within("readonly", (stores) => stores.answers.getAll(answersOf(id)) as IDBRequest<Answered[][]>),
    within("readonly", (stores) => stores.lists.get(moreOf(id)) as IDBRequest<MoreIds[] | undefined>),
  ]);
  if (!head || !list) return null;
  if (head.form !== FORM) return { ...head.run, list, ...notBegun() };
  const answers = new Map((parts ?? []).flat().map((one) => [one.id, one]));
  written.set(answers, answers.size);
  kept.set(answers, answers.size);
  return { ...notBegun(), ...head.run, list, answers, answered: answers.size, more: more ?? [] };
}

/* A run is written down with each part of its answers, at its end and with every choice. */
setKeeper((run) => {
  void keepRun(run);
});
