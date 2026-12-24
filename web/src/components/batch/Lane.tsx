// The lane of a name on the plate of its list (laneMarks.ts).
import { useMemo } from "react";
import type { Stretches } from "../../lib/list/bearers";
import type { Since } from "../../lib/list/plate";
import type { ReleaseScale } from "../figure/releases";
import { LifeMarks } from "../life/LifeMarks";
import { laneMarks, wayMark } from "./laneMarks";

/** `y`: the middle of the lane. */
export function Lane({
  stretches,
  since,
  scale,
  y,
  height,
}: {
  stretches: Pick<Stretches, "own" | "others">;
  since: Since | null;
  scale: ReleaseScale;
  y: number;
  height: number;
}) {
  const marks = useMemo(() => laneMarks(stretches, scale, y, height), [stretches, scale, y, height]);
  return (
    <>
      <LifeMarks marks={marks} />
      {since ? (
        // Drawn once, away from its cause (list-plate.css).
        <g className="list-lane__way" data-back={since.to < since.from || undefined}>
          <LifeMarks marks={[wayMark(since, scale, y)]} />
        </g>
      ) : null}
    </>
  );
}
