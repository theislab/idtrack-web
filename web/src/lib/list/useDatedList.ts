// The text of a list's field as the page reads and dates it. The column of a table is chosen by its form, which a column
// of probe sets has as one of symbols does: where no release has any value of the column taken and has some of another,
// the page asks which one is meant, and settles on neither.
import { useEffect, useMemo, useState } from "react";
import { api, isAbort } from "../../api/client";
import { foundOf } from "./date";
import { useListReading, type PageReading } from "./file";
import { someOf, type ListReading } from "./read";
import type { ListSource } from "./source";
import { useListDate, type Dating } from "./useListDate";

/** How many values of each other column are asked for. */
const SOME = 100;

/** Of the other columns of a table, those of which a release has some value, the one with the most first; null while
 *  they are asked. `none`: no release has any of the column read. */
function useHeldColumns(organism: string, reading: ListReading, none: boolean): readonly number[] | null {
  const [told, setTold] = useState<{ reading: ListReading; organism: string; held: readonly number[] } | null>(null);
  const known = told?.reading === reading && told.organism === organism ? told.held : null;
  const asks = none && reading.others.length > 0 && known === null;
  useEffect(() => {
    if (!asks) return;
    const controller = new AbortController();
    const shareOf = async (column: number) => {
      const identifiers = someOf(reading, column, SOME);
      if (!identifiers.length) return 0;
      const { data } = await api.dating(organism, { identifiers, each_identifier: true }, controller.signal);
      return [...foundOf(data).values()].filter((runs) => runs.length).length / identifiers.length;
    };
    void Promise.all(reading.others.map(async (column) => ({ column, share: await shareOf(column) })))
      .then((all) => all.filter(({ share }) => share > 0).sort((a, b) => b.share - a.share))
      .catch((thrown: unknown) => (isAbort(thrown) ? null : []))
      .then((held) => {
        if (held && !controller.signal.aborted) setTold({ reading, organism, held: held.map(({ column }) => column) });
      });
    return () => {
      controller.abort();
    };
  }, [asks, organism, reading]);
  return asks ? null : (known ?? []);
}

export function useDatedList(
  organism: string,
  source: Pick<ListSource, "text" | "choice">,
  options: Omit<Parameters<typeof useListDate>[2], "wanted">,
  isWanted: (read: PageReading) => boolean,
): { read: PageReading; dating: Dating } {
  const read = useListReading(source.text, source.choice);
  const { reading } = read;
  const dating = useListDate(organism, reading.identifiers, { ...options, wanted: isWanted(read) });
  const none =
    dating.state === "found" &&
    source.choice.column === undefined &&
    reading.question === null &&
    reading.column !== null &&
    ![...dating.found.values()].some((runs) => runs.length);
  const held = useHeldColumns(organism, reading, none);
  const asked = useMemo((): ListReading | null => {
    if (!none || !held?.length || reading.column === null) return null;
    const question = { kind: "column" as const, columns: [...held], none: reading.column };
    return { ...reading, column: null, question, identifiers: [], rows: [], nameless: [], unwrapped: [] };
  }, [none, held, reading]);
  if (asked) return { read: { ...read, reading: asked, total: 0 }, dating: { state: "none" } };
  // The list is not dated before it is known that this is its column.
  if (none && !held) return { read, dating: { state: "finding", since: null, waiting: null } };
  return { read, dating };
}
