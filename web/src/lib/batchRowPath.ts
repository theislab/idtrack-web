// A row of a batch answered without the paths (a list asked in parts, or a batch whose paths the server refused): its
// path is asked when the row is opened. The row's group of copies is asked again with every path, with the batch's
// setting, so that the answer is the one the batch gave it (a batch's answers depend on its members only through its
// copies, lib/batchParts.ts), now with the path the opened row reads its evidence from.
import { useMemo } from "react";
import { api } from "../api/client";
import type { BatchRequest } from "../api/types";
import { groupOf } from "./batchParts";
import { batchRow, type BatchRow } from "./batchTable";
import { useRequest } from "./useRequest";
import { useVocabulary } from "./vocabularyContext";

/** The opened row with its path, once asked (null while it is asked, where the batch has the paths already, or where
 *  the identifier was not read). */
export function useRowPath(
  organism: string,
  request: Required<BatchRequest>,
  row: BatchRow,
  open: boolean,
): { row: BatchRow | null; asking: boolean } {
  const vocabulary = useVocabulary();
  const id = row.result.query_id;
  const wanted = open && !request.explain && row.result.graph_id !== null;
  const group = useMemo(() => (wanted ? groupOf(id, request.identifiers) : null), [wanted, id, request.identifiers]);
  const body = group ? { ...request, identifiers: group, explain: true } : null;
  const answer = useRequest(body ? `${organism}|row-path|${JSON.stringify(body)}` : null, (signal) =>
    api.batch(organism, body ?? request, signal),
  );
  return useMemo(() => {
    if (!group || answer.state !== "done") return { row: null, asking: Boolean(group) && answer.state === "loading" };
    const result = answer.answer.data.results[group.indexOf(id)];
    return { row: result ? batchRow(result, row.index, vocabulary) : null, asking: false };
  }, [group, answer, id, row.index, vocabulary]);
}
