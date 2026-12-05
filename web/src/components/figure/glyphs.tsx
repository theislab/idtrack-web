// The marks of the figures (DESIGN.md, "The figure grammar"): one glyph for each kind of step, the same in every
// figure, its legend and its note. Hue says the family (Ensembl's history, a split or merge, a crossing through an
// external database, an assembly handoff); the shape says it again, so that colour is never the only code.
import type { ReactNode } from "react";
import { HUE, type Glyph, type Hue } from "./glyph";
import { penRole, type PenRole } from "./penRole";

/** A knot's size: "thick" on the path followed (a 3 px thread), 9 px across; "thin" on a thinner thread, 7 px. */
export type Size = "thin" | "thick";

const R = { thin: 3.5, thick: 4.5 };

/** A step's glyph at (x, y) on a horizontal bar. `strong`: on the chosen path; `event`: a handoff that is also a
 *  split or merge carries the dot inside its diamond. */
export function StepGlyph({
  glyph,
  x,
  y,
  size = "thick",
  strong = true,
  event = false,
  pen,
  hue,
}: {
  glyph: Glyph;
  x: number;
  y: number;
  size?: Size;
  strong?: boolean;
  event?: boolean;
  /** Its role in a draw by the pen (a knot of the path followed, or the context). */
  pen?: PenRole;
  /** The hue where the glyph's own depends on the answer (the answer's mark: in the external hue where it is another database's, lib/path/lineage.ts). */
  hue?: Hue;
}): ReactNode {
  const r = R[size];
  const role = penRole(pen);
  const cls = `fig-glyph fig-glyph--${glyph} fig-hue--${hue ?? HUE[glyph]}${strong ? "" : " fig-glyph--weak"}`;
  switch (glyph) {
    case "version": {
      const h = size === "thick" ? 4.5 : 3.5;
      return <line className={cls} {...role} data-glyph={glyph} x1={x} x2={x} y1={y - h} y2={y + h} />;
    }
    case "event":
      return <circle className={cls} {...role} data-glyph={glyph} cx={x} cy={y} r={r} />;
    case "loop": {
      const w = size === "thick" ? 5 : 3.8;
      const top = size === "thick" ? 17 : 11;
      const foot = size === "thick" ? 6 : 3;
      return (
        <path
          className={cls}
          {...role}
          data-glyph={glyph}
          d={`M${x - w},${y - foot} C${x - w - 1.5},${y - top} ${x + w + 1.5},${y - top} ${x + w},${y - foot}`}
        />
      );
    }
    case "handoff": {
      const d = r + 0.8;
      return (
        <g className={cls} {...role} data-glyph={glyph}>
          <path className="fig-glyph__shape" d={`M${x},${y - d}L${x + d},${y}L${x},${y + d}L${x - d},${y}Z`} />
          {event ? <circle className="fig-glyph__inner fig-hue--event" cx={x} cy={y} r={r / 2.2} /> : null}
        </g>
      );
    }
    case "read":
    case "bridge":
    case "content":
    case "place":
    case "final": {
      const s = size === "thick" ? 8 : 6;
      return (
        <g className={cls} {...role} data-glyph={glyph}>
          <rect className="fig-glyph__shape" x={x - s / 2} y={y - s / 2} width={s} height={s} />
          {glyph === "bridge" || glyph === "content" || glyph === "place" ? (
            <circle className="fig-glyph__inner" cx={x} cy={y} r={1.3} />
          ) : null}
        </g>
      );
    }
    case "identity":
      return <circle className={cls} {...role} data-glyph={glyph} cx={x} cy={y} r={r + 3} />;
    case "form":
      return <circle className={cls} {...role} data-glyph={glyph} cx={x} cy={y} r={size === "thick" ? 4 : 2.6} />;
  }
}

/** The three weights of line (tokens.css, `--thread-1` … `--thread-3`): 3 the path followed and nothing else; 2 a
 *  thread in focus, under the pointer, or a journey among journeys; 1 a thread of the context, an alternative the
 *  engine considered, a rule. */
export type Weight = 1 | 2 | 3;

/** A gene over the releases a path holds it: a thread from x0 to x1, in ink. The path followed (weight 3) carries a
 *  1 px halo of the ground on each side, so it reads over the bands and over the lines it crosses; a weak gene (an
 *  alternative) is drawn in the context's ink. Butt ends: a thread ends at its release's edge. */
export function GeneBar({
  x0,
  x1,
  y,
  weight = 3,
  strong = true,
  className = "",
  pen,
}: {
  x0: number;
  x1: number;
  y: number;
  weight?: Weight;
  strong?: boolean;
  className?: string;
  /** Its role in a draw by the pen (a stretch of the path followed, or the context). */
  pen?: PenRole;
}): ReactNode {
  const end = Math.max(x0 + 1, x1);
  const cls = `fig-gene fig-gene--${String(weight)}${strong ? "" : " fig-gene--weak"} ${className}`;
  const role = penRole(pen);
  if (weight !== 3) return <line className={cls} x1={x0} x2={end} y1={y} y2={y} {...role} />;
  return (
    <g className={cls} {...role}>
      <line className="fig-gene__halo" x1={x0} x2={end} y1={y} y2={y} />
      <line className="fig-gene__thread" x1={x0} x2={end} y1={y} y2={y} />
    </g>
  );
}

/** The swatch of a glyph for a legend (the same component the figures draw). */
export function GlyphSwatch({
  glyph,
  event = false,
  hue,
}: {
  glyph: Glyph | "gene" | "gene-thin" | "cross";
  event?: boolean;
  /** The hue of a glyph whose own depends on the answer (the answer's mark), as its figure draws it. */
  hue?: Hue;
}) {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {glyph === "gene" ? (
        <GeneBar x0={2} x1={28} y={8} />
      ) : glyph === "gene-thin" ? (
        <GeneBar x0={2} x1={28} y={8} weight={1} />
      ) : glyph === "cross" ? (
        <>
          <line className="fig-cross" x1={6} x2={24} y1={8} y2={8} />
          <StepGlyph glyph="read" x={5} y={8} size="thin" />
          <StepGlyph glyph="final" x={25} y={8} size="thin" />
        </>
      ) : (
        <>
          {glyph === "version" || glyph === "loop" || glyph === "handoff" || glyph === "event" ? (
            <GeneBar x0={2} x1={28} y={glyph === "loop" ? 12 : 8} weight={2} />
          ) : null}
          <StepGlyph glyph={glyph} x={15} y={glyph === "loop" ? 12 : 8} event={event} {...(hue ? { hue } : {})} />
        </>
      )}
    </svg>
  );
}
