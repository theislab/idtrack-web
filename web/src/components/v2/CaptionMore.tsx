// A caption that says its claim (its first sentence) and the rest on a press (DIRECTION.md, rule 4: captions keep
// their claim; how to read the figure folds). Opened, the rest is the same text, under the claim; it unfolds as an
// expandable row does (its height over 200 ms) and folds back over 160 ms, and is gone from the page while folded.
// The fold itself is `useMore` (useMore.ts), which a plate's signature line uses too (components/figure/Plate.tsx).
import type { ReactNode } from "react";
import { useMore } from "./useMore";

export function CaptionMore({ lead, children }: { lead: ReactNode; children: ReactNode }) {
  const more = useMore({ words: "long" });
  return (
    <span className={`caption-more${more.open ? " is-open" : ""}`}>
      {lead} {more.rest(children)}
      {more.toggle}
    </span>
  );
}
