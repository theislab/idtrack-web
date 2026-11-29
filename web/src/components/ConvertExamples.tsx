// The examples of the Convert page (lib/home/examples.ts): conversions of the graph's showcase, the most convoluted
// first. Each is a whole-row button: its path's sketch (the thread in miniature, components/figure/PathSketch.tsx)
// with its two end releases written, then what its answer shows and one plain clause of what its path holds. The identifier, the releases and
// the facts its answer states (each with what it means) are in the row's hover card, one gesture away; a press runs
// the conversion.
import { useCallback, useEffect, useId, useRef } from "react";
import { CONVOLUTION_WORDS } from "../lib/path/steps";
import { sketchOf } from "../lib/path/sketch";
import type { Example } from "../lib/home/examples";
import { PathSketch } from "./figure/PathSketch";
import type { PenControl } from "./figure/usePen";
import { HoverCard } from "./v2/HoverCard";

/** The drawing box of a sketch, in px, and the most room between two lanes. */
const SKETCH_W = 240;
const SKETCH_H = 60;
const MAX_PITCH = 14;

/** The figure of an example: its path's sketch (components/figure/PathSketch.tsx), drawn by the pen on arrival once a
 *  page session and again on pointing or focus, and under its ends the earliest and the latest release it spans. */
function ExampleFigure({ example, onPen }: { example: Example; onPen: (pen: PenControl | null) => void }) {
  const model = sketchOf(example.result);
  if (!model) return <span className="convert-example__figure" aria-hidden="true" />;
  return (
    <span className="convert-example__figure" aria-hidden="true">
      <PathSketch
        result={example.result}
        width={SKETCH_W}
        height={SKETCH_H}
        lanePitch={MAX_PITCH}
        pen="now"
        penKey={`example|${example.query.identifier}`}
        onPen={onPen}
      />
      <span className="convert-example__ends mono">
        <span>{model.first}</span>
        <span>{model.last}</span>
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
  // Each sketch's pen, by its example's identifier: pointing at an example or focusing it draws its path once more.
  const pens = useRef(new Map<string, PenControl>());
  const penOf = useCallback(
    (identifier: string) => (pen: PenControl | null) => {
      if (pen) pens.current.set(identifier, pen);
      else pens.current.delete(identifier);
    },
    [],
  );
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const draw = (event: Event) => {
      const item = (event.target as Element).closest("[data-example]");
      const pen = pens.current.get(item?.getAttribute("data-example") ?? "");
      if (pen && pen.state !== "drawing") pen.play();
    };
    element.addEventListener("pointerover", draw);
    element.addEventListener("focusin", draw);
    return () => {
      element.removeEventListener("pointerover", draw);
      element.removeEventListener("focusin", draw);
    };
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
      <ul className="convert-examples__list" ref={list}>
        {examples.map((e, k) => (
          <li key={`${e.kind}-${e.query.identifier}`} data-example={e.query.identifier}>
            <HoverCard
              trigger={
                <>
                  <ExampleFigure example={e} onPen={penOf(e.query.identifier)} />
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
