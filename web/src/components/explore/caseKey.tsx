// The key of the gallery's sheet (components/explore/CaseGallery.tsx): exactly the marks its sketches draw, each
// drawn by the same components and classes as the sketches.
import type { ReactNode } from "react";
import type { ConversionResult } from "../../api/types";
import type { LegendEntry } from "../figure/legendEntries";
import type { Band } from "../figure/releases";
import { pathKeyOf } from "../path/key";
import { Mark } from "../path/marks";
import { markGlyph } from "../../lib/path/hue";

/** A swatch in the sketches' classes, around its marks. */
function swatch(children: ReactNode): ReactNode {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The key of the sheet: exactly the marks its sketches draw (the path drawing's Key), and a life that ended. */
export function galleryKey(
  results: readonly ConversionResult[],
  lives: boolean,
  bands: readonly Band[],
): LegendEntry[] {
  const entries: LegendEntry[] = pathKeyOf(results, "row", bands);
  if (lives)
    entries.push({
      key: "ended",
      lights: markGlyph("no-answer"),
      swatch: swatch(
        <g className="pd pd--row">
          <path className="pd-thread" d="M2,8.5H12M12,3.5V13.5" />
          <Mark kind="no-answer" x={23} y={8.5} scale="row" />
        </g>,
      ),
      text: "a gene's last release, and no answer at the release asked",
    });
  return entries;
}
