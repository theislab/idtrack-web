// When a list was written and at which releases each of its names was found, asked as soon as the list stands still for a
// moment: of the whole list, or of names taken evenly from all of it where it is longer than the server dates at once.
// What passes is waited out for as long as the list stands there (lib/recovery.ts); a refusal is said.
import { useEffect, useMemo, useState } from "react";
import type { DatingResponse } from "../../api/types";
import { api, isAbort, type AnyRequestError } from "../../api/client";
import { byOrganism } from "../otherOrganism";
import { DATED_FROM, evenly, foundOf, listDateOf, type Found, type ListDate } from "./date";
import { withoutNoGenes } from "./noGenes";
import { asRequestError, askUntilAnswered, type Waiting } from "../recovery";

/** What a dating tells: the list's date, the releases of its names, and IDTrack's own dating. */
interface Told {
  date: ListDate;
  dating: DatingResponse["dating"];
  found: Found;
}

export type Dating =
  | { state: "none" }
  /** Every identifier is another organism's, or no gene by its form: there is nothing to date. */
  | { state: "nothing" }
  /** `since`: when it was asked (`Date.now()`); null before that, and while it waits to be asked again. */
  | { state: "finding"; since: number | null; waiting: Waiting | null }
  /** `date`: null where the list has too few names to have one. */
  | { state: "found"; date: ListDate | null; dating: DatingResponse["dating"]; found: Found }
  | { state: "failed"; error: AnyRequestError };

/** How often a server's fault is asked again: nothing is pressed for a date. */
const FAULTS = 2;
/** A person still typing or choosing a column asks nothing yet. */
const STILL_MS = 400;

/** The last lists dated, so that their result, Back or another page asks for nothing twice: up to eight stand on the
 *  page of several lists. */
const LAST = 10;
const last = new Map<string, Told>();

function keep(key: string, told: Told): void {
  last.delete(key);
  last.set(key, told);
  for (const old of last.keys()) if (last.size > LAST) last.delete(old);
}

export function useListDate(
  organism: string,
  identifiers: readonly string[],
  {
    most,
    to,
    last: newest,
    least = DATED_FROM,
    wanted = true,
    still = STILL_MS,
  }: {
    most: number;
    to: number | null;
    /** The data's last release. */
    last: number;
    /** The different names from which a list is said to have a date (a join dates a list of any length). */
    least?: number;
    wanted?: boolean;
    still?: number;
  },
): Dating {
  const { names, all, key } = useMemo(() => {
    // An ID of another organism, or what is no gene by its form, tells nothing of when the others were written.
    const different = withoutNoGenes([...new Set(byOrganism(identifiers, organism).own)]);
    const names = evenly(different, most);
    return { names, all: different.length, key: `${organism}\n${String(to)}\n${names.join("\n")}` };
  }, [organism, identifiers, most, to]);
  const [answered, setAnswered] = useState<({ key: string } & ({ told: Told } | { error: AnyRequestError })) | null>(
    null,
  );
  const [asking, setAsking] = useState<{ key: string; since: number | null; waiting: Waiting | null } | null>(null);
  const held = answered?.key === key ? answered : null;
  const told = held && "told" in held ? held.told : (last.get(key) ?? null);
  const asks = wanted && all > 0 && !told && !held;
  useEffect(() => {
    if (!asks) return;
    const controller = new AbortController();
    const { signal } = controller;
    const ask = () => {
      setAsking({ key, since: Date.now(), waiting: null });
      askUntilAnswered(
        () => api.dating(organism, { identifiers: names, to_release: to, each_identifier: true }, signal),
        signal,
        (waits) => {
          setAsking({ key, since: waits ? null : Date.now(), waiting: waits?.waiting ?? null });
        },
        FAULTS,
      ).then(
        ({ data, requestId }) => {
          if (signal.aborted) return;
          const told = {
            date: listDateOf(data, { asked: names.length, all, last: newest, requestId }),
            dating: data.dating,
            found: foundOf(data),
          };
          keep(key, told);
          setAnswered({ key, told });
        },
        (thrown: unknown) => {
          if (signal.aborted || isAbort(thrown)) return;
          setAnswered({ key, error: asRequestError(thrown) });
        },
      );
    };
    const timer = window.setTimeout(ask, still);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [asks, organism, names, all, key, to, newest, still]);
  if (!identifiers.length || !wanted) return { state: "none" };
  if (!all) return { state: "nothing" };
  if (told) return { state: "found", ...told, date: all < least ? null : told.date };
  if (held && "error" in held) return { state: "failed", error: held.error };
  const { since, waiting } = asking?.key === key ? asking : { since: null, waiting: null };
  return { state: "finding", since, waiting };
}
