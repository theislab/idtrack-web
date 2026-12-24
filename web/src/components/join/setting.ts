// What the rows of a join are asked again with: the graph, and the join's own summary.
import type { GraphDescription } from "../../api/types";
import type { ConvertParameters } from "../../lib/convertParameters";
import type { JoinFeature, JoinRead } from "../../lib/join/pairs";

export interface Setting {
  description: GraphDescription;
  summary: JoinRead;
}

/** The address of an identifier's own conversion, as the join read it. */
export function parametersOf(feature: JoinFeature, { summary }: Setting): ConvertParameters {
  const database = summary.to_database;
  return {
    identifier: feature.query,
    fromRelease: feature.readAt,
    toRelease: summary.to_release,
    finalDatabase: database === "ensembl_gene" ? null : database,
    fromDatabase: null,
    inference: true,
  };
}
