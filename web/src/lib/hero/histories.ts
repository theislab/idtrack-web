// A history the home follows through its rings: an identifier read at a release, the gene IDs it leads through and what
// joins them, as the answer of the api explains it (lib/hero/historyOf.ts reads it from there; scripts/histories.ts
// writes a graph's hundred into one small file). Here is what the page needs of one: its shape, its names, its answers
// and the few words of what happened. The first a page follows is read from the gene's own page, so that every graph
// that lists the gene has it.

/** What joins two gene IDs, or carries the path along one: Ensembl's own record, the transcripts or proteins the later
 *  gene still holds, or IDTrack's inference (an identifier both carried, one place in the genome). */
export type By = "recorded" | "transcripts" | "inferred";

/** A gene ID a path passes. */
export interface Lane {
  gene: string;
  /** The path along it: its first and its last release. */
  from: number;
  to: number;
  by: By;
  /** The path ends here with an answer. */
  answer: boolean;
  /** Its versions and its names on the path, each from the release it begins at. */
  versions: readonly (readonly [release: number, version: number])[];
  names: readonly (readonly [release: number, name: string])[];
}

/** From one gene ID to another: left after a release, entered at one. */
export interface Turn {
  from: number;
  to: number;
  left: number;
  entered: number;
  by: By;
  /** What Ensembl's record says of the step: the earlier ID passed to others too, or others passed to the later. */
  split: boolean;
  merged: boolean;
}

/** The kinds of identifier the histories begin from. */
export const FORMS = ["symbol", "synonym", "gene", "transcript", "protein", "uniprot", "refseq", "ncbi"] as const;
export type Form = (typeof FORMS)[number];

export interface History {
  /** The identifier, what it is, and the release it is read at. */
  identifier: string;
  form: Form;
  release: number;
  lanes: readonly Lane[];
  turns: readonly Turn[];
}

/** A history in the file: `[identifier, form, release, lanes, turns]`, each a list of its fields in the order above; the
 *  versions as a flat list, the kinds as numbers. */
export type Written = [
  identifier: string,
  form: number,
  release: number,
  lanes: [
    gene: string,
    from: number,
    to: number,
    by: number,
    answer: 0 | 1,
    versions: number[],
    names: (number | string)[],
  ][],
  turns: [from: number, to: number, left: number, entered: number, by: number, split: 0 | 1, merged: 0 | 1][],
];

const KINDS: readonly By[] = ["recorded", "transcripts", "inferred"];
const kind = (n: number): By => KINDS[n] ?? "recorded";

/** The pairs of a flat list. */
function pairs<T>(flat: readonly (number | string)[]): (readonly [number, T])[] {
  return Array.from({ length: flat.length / 2 }, (_, i) => [Number(flat[2 * i]), flat[2 * i + 1] as T] as const);
}

export function writtenOf({ identifier, form, release, lanes, turns }: History): Written {
  return [
    identifier,
    FORMS.indexOf(form),
    release,
    lanes.map((l) => [l.gene, l.from, l.to, KINDS.indexOf(l.by), l.answer ? 1 : 0, l.versions.flat(), l.names.flat()]),
    turns.map((t) => [t.from, t.to, t.left, t.entered, KINDS.indexOf(t.by), t.split ? 1 : 0, t.merged ? 1 : 0]),
  ];
}

export function historyFrom([identifier, form, release, lanes, turns]: Written): History {
  return {
    identifier,
    form: FORMS[form] ?? "symbol",
    release,
    lanes: lanes.map(([gene, from, to, by, answer, versions, names]) => ({
      gene,
      from,
      to,
      by: kind(by),
      answer: answer === 1,
      versions: pairs<number>(versions),
      names: pairs<string>(names),
    })),
    turns: turns.map(([from, to, left, entered, by, split, merged]) => ({
      from,
      to,
      left,
      entered,
      by: kind(by),
      split: split === 1,
      merged: merged === 1,
    })),
  };
}

/** What is read of a gene's answer (`GET /organisms/{organism}/genes/{gene}`). */
interface GeneLife {
  gene: string;
  versions: readonly { gene: string; active: readonly (readonly number[])[] }[];
  names: readonly { name: string; database: string; synonym: boolean; releases: readonly number[] }[];
}

/** The history of one gene under the name it had first, from its first of these releases to its last. The name at a
 *  release is the one `symbols` gives it there, the first of these databases that lists one (synonyms are no names); a
 *  release at which none does keeps the name before it. Null where the gene is listed at less than two of the releases,
 *  or has no name. */
