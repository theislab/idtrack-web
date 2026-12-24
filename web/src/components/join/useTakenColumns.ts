// The columns taken along of the tables of a join, as they were chosen: remembered for each table while the page is open,
// as the join is, so that they stand after Back, with another list added and with one left out.
import { useCallback, useMemo, useState } from "react";
import { firstTaken, type Taken } from "../../lib/join/columns";
import type { OwnList } from "../../lib/join/own";

const chosen = new Map<string, readonly number[]>();
const keyOf = ({ name, columns }: OwnList) => JSON.stringify([name, columns.map(({ title }) => title)]);

export function useTakenColumns(own: readonly OwnList[]): [Taken, (at: number, columns: readonly number[]) => void] {
  const [changes, setChanges] = useState(0);
  const taken = useMemo(
    () => own.map((list) => chosen.get(keyOf(list)) ?? firstTaken(list)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what is remembered changes with each press
    [own, changes],
  );
  const take = useCallback(
    (at: number, columns: readonly number[]) => {
      const list = own[at];
      if (!list) return;
      chosen.set(keyOf(list), columns);
      setChanges((n) => n + 1);
    },
    [own],
  );
  return [taken, take];
}
