// The fold of a caption (CaptionMore.tsx; a plate's signature line, components/figure/Plate.tsx): a toggle and the
// rest it opens, under the claim. The rest unfolds as an expandable row does (its height over 200 ms), folds back over
// 160 ms and is gone from the page while folded. Its toggle reads "More" ("Less" when open) on every figure, its
// accessible name "More about this figure".
import { createElement, useId, useState, type ReactNode } from "react";
import { useExit } from "./useExit";

export interface More {
  open: boolean;
  /** The button that opens and folds the rest. */
  toggle: ReactNode;
  /** The rest, where it stands while open or folding back (null while folded). */
  rest: (children: ReactNode, className?: string) => ReactNode;
}

export function useMore(): More {
  const [open, setOpen] = useState(false);
  const { shown, closing } = useExit(open);
  const id = useId();
  const long = open ? "Less about this figure" : "More about this figure";
  const toggle = createElement(
    "button",
    {
      type: "button",
      className: "caption-more__toggle",
      "aria-expanded": open,
      "aria-controls": shown ? id : undefined,
      "aria-label": long,
      onClick: () => {
        setOpen((o) => !o);
      },
    },
    open ? "Less" : "More",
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
