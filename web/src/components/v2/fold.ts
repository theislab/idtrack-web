// A fold (web/DESIGN.md, "What a visitor can do"): the one way to show more in place. Its toggle is a line that
// begins with a chevron (›, turning to point down while open); a press opens what it holds under it and a press folds it
// again; the page moves down to make room, nothing floats, and it never opens on pointing. The rest unfolds as an
// expandable row does (its height over 200 ms), folds back over 160 ms and is gone from the page while folded. What a
// fold opens holds no further fold, "More", menu, tabs or drawer (depth one). A caption's and a plate's fold reads
// "More" (its accessible name "More about this figure").
import { createElement, useId, useState, type ReactNode } from "react";
import { useExit } from "./useExit";

export interface Fold {
  open: boolean;
  /** The toggle that opens and folds the rest. */
  toggle: ReactNode;
  /** The rest, where it stands while open or folding back (null while folded). */
  rest: (children: ReactNode, className?: string) => ReactNode;
}

/** The leading chevron of every fold (a fold's toggle, an expandable row's summary, a `details` row's summary). */
export function FoldChevron() {
  return createElement("span", { className: "fold__chevron", "aria-hidden": true });
}

/** A fold: its toggle reads `words` (with `name` as its accessible name, where the words alone do not say what it
 *  opens). */
export function useFold(words: ReactNode = "More", name = "More about this figure"): Fold {
  const [open, setOpen] = useState(false);
  const { shown, closing } = useExit(open);
  const id = useId();
  const toggle = createElement(
    "button",
    {
      type: "button",
      className: "fold__toggle",
      "aria-expanded": open,
      "aria-controls": shown ? id : undefined,
      "aria-label": name,
      onClick: () => {
        setOpen((o) => !o);
      },
    },
    createElement(FoldChevron),
    words,
  );
  const rest = (children: ReactNode, className = "") =>
    shown
      ? createElement(
          "span",
          {
            className: `caption-more__frame${open ? " is-open" : ""}${closing ? " is-closing" : ""} ${className}`,
            inert: closing,
          },
          createElement(
            "span",
            { className: "caption-more__clip" },
            createElement("span", { className: "caption-more__rest", id }, children),
          ),
        )
      : null;
  return { open, toggle, rest };
}

/** A fold in a line of text: its toggle (the chevron and `summary`) where it stands, and what it opens after it. */
export function Fold({ summary, name, children }: { summary: ReactNode; name?: string; children: ReactNode }) {
  const fold = useFold(summary, name ?? (typeof summary === "string" ? summary : "More"));
  return createElement("span", { className: "fold" }, fold.toggle, fold.rest(children, "fold__rest"));
}
