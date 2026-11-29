// The examples of the Convert page (lib/home/examples.ts), the showcase's most convoluted answers, as one plate under
// the form (components/figure/Plate.tsx): one release rule spans the column, and over it each example is a group of
// lanes in the answer's grammar (the thread in miniature, components/figure/PathSketch.tsx: one lane per stable id at
// a 6 px pitch, at most 56 px a group), drawn at its true releases on the plate's one scale, so that the three journeys
// are compared on one axis of time. At its left, in a gutter of 200 px, its identifier and its kind. No release is
// written on the drawing: the rule shows them, the example's card says them. Each example is one whole-row button: a
// press converts it, and its sketch carries the view transition's `path` into the answer's drawing; pointing at it or
// focusing it brings it to full ink (the others to 40 %) and runs the pen along it once.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { GraphDescription } from "../api/types";
import { organismName } from "../lib/organismNames";
import { CONVOLUTION_WORDS } from "../lib/path/steps";
import { sketchOf } from "../lib/path/sketch";
import type { Example } from "../lib/home/examples";
import { nameView } from "../lib/router";
import { usePhone } from "../lib/usePhone";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { ReleaseTicks } from "./figure/axis";
import { answerHue, type Glyph } from "./figure/glyph";
import { FigureLegend, type LegendEntry } from "./figure/Legend";
import { PathSketch } from "./figure/PathSketch";
import { Plate } from "./figure/Plate";
import { releaseScale } from "./figure/releases";
import type { PenControl } from "./figure/usePen";
import { useWidth } from "./figure/useWidth";
import { HoverCard } from "./v2/HoverCard";

/** The gutter of the examples' names (a phone sets the name over its lanes instead). */
const GUTTER = 200;
/** The pitch of an example's lanes, the most height of a group, and a phone's height of a group, px. */
const LANE_PITCH = 6;
const GROUP_MAX = 56;
const GROUP_PHONE = 44;
/** The room kept round a group's marks, px (the sketch's own). */
const GROUP_PAD = 5;

/** A group's height: its lanes at their pitch with the room round them, at most GROUP_MAX. */
function groupHeight(example: Example, phone: boolean): number {
  if (phone) return GROUP_PHONE;
  const lanes = sketchOf(example.result)?.lanes.length ?? 1;
  return Math.min(GROUP_MAX, Math.max(24, (lanes - 1) * LANE_PITCH + 2 * GROUP_PAD + 8));
}

/** What an example's card says beside its row (which names the identifier and its kind): its releases, what its path
 *  holds, each fact of its answer with its meaning, the setting it is run with where the form's settings change it,
 *  and the marks of its thread. */
function ExampleCard({ example, runWith }: { example: Example; runWith: string | null }) {
  return (
    <>
      <span className="convert-example__card-at">
        Read at release <span className="mono">{example.from}</span>, answered at{" "}
        <span className="mono">{example.to}</span>.
      </span>
      <span className="convert-example__card-clause">{example.clause}.</span>
      {example.facts.map((fact) => (
        <span key={fact.text} className="convert-example__card-fact">
          <strong>{fact.text}</strong>: {fact.meaning}.
        </span>
      ))}
      {runWith ? <span className="convert-example__card-run">{runWith}</span> : null}
      <FigureLegend entries={keyOf([example])} label="The marks of its thread" />
    </>
  );
}

/** The marks an example's sketch draws, in its card (the plate keeps no Key of its own, so that the first screen holds
 *  no control but the form and the examples): the release read, each kind of step it takes, the answer. */
function keyOf(examples: readonly Example[]): LegendEntry[] {
  const glyphs = new Set<Glyph>();
  for (const e of examples) for (const k of sketchOf(e.result)?.knots ?? []) glyphs.add(k.glyph);
  const words: [Glyph, string][] = [
    ["version", "A new version or a replacement"],
    ["event", "A split or a merge"],
    ["loop", "A re-mapping of a gene to itself"],
    ["handoff", "A step across an assembly change"],
    ["read", "An id of another database, read as the gene"],
    ["bridge", "A bridge through an id two genes carry"],
  ];
  const answer = answerHue(examples[0]?.result.final_database ?? null);
  return [
    { key: "lane", glyph: "gene-thin", text: "One stable gene id over the releases its path holds it" },
    { key: "form", glyph: "form", text: "The release the identifier is read at" },
    ...words.filter(([g]) => glyphs.has(g)).map(([glyph, text]) => ({ key: glyph, glyph, text })),
    { key: "final", glyph: "final", hue: answer, text: "The answer, at the release asked" },
  ];
}

/** The examples' plate. Its room is held while the showcase is on its way (nothing moves when they come); where the
 *  server gives none, none stand. `runWith` says the setting of the form a press keeps (a target release or database
 *  it carries), or null. */
