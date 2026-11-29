// The line under a block that is no figure (a table, a record of readouts): what more is true of it, as a fold
// ("More"), and the request it was read from, as a plate's signature line says them, without a Key (it draws no
// marks).
import type { ReactNode } from "react";
import { useFold } from "../v2/fold";

export function SourceLine({ request, more }: { request: string; more?: ReactNode }) {
  const fold = useFold("More", "More about these values");
  return (
    <div className="source-line">
      {more !== undefined ? fold.toggle : null}
      <span className="source-line__request mono">{request}</span>
      {more !== undefined ? fold.rest(more, "source-line__more") : null}
    </div>
  );
}
