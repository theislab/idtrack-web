// Which graph a name in an address means, and what a change of organism carries of the address (lib/organisms.tsx):
// one rule for every page, as the api reads an organism's name.
import type { GraphDescription, OrganismsResponse } from "../api/types";
import { databaseLabel } from "./databases";

/** Parameters of the address kept when the organism changes: what was typed (an identifier, a name), the question
 *  and the view of the page in hand (Names' question, its tab, Method's stage and sections, a list's view) and the
 *  switches, which mean the same on every graph. A release is Ensembl's number, the same for every graph, and is
 *  carried where the new graph holds it; a database where the new graph has it; a gene belongs to one graph and is
 *  not carried (`carried`). */
const KEPT = ["id", "name", "fold_case", "ask", "tab", "stage", "about", "accuracy", "view", "bridges", "explain"];
const RELEASES = ["from", "to", "release"];

/** What a change of organism carries of the address to the graph `to`, and what it does not, in words ("HGNC Symbol",
 *  "release 47", "the gene ENSG00000141510"). */
export function carried(
  search: URLSearchParams,
  to: GraphDescription,
): { kept: Record<string, string>; dropped: string[] } {
  const kept: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [key, value] of search.entries()) {
    if (KEPT.includes(key)) kept[key] = value;
    else if (RELEASES.includes(key)) {
      if (to.releases.includes(Number(value)) && /^\d+$/.test(value.trim())) kept[key] = value;
      else if (value.trim()) dropped.push(`release ${value}`);
    } else if (key === "db" || key === "from_db") {
      const holds = key === "db" ? to.final_databases : to.external_databases;
      if (holds.includes(value)) kept[key] = value;
      else if (value) dropped.push(databaseLabel(value));
    } else if (key === "gene" && value) dropped.push(`the gene ${value}`);
  }
  return { kept, dropped };
}

/** The graph an organism's name means, as the api resolves it (`resolve_organism` of IDTrack): the production name,
 *  also with spaces or in any letter case (`Homo sapiens`, `HOMO_SAPIENS`), or a short name the server declares
 *  (`names` of `/organisms`: `human`, `pig`). */
export function graphNamed(
  name: string | null,
  list: readonly GraphDescription[],
  names: OrganismsResponse["names"] = [],
): GraphDescription | undefined {
  if (name === null) return undefined;
  const key = name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "_");
  const typed = name.trim().toLowerCase();
  const organism = list.some((o) => o.organism === key) ? key : names.find((n) => n.aliases.includes(typed))?.organism;
  return list.find((o) => o.organism === organism);
}
