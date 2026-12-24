// The lines that make a list's table again (src/docs/api.md, "The same answer next year"), as code to copy.
import { LIST_FILE } from "./request.ts";

/** What makes an answer the same again: the version of IDTrack, the graph's digest and the release answered at. */
export interface PinnedData {
  version: string;
  digest: string;
  release: number;
}

/** The lines that make the table of a list again: by the API's program, which stops where the server holds another
 *  graph, and by the package, which fetches the graph named. */
export function pinnedCode({ version, digest, release }: PinnedData): Record<"program" | "package", string> {
  const graph = digest.slice(0, 12);
  const asked = `--to-database "HGNC Symbol" --from-release 84 --to-release ${String(release)}`;
  return {
    program: [`python3 idtrack_list.py ${LIST_FILE} converted.tsv \\`, `  ${asked} \\`, `  --graph ${graph}`].join(
      "\n",
    ),
    package: [
      `pip install idtrack==${version}`,
      `idtrack fetch --digest ${graph}`,
      `idtrack convert ${graph} -f ${LIST_FILE} -o converted.tsv \\`,
      `  ${asked}`,
    ].join("\n"),
  };
}
