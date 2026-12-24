// A swatch of a plate's Key: the drawing's own marks at the Key's size.
import type { LifeMark } from "../../lib/life/marks";
import { WIDE } from "../../lib/life/swatches";
import { LifeMarks } from "./LifeMarks";

export function Swatch({ marks }: { marks: readonly LifeMark[] }) {
  return (
    <svg
      className="fig-swatch life__swatch"
      width={WIDE}
      height={16}
      viewBox={`0 0 ${String(WIDE)} 16`}
      aria-hidden="true"
    >
      <LifeMarks marks={marks} />
    </svg>
  );
}
