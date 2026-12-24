// A fold (web/DESIGN.md, "What a press does"): the one way to show more in place. Its toggle is a line that
// begins with a chevron (›, turning to point down while open); a press opens what it holds under it and a press folds it
// again; the page moves down to make room, nothing floats, and it never opens on pointing. What a fold opens holds no
// further fold or tabs (one press deep). Whatever a press opens in the page's flow, a fold's rest, an expandable row, the
// Key of a figure, the form over an answer, unfolds alike (`Unfold`).
import { createElement, useId, useState, type ReactNode } from "react";
import { useExit } from "./useExit";

/** What a press opened in the page's flow: it unfolds to its height over 200 ms, folds back over 160 ms, inert, and is gone
 *  from the page while folded. What stands open from the start does not move. */
export function Unfold({
  open,
  as = "div",
  className = "",
  children,
}: {
  open: boolean;
  /** In a line of text it is a line's own part. */
  as?: "div" | "span";
  className?: string;
  children?: ReactNode;
}) {
  const { shown, closing } = useExit(open);
  const [still, setStill] = useState(open);
  if (still && !open) setStill(false);
  if (!shown) return null;
  const state = `${closing ? " is-closing" : ""}${still ? " is-still" : ""}`;
  return createElement(
    as,
    { className: `fold__frame${state} ${className}`, inert: closing },
    createElement(as, { className: "fold__clip" }, children),
  );
}

export interface Fold {
  open: boolean;
  /** The toggle that opens and folds the rest. */
  toggle: ReactNode;
  /** The rest, where it stands. */
  rest: (children: ReactNode, className?: string) => ReactNode;
}

/** The leading chevron of every fold (a fold's toggle, an expandable row's summary, a `details` row's summary). */
export function FoldChevron() {
  return createElement("span", { className: "fold__chevron", "aria-hidden": true });
}

/** A fold: its toggle reads `words` (with `name` as its accessible name, where the words alone do not say what it
 *  opens). */
export function useFold(words: ReactNode, name?: string): Fold {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = createElement(
    "button",
    {
      type: "button",
      className: "fold__toggle",
      "aria-expanded": open,
      "aria-controls": open ? id : undefined,
      "aria-label": name,
      onClick: () => {
        setOpen((o) => !o);
      },
    },
    createElement(FoldChevron),
    words,
  );
  const rest = (children: ReactNode, className = "") =>
    createElement(
      Unfold,
      { open, as: "span", className },
      createElement("span", { className: "fold__body", id }, children),
    );
  return { open, toggle, rest };
}

/** A fold in a line of text: its toggle (the chevron and `summary`) where it stands, and what it opens after it. */
export function Fold({ summary, name, children }: { summary: ReactNode; name?: string; children: ReactNode }) {
  const fold = useFold(summary, name);
  return createElement("span", { className: "fold" }, fold.toggle, fold.rest(children, "fold__rest"));
}