export function historyOfGene(life: GeneLife, symbols: readonly string[], releases: readonly number[]): History | null {
  const named = life.names.filter((n) => !n.synonym);
  const versions: [number, number][] = [];
  const names: [number, string][] = [];
  const listed = releases.filter((release) => {
    const held = life.versions.find((v) => v.active.some(([a = 0, b = a]) => release >= a && release <= b));
    if (!held) return false;
    const version = Number(held.gene.split(".")[1] ?? 0);
    if (version !== versions.at(-1)?.[1]) versions.push([release, version]);
    const name = symbols
      .map((database) => named.find((n) => n.database === database && n.releases.includes(release))?.name)
      .find((n) => n !== undefined);
    if (name !== undefined && name !== names.at(-1)?.[1]) names.push([release, name]);
    return true;
  });
  const [release, to, identifier] = [listed[0], listed.at(-1), names[0]?.[1]];
  if (release === undefined || to === undefined || release === to || identifier === undefined) return null;
  return {
    identifier,
    form: "symbol",
    release,
    lanes: [{ gene: life.gene, from: release, to, by: "recorded", answer: true, versions, names }],
    turns: [],
  };
}

/** What a list of `[release, value]` holds at a release: the last begun by then. */
export function heldAt<T>(list: readonly (readonly [number, T])[], release: number): T | null {
  return list.filter(([from]) => from <= release).at(-1)?.[1] ?? null;
}

/** What stands at a lane's end: the gene's name at the last release; its ID where it has none, and at each end where two
 *  answers have one name. */
export function answersOf(history: History): { lane: number; text: string }[] {
  const ends = history.lanes.flatMap((lane, i) => (lane.answer ? [{ i, lane }] : []));
  const names = ends.map(({ lane }) => heldAt(lane.names, lane.to));
  return ends.map(({ i, lane }, k) => {
    const name = names[k] ?? null;
    return { lane: i, text: name !== null && names.indexOf(name) === names.lastIndexOf(name) ? name : lane.gene };
  });
}

/** The changes of name on the path's own stretches: at which lane and release. */
export function renamesOf(history: History): { lane: number; release: number }[] {
  return history.lanes.flatMap((lane, i) =>
    lane.names.flatMap(([release], k) =>
      k > 0 && release > lane.from && release <= lane.to ? [{ lane: i, release }] : [],
    ),
  );
}

/** The one thing said of a history: what happened, and at which releases. */
export interface Happened {
  what: "retired" | "several" | "split" | "inferred" | "moved" | "merged" | "replaced" | "renamed";
  releases: number[];
  /** The genes a name stood for (`several`). */
  count: number;
}

/** What happened to an identifier, in the order of what a reader needs first: that it ended, that it stands for several
 *  genes, that an ID was split, that a link is inferred, that its transcripts went on in another gene ID, that IDs
 *  were merged or replaced, that a gene was renamed. Null where nothing of it did. */
export function happenedTo(history: History): Happened | null {
  const { lanes, turns } = history;
  const entered = new Set(turns.map((t) => t.to));
  const roots = lanes.filter((_, i) => !entered.has(i)).length;
  const answers = lanes.filter((l) => l.answer).length;
  const first = lanes[0];
  if (!first) return null;
  if (!answers) return { what: "retired", releases: [first.to + 1], count: 1 };
  if (roots > 1) return { what: "several", releases: [history.release], count: roots };
  /** Every turn of a kind, each at the release its new ID was entered at, or the first without the old one. */
  const all = (what: Happened["what"], is: (t: Turn) => boolean, left = false): Happened | null => {
    const releases = [...new Set(turns.filter(is).map((t) => (left ? t.left + 1 : t.entered)))].sort((a, b) => a - b);
    return releases.length ? { what, releases, count: 1 } : null;
  };
  const turned =
    (answers > 1 ? all("split", (t) => t.split) : null) ??
    all("inferred", (t) => t.by === "inferred", true) ??
    all("moved", (t) => t.by === "transcripts", true) ??
    all("merged", (t) => t.merged) ??
    all("replaced", () => true);
  if (turned) return turned;
  const renames = renamesOf(history).map((r) => r.release);
  return renames.length ? { what: "renamed", releases: renames, count: 1 } : null;
}

const WORDS: Record<Exclude<Happened["what"], "several">, string> = {
  retired: "retired",
  split: "split",
  inferred: "inferred",
  moved: "moved",
  merged: "merged",
  replaced: "new ID",
  renamed: "renamed",
};

const COUNTS: Record<number, string> = { 2: "two", 3: "three" };

/** That in words, short: "split 2014", of two years both ("split 2014, 2021"), of more the last; by its release where
 *  that has no date; of a name of several genes their number. */
export function happenedWords({ what, releases, count }: Happened, yearOf: (release: number) => number | null): string {
  if (what === "several") return `${COUNTS[count] ?? String(count)} genes`;
  const years = [...new Set(releases.map(yearOf))];
  if (years.includes(null)) return `${WORDS[what]} at ${String(releases.at(-1))}`;
  return `${WORDS[what]} ${(years.length > 2 ? years.slice(-1) : years).map(String).join(", ")}`;
}
