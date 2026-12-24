// The mark of a status: a filled disc where one gene came back, a half one where the reader has to decide (a tie of genes,
// a gene with a rival), a broken ring round a dot where one gene came back and nothing tells whether another can be meant,
// an open one where no gene or no ID did, a cross for an error. Its words stand beside it.
import type { ConversionResult } from "../../api/types";
import { isUnchecked } from "../../lib/answer/untold";
import { toldStatus } from "../../lib/noTarget";

type Kind = "filled" | "half" | "unchecked" | "open" | "cross" | "none";

function kindOf(result: ConversionResult): Kind {
  const status = toldStatus(result);
  if (status === "error") return "cross";
  if (status !== "converted" && status !== "tie") return "open";
  if (isUnchecked(result)) return "unchecked";
  return result.answer_genes.length > 1 || result.certainty?.code === "to_decide" ? "half" : "filled";
}

export const StatusMark = ({ result }: { result: ConversionResult }) => <Disc kind={kindOf(result)} />;

/** The mark by its kind; `none`: a short line, where nothing is said. */
export function Disc({ kind }: { kind: Kind }) {
  return (
    <svg className={`status-mark status-mark--${kind}`} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {kind === "cross" ? (
        <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
      ) : kind === "none" ? (
        <path d="M3 6h6" />
      ) : (
        <>
          <circle cx="6" cy="6" r="4.75" />
          {kind === "half" ? <path className="status-mark__half" d="M6 1.25a4.75 4.75 0 0 1 0 9.5z" /> : null}
          {kind === "unchecked" ? <circle className="status-mark__dot" cx="6" cy="6" r="1.9" /> : null}
        </>
      )}
    </svg>
  );
}
