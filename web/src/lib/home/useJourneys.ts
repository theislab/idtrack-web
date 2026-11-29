// Which journeys Explore's first figure draws when the room holds fewer than all (one rule, `chooseJourneys`), how its
// sets are ranked and filtered, and the words of its sets. The answers come from the server's showcase of the graph
// (lib/showcase.ts), one answer for the whole figure; nothing is converted on the page.
import { byConvolution, convolution } from "../path/steps";
import { isEnsembl } from "../databases";
import type { JourneySet, SetReading } from "./journeys";

/** The least rows a set kept shows: two of its journeys (all, where it has fewer), so that a set reads as a set. */
const SET_LEAST = 2;

/** The least rows of a set of `size` journeys. */
const leastOf = (size: number) => Math.min(size, SET_LEAST);

/** Shares of `rows` among sets of `sizes`, in proportion to their sizes (largest remainders first), each at least
 *  its least (`SET_LEAST`) and at most its size. */
export function apportion(sizes: readonly number[], rows: number): number[] {
  const total = sizes.reduce((t, n) => t + n, 0);
  if (rows >= total) return [...sizes];
  const quotas = sizes.map((n) => (n * rows) / total);
  const shares = quotas.map((q, s) => Math.min(sizes[s] ?? 0, Math.max(leastOf(sizes[s] ?? 0), Math.floor(q))));
  let left = rows - shares.reduce((t, n) => t + n, 0);
  // Too many (each set's least counted): take back from the sets furthest above their quota.
  while (left < 0) {
    let pick = -1;
    shares.forEach((n, s) => {
      if (
        n > leastOf(sizes[s] ?? 0) &&
        (pick === -1 || n - (quotas[s] ?? 0) > (shares[pick] ?? 0) - (quotas[pick] ?? 0))
      )
        pick = s;
    });
    if (pick === -1) break;
    shares[pick] = (shares[pick] ?? 0) - 1;
    left++;
  }
  // Too few: give to the largest remainders, in order.
  const order = quotas
    .map((q, s) => ({ s, rest: q - Math.floor(q) }))
    .sort((a, b) => b.rest - a.rest || a.s - b.s)
    .map((x) => x.s);
  while (left > 0) {
    const before = left;
    for (const s of order) {
      if (left === 0) break;
      if ((shares[s] ?? 0) < (sizes[s] ?? 0)) {
        shares[s] = (shares[s] ?? 0) + 1;
        left--;
      }
    }
    if (left === before) break;
  }
  return shares;
}

/** The sets ranked for the figure (DESIGN.md, "The journeys"): in each set its journeys by how convoluted their best
 *  answers are (lib/path/steps.ts `convolution`: changes of id, splits, merges, bridges and steps across an assembly
 *  change, added up; ties by their history steps, then the showcase's order), and the sets by their most convoluted
 *  journey, so that the most branched opens the figure; each journey's `set` is its set's new place. */
export function rankedSets<T extends JourneySet>(sets: readonly T[]): T[] {
  const ranked = sets.map((set) => ({ ...set, journeys: byConvolution(set.journeys, (j) => j.result) }));
  const order = byConvolution(
    ranked.map((set, i) => ({ set, i })),
    ({ set }) => set.journeys[0]?.result ?? null,
  );
  return order.map(({ set }, s) => ({ ...set, journeys: set.journeys.map((j) => ({ ...j, set: s })) }));
}

/** The kinds of journey a reader can keep (the figure's filter), each read from the answer's own fields. */
export type JourneyFilter = "all" | "events" | "bridges" | "back" | "databases";

/** Whether a journey is of a kind kept by the filter: a split or merge of Ensembl's history on its best path; a bridge;
 *  a walk back in time; read in or answered in another database than Ensembl's. */
function keeps(filter: JourneyFilter, j: JourneySet["journeys"][number]): boolean {
  if (filter === "all") return true;
  const r = j.result;
  if (!r || !j.model) return false;
  const c = convolution(r);
  if (filter === "events") return c.splits + c.merges > 0;
  if (filter === "bridges") return c.bridges > 0;
  if (filter === "back") return j.model.backward;
  const read = r.from_databases.some((d) => !isEnsembl(d));
  return read || (r.final_database !== null && !isEnsembl(r.final_database));
}

/** The sets with only the journeys the filter keeps (a set left empty is left out), each journey's `set` renumbered. */
export function filteredSets<T extends JourneySet>(sets: readonly T[], filter: JourneyFilter): T[] {
  return sets
    .map((set) => ({ ...set, journeys: set.journeys.filter((j) => keeps(filter, j)) }))
    .filter((set) => set.journeys.length > 0)
    .map((set, s) => ({ ...set, journeys: set.journeys.map((j) => ({ ...j, set: s })) }));
}

/** The filters a reader is offered for these sets: every journey, then each kind that keeps some of them but not all
 *  (a choice that would empty the figure, or keep it as it is, leads nowhere new), in the filter's order. Where no kind
 *  is left, "all" alone, and the figure draws no filter. */
export function filterChoices(sets: readonly JourneySet[]): JourneyFilter[] {
  const kinds: JourneyFilter[] = ["events", "bridges", "back", "databases"];
  const journeys = sets.flatMap((set) => set.journeys);
  return ["all", ...kinds.filter((k) => journeys.some((j) => keeps(k, j)) && !journeys.every((j) => keeps(k, j)))];
}

/** What a figure costs: the part that does not grow with its sets and rows, each set's words, and a row. */
export interface JourneysCost {
  /** The bands' names, the events' lines and the axis. */
  head: number;
  /** The words and air of set s. */
  set: (s: number) => number;
  /** A row at the least pitch. */
  row: number;
}

