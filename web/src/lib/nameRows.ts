// The names of genes as rows on the release rule, read from the api's matches (`names` of a gene's page, `matches` of
// `GET …/genes-named`): a row a name on a gene's page (lib/gene/), a row a database on a name's page
// (components/explore/ReleaseRows.tsx). A name's releases are those of every version of the gene together, since a name belongs to the gene, not to
// one version of its ID. At each release a row is drawn as the strongest thing the name is there: the gene's symbol, a
// name a database gives it, or only a synonym. Pure.
import type { DatabasesResponse, GeneLife, GeneRuns, NameMatch } from "../api/types";
import { databaseLabel } from "./databases";
import { formMark, STRIP } from "./life/layout";
import type { LifeMark } from "./life/marks";
import type { Form, Run } from "./life/model";
import { runsText } from "./life/words";

/** What a name is of its gene: the symbol, another name or an ID that a database gives it, a synonym. */
export type RunKind = "symbol" | "name" | "synonym";

/** The form each is drawn in (lib/life/model.ts). */
export const FORM_OF: Record<RunKind, Form> = { symbol: "band", name: "strip", synonym: "line" };

/** A run of releases with what the name is there. */
export interface KindRun {
  from: number;
  to: number;
  kind: RunKind;
}

/** What one database says of a name: over which releases it gives it to the gene, and whether as a synonym. */
export interface Attached {
  database: string;
  synonym: boolean;
  runs: Run[];
}

/** Releases as runs of consecutive ones. */
export function runsOfReleases(releases: Iterable<number>): Run[] {
  const out: [number, number][] = [];
  for (const r of [...new Set(releases)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && r === last[1] + 1) last[1] = r;
    else out.push([r, r]);
  }
  return out;
}

/** The runs of one kind each of a name's releases. */
function kindRuns(of: ReadonlyMap<number, RunKind>): KindRun[] {
  return (["symbol", "name", "synonym"] as const)
    .flatMap((kind) =>
      runsOfReleases([...of].flatMap(([r, k]) => (k === kind ? [r] : []))).map(([from, to]) => ({ from, to, kind })),
    )
    .sort((a, b) => a.from - b.from);
}

/** The releases at which a name is the gene's symbol. */
function symbolAt(life: GeneRuns | undefined, name: string, database: string | null): (release: number) => boolean {
  const runs = (life?.names ?? [])
    .filter((n) => n.name === name && (database === null || n.database === database))
    .flatMap((n) => n.releases);
  return (release) => runs.some(([a, b]) => a <= release && release <= b);
}

function kindsOf(matches: readonly NameMatch[], symbol: (release: number) => boolean): KindRun[] {
  const at = new Map<number, RunKind>();
  for (const m of matches)
    for (const r of m.releases) {
      if (!m.synonym && symbol(r)) at.set(r, "symbol");
      else if (!m.synonym && at.get(r) !== "symbol") at.set(r, "name");
      else if (!at.has(r)) at.set(r, "synonym");
    }
  return kindRuns(at);
}

/** What each database says of a name: those that give it as the gene's name first, then by first release. */
function attachedBy(matches: readonly NameMatch[]): Attached[] {
  const by = new Map<string, NameMatch[]>();
  for (const m of matches) {
    const key = `${String(m.synonym)}|${m.database}`;
    by.set(key, [...(by.get(key) ?? []), m]);
  }
  return [...by.values()]
    .flatMap((of): Attached[] => {
      const [first] = of;
      if (!first) return [];
      return [
        { database: first.database, synonym: first.synonym, runs: runsOfReleases(of.flatMap((m) => m.releases)) },
      ];
    })
    .sort(
      (a, b) =>
        Number(a.synonym) - Number(b.synonym) ||
        (a.runs[0]?.[0] ?? 0) - (b.runs[0]?.[0] ?? 0) ||
        (a.database < b.database ? -1 : 1),
    );
}

export interface NameRow {
  name: string;
  runs: KindRun[];
  /** What each database says of it. */
  attached: Attached[];
  /** It is an ID in another database, not a name a person gives a gene. */
  id: boolean;
}

/** What an organism's databases are, for the rows of a gene. */
export interface DatabaseKinds {
  /** Those whose entries are IDs and not names a person gives a gene. */
  accessions: ReadonlySet<string>;
  /** Those of transcripts or of proteins. Ensembl linked a few of them to genes at some releases, so that a row of theirs
   *  would show those releases alone, as if the gene had had the ID then only. */
  beyond: ReadonlySet<string>;
}

