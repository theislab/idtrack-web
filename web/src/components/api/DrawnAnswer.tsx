// A conversion's answer as text and as the site draws it (DESIGN.md, "The API page"): beside the first lines of its
// JSON, its best path as the thread in miniature (components/figure/PathSketch.tsx), drawn by the pen as the answer
// arrives. Each knot of the sketch is one step of the best path and each step is one object of the JSON's
// `path.steps` (answerLines.ts): pointing at a knot marks its step's lines with a bar of ink at their left and brings
// them into the text's view, pointing at a step's lines lights its knot. The sketch is one tab stop: the arrow keys
// move from step to step (Home and End to the ends), Escape clears the mark; the step marked is said under it, with
// its lines. Set in a plate: its claim, its key and the request it was drawn from.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { ConversionResult } from "../../api/types";
import { journeySteps } from "../../lib/path/steps";
import { sketchOf } from "../../lib/path/sketch";
import { reducedMotion } from "../../lib/motion";
import { plural } from "../../lib/numbers";
import { answerHue, type Glyph } from "../figure/glyph";
import type { LegendEntry } from "../figure/Legend";
import { PathSketch } from "../figure/PathSketch";
import { Plate } from "../figure/Plate";
import { Mono } from "../ui";
import { answerText, type AnswerLine } from "./answerLines";

/** The sketch's box, px (the verdict's miniature at the size of a reference's figure). */
const SKETCH_W = 280;
const SKETCH_H = 72;
/** The most room between two lanes, px. */
const LANE_PITCH = 16;
/** Pointing away clears the mark this long after, so the pointer can go from a knot to its lines. */
const UNMARK_MS = 160;
/** Lines of context kept above a step's first line when it is brought into the text's view. */
const ABOVE = 1;

/** What each glyph of the sketch says, in the key. */
const GLYPH_WORDS: Record<Glyph, string> = {
  form: "the release the identifier is read at",
  read: "the identifier read through another database",
  version: "a new version or a replacement",
  event: "a split or a merge",
  loop: "a gene re-mapped to itself",
  handoff: "a step between two assemblies",
  bridge: "a bridge: an id two genes carry (its link dashed)",
  identity: "a gene that is its own answer",
  final: "the answer in the database asked",
};

const GLYPH_ORDER: Glyph[] = ["form", "read", "version", "event", "loop", "handoff", "bridge", "identity", "final"];

/** The key: a lane, then each glyph the sketch draws (its knots, the read ring and the answer's square). */
function keyOf(result: ConversionResult): LegendEntry[] {
  const model = sketchOf(result);
  if (!model) return [];
  const glyphs = new Set<Glyph>(model.knots.map((k) => k.glyph));
  glyphs.add("form");
  glyphs.add("final");
  return [
    { key: "lane", glyph: "gene-thin", text: "a stable gene id, over the releases the path holds it" },
    ...GLYPH_ORDER.filter((g) => glyphs.has(g)).map((g) => ({
      key: g,
      glyph: g,
      text: GLYPH_WORDS[g],
      ...(g === "final" ? { hue: answerHue(result.final_database) } : {}),
    })),
  ];
}

const Line = memo(function Line({ line, index, marked }: { line: AnswerLine; index: number; marked: boolean }) {
  return (
    <span
      className="drawn__line"
      data-line={index}
      data-knot={line.knot ?? undefined}
      data-marked={marked ? "" : undefined}
    >
      {line.tokens.map((t, i) =>
        t.kind === "space" ? (
          t.text
        ) : (
          <span key={i} className={`json-${t.kind}`}>
            {t.text}
          </span>
        ),
      )}
      {line.tokens.length ? null : " "}
    </span>
  );
});

/** The knot nearest to a point of the window, among the sketch's knots (null where it has none). */
function nearestKnot(root: Element, x: number, y: number): number | null {
  let best: number | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const knot of root.querySelectorAll<SVGGElement>(".sketch__knot[data-step]")) {
    const r = knot.getBoundingClientRect();
    const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
    if (d < nearest) {
      nearest = d;
      best = Number(knot.getAttribute("data-step"));
    }
  }
  return best;
}

