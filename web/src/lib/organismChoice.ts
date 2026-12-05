// Which graph a name in an address means, and what a change of organism carries of the address (lib/organisms.tsx):
// one rule for every page, as the api reads an organism's name.
import type { GraphDescription, OrganismsResponse } from "../api/types";
import { fromReleaseOf, INFER, rangeOf } from "./convertParameters";
import { databaseLabel } from "./databases";

/** Parameters of the address kept when the organism changes: what was typed (an identifier, a name), the question
 *  and the view of the page in hand (Names' question, its tab, Method's stage and sections, a list's view) and the
 *  switches, which mean the same on every graph. A release is Ensembl's number, the same for every graph, and is
 *  carried where the new graph holds it (a range read from, where it holds both ends; `infer` always); a database where the new graph holds it at the release the carried question
 *  reads (its `to`, else the graph's last), as the api judges it; a gene belongs to one graph and is not carried
 *  (`carried`). */
const KEPT = ["id", "name", "fold_case", "ask", "tab", "stage", "about", "accuracy", "view", "inference", "explain"];
const RELEASES = ["from", "to", "release"];

/** The release a carried question reads on the graph `to`: its `to` where the new graph holds it, else `null` (the
 *  graph's last). The databases a conversion may end in are asked of the api at this release (`final-databases`). */
export function carriedTarget(search: URLSearchParams, to: GraphDescription): number | null {
  const value = (search.get("to") ?? "").trim();
  return /^\d+$/.test(value) && to.releases.includes(Number(value)) ? Number(value) : null;
}

/** What a change of organism carries of the address to the graph `to`, and what it does not, in words ("HGNC Symbol",
 *  "release 47", "the gene ENSG00000141510"). `finalAt` is the databases a conversion of the new graph may end in at
 *  the release the carried question reads (`carriedTarget`), as the api answers it; a target database is carried only
 *  where it is among them, so that a release and a database the new graph holds apart, but not together, never make a
 *  question it refuses. Without it the graph's whole list stands in. */
export function carried(
  search: URLSearchParams,
  to: GraphDescription,
  finalAt: readonly string[] | null = null,
): { kept: Record<string, string>; dropped: string[] } {
  const kept: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [key, value] of search.entries()) {
    if (KEPT.includes(key)) kept[key] = value;
    else if (key === "from" && (fromReleaseOf(value) === INFER || rangeOf(fromReleaseOf(value)) !== null)) {
      const range = rangeOf(fromReleaseOf(value));
      if (range === null || (to.releases.includes(range.first) && to.releases.includes(range.last))) kept[key] = value;
      else dropped.push(`releases ${String(range.first)}–${String(range.last)}`);
    } else if (RELEASES.includes(key)) {
      if (to.releases.includes(Number(value)) && /^\d+$/.test(value.trim())) kept[key] = value;
      else if (value.trim()) dropped.push(`release ${value}`);
    } else if (key === "db" || key === "from_db") {
      const holds = key === "db" ? (finalAt ?? to.final_databases) : to.external_databases;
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