export function kindsOfDatabases(databases: DatabasesResponse["databases"]): DatabaseKinds {
  const named = (which: (d: DatabasesResponse["databases"][number]) => boolean) =>
    new Set(databases.filter(which).flatMap((d) => [d.name, ...d.former_names]));
  return {
    accessions: named(({ kind }) => kind === "accession"),
    beyond: named(({ form }) => form === "transcript" || form === "translation"),
  };
}

/** A gene's names and IDs without those of its transcripts and proteins. */
export const ownNames = ({ names, lives }: Pick<GeneLife, "names" | "lives">, { beyond }: DatabaseKinds) => ({
  names: names.filter(({ database }) => !beyond.has(database)),
  lives,
});

/** The names of a gene, a row each, in the order they began, and after them the IDs of other databases (those whose
 *  entries `accessions` says are accessions). */
export function nameRows(gene: Pick<GeneLife, "names" | "lives">, accessions: ReadonlySet<string>): NameRow[] {
  const by = new Map<string, NameMatch[]>();
  for (const m of gene.names) by.set(m.name, [...(by.get(m.name) ?? []), m]);
  const rows = [...by].map(([name, matches]): NameRow => {
    const attached = attachedBy(matches);
    return {
      name,
      runs: kindsOf(matches, symbolAt(gene.lives[0], name, null)),
      attached,
      id: attached.some((a) => accessions.has(a.database)),
    };
  });
  const first = (row: NameRow) => row.runs[0]?.from ?? 0;
  return rows.sort((a, b) => Number(a.id) - Number(b.id) || first(a) - first(b) || (a.name < b.name ? -1 : 1));
}

/** A note's line for each database: "HGNC Symbol: releases 48–84", "HGNC Symbol, a synonym: releases 85–116". */
export const attachedLines = (attached: readonly Attached[]): string[] =>
  attached.map(({ database, synonym, runs }) => {
    const one = runs.length === 1 && runs[0]?.[0] === runs[0]?.[1];
    return `${databaseLabel(database)}${synonym ? ", a synonym" : ""}: ${one ? "release" : "releases"} ${runsText(runs)}`;
  });

/** A gene a name has named, with a row for each database that gave it, and each way it did. */
export interface NamedGene {
  gene: string;
  /** Its first release under the name. */
  first: number;
  rows: { key: string; attached: Attached; names: string[]; runs: KindRun[] }[];
}

/** The genes of a name in the order the name came to them (the order of `lives`), each with its databases. */
export function namedGenes(matches: readonly NameMatch[], lives: readonly GeneRuns[]): NamedGene[] {
  const by = new Map<string, NameMatch[]>();
  for (const m of matches) {
    const gene = m.gene.replace(/\.\d+$/, "");
    by.set(gene, [...(by.get(gene) ?? []), m]);
  }
  return [...by]
    .map(([gene, of]): NamedGene => {
      const life = lives.find((l) => l.gene === gene);
      return {
        gene,
        first: Math.min(...of.flatMap((m) => m.releases)),
        rows: attachedBy(of).map((attached) => {
          const mine = of.filter((m) => m.database === attached.database && m.synonym === attached.synonym);
          const names = [...new Set(mine.map((m) => m.name))];
          const symbols = names.map((name) => symbolAt(life, name, attached.database));
          return {
            key: `${attached.database}|${String(attached.synonym)}`,
            attached,
            names,
            runs: kindsOf(mine, (r) => symbols.some((is) => is(r))),
          };
        }),
      };
    })
    .sort((a, b) => a.first - b.first || (a.gene < b.gene ? -1 : 1));
}

/** A run of a row on the release rule: what the name looked up is there, or that a database holds at its releases. */
export interface RowRun {
  from: number;
  to: number;
  kind: RunKind | "held";
}

/** The height of a band among the rows. */
const ROW_BAND = 14;

/** What a row draws of the name looked up, each form on the row's middle, on a scale. */
export const nameMarks = (
  { key, runs }: { key: string; runs: readonly RowRun[] },
  at: (from: number, to: number) => [number, number],
): LifeMark[] =>
  runs.flatMap(({ from, to, kind }) => {
    if (kind === "held") return [];
    const form = FORM_OF[kind];
    const foot = { band: ROW_BAND / 2, strip: STRIP / 2, line: 0 }[form];
    return [formMark(form, true, at(from, to), foot, ROW_BAND, key)];
  });

/** The marks of rows of names, for their Key. */
export const marksOfRows = (rows: readonly { key: string; runs: readonly RowRun[] }[]): LifeMark[] =>
  rows.flatMap((row) => nameMarks(row, (from, to) => [from, to]));
