// The thread that ends on the page of an address that leads nowhere (components/NotFound.tsx): a real gene id of the
// graph in view whose history stops before the graph's last release. Read from the lineages the server holds ready
// (`GET /organisms/{organism}/lineages?limit=1500`): the first id in the answer's own order (the families of the
// showcase's journeys first, then the others, as the home's field is given them) whose last active release is before
// the graph's last; drawn with the threads round it in the layout (lib/hero/lineageLayout.ts), those nearest it in
// its column at its last release.
import type { LineagesResponse } from "../../api/types";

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

/** The thread that ends and the `count` threads round it, as one answer of the same form (laid out by the home's own
 *  layout, lib/hero/lineageLayout.ts): the ids nearest it in the answer's order, its own family first among them
 *  (half before it, half after, the rest from the other side at an end of the answer), with their runs, their new
 *  versions, their families and the history edges between them; `index` is the thread's place in it. */
export function roundThread(
  body: LineagesResponse,
  thread: EndedThread,
  count = ROUND,
): { body: LineagesResponse; index: number } {
  const n = body.ids.length;
  const half = Math.floor(count / 2);
  let from = Math.max(0, thread.index - half);
  const to = Math.min(n, from + count + 1);
  from = Math.max(0, to - count - 1);
  const kept = Array.from({ length: to - from }, (_, k) => from + k);
  const place = new Map(kept.map((i, k) => [i, k]));
  // Families as the answer gives them (each id's family is the last family start at or before it).
  const starts = [...body.family_starts];
  const familyOf = (i: number) => {
    let f = 0;
    for (let k = 0; k < starts.length; k++) if ((starts[k] ?? 0) <= i) f = k;
    return f;
  };
  const familyStarts: number[] = [];
  let previous = -1;
  kept.forEach((i, k) => {
    const f = familyOf(i);
    if (f !== previous) familyStarts.push(k);
    previous = f;
  });
  const edges = body.edges.flatMap((edge) => {
    const a = place.get(Number(edge[0]));
    const b = place.get(Number(edge[1]));
    return a === undefined || b === undefined ? [] : [[a, b, ...edge.slice(2)]];
  });
  return {
    body: {
      ...body,
      ids: kept.map((i) => body.ids[i] ?? ""),
      active: kept.map((i) => body.active[i] ?? []),
      versions: kept.map((i) => body.versions[i] ?? []),
      family_starts: familyStarts,
      families: familyStarts.length,
      focus_families: 0,
      edges: edges as LineagesResponse["edges"],
    },
    index: place.get(thread.index) ?? 0,
  };
}
