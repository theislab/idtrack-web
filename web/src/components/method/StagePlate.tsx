// The drawing of Method's play: the answer played (or an act's own case) drawn by the site's one path drawing
// (components/path/PathDrawing.tsx) at the full scale, on the graph's assemblies; the typed string in the plate's
// gutter above it (a phone: above the drawing). Each act is a place of the pen along the walk and a step lit
// (lib/method/stageActs.ts): the drawing at rest stands finished, the whole walk in ink and the candidates in the
// context's ink; a play draws the walk act by act. Pointing at a knot or focusing it shows its reading as a hint.
import { useMemo } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { Highlight } from "../../lib/highlight";
import { readAtText } from "../../lib/method/play";
import { PathDrawing } from "../path/PathDrawing";
import { assemblyBands } from "../figure/releases";
import type { PenControl } from "../figure/usePen";

export function StageDrawing({
  result,
  graph,
  width,
  highlight,
  strongCandidate,
  onPen,
  svgRef,
}: {
  result: ConversionResult;
  graph: GraphDescription;
  width: number;
  highlight: Highlight;
  strongCandidate: number | null;
  onPen: (pen: PenControl | null) => void;
  svgRef: (element: SVGSVGElement | null) => void;
}) {
  const bands = useMemo(() => assemblyBands(graph), [graph]);
  return (
    <div className="play__drawing">
      <p className="play__typed">
        <span className="mono">{result.query_id}</span>
      </p>
      <PathDrawing
        result={result}
        scale="full"
        width={width}
        bands={bands}
        interactive
        highlight={highlight}
        strongCandidate={strongCandidate}
        pen="call"
        penKey={`stage|${graph.organism}|${result.query_id}|${readAtText(result)}`}
        onPen={onPen}
        svgRef={svgRef}
      />
    </div>
  );
}
