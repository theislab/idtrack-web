// The one Key of the lineage fields (an organism's strip and History field, Explore's fields of the graphs): its
// entries are the marks the renderer (field.ts) draws, each swatch the mark at its size, weight and ink, in the words
// of the path drawings' Keys where they name the same thing. A figure passes what its frame draws; a Key never names
// a mark the frame does not draw.
import type { ReactNode } from "react";
import type { LegendEntry } from "../figure/legendEntries";
import { KNOT } from "./field";

function swatch(children: ReactNode): ReactNode {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** What a field's frame draws, for its Key: whether it draws a tick of the history hue (`FieldCounts.ticks`), and
 *  the radius of its knots (CSS px). */
export interface FieldKeyOf {
  ticks: boolean;
  knot?: number;
}

/** The Key of a lineage field: a gene id's line, the ticks where drawn, a fan's knot, an assembly's hairline. */
export function fieldKey({ ticks, knot = KNOT }: FieldKeyOf): LegendEntry[] {
  const entries: LegendEntry[] = [
    {
      key: "line",
      swatch: swatch(<line x1={2} x2={28} y1={8.5} y2={8.5} className="key-field-line" />),
      text: "A gene id, a line over the releases at which a version of it is active",
    },
  ];
  if (ticks)
    entries.push({
      key: "tick",
      swatch: swatch(
        <>
          <line x1={2} x2={14} y1={8.5} y2={8.5} className="key-field-line" />
          <line x1={16} x2={28} y1={8.5} y2={8.5} className="key-field-line" />
          <line x1={15} x2={15} y1={6} y2={11} className="key-field-tick" />
        </>,
      ),
      text: "A new version, or on a boundary one id continued by another on its row",
    });
  entries.push(
    {
      key: "knot",
      swatch: swatch(
        <>
          <line x1={2} x2={28} y1={8.5} y2={8.5} className="key-field-line" />
          <circle cx={15} cy={8.5} r={knot + 1} className="key-field-ground" />
          <circle cx={15} cy={8.5} r={knot} className="key-field-knot" />
        </>,
      ),
      text: "A split or a merge of Ensembl's mapping",
    },
    {
      key: "assembly",
      swatch: swatch(<line x1={15} x2={15} y1={1} y2={15} className="fig-band__edge" />),
      text: "The first release of another genome assembly",
    },
  );
  return entries;
}
