// What the choices of a release know of the graph in view: its releases with Ensembl's months and the assembly each run
// of them is on; and the databases an answer can be given in at the release asked.
import { useMemo } from "react";
import { api } from "../../api/client";
import type { GraphDescription } from "../../api/types";
import { sortDatabases } from "../../lib/databases";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest } from "../../lib/useRequest";
import { graphReleases, readWritten, type GraphReleases } from "../../lib/writtenAt";
import { assemblyBands } from "../../lib/assemblyBands";

export function useGraphReleases(description: GraphDescription): GraphReleases {
  const { dates } = useReleaseDates();
  return useMemo(() => graphReleases(description, assemblyBands(description), dates), [description, dates]);
}

/** The databases of an answer at the target release (`to`, as the form holds it); while they are read, and for a text
 *  that is no release, those of the graph's last. */
export function useTargetDatabases(description: GraphDescription, to: string): string[] {
  const written = readWritten(to, description);
  const release = written.kind === "release" ? written.release : null;
  const asked = useRequest(`${description.organism}:${release === null ? "last" : String(release)}`, (signal, fresh) =>
    api.finalDatabases(description.organism, release, { signal, fresh }),
  );
  return sortDatabases(asked.state === "done" ? asked.answer.data.final_databases : description.final_databases);
}
