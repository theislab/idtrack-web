// The rule of releases (DESIGN.md, "The rule"): the one axis of the site, at the head of every plate, with the plate's
// subject under it on the same scale. Release by release it begins at the grid's third column on every page, so that
// between two pages only the subject changes. The plate tells it its graph and gets back the scale and its frame. While the plate is
// taller than the window its rule stays in view under the masthead.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { assemblyBands } from "../../lib/assemblyBands";
import type { LifeGraph } from "../../lib/life/model";
import { hairline } from "../../lib/path/geometry";
import { SHEET, usePrinting, type Held } from "../../lib/printing";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { inkOf } from "../life/inkOf";
import { LifeMarks } from "../life/LifeMarks";
import { ruleSpan } from "./gutter";
import { releaseScale, type ReleaseScale } from "./releases";
import { assemblyLines, bandEdges, layoutRule, ruleHeight, type RuleBand, type RulePost } from "./rule";
import { useWidth } from "../../lib/useWidth";
import "../../styles/life.css";
import "../../styles/rule.css";

/** What a plate draws on: the width of its frame, the gutter before the rule (0: none, on a phone), and the scale. */
export interface RuleFrame {
  width: number;
  gutter: number;
  scale: ReleaseScale;
  /** A sheet held across: wide, and low for a drawing whose height is its own to choose. */
  low?: boolean;
}

export interface ReleaseRuleProps {
  graph: Pick<LifeGraph, "releases" | "serving_assembly" | "assemblies">;
  /** The releases drawn, where they are not all of the graph's (two lists: from the date of one to the other's). */
  releases?: readonly number[] | undefined;
  /** The room kept free before the rule and after it, for columns, by the frame's width: the plates' gutter, and none. */
  left?: ((width: number) => number) | undefined;
  right?: ((width: number) => number) | undefined;
  /** What the column after the rule holds, on the row of the posts' words. */
  aside?: ReactNode;
  /** The scale over the rule's two ends, where the plate zooms (`releaseScale`). */
  scaleOf?: ((x0: number, x1: number) => ReleaseScale) | undefined;
  /** The releases asked for, one or two, each with its words over its post. */
  posts?: readonly RulePost[] | undefined;
  /** The span of releases asked for, washed through the plate. */
  band?: RuleBand | undefined;
  /** What stands on the axis itself and stays in view with it, drawn in `height` px (SVG, its foot on the axis). */
  over?: { height: number; draw: (frame: RuleFrame) => ReactNode } | undefined;
  /** Draw the lines of the assemblies and of the posts through the plate, behind its subject (false: the subject draws
   *  them itself, where its words leave them room). */
  through?: boolean;
  /** The plate's subject, on the rule's scale (a width of 0: not measured yet). */
  children?: (frame: RuleFrame) => ReactNode;
}

/** From the rule's end to the column after it. */
export const COLUMN_GAP = 24;

/** What the masthead takes of the window's height, and the most a head that stays in view may take of the rest. */
const MASTHEAD = 64;
const MOST = 0.35;

