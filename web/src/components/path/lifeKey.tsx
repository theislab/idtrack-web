// The Key's swatches of a figure of a gene's life (no path: the gene's own thread, a gene without an answer, the
// reading at one release): the same marks the path drawing draws, at the row's scale and in its classes, so that a
// life and a path name one thing one way (DESIGN.md, "The path drawing", a figure of a life).
import type { ReactNode } from "react";
import type { KnotKind } from "../../lib/path/lineage";
import { Mark } from "./marks";

const W = 30;
const H = 16;

/** A swatch: the given marks in an svg of the Key's size, in the row's classes. */
export function lifeSwatch(children: ReactNode): ReactNode {
  return (
    <svg
      className="fig-swatch pd pd--row"
      width={W}
      height={H}
      viewBox={`0 0 ${String(W)} ${String(H)}`}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** The thread of a gene's life, as a swatch. */
export function threadSwatch(): ReactNode {
  return lifeSwatch(<path className="pd-thread" d="M2,8H28" />);
}

/** One mark on its thread (or alone), as a swatch. */
export function markSwatch(kind: KnotKind, { thread = true }: { thread?: boolean } = {}): ReactNode {
  return lifeSwatch(
    <>
      {thread ? <path className="pd-thread" d="M2,8H28" /> : null}
      <Mark kind={kind} x={15} y={8} scale="row" />
    </>,
  );
}
