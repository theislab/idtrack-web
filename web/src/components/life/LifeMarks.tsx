// The marks of a life as SVG elements (DESIGN.md, "The life line"): each in the stroke, size and face of its role
// (lib/life/marks.ts), its ink by the role's tone (life.css), so that the theme, a forced palette and a printer each
// give their own, and its lines on the screen's whole pixels (`crisp`). The saved picture writes the same marks with the
// light theme's inks (lib/life/picture.ts). The words among them are for the eye: a figure says them in its sentences and
// in the names of what can be pointed at, and not once more as loose words before them.
import { memo, useId, type SVGProps } from "react";
import { crisp, weightOf, type LifeMark } from "../../lib/life/marks";
import { pixelRatio } from "../../lib/path/geometry";
import { inkOf } from "./inkOf";

/** The entries of the Key a mark answers to, as the plate lights them (`data-entry`, a list of words). */
const entries = (entry: LifeMark["entry"]) => entry?.join(" ");

function LifeMarkElement({ mark, dpr }: { mark: LifeMark; dpr: number }) {
  const strokeWidth = weightOf(mark.role, dpr);
  const given = {
    ...inkOf(mark.role),
    ...(strokeWidth === undefined ? {} : { strokeWidth }),
    ...(mark.opacity === undefined ? {} : { opacity: mark.opacity }),
    ...(mark.of ? { "data-of": mark.of } : {}),
    ...(mark.entry ? { "data-entry": entries(mark.entry) } : {}),
  };
  switch (mark.type) {
    case "line":
      return <line x1={mark.x1} y1={mark.y1} x2={mark.x2} y2={mark.y2} {...given} />;
    case "path":
      return <path d={mark.d} {...given} />;
    case "rect":
      return <rect x={mark.x} y={mark.y} width={Math.max(0, mark.width)} height={mark.height} {...given} />;
    case "circle":
      return <circle cx={mark.cx} cy={mark.cy} r={mark.r} {...given} />;
    case "text":
      if (mark.along !== undefined) return <Along text={mark.text} arc={mark.along} given={given} />;
      return (
        <text x={mark.x} y={mark.y} textAnchor={mark.anchor} aria-hidden="true" {...given}>
          {mark.text}
        </text>
      );
  }
}

/** A text along an arc. */
function Along({ text, arc, given }: { text: string; arc: string; given: SVGProps<SVGTextElement> }) {
  const id = useId();
  return (
    <>
      <path id={id} d={arc} fill="none" />
      <text dy="0.35em" textAnchor="middle" aria-hidden="true" {...given}>
        <textPath href={`#${id}`} startOffset="50%">
          {text}
        </textPath>
      </text>
    </>
  );
}

export const LifeMarks = memo(function LifeMarks({ marks }: { marks: readonly LifeMark[] }) {
  const dpr = pixelRatio();
  return marks.map((mark, i) => <LifeMarkElement key={i} mark={crisp(mark, dpr)} dpr={dpr} />);
});
