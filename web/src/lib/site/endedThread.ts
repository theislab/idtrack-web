// The thread that ends on the page of an address that leads nowhere (components/NotFound.tsx): a real gene id of the
// graph in view whose history truly ends. Read from the lineages the server holds ready
// (`GET /organisms/{organism}/lineages?limit=1500`): an id ends where its last active release is before the graph's
// last and it is the source of no history edge at or after that release (Ensembl retired it and recorded no other id
// as its successor; a family is given whole, so every such edge is in the answer), and that runs through a fifth of the
// graph's releases at least, so that it is seen to run before it ends. The page draws one of them by the
// visit's draw (lib/hero/visit.ts), so each load shows another, and names it only once IDTrack's own answer from its
// last release agrees that nothing continues it (`no_conversion`). It is drawn with the threads round it in the
// layout (lib/explore/lineageLayout.ts), those nearest it in the answer's order.
import type { LineagesResponse } from "../../api/types";
import { visitIndex } from "../hero/visit";

/** The size of the lineages the 404 asks for: one of the sizes the server holds ready. */
export const ENDED_LIMIT = 1500;

/** How many ids that end the page asks IDTrack about, in the draw's order, before it names none. */
export const ENDED_CHECKS = 12;

/** The least share of the graph's releases a thread that ends runs through, so that it reads as a line that runs and
 *  then ends at every width (a fifth: about 58 px on a phone of 320 px), not as a mark. */
export const ENDED_SPAN = 1 / 5;

/** How many threads stand round the one that ends: 40 in a strip of 128 px (one at about every 3 px); on a phone, whose
 *  strip holds 72 px of threads, 12 (one every 6 px), so that each can be told from its neighbours. */
const ROUND = 40;
export const ROUND_PHONE = 12;

/** The fewest releases a thread round it runs through: an id shorter is a dash, not a thread. */
const MIN_RUN = 3;

export interface EndedThread {
  /** The id's place in the answer (and in its layout). */
  index: number;
  id: string;
  /** Its first and its last active release. */
  first: number;
  last: number;
}

/** Every id of the answer, in its order, whose history ends: its last active release is before the graph's last, and
 *  no history edge leaves it at or after that release (none of its successors runs on); and that runs, from its first
 *  release to its last, through at least `span` of the graph's releases. */
export function endedThreads(
  body: Pick<LineagesResponse, "ids" | "active" | "releases" | "edges">,
  span = ENDED_SPAN,
): EndedThread[] {
  const final = body.releases[body.releases.length - 1];
  if (final === undefined) return [];
  // The latest release at which a history edge leaves each id.
  const leaves = new Map<number, number>();
  for (const edge of body.edges) {
    const from = Number(edge[0]);
    const at = Number(edge[2]);
    if (Number.isFinite(from) && Number.isFinite(at)) leaves.set(from, Math.max(leaves.get(from) ?? at, at));
  }
  const ended: EndedThread[] = [];
  body.ids.forEach((id, index) => {
    const runs = body.active[index] ?? [];
    const ends = runs.map((r) => r[1] ?? Number.NaN).filter((r) => Number.isFinite(r));
    const starts = runs.map((r) => r[0] ?? Number.NaN).filter((r) => Number.isFinite(r));
    if (!ends.length || !starts.length) return;
    const last = Math.max(...ends);
    const first = Math.min(...starts);
    const leaving = leaves.get(index);
    const through = body.releases.filter((r) => r >= first && r <= last).length;
    if (last < final && (leaving === undefined || leaving < last) && through >= span * body.releases.length)
      ended.push({ index, id, first, last });
  });
  return ended;
}

/** The ids that end, in the order the page asks about them for a visit's draw: from the draw's own place among them
 *  onwards, round to the start, at most `count`. */
export function drawOrder<T>(ended: readonly T[], visit: number, count = ENDED_CHECKS): T[] {
  const n = ended.length;
  const start = visitIndex(visit, n);
  return Array.from({ length: Math.min(count, n) }, (_, k) => ended[(start + k) % n]).filter(
    (t): t is T => t !== undefined,
  );
}

/** The thread that ends and the `count` threads round it, as one answer of the same form (laid out by the lineage
 *  fields' layout, lib/explore/lineageLayout.ts): the ids nearest it in the answer's order that are active at its last
 *  release and run on to the graph's last (through three releases at least), so that the one thread ends among threads that run on to the right edge
 *  (ids born or retired with it would draw a cohort, not one thread that ends); in the answer's order, with their runs,
 *  their new versions, their families and the history edges between them; `index` is the thread's place in it. */
export function roundThread(
  body: LineagesResponse,
  thread: EndedThread,
  count = ROUND,
): { body: LineagesResponse; index: number } {
  const n = body.ids.length;
  const final = body.releases[body.releases.length - 1];
  const starts = [...body.family_starts];
  // Families as the answer gives them (each id's family is the last family start at or before it).
  const familyOf = (i: number) => {
    let f = 0;
    for (let k = 0; k < starts.length; k++) if ((starts[k] ?? 0) <= i) f = k;
    return f;
  };
  const runsOn = (i: number) => {
    const runs = body.active[i] ?? [];
    const first = Math.min(...runs.map((r) => r[0] ?? Infinity));
    const through = body.releases.filter((r) => r >= first && r <= (final ?? -Infinity)).length;
    return (
      runs.some((r) => r[1] === final) &&
      runs.some((r) => (r[0] ?? Infinity) <= thread.last && (r[1] ?? -Infinity) >= thread.last) &&
      through >= MIN_RUN
    );
  };
  const chosen = new Set<number>([thread.index]);
  const byDistance = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => Math.abs(a - thread.index) - Math.abs(b - thread.index) || a - b,
  );
  for (const i of byDistance) if (chosen.size <= count && runsOn(i)) chosen.add(i);
  const kept = [...chosen].sort((a, b) => a - b);
  const place = new Map(kept.map((i, k) => [i, k]));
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
      edges,
    },
    index: place.get(thread.index) ?? 0,
  };
}
