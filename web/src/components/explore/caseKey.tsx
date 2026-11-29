// The key of the gallery's sheet (components/explore/CaseGallery.tsx): exactly the marks its sketches draw, each
// drawn by the same components and classes as the sketches.
import type { ReactNode } from "react";
import type { ConversionResult } from "../../api/types";
import { sketchOf } from "../../lib/path/sketch";
import { answerHue, type Glyph } from "../figure/glyph";
import { StepGlyph } from "../figure/glyphs";
import type { LegendEntry } from "../figure/Legend";

/** The words of each glyph a sketch draws at a knot, in the key. */
const KNOT_WORDS: Record<Glyph, string> = {
  form: "the release read",
  read: "read in another database",
  version: "a new version or a replacement",
  event: "a split or a merge",
  loop: "a re-mapping of a gene to itself",
  handoff: "a step across an assembly change",
  bridge: "a bridge through an id two genes carry",
  final: "the answer in another database",
  identity: "a gene that is its own answer",
};

/** A swatch in the sketches' classes, around its marks. */
function swatch(children: ReactNode): ReactNode {
  return (
    <svg className="fig-swatch sketch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The key of the sheet: exactly the marks its sketches draw, each drawn by the same components and classes. */
export function galleryKey(results: readonly ConversionResult[], lives: boolean): LegendEntry[] {
  const models = results.flatMap((r) => {
    const m = sketchOf(r);
    return m ? [m] : [];
  });
  const glyphs = new Set<Glyph>(models.flatMap((m) => m.knots.map((k) => k.glyph)));
  const entries: LegendEntry[] = [];
  if (models.length)
    entries.push({
      key: "lane",
      swatch: swatch(<line x1={2} x2={28} y1={8} y2={8} className="sketch__lane" />),
      text: "a stable gene id, over the releases the path holds it",
    });
  if (models.some((m) => m.links.some((l) => l.bridge)))
    entries.push({
      key: "bridged",
      swatch: swatch(<line x1={2} x2={28} y1={12} y2={4} className="sketch__link sketch__link--bridge" />),
      text: "a bridge's crossing from one gene to another, IDTrack's inference",
    });
  entries.push({ key: "form", glyph: "form", text: KNOT_WORDS.form });
  if (models.length)
    entries.push({
      key: "answer",
      swatch: swatch(
        <StepGlyph glyph="final" x={15} y={8} size="thin" hue={answerHue(results[0]?.final_database ?? null)} />,
      ),
      text: "the answer",
    });
  for (const glyph of ["read", "version", "event", "loop", "handoff", "bridge", "final", "identity"] as const)
    if (glyphs.has(glyph)) entries.push({ key: glyph, glyph, text: KNOT_WORDS[glyph] });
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
