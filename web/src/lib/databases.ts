// Database names as the api gives them, read for display: Ensembl's own relations in words, every other database by
// its name. idtrack's results name a synonym's database by its own name (a synonym is told by its node's kind,
// `synonym`, by its match, `synonym:...`, and by a name's `synonym` field), so a name is shown as it is sent.

/** A database for a person: Ensembl's relations in words ("Ensembl gene ID"), any other by its name
 *  without the former name Ensembl writes after it ("NCBI gene (formerly Entrezgene)" reads "NCBI gene"; Ensembl's
 *  whole label stands among an organism's databases). A database whose name another holds as its former name is a
 *  database of its own and keeps its name ("EntrezGene" beside "NCBI gene"). */
export function databaseLabel(raw: string): string {
  if (raw === "ensembl_gene") return "Ensembl gene ID";
  if (raw === "base_ensembl_gene") return "Ensembl gene ID, no version";
  if (raw === "ensembl_transcript") return "Ensembl transcript ID";
  if (raw === "ensembl_translation") return "Ensembl protein ID";
  return raw.replace(FORMER_NAME, "");
}

/** The database of NCBI's gene IDs, which are numbers; "NCBI gene" holds the symbols NCBI gives those genes. */
export const NCBI_NUMBERS = "EntrezGene";

/** The former name Ensembl writes after a database's name, in parentheses. */
const FORMER_NAME = /\s*\(formerly [^)]*\)$/;

/** Ensembl's own relations and forms, which are not external databases. */
export function isEnsembl(database: string): boolean {
  return /^(base_)?ensembl_/.test(database);
}

/** Ensembl's own databases, first in a list; the others in the api's order. */
export function sortDatabases(databases: readonly string[]): string[] {
  const own = ["ensembl_gene", "base_ensembl_gene"];
  return [...own.filter((d) => databases.includes(d)), ...databases.filter((d) => !own.includes(d))];
}

/** What a database calls its IDs, for one of them: "HGNC symbol", "RefSeq mRNA ID", "NCBI gene ID". */
export function databaseIdWords(database: string): string {
  if (database === NCBI_NUMBERS) return "NCBI gene ID";
  const label = databaseLabel(database).replaceAll("_", " ");
  return /\bsymbol$/i.test(label) ? label.replace(/symbol$/i, "symbol") : label.endsWith(" ID") ? label : `${label} ID`;
}

/** The same with its article: "an NCBI gene ID", "a RefSeq mRNA ID". */
export function anIdWords(database: string): string {
  const words = databaseIdWords(database);
  return `${/^(?:[AEIO]|[FHLMNRSX][A-Z])/.test(words) ? "an" : "a"} ${words}`;
}

/** "a Havana transcript number", "an NCBI gene number": what a bare number was read as. */
export const numberWords = (database: string): string => anIdWords(database).replace(/ ID$/, " number");
