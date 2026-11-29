// The thread that ends on the page of an address that leads nowhere (components/NotFound.tsx): a real gene id of the
// graph in view whose history stops before the graph's last release. Read from the lineages the server holds ready
// (`GET /organisms/{organism}/lineages?limit=1500`): the first id in the answer's own order (the families of the
// showcase's journeys first, then the others, as the home's field is given them) whose last active release is before
// the graph's last; drawn with the threads round it in the layout (lib/hero/lineageLayout.ts), those nearest it in
// its column at its last release.
import type { LineagesResponse } from "../../api/types";
import type { LineageLayout } from "../hero/lineageLayout";

/** The size of the lineages the 404 asks for: one of the sizes the server holds ready. */
export const ENDED_LIMIT = 1500;

/** How many threads stand round the one that ends. */
export const ROUND = 40;

export interface EndedThread {
  /** The id's place in the answer (and in its layout). */
  index: number;
  id: string;
  /** Its first and its last active release. */
  first: number;
  last: number;
}

/** The first id of the answer, in its order, whose last active release is before the graph's last; null where every
 *  id lives to the last release (or the answer holds none). */
export function endedThread(body: Pick<LineagesResponse, "ids" | "active" | "releases">): EndedThread | null {
  const final = body.releases[body.releases.length - 1];
  if (final === undefined) return null;
  for (let index = 0; index < body.ids.length; index++) {
    const runs = body.active[index] ?? [];
    const ends = runs.map((r) => r[1] ?? Number.NaN).filter((r) => Number.isFinite(r));
    const starts = runs.map((r) => r[0] ?? Number.NaN).filter((r) => Number.isFinite(r));
    if (!ends.length || !starts.length) continue;
    const last = Math.max(...ends);
    const id = body.ids[index];
    if (last < final && id !== undefined) return { index, id, first: Math.min(...starts), last };
  }
  return null;
}

/** The `count` threads round an id in the layout: the ids nearest it in its column at its last release (half above,
 *  half below, the rest from the other side at an edge of the field), in the column's order. */
export function threadsRound(
  layout: Pick<LineageLayout, "columns" | "releases">,
  thread: EndedThread,
  count = ROUND,
): number[] {
  const k = layout.releases.indexOf(thread.last);
  const column = layout.columns[k];
  if (!column) return [];
  const at = column.indexOf(thread.index);
  if (at < 0) return [];
  const half = Math.floor(count / 2);
  let from = Math.max(0, at - half);
  const to = Math.min(column.length, from + count + 1);
  from = Math.max(0, to - count - 1);
  return [...column.subarray(from, to)].filter((i) => i !== thread.index);
}
