// The thread in miniature (DESIGN.md, "The figure grammar", the sketch): one answer's best path at any width from
// 96 px (lib/path/sketch.ts, `sketchOf`). Each stable gene id a lane, `lanePitch` px apart, over the releases the path
// holds it, in `--thread-2`; Ensembl's steps between ids join the lanes, a bridge dashed; every step of the best path
// a knot in its glyph and hue; at the release read an open ring and at the answer a filled square where no step of
// the path marks them (in ink where the answer is an Ensembl id: `answerHue`). Time runs left to right on the sketch's own scale, or on one the page shares (`x`: three
// examples on one release rule). The pen draws it (`pen`: on arrival once a page session, when in view, or when
// called through `onPen`); pressed, it may carry the view transition's `path` (`nameView`, lib/router.ts), so that
// it grows into the answer's drawing. An image: named where `label` is given, else hidden from a screen reader (its
// words stand beside it).
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ConversionResult } from "../../api/types";
import { sketchOf } from "../../lib/path/sketch";
import { answerHue } from "./glyph";
import { StepGlyph } from "./glyphs";
import { Pen } from "./Pen";
import { penRole } from "./penRole";
import { usePen, type PenControl, type PenStart } from "./usePen";

/** The room kept round the marks, px. */
const PAD = 5;

export interface PathSketchProps {
  result: ConversionResult;
  /** The drawing's width and height in px (the width at least 96). */
  width: number;
  height: number;
  /** The most room between two lanes, px (4 in a verdict's miniature, 6 on Convert's plate). */
  lanePitch?: number;
  /** A release scale the page shares (px within the sketch's own box); else the sketch's span fills its width. */
  x?: (release: number) => number;
  /** "ink" (70 % ink, the default) or "context" (the context's ink: a case in the palette not in hand). */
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
  lanePitch = 4,
  x,
  tone = "ink",
  pen,
  penKey,
  onPen,
  svgRef,
  label,
  className = "",
}: PathSketchProps) {
  const model = useMemo(() => sketchOf(result), [result]);
  const own = useRef<SVGSVGElement | null>(null);
  const key = penKey ?? `sketch|${result.query_id}|${String(result.from_release)}|${String(result.to_release)}`;
  const control = usePen(own, { key: pen && model ? key : null, start: pen ?? "call" });
  useLayoutEffect(() => {
    if (!onPen) return;
    onPen(control);
    return () => {
      onPen(null);
    };
  }, [onPen, control]);
  if (!model) return null;
  const w = Math.max(96, width);
  const span = Math.max(1, model.last - model.first);
  const xOf = x ?? ((r: number) => PAD + ((r - model.first) / span) * (w - 2 * PAD));
  const gaps = Math.max(1, model.lanes.length - 1);
  const pitch = Math.min(lanePitch, (height - 2 * PAD) / gaps);
  const top = (height - pitch * (model.lanes.length - 1)) / 2;
  const yOf = (lane: number) => top + lane * pitch;
  // Each lane is drawn from the end the walk enters it at, so the pen runs the way the walk ran.
  const ends = (from: number, to: number): [number, number] =>
    model.back ? [xOf(to), xOf(from)] : [xOf(from), xOf(to)];
  const marked = new Set(model.knots.map((k) => k.glyph));
  // The answer's mark in ink where the answer is an Ensembl id, in the external hue where it is another database's.
  const answer = answerHue(result.final_database);
  const readLane = Math.max(
    0,
    model.lanes.findIndex((l) => l.from <= model.read && l.to >= model.read),
  );
  const answerLane = model.lanes.length - 1;
  const named = label !== undefined;
  return (
    <svg
      ref={(element) => {
        own.current = element;
        svgRef?.(element);
      }}
      className={`sketch sketch--${tone} ${className}`}
      width={w}
      height={height}
      viewBox={`0 0 ${String(w)} ${String(height)}`}
      role={named ? "img" : undefined}
      aria-label={label}
      aria-hidden={named ? undefined : "true"}
      focusable="false"
    >
      {model.lanes.map((lane, i) => {
        const [x1, x2] = ends(lane.from, lane.to);
        return (
          <line
            key={lane.id}
            className="sketch__lane"
            data-id={lane.id}
            x1={x1}
            x2={x2 === x1 ? x1 + 1 : x2}
            y1={yOf(i)}
            y2={yOf(i)}
            {...penRole("path", 2 * i)}
          />
        );
      })}
      {model.links.map((link, i) => (
        <line
          key={`link-${String(i)}`}
          className={`sketch__link${link.bridge ? " sketch__link--bridge" : ""}`}
          x1={xOf(model.back ? link.to : link.from)}
          x2={xOf(model.back ? link.from : link.to)}
          y1={yOf(model.back ? link.laneTo : link.laneFrom)}
          y2={yOf(model.back ? link.laneFrom : link.laneTo)}
          {...penRole("path", 2 * Math.min(link.laneFrom, link.laneTo) + 1)}
        />
      ))}
      {marked.has("form") || marked.has("read") || marked.has("identity") ? null : (
        <StepGlyph glyph="form" x={xOf(model.read)} y={yOf(readLane)} size="thin" pen="knot" />
      )}
      {model.knots.map((knot) => (
        <g key={knot.index} className="sketch__knot" data-step={knot.index} data-glyph={knot.glyph}>
          <StepGlyph
            glyph={knot.glyph}
            x={xOf(knot.release)}
            y={yOf(knot.lane)}
            size="thin"
            pen="knot"
            {...(knot.glyph === "final" ? { hue: answer } : {})}
          />
        </g>
      ))}
      {marked.has("final") ? null : (
        <g className="sketch__end">
          <StepGlyph glyph="final" x={xOf(model.answered)} y={yOf(answerLane)} size="thin" pen="knot" hue={answer} />
        </g>
      )}
      <Pen />
    </svg>
  );
}
