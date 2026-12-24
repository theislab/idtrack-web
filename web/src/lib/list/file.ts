// The files and the long texts of a list, on the page's side: each opened or read by a worker made for it
// (./listWorker.ts), within a time; and a list's reading as the page draws it, which a short text gives at once.
import { useEffect, useMemo, useState } from "react";
import { startWorker } from "../workers";
import workerAddress from "./listWorker.ts?worker&url";
import { FILE_MOST, type Encoding, type ListAsk, type ListTold, type OpenedText } from "./open";
import { readList, type ListChoice, type ListReading } from "./read";

/** The most identifiers a list of this page holds: a whole reference with room to spare. */
export const LIST_MAX = 100_000;

/** A longer text than this is read by the worker (characters): a list of a thousand names is read at once, and a table
 *  whose reading a press would wait for is not. */
const LONG_TEXT = 40_000;
/** How long the worker is given, in ms: opening or reading 64 MB takes some seconds. */
const WORKER_TIME = 60_000;

/** A file as a list's field holds it. */
export interface OpenedFile extends OpenedText {
  name: string;
  /** The size of the file itself, in bytes. */
  size: number;
}

const COULD_NOT = "could not be read here. Copy its column of identifiers and paste it.";

function askWorker(ask: ListAsk, moved: Transferable[], signal?: AbortSignal): Promise<ListTold> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = startWorker(workerAddress);
    } catch {
      resolve({ told: "failed" });
      return;
    }
    let timer = 0;
    const done = (told: ListTold) => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      worker.terminate();
      resolve(told);
    };
    const stop = () => {
      done({ told: "failed" });
    };
    signal?.addEventListener("abort", stop);
    timer = window.setTimeout(stop, WORKER_TIME);
    worker.addEventListener("message", (event: MessageEvent<ListTold>) => {
      done(event.data);
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      stop();
    });
    worker.postMessage(ask, moved);
  });
}

/** Open a file as text, or say in a sentence why not ("genes.pdf is a PDF. …"). */
export async function openFile(file: File): Promise<{ file: OpenedFile } | { problem: string }> {
  const refused = (problem: string) => ({ problem: `${file.name} ${problem}` });
  if (file.size === 0) return refused("is empty.");
  if (file.size > FILE_MOST)
    return refused("is larger than 64 MB. Save its column of identifiers in a file of its own.");
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return refused("could not be opened. A folder cannot be given; a file on a network drive may have gone.");
  }
  const told = await askWorker({ ask: "open", bytes }, [bytes]);
  if (told.told === "opened") return { file: { name: file.name, size: file.size, ...told.opened } };
  return refused(told.told === "refused" ? told.problem : COULD_NOT);
}

/** A list's reading for the page: the reading, how many identifiers it has in all (more than it holds where the list is
 *  past `LIST_MAX`), and whether a newer text is still being read. */
export interface PageReading {
  reading: ListReading;
  total: number;
  waiting: boolean;
}

const EMPTY = readList("");

/** The reading of a text, kept up to date: at once for a short one, by the worker for a long one, during which the
 *  reading before it stands. */
export function useListReading(text: string, choice: ListChoice): PageReading {
  const long = text.length > LONG_TEXT;
  const now = useMemo(() => {
    if (long) return null;
    const reading = readList(text, choice);
    return { reading, total: reading.identifiers.length, waiting: false };
  }, [text, choice, long]);
  const [read, setRead] = useState<{ text: string; choice: ListChoice; reading: ListReading; total: number } | null>(
    null,
  );
  useEffect(() => {
    if (!long) return;
    const controller = new AbortController();
    void askWorker({ ask: "read", text, choice, most: LIST_MAX }, [], controller.signal).then((told) => {
      if (controller.signal.aborted) return;
      // Where no worker runs, the page reads it itself: slower, and the same.
      const reading = told.told === "read" ? told.reading : readList(text, choice);
      setRead({ text, choice, reading, total: told.told === "read" ? told.total : reading.identifiers.length });
    });
    return () => {
      controller.abort();
    };
  }, [text, choice, long]);
  if (now) return now;
  return {
    reading: read?.reading ?? EMPTY,
    total: read?.total ?? 0,
    waiting: read?.text !== text || read.choice !== choice,
  };
}

/** What to say of a text's encoding where it was not plain (null: nothing). */
export function encodingWords(encoding: Encoding | null, identifiers: readonly string[]): string | null {
  if (encoding === null || encoding === "UTF-8") return null;
  if (encoding !== "windows-1252") return `Read as ${encoding}, as its first bytes say.`;
  const odd = identifiers.filter((id) => /[^\x20-\x7e]/.test(id)).length;
  return odd === 0
    ? null
    : `${odd === 1 ? "One identifier has a letter" : `${String(odd)} identifiers have letters`} outside plain ASCII. If ${odd === 1 ? "it looks" : "they look"} garbled, save the file as UTF-8 and give it again.`;
}
