// A target database that is another organism's name authority: one of the symbol databases of another graph this
// server holds (its `symbol_databases` of `GET …/databases`) and none of this graph's. Ensembl writes such names on
// some genes of this organism too (as the human HGNC symbols on mouse genes), so the database is a real one of the
// graph; but its names are another organism's, and a conversion into it is no orthology: IDTrack converts within one
// organism. Read from the server's graphs alone (one request a graph, kept for the session); nothing here names a
// database.
import { api } from "../api/client";
import { useOrganisms } from "./organisms";
import { useRequest } from "./useRequest";

export interface ForeignAuthority {
  /** The other graphs whose name authority the database is. */
  of: string[];
  /** This graph's own name authorities. */
  own: string[];
}

/** Whether `database` is another organism's name authority and none of `organism`'s (null: it is not, or not known
 *  yet). */
export function useForeignAuthority(organism: string, database: string | null): ForeignAuthority | null {
  const { organisms } = useOrganisms();
  const all = organisms.map((o) => o.organism);
  const answer = useRequest(database ? `symbol-databases|${all.join(",")}` : null, async (signal) => {
    const lists = await Promise.all(
      all.map((o) => api.databases(o, { signal }).then((a) => [o, a.data.symbol_databases] as const)),
    );
    return { data: new Map(lists), raw: "", requestId: null, serverTiming: null };
  });
  if (!database || answer.state !== "done") return null;
  const symbols = answer.answer.data;
  const own = symbols.get(organism) ?? [];
  if (own.includes(database)) return null;
  const of = all.filter((o) => o !== organism && (symbols.get(o) ?? []).includes(database));
  return of.length ? { of, own } : null;
}
