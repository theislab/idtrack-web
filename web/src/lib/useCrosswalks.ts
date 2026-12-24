// The list of a graph's crosswalk files (`GET /organisms/{organism}/crosswalks`), asked for where the server offers the
// graph's own file to download and not otherwise: without an address for the files there is nothing to show of them.
import { api } from "../api/client";
import type { GraphVersion } from "../api/types";
import { useRequest } from "./useRequest";

export function useCrosswalks(graph: GraphVersion | undefined) {
  const organism = graph?.download ? graph.organism : null;
  return useRequest(organism ? `crosswalks:${organism}` : null, (signal, fresh) =>
    api.crosswalks(organism ?? "", { signal, fresh }),
  );
}
