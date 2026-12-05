// The marks of the path drawing (DESIGN.md, "The path drawing", the marks): one way to draw each thing, at three
// sizes, for the drawing, its Key and every figure of a gene's life. Hue is at knots and nowhere else, given by one
// function (`markHue`); the shape says the kind again, so that colour is never the only code. A mark is drawn by its
// geometry, never scaled by a transform.
import type { ReactNode } from "react";
import type { KnotKind } from "../../lib/path/lineage";
import { DIM, type PathScale } from "../../lib/path/layout";
import { f } from "../../lib/path/geometry";
import { markGlyph, markHue } from "../../lib/path/hue";

/** One mark at (x, y). `angle`: the thread's angle at a tick (a replacement's tick stands across its curve);
 *  `framed`: a step across an assembly change, in the open diamond; `loopHalf`: a re-mapping's half-width. */
export function Mark({
  kind,
  x,
  y,
  scale,
  angle = 0,
  framed = false,
  loopHalf = 4,
  down = false,
  pen,
}: {
  kind: KnotKind;
  x: number;
  y: number;
  scale: PathScale;
  angle?: number;
  framed?: boolean;
  loopHalf?: number;
  /** On a thread that runs down the page (a phone's full drawing): a re-mapping's arc stands at the thread's left. */
  down?: boolean;
  pen?: Record<string, string>;
}): ReactNode {
  const d = DIM[scale];
  const cls = `pd-glyph pd-glyph--${kind} fig-hue--${markHue(kind)}`;
  const frame = framed ? (
    <path
      className="pd-glyph__frame fig-hue--handoff"
      d={`M${f(x)},${f(y - d.diamond)}L${f(x + d.diamond)},${f(y)}L${f(x)},${f(y + d.diamond)}L${f(x - d.diamond)},${f(y)}Z`}
    />
  ) : null;
  const glyph = (() => {
    switch (kind) {
      case "version":
      case "replacement": {
        // A tick at right angles to the thread, over a line of the ground.
        const len = d.tick / 2;
        const nx = -Math.sin(angle) * len;
        const ny = Math.cos(angle) * len;
        const at = `M${f(x - nx)},${f(y - ny)}L${f(x + nx)},${f(y + ny)}`;
        return (
          <>
            <path className="pd-glyph__halo" d={at} />
            <path className="pd-glyph__tick" d={at} />
          </>
        );
      }
      case "event":
        return <circle className="pd-glyph__disc" cx={f(x)} cy={f(y)} r={d.disc} />;
      case "loop": {
        const h = d.loop * 1.33;
        const w = loopHalf;
        const arc = down
          ? `M${f(x)},${f(y - w)}C${f(x - h)},${f(y - w - 1)} ${f(x - h)},${f(y + w + 1)} ${f(x)},${f(y + w)}`
          : `M${f(x - w)},${f(y)}C${f(x - w - 1)},${f(y - h)} ${f(x + w + 1)},${f(y - h)} ${f(x + w)},${f(y)}`;
        return <path className="pd-glyph__arc" d={arc} />;
      }
      case "read":
        return <circle className="pd-glyph__ring" cx={f(x)} cy={f(y)} r={d.ring} />;
      case "bridge":
      case "content":
      case "place":
        return (
          <>
            <rect
              className="pd-glyph__open"
              x={f(x - d.square / 2)}
              y={f(y - d.square / 2)}
              width={d.square}
              height={d.square}
            />
            <circle className="pd-glyph__dot" cx={f(x)} cy={f(y)} r={1.3} />
          </>
        );
      case "read-external":
        return (
          <rect
            className="pd-glyph__open"
            x={f(x - d.square / 2)}
            y={f(y - d.square / 2)}
            width={d.square}
            height={d.square}
          />
        );
      case "no-answer":
        return (
          <rect
            className="pd-glyph__empty"
            x={f(x - d.square / 2)}
            y={f(y - d.square / 2)}
            width={d.square}
            height={d.square}
          />
        );
      default:
        return (
          <rect
            className="pd-glyph__filled"
            x={f(x - d.square / 2)}
            y={f(y - d.square / 2)}
            width={d.square}
            height={d.square}
          />
        );
    }
  })();
  return (
    <g
      className={`${cls}${framed ? " pd-glyph--framed" : ""}`}
      data-glyph={framed ? "handoff" : markGlyph(kind)}
      {...pen}
    >
      {frame}
      {glyph}
    </g>
  );
}