export function ConvertExamples({
  examples,
  waiting,
  runWith,
  description,
  onPick,
}: {
  examples: Example[];
  waiting: boolean;
  runWith: string | null;
  description: GraphDescription;
  onPick: (example: Example) => void;
}) {
  const id = useId();
  const phone = usePhone();
  const { ref, width: measured } = useWidth<HTMLDivElement>(1232);
  const width = Math.max(240, measured);
  // The one scale of the plate: every release of the graph, the rule's and every group's (within the plot, right of
  // the gutter; a phone's plot is the column's width).
  const plotX = phone ? 0 : GUTTER;
  const plotW = Math.max(96, width - plotX);
  const scale = releaseScale(description.releases, GROUP_PAD, plotW - GROUP_PAD);
  const years = useYearRow(description.releases, plotW);
  const ruleHeight = 26 + (years.length ? YEAR_ROW : 0);
  // Each sketch's pen and svg, by its example's identifier: pointing at an example or focusing it draws its path once
  // more; a press names its svg for the view transition.
  const pens = useRef(new Map<string, PenControl>());
  const svgs = useRef(new Map<string, SVGSVGElement>());
  const penOf = useCallback(
    (identifier: string) => (pen: PenControl | null) => {
      if (pen) pens.current.set(identifier, pen);
      else pens.current.delete(identifier);
    },
    [],
  );
  const svgOf = useCallback(
    (identifier: string) => (svg: SVGSVGElement | null) => {
      if (svg) svgs.current.set(identifier, svg);
      else svgs.current.delete(identifier);
    },
    [],
  );
  const [active, setActive] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const enter = (event: Event) => {
      const identifier = (event.target as Element).closest("[data-example]")?.getAttribute("data-example") ?? null;
      setActive(identifier);
      const pen = pens.current.get(identifier ?? "");
      if (pen && pen.state !== "drawing") pen.play();
    };
    const leave = (event: Event) => {
      const next = (event as FocusEvent | PointerEvent).relatedTarget;
      if (next instanceof Element && next.closest("[data-example]")) return;
      setActive(null);
    };
    element.addEventListener("pointerover", enter);
    element.addEventListener("focusin", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusout", leave);
    return () => {
      element.removeEventListener("pointerover", enter);
      element.removeEventListener("focusin", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusout", leave);
    };
  }, [examples.length]);
  if (!examples.length && !waiting) return null;
  const organism = description.organism;
  return (
    <div
      ref={ref}
      className={`convert-examples${examples.length ? "" : " convert-examples--waiting"}`}
      role="group"
      aria-label="Examples from this graph's showcase"
      aria-describedby={`${id}-order`}
    >
      {/* The group is named in a few words; the order of its examples is its description. */}
      <span id={`${id}-order`} hidden>
        {`The most convoluted first: ${CONVOLUTION_WORDS}`}
      </span>
      {examples.length ? (
        <Plate
          className="convert-plate"
          claim={
            <>
              {examples.length === 3 ? "Three" : examples.length === 2 ? "Two" : "One"} of the most convoluted answers
              of the <em>{organismName(organism)}</em> graph
            </>
          }
          request={`GET /api/v1/organisms/${organism}/showcase`}
          rule={
            <svg
              className="convert-plate__rule"
              width={width}
              height={ruleHeight}
              viewBox={`0 0 ${String(width)} ${String(ruleHeight)}`}
              aria-hidden="true"
              focusable="false"
            >
              <g transform={`translate(${String(plotX)},0)`}>
                <ReleaseTicks scale={scale} y={0.5} releases={description.releases} bounds={[0, plotW]} years={years} />
              </g>
            </svg>
          }
        >
          <ul className={`convert-examples__list${active ? " has-active" : ""}`} ref={list}>
            {examples.map((e, k) => (
              <li
                key={`${e.kind}-${e.query.identifier}`}
                data-example={e.query.identifier}
                className={active === e.query.identifier ? "is-active" : undefined}
              >
                <HoverCard
                  trigger={
                    <>
                      <span className="convert-example__name">
                        <span className="convert-example__id mono">
                          <bdi>{e.query.identifier}</bdi>
                        </span>
                        <span className="convert-example__kind">{e.title}</span>
                      </span>
                      <span className="convert-example__figure" aria-hidden="true">
                        <PathSketch
                          result={e.result}
                          width={plotW}
                          height={groupHeight(e, phone)}
                          lanePitch={LANE_PITCH}
                          x={scale.x}
                          pen="now"
                          penKey={`example|${e.query.identifier}`}
                          onPen={penOf(e.query.identifier)}
                          svgRef={svgOf(e.query.identifier)}
                        />
                      </span>
                      <span className="visually-hidden">{`: ${e.clause}; read at release ${String(e.from)}, answered at release ${String(e.to)}`}</span>
                    </>
                  }
                  className="convert-example-card"
                  triggerClassName="convert-example"
                  describedBy={`${id}-${String(k)}`}
                  onPress={() => {
                    // The example's thread becomes the answer's drawing (the view transition's `path`).
                    nameView(svgs.current.get(e.query.identifier) ?? null, "path");
                    onPick(e);
                  }}
                >
                  <ExampleCard example={e} runWith={runWith} />
                </HoverCard>
                <span id={`${id}-${String(k)}`} hidden>
                  {[...e.facts.map((f) => `${f.text}: ${f.meaning}`), runWith ?? ""].filter(Boolean).join(". ")}
                </span>
              </li>
            ))}
          </ul>
        </Plate>
      ) : null}
    </div>
  );
}
