// Everything of a gene's plate as tables (DESIGN.md, "A gene's page"): its symbols, the versions of its ID, its places,
// the names and the IDs databases give it, and Ensembl's events with other gene IDs. The page draws them and copies them
// from these values, a number as a number, so that what is copied reads into a program or a sheet. Pure.
import type { GeneLife } from "../../api/types";
import { databaseLabel } from "../databases";
import { placeRows } from "../geneWords";
import { joinedRuns, type Run } from "../life/model";
import { eventText, runsText } from "../life/words";
import type { NameRow } from "../nameRows";
import { pythonFloat } from "../numbers";
import { stableId } from "../path/steps";
import { titleOf, type Vocabulary } from "../vocabulary";

export interface Cell {
  /** A number is written with its digits grouped, and copied without. */
  value: string | number;
  /** The page of the gene ID it is. */
  gene?: string;
}

export interface PlainTable {
  key: "symbols" | "versions" | "places" | "names" | "ids" | "events";
  title: string;
  /** The columns, and those that hold words (every other holds data, in the mono). */
  columns: readonly string[];
  words: readonly string[];
  rows: { key: string; cells: Cell[]; marked?: boolean }[];
  /** What is said where it has no row. */
  none: string;
}

const text = (value: string | number): Cell => ({ value });

/** The tables of a gene, in the order of its plate. `version`: the version the address names. */
export function geneTables(
  gene: GeneLife,
  names: readonly NameRow[],
  {
    assemblies,
    vocabulary,
    version,
  }: { assemblies: ReadonlyMap<number, string>; vocabulary: Vocabulary; version: string | null },
): PlainTable[] {
  const given = (of: readonly NameRow[], kinds: boolean) =>
    of.flatMap(({ name, attached }) =>
      attached.map(({ database, synonym, runs }) => ({
        key: `${name}|${database}|${String(synonym)}`,
        cells: [name, databaseLabel(database), ...(kinds ? [synonym ? "synonym" : "name"] : []), runsText(runs)].map(
          text,
        ),
      })),
    );
  const places = placeRows(gene, version);
  const outside = places.some(({ place }) => place?.reference === false);
  const linked = new Set(gene.lives.map((life) => life.gene));
  const id = (of: string | null): Cell => {
    if (of === null) return text("—");
    const stable = stableId(of);
    return stable !== gene.gene && linked.has(stable) ? { value: of, gene: stable } : text(of);
  };
  return [
    {
      key: "symbols",
      title: "Symbols",
      columns: ["Symbol", "Given by", "Releases"],
      words: ["Given by"],
      rows: symbolRuns(gene).map(({ name, database, runs }) => ({
        key: `${name}|${database}`,
        cells: [name, databaseLabel(database), runsText(runs)].map(text),
      })),
      none: "The gene has no official symbol in this data.",
    },
    {
      key: "versions",
      title: "Versions of the ID",
      columns: ["Version", "Releases"],
      words: [],
      rows: versionRuns(gene).map(({ id: of, runs }) => ({
        key: of,
        cells: [of, runsText(runs)].map(text),
        marked: of === version,
      })),
      none: "No version of the ID is listed.",
    },
    {
      key: "places",
      title: "Places",
      columns: [
        "Assembly",
        "Region",
        "First base",
        "Last base",
        "Strand",
        ...(outside ? ["Reference sequence"] : []),
        "Releases",
        "Versions",
      ],
      words: ["Strand", "Reference sequence"],
      rows: places.map(({ place, versions, releases, marked }) => ({
        key: place
          ? [place.assembly, place.region, place.start, place.end, place.strand, place.reference].join("|")
          : "none",
        cells: [
          ...(place
            ? [
                assemblies.get(place.assembly) ?? String(place.assembly),
                place.region,
                place.start,
                place.end,
                place.strand < 0 ? "reverse" : "forward",
                ...(outside ? [place.reference ? "yes" : "no"] : []),
              ]
            : ["not known", "—", "—", "—", "—", ...(outside ? ["—"] : [])]),
          runsText(releases),
          versions.join(", "),
        ].map(text),
        marked,
      })),
      none: "The data has no place for it.",
    },
    {
      key: "names",
      title: "Names",
      columns: ["Name", "Given by", "As a", "Releases"],
      words: ["Given by", "As a"],
      rows: given(
        names.filter((row) => !row.id),
        true,
      ),
      none: "No database attaches a name to this gene.",
    },
    {
      key: "ids",
      title: "In other databases",
      columns: ["ID", "Database", "Releases"],
      words: ["Database"],
      rows: given(
        names.filter((row) => row.id),
        false,
      ),
      none: "No other database has an ID of this gene.",
    },
    {
      key: "events",
      title: "Events with other gene IDs",
      columns: ["Releases", "From", "To", "Event", "Score", "Places"],
      words: ["Event", "Places"],
      rows: [...gene.before, ...gene.after].map((step) => ({
        key: `${String(step.source)}|${step.target}|${String(step.new_release)}`,
        cells: [
          text(`${String(step.old_release ?? "—")} → ${String(step.new_release ?? "—")}`),
          id(step.source),
          id(step.target),
          text(eventText(step) || titleOf(vocabulary, "stepReasons", step.reason)),
          text(step.weight === null ? "none" : pythonFloat(step.weight)),
          text(step.places === null ? "—" : titleOf(vocabulary, "placeRelations", step.places)),
        ],
      })),
      none: "Ensembl records no event that joins it to another gene ID.",
    },
  ];
}

/** The symbols of the gene, each with the runs at which it has it, in the order they began. */
function symbolRuns(gene: GeneLife): { name: string; database: string; runs: readonly Run[] }[] {
  const [life] = gene.lives;
  return (life?.names ?? [])
    .map(({ name, database, releases }) => ({ name, database, runs: joinedRuns(releases) }))
    .sort((a, b) => (a.runs[0]?.[0] ?? 0) - (b.runs[0]?.[0] ?? 0));
}

/** The versions of the ID, each once, with the releases that list it. */
function versionRuns(gene: Pick<GeneLife, "versions">): { id: string; runs: Run[] }[] {
  const by = new Map<string, Run[]>();
  for (const { gene: id, active } of gene.versions) by.set(id, [...(by.get(id) ?? []), ...active]);
  return [...by].map(([id, runs]) => ({ id, runs: joinedRuns(runs) }));
}

/** A table as tab-separated text, its columns' names first. */
export const tableText = ({ columns, rows }: Pick<PlainTable, "columns" | "rows">): string =>
  [columns, ...rows.map((row) => row.cells.map((cell) => String(cell.value)))]
    .map((cells) => cells.join("\t"))
    .join("\n");