export interface DrawnAnswerProps {
  /** The answer's text as sent, and the answer read from it (`conversionOf`). */
  raw: string;
  result: ConversionResult;
  /** The request it answers, as sent (`GET …`). */
  request: string;
  /** What is drawn, for the pen's once a page session (a new answer draws again). */
  penKey: string;
  /** The text's region, named. */
  what: string;
}

export function DrawnAnswer({ raw, result, request, penKey, what }: DrawnAnswerProps) {
  const text = useMemo(() => answerText(raw, result), [raw, result]);
  const steps = useMemo(() => journeySteps(result), [result]);
  const legend = useMemo(() => keyOf(result), [result]);
  const model = useMemo(() => sketchOf(result), [result]);
  const [marked, setMarked] = useState<number | null>(null);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const pane = useRef<HTMLPreElement>(null);
  const sketch = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const range = marked === null ? null : (text?.knots.find((k) => k.knot === marked) ?? null);

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);
  const mark = useCallback((knot: number | null) => {
    clearTimer();
    setMarked(knot);
  }, []);
  // A finger's touch marks a knot until the next touch (its pointer leaves as it lifts); a pointer's mark goes as it
  // leaves.
  const unmarkSoon = useCallback((event?: { pointerType?: string }) => {
    if (event?.pointerType === "touch") return;
    clearTimer();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setMarked(null);
    }, UNMARK_MS);
  }, []);

  /** Bring a knot's lines into the text's view (from the sketch or the keyboard; never while pointing at the text). */
  const show = useCallback(
    (knot: number) => {
      const element = pane.current;
      const r = text?.knots.find((k) => k.knot === knot);
      if (!element || !r) return;
      const line = element.querySelector<HTMLElement>(`[data-line="${String(Math.max(0, r.first - ABOVE))}"]`);
      if (!line) return;
      const top = line.getBoundingClientRect().top - element.getBoundingClientRect().top - element.clientTop;
      // A step a few lines away glides into view; a step farther is shown at once (a long glide passes text unread).
      const near = Math.abs(top) <= 2 * element.clientHeight;
      element.scrollTo({ top: element.scrollTop + top, behavior: near && !reducedMotion() ? "smooth" : "auto" });
    },
    [text],
  );

  // The knot marked carries `data-marked` and a ring of the accent round it; the others step back.
  useLayoutEffect(() => {
    const root = sketch.current;
    if (!root) return;
    let place: { x: number; y: number } | null = null;
    for (const knot of root.querySelectorAll<SVGGElement>(".sketch__knot[data-step]")) {
      const on = Number(knot.getAttribute("data-step")) === marked;
      if (on) {
        knot.setAttribute("data-marked", "");
        // The ring stands round the knot's own box (a document without layout has none: no ring).
        if (typeof knot.getBBox === "function") {
          const box = knot.getBBox();
          place = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }
      } else knot.removeAttribute("data-marked");
    }
    setRing(place);
  }, [marked, model]);

  /** Pointing (or a touch) on the sketch marks the knot nearest it and brings its lines into the text's view. */
  const pointAt = (event: { clientX: number; clientY: number }) => {
    const root = sketch.current;
    if (!root) return;
    const knot = nearestKnot(root, event.clientX, event.clientY);
    if (knot !== null && knot !== marked) {
      mark(knot);
      show(knot);
    } else clearTimer();
  };
  /** Pointing at a step's lines lights its knot; other lines clear the mark. */
  const pointAtLine = (event: { target: EventTarget; pointerType?: string }) => {
    const line = (event.target as Element).closest("[data-line]");
    const knot = line?.getAttribute("data-knot");
    if (knot === null || knot === undefined) unmarkSoon(event);
    else mark(Number(knot));
  };
  if (!text) return null;
  const pair = (
    <pre
      ref={pane}
      className="drawn__json exchange__body exchange__body--indented"
      role="region"
      tabIndex={0}
      aria-label={what}
      onPointerMove={(event) => {
        // A pointer at rest that finds other lines under it (the text scrolled to a step) has not pointed at them.
        if (event.movementX !== 0 || event.movementY !== 0) pointAtLine(event);
      }}
      onPointerDown={pointAtLine}
      onPointerLeave={unmarkSoon}
    >
      {text.lines.map((line, i) => (
        <Line
          key={i}
          line={line}
          index={i}
          marked={range !== null && line.knot === marked && i >= range.first && i <= range.last}
        />
      ))}
    </pre>
  );
  // A path worth drawing spans two releases or two genes; an answer read and answered at one release, on one gene,
  // is its text alone (nothing is drawn that holds no history).
  if (!model || (model.last === model.first && model.lanes.length < 2))
    return <div className="drawn drawn--text">{pair}</div>;
  const count = steps.length;
  const step = marked === null ? null : steps[marked];
  const noteText =
    step && range && marked !== null
      ? `Step ${String(marked + 1)} of ${String(count)}: ${step.kind}, ${step.reason}; lines ${String(range.first + 1)} to ${String(range.last + 1)}`
      : `No step marked; ${plural(count, "step")}`;
  const onKey = (event: KeyboardEvent) => {
    const last = count - 1;
    const now = marked ?? -1;
    const next: Record<string, number | null> = {
      ArrowRight: Math.min(last, now + 1),
      ArrowDown: Math.min(last, now + 1),
      ArrowLeft: Math.max(0, now - 1),
      ArrowUp: Math.max(0, now - 1),
      Home: 0,
      End: last,
      Escape: null,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    const knot = next[event.key] ?? null;
    mark(knot);
    if (knot !== null) show(knot);
  };
  const summary = `The answer's best path drawn: ${plural(count, "step")}, read at release ${String(model.read)} and answered at release ${String(model.answered)}, beside the answer's JSON.`;
  return (
    <Plate
      className="drawn"
      claim={<>The same answer, drawn: its best path, {plural(count, "step")}.</>}
      legend={legend}
      request={request}
      summary={summary}
    >
      <div className={`drawn__pair${marked === null ? "" : " drawn__pair--marking"}`}>
        {pair}
        <div className="drawn__figure">
          <div
            ref={sketch}
            className="drawn__sketch"
            role="slider"
            tabIndex={0}
            aria-label={`The best path, ${plural(count, "step")}: the step whose lines are marked in the JSON`}
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={(marked ?? 0) + 1}
            aria-valuetext={noteText}
            onPointerMove={pointAt}
            onPointerDown={pointAt}
            onPointerLeave={unmarkSoon}
            onKeyDown={onKey}
            onFocus={() => {
              clearTimer();
              // A press that focused the sketch marked its knot already; a focus by the keyboard marks the first.
              setMarked((now) => now ?? (count ? 0 : null));
            }}
            onBlur={() => {
              mark(null);
            }}
          >
            <PathSketch
              result={result}
              width={SKETCH_W}
              height={SKETCH_H}
              lanePitch={LANE_PITCH}
              pen="now"
              penKey={penKey}
            />
            {ring ? (
              <svg
                className="drawn__mark"
                width={SKETCH_W}
                height={SKETCH_H}
                viewBox={`0 0 ${String(SKETCH_W)} ${String(SKETCH_H)}`}
                aria-hidden="true"
                focusable="false"
              >
                <circle className="drawn__ring" cx={ring.x} cy={ring.y} r={7.5} />
              </svg>
            ) : null}
            <span className="drawn__ends mono" aria-hidden="true">
              <span>{model.first}</span>
              <span>{model.last}</span>
            </span>
          </div>
          <p className="drawn__note" aria-hidden="true">
            {step && range ? (
              <>
                Step {marked === null ? "" : String(marked + 1)} of {count}: <Mono>{step.kind}</Mono>,{" "}
                <Mono>{step.reason}</Mono>; lines {range.first + 1} to {range.last + 1}
              </>
            ) : null}
          </p>
        </div>
      </div>
    </Plate>
  );
}
