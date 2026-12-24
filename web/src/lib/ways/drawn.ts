// The six ways of working as drawings (components/ways/WayDrawing.tsx, whose head says how one is used): what they are
// drawn from, and what is true of each at a release, for the words that stand beside it. The record is one file
// (src/generated/ways.json, made by `npm run ways`; ./record.ts), of one example of each way and one graph, so the
// drawings are the same whatever organism is in view: they say what a way does. Pure.
import file from "../../generated/ways.json" with { type: "json" };

export const WAYS = ["one", "list", "two", "name", "organism", "change"] as const;
export type Way = (typeof WAYS)[number];

/** The heights the drawings are made for (px): as a key's, and each as a row of its own. */
export const HEIGHT: { key: number; rich: Record<Way, number> } = {
  key: 64,
  rich: { one: 76, list: 128, two: 128, name: 96, organism: 112, change: 112 },
};

type Run = readonly [from: number, to: number];
/** A name over the releases at which a gene has it. */
export type DrawnName = readonly [name: string, from: number, to: number];

/** A gene under one name after another. */
export interface DrawnGene {
  gene: string;
  names: readonly DrawnName[];
}

export interface WaysDrawn {
  organism_name: string;
  checked_on: string;
  releases: readonly number[];
  /** The year and the month of each release. */
  dates: readonly (readonly [number, number])[];
  /** The first release of each assembly, with its name. */
  assemblies: readonly (readonly [string, number])[];
  one: DrawnGene & { read: number };
  list: {
    /** Each name, the releases that have it, and the name its gene has now. */
    names: readonly (readonly [string, readonly Run[], string | null])[];
    /** The releases it was written at, and their years. */
    written: Run;
    years: readonly [number, number];
    /** How many of the names each release has. */
    inUse: readonly number[];
  };
  two: {
    /** The releases of the two example lists. */
    read: Run;
    genes: readonly DrawnGene[];
    /** For the same genes as a list of each release names them, joined with their names of today: how many have a name
     *  there, how many pairs equal names make and how many of these join two genes, and how many the history makes. */
    joined: readonly (readonly [named: number, byName: number, wrong: number, byGene: number])[];
  };
  name: {
    name: string;
    genes: readonly {
      gene: string;
      active: readonly Run[];
      /** Its symbol today. */
      now: string | null;
      /** Where the name stands for it, and its other symbols where it does not. */
      asked: readonly Run[];
      others: readonly DrawnName[];
    }[];
  };
  organism: {
    listed: readonly number[];
    gone: readonly number[];
    /** The edges between the layers: from the place of the release each begins at, how many IDs are under it. */
    edges: readonly { from: number; created: number; listed: readonly number[] }[];
  };
  change: {
    /** A gene ID, then those it split into: each with its symbol at its end and the releases that list it. */
    ids: readonly { gene: string; name: string | null; from: number; to: number }[];
  };
}

/** A conversion of the examples, as `/convert` takes it. */
interface Asked {
  identifier: string;
  from_release: number | null;
  to_release: number | null;
  to_database: string | null;
}
/** The examples the record is made of (scripts/ways.ts chooses them). */
export interface WaysChosen {
  organism_name: string;
  checked_on: string;
  /** The databases whose names of a gene are its symbols. */
  symbols: string[];
  one: Asked;
  list: string[];
  two: { a: string[]; b: string[]; from_release_a: number; from_release_b: number };
  name: string;
  change: Asked;
}

export const DRAWN = file as unknown as WaysDrawn;

const [FIRST = 0] = DRAWN.releases;
export const LAST = DRAWN.releases.at(-1) ?? FIRST;
const COUNT = DRAWN.releases.length;

/** Where a release stands on every drawing's one scale, as a share of its width: each release is a column of equal
 *  width, and a mark of the release stands in its middle. */
export const beginOf = (release: number) => (release - FIRST) / COUNT;
export const middleOf = (release: number) => (release - FIRST + 0.5) / COUNT;
export const endOf = (release: number) => (release - FIRST + 1) / COUNT;

/** What is counted for every release (`inUse`, `joined`, `listed`, `gone`), at one of them. */
export const countAt = <T>(counts: readonly T[], release: number): T | undefined => counts[release - FIRST];

