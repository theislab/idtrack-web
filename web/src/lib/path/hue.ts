// The hue and the family of each mark of the path drawing (components/path/marks.tsx): one function gives a mark's
// hue, so that hue stands at knots alone and the same everywhere.
import type { Hue } from "../../components/figure/glyph";
import type { KnotKind } from "./lineage";

/** The hue of a mark: Ensembl's history (a new version, a replacement, a re-mapping), an event (a split or a merge),
 *  another database (read through it, answered in it, a bridge's ends); the ends of a content's link are of Ensembl's
 *  mapping (the history hue); the release read, a place's link and an Ensembl answer are ink. A step across an assembly change keeps its own mark and hue inside the frame's (`handoff`). */
export function markHue(kind: KnotKind): Hue {
  switch (kind) {
    case "version":
    case "replacement":
    case "loop":
    case "content":
      return "history";
    case "event":
      return "event";
    case "read-external":
    case "bridge":
    case "answer-external":
      return "external";
    default:
      return "ink";
  }
}

/** The glyph a Key's entry lights (`data-glyph`): a knot's family. */
export function markGlyph(kind: KnotKind): string {
  switch (kind) {
    case "replacement":
      return "version";
    case "read":
      return "form";
    case "read-external":
      return "read";
    case "answer":
    case "answer-external":
    case "no-answer":
      return "final";
    default:
      return kind;
  }
}
