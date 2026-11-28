// A figure's key, folded: one quiet "Key" button beside the figure's caption whose hover card (also on focus and on a
// press) holds the figure's legend (DIRECTION.md, rule 4: a caption shows its claim, how to read the figure folds).
import type { ReactNode } from "react";
import { HoverCard } from "../v2/HoverCard";

export function FigureKey({ what, children }: { what: string; children: ReactNode }) {
  return (
    <HoverCard className="figure-key" triggerClassName="figure-key__button" label={`Key: ${what}`} trigger={<>Key</>}>
      <div className="figure-key__body">{children}</div>
    </HoverCard>
  );
}
