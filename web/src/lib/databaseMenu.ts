// The choice of a database, the same wherever one is chosen: the target of a conversion, the source of an identifier,
// the names beside each gene (components/form/DatabasePicker.tsx). The most used stand first, then every other in the
// graph's order; each says in a few words what an answer in it looks like. The names are the API's own, since that is
// what a program sends: two of them mislead without their words (`EntrezGene` holds NCBI's numbers, `NCBI gene` NCBI's
// symbols).
import { databaseLabel } from "./databases";
import type { PickGroup, PickOption } from "./pick";

/** What an identifier of each database is (IDTrack's documentation, "The names a graph lists"; the form of the values is
 *  the graphs' own). */
const HOLDS: Readonly<Record<string, string>> = {
  ensembl_gene: "with its version",
  base_ensembl_gene: "without its version",
  EntrezGene: "NCBI Gene ID, a number",
  "NCBI gene (formerly Entrezgene)": "NCBI’s symbol, not its number",
  "UniProtKB Gene Name": "gene name UniProt writes",
  "Uniprot/SWISSPROT": "UniProt accession, reviewed",
  "Uniprot/SPTREMBL": "UniProt accession, unreviewed",
  RefSeq_mRNA: "RefSeq transcripts, NM_",
  RefSeq_mRNA_predicted: "RefSeq transcripts, XM_",
  RefSeq_ncRNA: "RefSeq non-coding RNAs, NR_",
  RefSeq_ncRNA_predicted: "RefSeq non-coding RNAs, XR_",
  RefSeq_peptide: "RefSeq proteins, NP_",
  RefSeq_peptide_predicted: "RefSeq proteins, XP_",
  CCDS: "consensus coding sequence",
  "CCDS label": "the same, with its version",
  miRBase: "microRNA accession, MI",
  "miRBase label": "microRNA name",
  RFAM: "RNA family accession, RF",
  "RFAM label": "RNA family name",
  "Havana gene": "manual annotation, gene",
  "Havana transcript": "manual annotation, transcript",
  "Havana translation": "manual annotation, protein",
  "Vega gene": "gene name in Vega",
  Vega_gene: "gene name in Vega",
  Clone_based_ensembl_gene: "name after the clone",
  Clone_based_vega_gene: "name after the clone",
};

/** The databases of approved symbols: each organism's naming authority. HGNC's human symbols are also written on the
 *  genes of other organisms, so where a graph has another authority's database, that one is the organism's own. */
const AUTHORITIES = ["MGI Symbol", "RGD Symbol", "ZFIN", "VGNC Symbol", "HGNC Symbol"];

/** The organism's own database of approved symbols, among those of its graph; null where it has none. */
export function symbolDatabase(databases: readonly string[]): string | null {
  return AUTHORITIES.find((d) => databases.includes(d)) ?? null;
}

/** What an identifier of a database is, in a few words; undefined for a name the documentation does not list. */
function holds(database: string, own: string | null): string | undefined {
  if (AUTHORITIES.includes(database))
    return database === own ? "approved gene symbol" : "human symbol, where Ensembl gives one";
  return HOLDS[database];
}

/** The most used first: the organism's approved symbols, NCBI's gene ID, UniProt's reviewed entries, RefSeq's
 *  transcripts; in a target, after Ensembl's own IDs. */
function mostUsed(databases: readonly string[], own: string | null): string[] {
  return ["ensembl_gene", "base_ensembl_gene", own, "EntrezGene", "Uniprot/SWISSPROT", "RefSeq_mRNA"].filter(
    (d): d is string => d !== null && databases.includes(d),
  );
}

/** The databases as an index lists them: the most used first, then the others in the order given. */
export function byUse(databases: readonly string[]): string[] {
  const first = mostUsed(databases, symbolDatabase(databases));
  return [...first, ...databases.filter((d) => !first.includes(d))];
}

/** The groups of a database's choice. `empty`: the choice of none, first in the list ("any database"); a target has
 *  none, since its default is a database, and its value is then the empty one (`defaultTo`). */
export function databaseGroups(
  databases: readonly string[],
  choice: { empty?: PickOption; defaultTo?: string },
): PickGroup[] {
  const own = symbolDatabase(databases);
  const first = mostUsed(databases, own);
  const option = (database: string): PickOption => {
    const detail = holds(database, own);
    return {
      value: database === choice.defaultTo ? "" : database,
      label: databaseLabel(database),
      ...(detail ? { detail } : {}),
      also: database,
    };
  };
  return [
    ...(choice.empty ? [{ options: [choice.empty] }] : []),
    { title: "Most used", options: first.map(option) },
    { title: "All others", options: databases.filter((d) => !first.includes(d)).map(option) },
  ].filter((g) => g.options.length);
}
