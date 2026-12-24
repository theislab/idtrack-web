// The lines opened in the answer of a join, as its address says them (`row`, one for each): Back closes the last one and
// then leads from the answer to the lists. Where they are too many for an address, the others stay open with the page.
import { useCallback, useMemo, useState } from "react";
import { navigate, useLocation } from "../../lib/router";

const ROW = "row";
/** The most characters that the opened lines may take of an address. */
const MOST = 600;

export interface OpenRows {
  open: ReadonlySet<string>;
  /** Opens a line, or closes it; `instead` of the one of the same drawing that is open. */
  toggle: (key: string, instead?: string) => void;
}

export function useOpenRows(): OpenRows {
  const { path, search } = useLocation();
  const [others, setOthers] = useState<readonly string[]>([]);
  const said = search.toString();
  const named = useMemo(() => new URLSearchParams(said).getAll(ROW), [said]);
  const open = useMemo(() => new Set([...named, ...others]), [named, others]);
  const toggle = useCallback(
    (key: string, instead?: string) => {
      const closed = open.has(key);
      const stay = (rows: readonly string[]) => rows.filter((one) => one !== key && one !== instead);
      const rows = closed ? stay(named) : [...stay(named), key];
      if (closed ? others.includes(key) : encodeURIComponent(rows.join()).length > MOST) {
        setOthers(closed ? stay(others) : [...stay(others), key]);
        return;
      }
      const next = new URLSearchParams(said);
      next.delete(ROW);
      for (const row of rows) next.append(ROW, row);
      // What was opened of the lives under the lines goes with the last of them.
      if (!rows.length) for (const word of [...next.keys()]) if (word.startsWith("open")) next.delete(word);
      navigate(`${path}?${next.toString()}`, { keep: true });
    },
    [named, open, others, path, said],
  );
  return { open, toggle };
}
