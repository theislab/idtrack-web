// A caption that says its claim (its first sentence) and the rest on a press ("More about this figure"), at every
// width (DIRECTION.md, rule 4: captions keep their claim; how to read the figure folds). Opened, the rest is the same
// text, under the claim; it unfolds as an expandable row does (its height over 200 ms) and folds back over 160 ms, and
// is gone from the page while folded.
import { useId, useState, type ReactNode } from "react";
import { useExit } from "./useExit";

export function CaptionMore({ lead, children }: { lead: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { shown, closing } = useExit(open);
  const id = useId();
  return (
    <span className={`caption-more${open ? " is-open" : ""}${closing ? " is-closing" : ""}`}>
      {lead}{" "}
      {shown ? (
        <span className="caption-more__frame" inert={closing}>
          <span className="caption-more__clip">
            <span className="caption-more__rest" id={id}>
              {children}
            </span>
          </span>
        </span>
      ) : null}
      <button
        type="button"
        className="caption-more__toggle"
        aria-expanded={open}
        aria-controls={shown ? id : undefined}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        {open ? "Less about this figure" : "More about this figure"}
      </button>
    </span>
  );
}
