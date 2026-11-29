// The logarithmic axis of wrong shares that every accuracy figure of the Method page shares (10⁻⁶ to 1), and a wrong
// share's mark on it: a dot, its 95 % interval as a whisker, a gridline at every decade. A mark's place is a quantity
// (the share), never a length from the axis's left end: a logarithmic axis has no zero, so no stem or bar is drawn
// from its floor.
import type { CSSProperties } from "react";
import { belowFloor, powerParts, WRONG_GRID, WRONG_TICKS, wrongPosition } from "../../lib/benchmarks";

/** A tick's label: "10" with its exponent raised (11 px), or "1". */
function AxisLabel({ exponent }: { exponent: number }) {
  const parts = powerParts(exponent);
  return (
    <span className="wrong-axis__label">
      {parts ? (
        <>
          {parts.base}
          <span className="wrong-axis__exp">{parts.exponent}</span>
        </>
      ) : (
        "1"
      )}
    </span>
  );
}

/** The axis: its ticks every two decades, labelled or not; with `grid`, a faint line at every decade instead. */
export function WrongAxis({ labels = false, grid = false }: { labels?: boolean; grid?: boolean }) {
  if (grid)
    return (
      <span className="wrong-axis wrong-axis--grid" aria-hidden="true">
        {WRONG_GRID.map((at) => (
          <span key={at} className="wrong-axis__grid" style={{ "--at": at } as CSSProperties} />
        ))}
      </span>
    );
  return (
    <span className={`wrong-axis${labels ? " wrong-axis--labels" : ""}`} aria-hidden="true">
      {WRONG_TICKS.map((t) => (
        <span key={t.exponent} className="wrong-axis__tick" style={{ "--at": t.at } as CSSProperties}>
          {labels ? <AxisLabel exponent={t.exponent} /> : null}
        </span>
      ))}
    </span>
  );
}

/** A wrong share on the axis: a dot at the share, a whisker over its interval (each end held inside the axis: an end
 *  below one in a million stands at the axis's left end), the decades' gridlines behind; a ring at the left end where
 *  no answer is wrong; an open arrow at the left end, pointing past it, where the share is below one in a million. */
export function WrongMark({
  share,
  interval,
  className = "",
}: {
  share: number;
  interval: [number, number] | null;
  className?: string;
}) {
  const at = wrongPosition(share);
  const lo = interval ? (wrongPosition(interval[0]) ?? 0) : null;
  const hi = interval ? (wrongPosition(interval[1]) ?? 0) : null;
  return (
    <span className={`wrong-mark ${className}`} aria-hidden="true">
      <WrongAxis grid />
      {at === null ? (
        <span className="wrong-mark__dot wrong-mark__dot--none" />
      ) : (
        <>
          {lo !== null && hi !== null ? (
            <span className="wrong-mark__whisker" style={{ "--lo": lo, "--hi": hi } as CSSProperties} />
          ) : null}
          {belowFloor(share) ? (
            <span className="wrong-mark__dot wrong-mark__dot--below" style={{ "--at": 0 } as CSSProperties}>
              <svg className="wrong-mark__arrow" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
                <path d="M6.5 1 L2 4 L6.5 7" fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </svg>
            </span>
          ) : (
            <span className="wrong-mark__dot" style={{ "--at": at } as CSSProperties} />
          )}
        </>
      )}
    </span>
  );
}
