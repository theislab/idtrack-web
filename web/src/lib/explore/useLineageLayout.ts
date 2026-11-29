// The layout of a graph's lineage field (lib/explore/lineageLayout.ts), as a request's answer made in the page's worker
// (lib/explore/lineageLoad.ts): one per organism and size, shared by every view that asks it (the
// History tab's option names its counts; the field draws it).
import type { GraphDescription } from "../../api/types";
import { loadLineageLayout } from "./lineageLoad";
import { usePhone } from "../usePhone";
import { useRequest } from "../useRequest";

/** The ids a wide screen and a phone ask for (whole families). */
const WIDE_LIMIT = 4_000;
const NARROW_LIMIT = 1_500;

/** The field's layout of a graph, as a request's answer (made in the worker): one per organism and size, shared by every view that asks it (the History tab's option names its counts). */
export function useLineageLayout(description: GraphDescription) {
  const phone = usePhone();
  const limit = phone ? NARROW_LIMIT : WIDE_LIMIT;
  const organism = description.organism;
  return useRequest(`lineage-layout|${organism}|${limit}`, (signal, fresh) =>
    loadLineageLayout(organism, limit, signal, fresh),
  );
}
