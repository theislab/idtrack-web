// The key of the gallery's sheet (components/explore/CaseGallery.tsx): exactly the marks its sketches draw, each
// drawn by the same components and classes as the sketches.
import type { ReactNode } from "react";
import type { ConversionResult } from "../../api/types";
import type { LegendEntry } from "../figure/legendEntries";
import { pathKeyOf } from "../path/key";

/** A swatch in the sketches' classes, around its marks. */
function swatch(children: ReactNode): ReactNode {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The key of the sheet: exactly the marks its sketches draw (the path drawing's Key), and a life that ended. */
export function galleryKey(results: readonly ConversionResult[], lives: boolean): LegendEntry[] {
  const entries: LegendEntry[] = pathKeyOf(results, "mini");
  if (lives)
    entries.push({
      key: "ended",
      swatch: swatch(
        <>
          <line x1={2} x2={12} y1={8} y2={8} className="case-life__thread" />
          <line x1={12} x2={12} y1={4} y2={12} className="case-life__cap" />
          <line x1={15} x2={22} y1={8} y2={8} className="jr-wait" />
          <rect x={23} y={5} width={6} height={6} className="case-life__empty" />
        </>,
      ),
      text: "a gene's last release, and no answer at the release asked",
    });
  return entries;
}
