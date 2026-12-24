// The Key of an organism's databases (components/explore/ReleaseRows.tsx): the line of a row, and the assemblies.
import type { LegendEntry } from "../figure/legendEntries";
import { ASSEMBLY_KEY } from "../life/legendOf";

export const DATABASES_KEY: LegendEntry[] = [
  {
    key: "row-held",
    lights: "row-held",
    swatch: (
      <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true">
        <line x1={1} x2={29} y1={8} y2={8} className="rrow__run" />
      </svg>
    ),
    text: "a database, over the releases a conversion can end in it",
  },
  ...ASSEMBLY_KEY,
];
