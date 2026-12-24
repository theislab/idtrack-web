// A figure's legend (DESIGN.md, "The figure grammar"): beside the graphic it explains, each entry the mark the figure
// draws, with its name.
import type { LegendEntry } from "./legendEntries";

export function FigureLegend({ entries, label = "Legend of the figure" }: { entries: LegendEntry[]; label?: string }) {
  return (
    <ul className="fig-legend" aria-label={label}>
      {entries.map((e) => (
        <li key={e.key} data-glyph={e.lights}>
          {e.swatch}
          <span>{e.text}</span>
        </li>
      ))}
    </ul>
  );
}
