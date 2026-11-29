// A figure's legend (DESIGN.md, "The figure grammar"): beside the graphic it explains, each entry the glyph the figure
// draws, with its name.
import { GlyphSwatch } from "./glyphs";
import { lightsOf, type LegendEntry } from "./legendEntries";

export function FigureLegend({ entries, label = "Legend of the figure" }: { entries: LegendEntry[]; label?: string }) {
  return (
    <ul className="fig-legend" aria-label={label}>
      {entries.map((e) => (
        <li key={e.key} data-glyph={lightsOf(e)}>
          {e.swatch ??
            (e.glyph ? (
              <GlyphSwatch glyph={e.glyph} event={e.event ?? false} {...(e.hue ? { hue: e.hue } : {})} />
            ) : null)}
          <span>{e.text}</span>
        </li>
      ))}
    </ul>
  );
}
