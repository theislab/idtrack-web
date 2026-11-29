// The examples of the Convert page (lib/home/examples.ts): conversions of the graph's showcase, the most convoluted
// first. Each is a whole-row button: a sketch of its path in the answer's lane grammar with its two end releases
// written, then what its answer shows and one plain clause of what its path holds. The identifier, the releases and
// the facts its answer states (each with what it means) are in the row's hover card, one gesture away; a press runs
// the conversion.
import { useEffect, useId, useState } from "react";
import { CONVOLUTION_WORDS } from "../lib/path/steps";
import { pathSketch, type Example, type PathSketch } from "../lib/home/examples";
import { HoverCard } from "./v2/HoverCard";

/** Whether the examples' sketches have been drawn once in this visit (they reveal only then). */
let sketchesShown = false;

/** The drawing box of a sketch, in px: wide enough that each stable id's lane and each step between them is seen. */
const SKETCH_W = 240;
const SKETCH_H = 60;
/** The room kept round the marks, and the most room between two lanes. */
const PAD = 6;
const MAX_PITCH = 14;

/** An example's path in the answer's grammar (lib/home/examples.ts, `pathSketch`): each stable id a lane over the
 *  releases it holds, Ensembl's steps between ids as connectors (an event of other ids, a split or merge, a dot in the
 *  event hue), a bridge dashed; the release read an open circle, the release answered a square. Each lane's row is a
 *  hairline across the whole span, so the ids can be counted. Time runs left to right; the end releases are written
 *  under its ends. */
function ExampleSketch({ sketch, revealed }: { sketch: PathSketch; revealed: boolean }) {
  const span = Math.max(1, sketch.last - sketch.first);
  const x = (r: number) => PAD + ((r - sketch.first) / span) * (SKETCH_W - 2 * PAD);
  const gaps = Math.max(1, sketch.lanes.length - 1);
  const pitch = Math.min(MAX_PITCH, (SKETCH_H - 2 * PAD) / gaps);
  // The lanes stand in the middle of the box when they need less than its height.
  const top = (SKETCH_H - pitch * (sketch.lanes.length - 1)) / 2;
  const y = (lane: number) => top + lane * pitch;
  const readLane = Math.max(
    0,
    sketch.lanes.findIndex((l) => l.from <= sketch.read && l.to >= sketch.read),
  );
  const answerLane = sketch.lanes.length - 1;
  // It reveals once in a visit, along its time axis from the release read toward the release answered.
  const reveal = revealed
    ? ""
    : sketch.answered < sketch.read
      ? " convert-example__sketch--reveal-back"
      : " convert-example__sketch--reveal";
  return (
    <svg
      className={`convert-example__sketch${reveal}`}
      viewBox={`0 0 ${String(SKETCH_W)} ${String(SKETCH_H)}`}
      aria-hidden="true"
      focusable="false"
    >
      {sketch.lanes.map((lane, i) => (
        <line
          key={`${lane.id}-track`}
          className="convert-example__track"
          x1={x(sketch.first)}
          x2={x(sketch.last)}
          y1={y(i)}
          y2={y(i)}
        />
      ))}
      {sketch.lanes.map((lane, i) => (
        <line key={lane.id} className="convert-example__lane" x1={x(lane.from)} x2={x(lane.to)} y1={y(i)} y2={y(i)} />
      ))}
      {sketch.steps.map((step, i) => (
        <line
          key={i}
          className={`convert-example__step${step.bridge ? " convert-example__step--bridge" : ""}`}
          x1={x(step.from)}
          x2={x(step.to)}
          y1={y(step.laneFrom)}
          y2={y(step.laneTo)}
        />
      ))}
      {sketch.steps
        .filter((step) => step.fan)
        .map((step, i) => (
          <circle key={i} className="convert-example__event" cx={x(step.to)} cy={y(step.laneTo)} r={3} />
        ))}
      <circle className="convert-example__read" cx={x(sketch.read)} cy={y(readLane)} r={4} />
      <rect className="convert-example__answer" x={x(sketch.answered) - 4} y={y(answerLane) - 4} width={8} height={8} />
    </svg>
  );
}

/** The figure of an example: its sketch and, under its ends, the earliest and the latest release it spans. */
function ExampleFigure({ example, revealed }: { example: Example; revealed: boolean }) {
  const sketch = pathSketch(example.result);
  if (!sketch) return <span className="convert-example__figure" aria-hidden="true" />;
  return (
    <span className="convert-example__figure" aria-hidden="true">
      <ExampleSketch sketch={sketch} revealed={revealed} />
      <span className="convert-example__ends mono">
        <span>{sketch.first}</span>
        <span>{sketch.last}</span>
      </span>
    </span>
  );
}

/** What an example's card says: the identifier converted, its releases, each fact of its answer with its meaning, and
 *  the setting it is run with where the form's settings change it. */
function ExampleCard({ example, runWith }: { example: Example; runWith: string | null }) {
  return (
    <>
      <span className="convert-example__card-id mono">
        <bdi>{example.query.identifier}</bdi>
      </span>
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
    </>
  );
}

/** The examples, three side by side on a wide screen and one under another below. Their room is held while the
 *  showcase is on its way (nothing moves when they come); where the server gives none, none stand. `runWith` says the
 *  setting of the form a press keeps (a target release or database it carries), or null. */
export function ConvertExamples({
  examples,
  waiting,
  runWith,
  onPick,
}: {
  examples: Example[];
  waiting: boolean;
  runWith: string | null;
  onPick: (example: Example) => void;
}) {
  const id = useId();
  // The sketches reveal the first time they are drawn in a page's visit; a return to the page shows them drawn.
  const [revealed] = useState(() => sketchesShown);
  useEffect(() => {
    if (examples.length) sketchesShown = true;
  }, [examples.length]);
  if (!examples.length && !waiting) return null;
  return (
    <div
      className={`convert-examples${examples.length ? "" : " convert-examples--waiting"}`}
      role="group"
      aria-label="Examples from this graph's showcase"
      aria-describedby={`${id}-order`}
    >
      <span className="convert-examples__label" aria-hidden="true">
        Try
      </span>
      {/* The group is named in a few words; the order of its examples is its description. */}
      <span id={`${id}-order`} hidden>
        {`The most convoluted first: ${CONVOLUTION_WORDS}`}
      </span>
      <ul className="convert-examples__list">
        {examples.map((e, k) => (
          <li key={`${e.kind}-${e.query.identifier}`}>
            <HoverCard
              trigger={
                <>
                  <ExampleFigure example={e} revealed={revealed} />
                  <span className="convert-example__kind">{e.title}</span>
                  <span className="convert-example__clause">{e.clause}</span>
                  <span className="visually-hidden">{`: ${e.query.identifier}, read at release ${String(e.from)}, answered at release ${String(e.to)}`}</span>
                </>
              }
              className="convert-example-card"
              triggerClassName="convert-example"
              describedBy={`${id}-${String(k)}`}
              onPress={() => {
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
    </div>
  );
}