/** Whether a plate, once laid out, is taller than the window, and its head low enough to stay in view over it. */
function useStays(plate: RefObject<HTMLElement | null>, head: number, laidOut: boolean): boolean {
  const [stays, setStays] = useState(false);
  useLayoutEffect(() => {
    const element = plate.current;
    if (!element || !laidOut) return;
    const measure = () => {
      const room = window.innerHeight - MASTHEAD;
      setStays(element.offsetHeight > room && head <= room * MOST);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [plate, head, laidOut]);
  return stays;
}

/** What is drawn for a frame's width stands on the page a second time while it is set for paper, for a sheet held across
 *  (lib/printing.ts): `draw` gives it for the one and the other, each of the class print.css shows it by,
 *  `sheet-upright` or `sheet-across`. */
export function OnSheets({ draw }: { draw: (held: Held) => ReactNode }) {
  const printing = usePrinting();
  return (
    <>
      {draw("upright")}
      {printing ? draw("across") : null}
    </>
  );
}

export function ReleaseRule(props: ReleaseRuleProps) {
  return <OnSheets draw={(held) => <Rule {...props} held={held} />} />;
}

function Rule({
  held,
  graph,
  releases = graph.releases,
  left,
  right,
  aside,
  scaleOf,
  posts,
  band,
  over,
  through = true,
  children,
}: ReleaseRuleProps & { held: Held }) {
  const { ref, width } = useWidth<HTMLDivElement>(0, SHEET[held]);
  const { dates } = useReleaseDates();
  const { gutter, x0, x1 } = ruleSpan(width, releases.length, { gutter: left?.(width), beside: right?.(width) });
  const frame = useMemo((): RuleFrame => {
    const scale = scaleOf ? scaleOf(x0, x1) : releaseScale(releases, x0, x1);
    return { width, gutter, scale, low: held === "across" };
  }, [width, gutter, x0, x1, releases, scaleOf, held]);
  const bands = useMemo(() => assemblyBands({ ...graph, releases: [...releases] }), [graph, releases]);
  const { scale } = frame;
  const head = useMemo(
    () => (width > 0 ? layoutRule({ scale, bands, dates, posts, band, over: over?.height }) : null),
    [width, scale, bands, dates, posts, band, over?.height],
  );
  // Until the frame is measured (the page as the server sends it) the head keeps its room.
  const height = head?.height ?? ruleHeight({ posts, band, over: over?.height });
  const plate = useRef<HTMLDivElement>(null);
  const laidOut = width > 0;
  const stays = useStays(plate, height, laidOut);
  return (
    <div className={`rule sheet-${held}`} ref={plate}>
      <div className={`rule__head${stays ? " rule__head--stays" : ""}`}>
        <div ref={ref} className="rule__frame">
          <svg className="rule__svg" width={width || "100%"} height={height} aria-hidden="true">
            {head ? <LifeMarks marks={head.marks} /> : null}
            {head && over ? <g transform={`translate(0 ${String(head.over.top)})`}>{over.draw(frame)}</g> : null}
          </svg>
          {aside !== undefined && right?.(width) ? (
            <div className="rule__aside" style={{ left: x1 + COLUMN_GAP }}>
              {aside}
            </div>
          ) : null}
        </div>
      </div>
      {children ? (
        <div className="rule__plate">
          {through && head ? (
            <svg className="rule__through" width={width} height="100%" aria-hidden="true">
              {band ? <Wash span={bandEdges(scale, band)} /> : null}
              {assemblyLines(scale, bands).map((x) => (
                <Line key={x} of="assembly" x={x} entry="assembly" />
              ))}
              {(band ? bandEdges(scale, band) : []).map((x) => (
                <Line key={x} of="post" x={x} entry="read" />
              ))}
              {posts?.map(({ release }) => (
                <Line key={release} of="post" x={scale.x(release)} />
              ))}
            </svg>
          ) : null}
          {children(frame)}
        </div>
      ) : null}
    </div>
  );
}

/** The lines of the assemblies behind one part of a plate, where the parts over it draw their own (`through`: false). */
export function RuleLines({
  graph,
  frame: { width, scale },
  children,
}: Pick<ReleaseRuleProps, "graph"> & { frame: RuleFrame; children: ReactNode }) {
  return (
    <div className="rule__plate">
      {width > 0 ? (
        <svg className="rule__through" width={width} height="100%" aria-hidden="true">
          {assemblyLines(scale, assemblyBands(graph)).map((x) => (
            <Line key={x} of="assembly" x={x} entry="assembly" />
          ))}
        </svg>
      ) : null}
      {children}
    </div>
  );
}

const Wash = ({ span: [from, to] }: { span: readonly [number, number] }) => (
  <rect x={from} width={to - from} height="100%" {...inkOf("range")} data-entry="read" />
);

/** `entry`: that of the Key which names it. */
const Line = ({ of, x, entry }: { of: "assembly" | "post"; x: number; entry?: "assembly" | "read" }) => (
  <line
    x1={hairline(x)}
    x2={hairline(x)}
    y1={0}
    y2="100%"
    {...inkOf(of)}
    {...(entry ? { "data-entry": entry } : {})}
    {...(entry === "assembly" ? { "data-glyph": entry } : {})}
  />
);