/** The journeys a figure of `room` pixels draws (DESIGN.md, "The journeys"), of sets ranked by `rankedSets`: every one
 *  where they fit at the least pitch (and within `most` rows); else the sets in their order while each can hold its
 *  least rows (two, or all of a smaller set), the rows shared among them in proportion to their sizes, and in each set
 *  its first journeys, the most convoluted. */
export function chooseJourneys<T extends JourneySet>(
  sets: readonly T[],
  room: number,
  cost: JourneysCost,
  most = Infinity,
): T[] {
  const headOf = (k: number) => {
    let h = cost.head;
    for (let s = 0; s < k; s++) h += cost.set(s);
    return h;
  };
  const leastRows = (k: number) => sets.slice(0, k).reduce((t, s) => t + leastOf(s.journeys.length), 0);
  let k = sets.length;
  while (k > 1 && (headOf(k) + leastRows(k) * cost.row > room || leastRows(k) > most)) k--;
  const kept = sets.slice(0, k);
  const sizes = kept.map((s) => s.journeys.length);
  const total = sizes.reduce((t, n) => t + n, 0);
  const rows = Math.min(
    Math.max(leastRows(k), Math.min(total, Math.floor((room - headOf(k)) / cost.row))),
    Math.max(1, most),
  );
  const shares = apportion(sizes, rows);
  return kept.map((set, s) => ({ ...set, journeys: set.journeys.slice(0, shares[s] ?? 1) }));
}

/** A set's parameters in words first, as a short line with the figure's arrow: what is read, at which release, and
 *  what it is answered as, at which release ("Ids of 2 other databases at 50 → one of those databases at 115"; the
 *  api's defaults named: an Ensembl id read at the release IDTrack infers, an Ensembl gene at the graph's last
 *  release); a set whose journeys walk back in time (`back`) says so. What is read counts the external databases any
 *  journey of the set is read in (`setReading`): "Ensembl ids" only where every journey is read as an Ensembl id.
 *  The databases themselves are named in the figure's key (`setDatabases`) and in each journey's note. */
export function setWords(
  set: { from: number | null; to: number | null; db: string | null },
  snapshot: number,
  reading: SetReading = { databases: [], every: true, mixed: false },
  back = false,
): string {
  const n = reading.databases.length;
  const others = n === 1 ? "another database" : `${n} other databases`;
  const what = n === 0 ? "Ensembl ids" : reading.mixed ? `Ensembl ids and ids of ${others}` : `Ids of ${others}`;
  const from = set.from !== null ? `at ${set.from}` : "at the release IDTrack infers";
  const to = set.to ?? snapshot;
  const backward = back || (set.from !== null && to < set.from);
  const db =
    set.db === null || isEnsembl(set.db)
      ? "an Ensembl gene"
      : reading.databases.includes(set.db)
        ? n === 1
          ? "the same database"
          : "one of those databases"
        : "another database";
  return `${what} ${from} → ${backward ? "back to " : ""}${db} at ${to}`;
}

interface SetParameters {
  from: number | null;
  to: number | null;
  db: string | null;
}

/** What sets one set apart from the others of its figure, in at most four words, the label drawn over its rows (its
 *  whole wording, `setWords`, is in the key and in each of its journeys' notes): read in another database ("from
 *  another database", "from 2 other databases"), else the way it walks and where to ("back to 48", "forward to
 *  115"; where the way is not known, neither from its journeys' answers nor from its releases, only where to: "to
 *  56"). Where two sets of the figure would read alike, each says the releases it joins instead ("from 64 to 115",
 *  "inferred release to 115" where the release read is the one IDTrack infers). */
export function setLabels(
  sets: readonly { set: SetParameters; reading: SetReading; back: boolean | null }[],
  snapshot: number,
): string[] {
  const to = (s: SetParameters) => s.to ?? snapshot;
  const backward = (s: SetParameters, back: boolean | null) => back ?? (s.from === null ? null : to(s) < s.from);
  const first = sets.map(({ set, reading, back }) => {
    const n = reading.databases.length;
    if (n && !reading.mixed) return n === 1 ? "from another database" : `from ${String(n)} other databases`;
    const way = backward(set, back);
    return `${way === null ? "" : way ? "back " : "forward "}to ${String(to(set))}`;
  });
  return first.map((label, i) => {
    if (first.indexOf(label) === first.lastIndexOf(label)) return label;
    const set = sets[i]?.set;
    if (!set) return label;
    return set.from === null
      ? `inferred release to ${String(to(set))}`
      : `from ${String(set.from)} to ${String(to(set))}`;
  });
}

/** A set's parameters with the databases named (the key's words of each set): "HGNC Symbol and NCBI gene at 50 →
 *  HGNC Symbol at 115", "or" between them where each journey is read in only some of them. */
export function setDatabases(
  set: { from: number | null; to: number | null; db: string | null },
  snapshot: number,
  reading: SetReading = { databases: [], every: true, mixed: false },
  label: (database: string) => string = (d) => d,
): string {
  const names = reading.databases.map(label);
  const read = names.join(reading.every ? " and " : " or ");
  const what = !names.length ? "Ensembl ids" : reading.mixed ? `Ensembl ids or ${read}` : read;
  const from = set.from !== null ? `at ${set.from}` : "at the release IDTrack infers";
  return `${what} ${from} → ${set.db ? label(set.db) : "Ensembl gene"} at ${set.to ?? snapshot}`;
}
