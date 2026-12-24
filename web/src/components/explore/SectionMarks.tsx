// The section through an organism's gene IDs as SVG (lib/explore/section.ts): the oldest layer on the band's ground,
// the edges between the layers in the context's ink, the outer edge in ink. An organism's page draws it with words and
// layers that can be pointed at, Explore a small one for each organism.
import type { SectionLayout } from "../../lib/explore/section";
import { hairline } from "../../lib/path/geometry";
import "../../styles/explore.css";

export function SectionMarks({ layout }: { layout: SectionLayout }) {
  const { x0, x1, ground, areas, between, listed, gone } = layout;
  const first = areas[0];
  return (
    <g className="layers__marks" aria-hidden="true">
      {first?.listed ? <path d={first.listed} className="layers__first" data-glyph="first" /> : null}
      {first?.gone ? <path d={first.gone} className="layers__first" data-glyph="first" /> : null}
      {between.map((edge, i) => (
        <path key={i} d={edge.d} className="layers__edge" data-glyph="layer" />
      ))}
      <path d={listed} className="layers__outer" data-glyph="outer" />
      <path d={gone} className="layers__outer" data-glyph="outer" />
      <line x1={x0} x2={x1} y1={ground} y2={ground} className="layers__ground" />
    </g>
  );
}

/** The lines at which the assembly changes, as a drawing carries them itself: where the rule's own do not run through
 *  the plate. */
export const AssemblyLines = ({ lines, height }: { lines: readonly number[]; height: number }) => (
  <g aria-hidden="true">
    {lines.map((x) => (
      <line
        key={x}
        x1={hairline(x)}
        x2={hairline(x)}
        y1={0}
        y2={height}
        className="life-stroke--assembly"
        data-glyph="assembly"
      />
    ))}
  </g>
);