const covers = (runs: readonly (readonly [number, number])[], release: number) =>
  runs.some(([from, to]) => from <= release && release <= to);

/** What a gene is called at a release (null: nothing names it there). */
export const calledAt = ({ names }: DrawnGene, release: number): string | null =>
  names.find(([, from, to]) => from <= release && release <= to)?.[0] ?? null;

/** Whether a name of the list is in use at a release. */
export const inUseAt = ([, found]: WaysDrawn["list"]["names"][number], release: number) => covers(found, release);

/** The genes the name stands for at a release. */
export const namedAt = (release: number) => DRAWN.name.genes.filter(({ asked }) => covers(asked, release));

/** The gene IDs that the one of the first release has become at another. */
export const becomeAt = (release: number) =>
  DRAWN.change.ids.filter(({ from, to }) => from <= release && release <= to);

/** Rows of a drawing with room for a few: as many as asked, spread evenly over all, so that what is drawn has the shape
 *  of the whole. */
export function spread<T>(all: readonly T[], most: number): T[] {
  if (all.length <= most) return [...all];
  return Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))] as T);
}

/** The names of the list in the order their bars are drawn: those that ended first, then those that came last. */
const byEnd = [...DRAWN.list.names].sort(([, a], [, b]) => {
  const [endA = LAST, endB = LAST] = [a.at(-1)?.[1], b.at(-1)?.[1]];
  const [beginA = FIRST, beginB = FIRST] = [a[0]?.[0], b[0]?.[0]];
  return endA - endB || (endA < LAST ? beginA - beginB : beginB - beginA) || a.length - b.length;
});
export const listRows = (most: number) => spread(byEnd, most);

const [WRITTEN_FIRST, WRITTEN_LAST] = DRAWN.list.written;
/** What a word of so many letters covers, in releases, where the drawing is narrowest (a window of 320 px). */
const roomOf = (letters: number) => 2 + letters * 1.65;
/** Where a name of the list stands as a word, clear of the window the list was written in: at the first release that has
 *  it, before the window; or behind the window, for one that came in it and is still in use. Null: nowhere. */
export function wordAt([name, found]: WaysDrawn["list"]["names"][number]): number | null {
  const [begin = FIRST] = found[0] ?? [];
  if (begin + roomOf(name.length) <= WRITTEN_FIRST) return beginOf(begin);
  return begin >= WRITTEN_FIRST && begin <= WRITTEN_LAST && found.at(-1)?.[1] === LAST ? endOf(WRITTEN_LAST) : null;
}
/** The rows of the list whose names stand on their bars, where the drawing has the room for eight. */
export const LIST_NAMED = spread(
  byEnd.filter((row) => wordAt(row) !== null),
  8,
);

/** The genes of the two lists that are drawn: the two that one name joins wrongly, at the head; then some whose name
 *  changed; and, where there is room for more than those, one whose name did not. */
export function pairRows(most: number): DrawnGene[] {
  const read = DRAWN.two.read;
  const now = (gene: DrawnGene) => calledAt(gene, LAST);
  const then = (gene: DrawnGene) => calledAt(gene, read[0]);
  // What the drawings beside it show (*One identifier*, *A list*) is not drawn again.
  const shown = new Set<string | null>(LIST_NAMED.map(([name]) => name));
  const genes = DRAWN.two.genes.filter((gene) => gene.gene !== DRAWN.one.gene && !shown.has(then(gene)));
  const wrong = genes.flatMap((gene) => {
    const other = genes.find((one) => one !== gene && then(one) !== null && then(one) === now(gene));
    return other ? [gene, other] : [];
  });
  // One that some release has no name of would leave its line without a beginning there.
  const others = genes.filter((gene) => !wrong.includes(gene) && DRAWN.releases.every((at) => calledAt(gene, at)));
  const kept = most > 4 ? others.filter((gene) => then(gene) === now(gene)).slice(0, 1) : [];
  const changed = others.filter((gene) => then(gene) !== now(gene));
  return [...wrong, ...spread(changed, most - wrong.length - kept.length), ...kept];
}
