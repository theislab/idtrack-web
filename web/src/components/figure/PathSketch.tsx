// The thread in miniature: the path drawing (components/path/PathDrawing.tsx) at its `mini` scale, for a sketch beside
// words (the verdict, Convert's examples, the API page's drawn answer, a case card, the command palette). It draws the
// walk's sequence, a slot a marked place, without labels, fans, candidates, assemblies or a rule: the same knots in
// the same order, and the same two ends, as the answer's full drawing. Inert: it stands beside its words or inside a
// link, with no hint of its own; named where `label` is given, else hidden from a screen reader.
import type { ConversionResult } from "../../api/types";
import type { GeneLife } from "../../lib/path/lineage";
import { PathDrawing } from "../path/PathDrawing";
import type { PenControl, PenStart } from "./usePen";

export interface PathSketchProps {
  result: ConversionResult;
  /** The box's width and height in px (the width at least 96). */
  width: number;
  height: number;
  /** The life of the gene of an answer without a path, where the answer does not hold it (`lifeOf`). */
  life?: GeneLife;
  /** "ink" (the default) or "context" (the context's ink: a case in the palette not in hand). */
  tone?: "ink" | "context";
  /** When the pen draws it (none: it stands drawn). */
  pen?: PenStart;
  /** What is drawn, for the pen's once a page session (default: the answer's query and releases). */
  penKey?: string;
  /** Told the pen's control once drawn (null when the sketch goes), for a draw on pointing or a replay. */
  onPen?: (pen: PenControl | null) => void;
  /** Told the sketch's svg (a press names it for the view transition, `nameView`). */
  svgRef?: (element: SVGSVGElement | null) => void;
  /** The image's accessible name; none: the sketch is hidden from a screen reader. */
  label?: string;
  className?: string;
}

export function PathSketch({
  result,
  width,
  height,
  tone = "ink",
  life,
  pen,
  penKey,
  onPen,
  svgRef,
  label,
  className = "",
}: PathSketchProps) {
  return (
    <PathDrawing
      result={result}
      scale="mini"
      width={width}
      height={height}
      tone={tone}
      {...(life ? { life } : {})}
      {...(pen ? { pen } : {})}
      {...(penKey ? { penKey } : {})}
      {...(onPen ? { onPen } : {})}
      {...(svgRef ? { svgRef } : {})}
      {...(label !== undefined ? { label } : {})}
      className={`sketch ${className}`}
    />
  );
}
