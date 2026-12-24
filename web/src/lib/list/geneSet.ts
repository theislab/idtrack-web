// A list as a gene set, as an enrichment asks for it: each gene once, by its symbol (its Ensembl ID where it has none),
// in the order of the list. An answer that is left to decide, a tie or one gene with another beside it, and a row without
// a gene are no member of a set, nor is an answer of which it is not known how sure it is: they are left out, and counted.
import { groupedInteger, plural } from "../numbers";
import { baseOf } from "./cells";
import { chosenOf, genesOf, isToDecide, isUntold, withoutVersion } from "./outcome";
import { rowsOf, type ListRun } from "./run";

export interface GeneSet {
  genes: readonly string[];
  /** The different identifiers that gave it no gene. */
  open: number;
  untold: number;
  without: number;
}

export function geneSetOf(run: ListRun): GeneSet {
  /** What each gene is called, by its ID. */
  const genes = new Map<string, string>();
  const [open, untold, without] = [new Set<string>(), new Set<string>(), new Set<string>()];
  for (const { row } of rowsOf(run)) {
    const [gene, ...more] = genesOf(row, run.chosen);
    if (!gene) {
      if (row.kind !== "apart") without.add(row.id);
    } else if (isUntold(row) && !chosenOf(row, run.chosen)) untold.add(row.id);
    else if (more.length || isToDecide(row, run.chosen)) open.add(row.id);
    else {
      const id = withoutVersion(gene.gene);
      // A database can give a gene several symbols ("A,B"); a set has one name for each.
      if (!genes.has(id)) genes.set(id, gene.name?.split(",")[0] ?? id);
    }
  }
  return { genes: [...new Set(genes.values())], open: open.size, untold: untold.size, without: without.size };
}

/** How large it is and what it leaves out: "193 genes; left out: 4 to decide, 3 without a gene". */
export function geneSetWords({ genes, open, untold, without }: GeneSet): string {
  const left = [
    open ? `${groupedInteger(open)} to decide` : null,
    untold ? `${groupedInteger(untold)} of unknown certainty` : null,
    without ? `${groupedInteger(without)} without a gene` : null,
  ];
  const said = left.filter((part) => part !== null).join(", ");
  return `${plural(genes.length, "gene")}${said ? `; left out: ${said}` : ", each once"}`;
}

/** The name of the set: that of the list, as a set's name is written. */
export const setName = (run: ListRun): string => baseOf(run.list.name ?? "") || "gene_set";

/** The set as GMT has it: its name, what it is, its genes. */
export const geneSetGmt = (run: ListRun): string =>
  `${[setName(run), `Gene symbols of Ensembl ${String(run.to)}, by IDTrack`, ...geneSetOf(run).genes].join("\t")}\n`;
