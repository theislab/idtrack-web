// What a gene's plate holds before anything is placed (DESIGN.md, "A gene's page"), read from the api's answer
// (`GET …/genes/{gene}`): the gene's life with those of the gene IDs Ensembl's events join to it, its last place on
// each assembly, and every name, synonym and ID a database gives it. A name can be the gene's symbol at some releases
// and stand in other databases at more: over the line it stands as the symbol, and in a row at the releases at which
// it is a name or a synonym alone, so that each date is said once and neither contradicts the other. Pure: the
// layout, the tables, the Key and the picture read it.
import type { GeneLife, GenePlace } from "../../api/types";
import type { Band } from "../assemblyBands";
import { databaseLabel } from "../databases";
import { lifeOfGene, type LifeModel, type NameRun, type Run } from "../life/model";
import { nameRows, ownNames, type DatabaseKinds, type KindRun, type NameRow } from "../nameRows";

/** The gene's place on an assembly: the last it had there. */
export interface AssemblyPlace {
  band: Band;
  place: GenePlace;
}

/** A name in a row: at which releases it is what, and which database says so. */
export interface GeneRow {
  name: string;
  runs: KindRun[];
  /** The database that gives it so for longest, and how many more do. */
  database: string;
  /** What every database says of the name, with its releases. */
  of: NameRow;
}

/** The groups of the rows, in their order: symbols beside the others, for which the line has no room; the names of the
 *  other databases; what is only a synonym; the IDs of other databases. */
export type GroupKey = "symbols" | "names" | "synonyms" | "ids";

export interface GeneGroup {
  key: GroupKey;
  rows: GeneRow[];
}

export interface GeneModel {
  life: LifeModel;
  /** The lane of the page's gene in it, and the version its address names. */
  lane: number;
  version: number | null;
  places: AssemblyPlace[];
  /** Every name and ID, as its tables hold them; and those the drawing has a row for: the gene's own, and none of its
   *  transcripts and proteins. */
  names: NameRow[];
  drawn: NameRow[];
}

/** The last place of a gene on each run of releases of an assembly; on the reference sequence, where it has both. */
export function lastPlaces(gene: Pick<GeneLife, "versions">, bands: readonly Band[]): AssemblyPlace[] {
  const all = gene.versions.flatMap((v) => v.places);
  return bands.flatMap((band) => {
    const last = (place: GenePlace) =>
      Math.max(-1, ...place.releases.filter(([a]) => a <= band.last).map(([, b]) => Math.min(b, band.last)));
    const [place] = all
      .filter((p) => p.assembly === band.assembly && last(p) >= band.first)
      .sort((a, b) => last(b) - last(a) || Number(b.reference) - Number(a.reference));
    return place ? [{ band, place }] : [];
  });
}

/** The model of a gene's page; `kinds`: what its organism's databases are. */
export function geneModel(
  gene: GeneLife,
  { bands, kinds, version }: { bands: readonly Band[]; kinds: DatabaseKinds; version: string | null },
): GeneModel | null {
  const life = lifeOfGene(gene);
  if (!life) return null;
  const number = version === null ? null : Number(/\.(\d+)$/.exec(version)?.[1]);
  return {
    life,
    lane: life.lanes.findIndex((lane) => lane.gene === gene.gene),
    version: number,
    places: lastPlaces(gene, bands),
    names: nameRows(gene, kinds.accessions),
    drawn: nameRows(ownNames(gene, kinds), kinds.accessions),
  };
}

const length = (runs: readonly KindRun[]) => runs.reduce((n, { from, to }) => n + to - from + 1, 0);
const meet = (runs: readonly Run[], { from, to }: KindRun) =>
  runs.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from) + 1), 0);

/** A name's row without the releases at which it stands over the line as the gene's symbol; null where none is left.
 *  `hidden`: the runs of the symbols that found no room there. */
function rowOf(of: NameRow, hidden: readonly NameRun[]): GeneRow | null {
  const mine = hidden.filter((run) => run.name === of.name);
  const runs = of.runs.flatMap((run): KindRun[] => {
    if (run.kind !== "symbol") return [run];
    return mine
      .map((h) => ({ from: Math.max(run.from, h.from), to: Math.min(run.to, h.to), kind: run.kind }))
      .filter(({ from, to }) => from <= to);
  });
  if (!runs.length) return null;
  // The database named is the one that says for longest what the row shows: a name before a synonym.
  const kind = runs.some((run) => run.kind !== "synonym") ? "name" : "synonym";
  const giving = of.attached
    .map((a) => ({
      label: databaseLabel(a.database),
      strong: Number(a.synonym === (kind === "synonym")),
      releases: runs
        .filter((run) => (run.kind === "synonym") === a.synonym)
        .reduce((n, run) => n + meet(a.runs, run), 0),
    }))
    .filter(({ releases }) => releases > 0)
    .sort((a, b) => b.strong - a.strong || b.releases - a.releases);
  const labels = [...new Set(giving.map(({ label }) => label))];
  const more = labels.length - 1;
  return { name: of.name, runs, database: `${labels[0] ?? ""}${more > 0 ? ` and ${String(more)} more` : ""}`, of };
}

/** The rows under the gene's line, by group, each group in the order its names began. */
export function geneGroups(names: readonly NameRow[], hidden: readonly NameRun[]): GeneGroup[] {
  const groups: Record<GroupKey, GeneRow[]> = { symbols: [], names: [], synonyms: [], ids: [] };
  for (const name of names) {
    const row = rowOf(name, hidden);
    if (!row) continue;
    const is = (kind: KindRun["kind"]) => row.runs.some((run) => run.kind === kind);
    groups[is("symbol") ? "symbols" : name.id ? "ids" : is("name") ? "names" : "synonyms"].push(row);
  }
  const first = (row: GeneRow) => row.runs[0]?.from ?? 0;
  return (Object.keys(groups) as GroupKey[]).flatMap((key) => {
    const rows = groups[key].sort(
      (a, b) => first(a) - first(b) || length(b.runs) - length(a.runs) || (a.name < b.name ? -1 : 1),
    );
    return rows.length ? [{ key, rows }] : [];
  });
}

/** How long a row holds, in releases: what a folded group shows first. */
export const heldFor = (row: GeneRow): number => length(row.runs);
