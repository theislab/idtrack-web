// The layout of a graph's lineage field (lib/hero/lineageLayout.ts), as a request's answer made in the page's worker
// (lib/hero/lineageLoad.ts): one per organism, size and assembly changes, shared by every view that asks it (the
// History tab's option names its counts; the field draws it).
import type { GraphDescription } from "../../api/types";
import { assemblyBands } from "../../components/figure/releases";
import { loadLineageLayout } from "../hero/lineageLoad";
import { usePhone } from "../usePhone";
import { useRequest } from "../useRequest";

/** The ids a wide screen and a phone ask for (whole families; the same sample as the home's picture). */
const WIDE_LIMIT = 4_000;
const NARROW_LIMIT = 1_500;

/** The first releases of a graph's later assemblies, by which the field's lines are coloured by era. */
export function erasOf(description: GraphDescription): number[] {
  return assemblyBands(description)
    .slice(1)
    .map((b) => b.first);
}

/** The field's layout of a graph, as a request's answer (made in the worker): one per organism, size and assembly
 *  changes, shared by every view that asks it (the History tab's option names its counts). */
export function useLineageLayout(description: GraphDescription) {
  const phone = usePhone();
  const limit = phone ? NARROW_LIMIT : WIDE_LIMIT;
  const organism = description.organism;
  const eras = erasOf(description);
  return useRequest(`lineage-layout|${organism}|${limit}|${eras.join(",")}`, (signal, fresh) =>
    loadLineageLayout(organism, limit, eras, signal, fresh),
  );
}
