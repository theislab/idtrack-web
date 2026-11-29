// A value converted for reading (bytes to GiB, a share to a percentage) with the exact value it came from: a hint
// (web/DESIGN.md, "What a visitor can do"). Pointing at it or its focus shows the exact value beside it; leaving hides
// it; a press does nothing more; Escape hides it. The tip stands beside the value, not inside it, so the value's name
// is the reading alone and the exact value is read once, as its description.
import { useId } from "react";
import type { Reading } from "../lib/load";

export function Exact({
  reading,
  note,
  className = "",
}: {
  reading: Reading;
  /** What the reading's figure has beside it (its other measure, its bound), said in the tip after the exact value. */
  note?: string;
  className?: string;
}) {
  const id = useId();
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- a hint is reached by the keyboard's focus to show what it
     explains (the WAI-ARIA tooltip pattern); it is no control: a press does nothing */
  return (
    <span className="exact-wrap">
      <span tabIndex={0} className={`exact ${className}`} aria-describedby={id}>
        <span className="mono">{reading.text}</span>
      </span>
      <span role="tooltip" id={id} className="exact__tip">
        {note ? `${reading.exact}; ${note}` : reading.exact}
      </span>
    </span>
  );
  /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
}
