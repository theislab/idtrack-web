// The databases a conversion can end in, as rows on the release rule (components/explore/ReleaseRows.tsx), from the api's
// answer (`GET …/databases`): those that begin, end or pause within the graph's releases, which a drawing shows, apart
// from those of every release, which need none. What a database holds is said in IDTrack's words
// (lib/databaseMeanings.ts). Pure.
import type { DatabasesResponse } from "../api/types";
import type { ReleaseRow } from "../components/explore/ReleaseRows";
import { describeDatabase, type DatabaseDescription } from "./databaseMeanings";
import { databaseLabel } from "./databases";
import { releases } from "./life/words";
import { runsOfReleases } from "./nameRows";
import { prose } from "./prose";

type DatabaseRow = DatabasesResponse["databases"][number];

/** The databases of an answer that are not Ensembl's own two forms of the gene ID, which every release has. */
export const linkedDatabases = (data: DatabasesResponse): DatabaseRow[] =>
  data.databases.filter((row) => row.kind !== "ensembl");

const sentence = (text: string) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1).replace(/[`*]/g, "").replace(/\.$/, "")}.`;

/** What a database holds for this organism, in IDTrack's words, or null where its documentation does not say. */
function holds({ symbols, meaning }: DatabaseDescription): string | null {
  if (symbols?.role === "authority") return "The symbols of the organism’s own name authority.";
  if (symbols?.role === "projected")
    return sentence(`${symbols.phrase}; the organism’s own authority is ${symbols.authority}`);
  if (symbols?.role === "other")
    return `The symbols of ${symbols.of ? `the ${symbols.of}` : "another organism’s"} name authority, as Ensembl gives them to this organism’s genes.`;
  return meaning ? sentence(prose(meaning.holds + (meaning.note ? ` (${meaning.note})` : ""))) : null;
}

/** The databases Ensembl linked at some releases only, and those it linked at every one, each with its releases and its
 *  words. */
export function databaseRows(
  data: DatabasesResponse,
  commonName: string | null,
): { some: ReleaseRow[]; every: ReleaseRow[] } {
  const graph = { symbolDatabases: data.symbol_databases, commonName };
  const all = new Set(data.releases);
  const rows = linkedDatabases(data)
    .map((database) => {
      const runs = runsOfReleases(database.releases);
      const words = describeDatabase(database.name, graph);
      const label = databaseLabel(database.name);
      const said = holds(words);
      return {
        every: runs.length === 1 && database.releases.length === all.size,
        first: runs[0]?.[0] ?? 0,
        last: runs[runs.length - 1]?.[1] ?? 0,
        row: {
          key: database.name,
          label,
          title: label,
          runs: runs.map(([from, to]) => ({ from, to, kind: "held" as const })),
          lines: [
            sentence(releases(runs)),
            ...(said ? [said] : []),
            ...(database.form
              ? [database.form === "gene" ? "Linked to genes." : `Linked to genes through their ${database.form}s.`]
              : []),
          ],
        },
      };
    })
    .sort(
      (a, b) =>
        a.first - b.first || a.last - b.last || (a.row.label.toLowerCase() < b.row.label.toLowerCase() ? -1 : 1),
    );
  return {
    some: rows.filter((r) => !r.every).map((r) => r.row),
    every: rows.filter((r) => r.every).map((r) => r.row),
  };
}
