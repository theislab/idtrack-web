// A conversion's answer as text and as the site draws it (DESIGN.md, "The API page"): its JSON indented as sent, its
// lines numbered, and beside it its best path drawn by the path drawing at the scale of a row (components/path/
// PathDrawing.tsx), set in a plate with its Key, its claim and the request it was drawn from. Before the request is
// sent the plate stands alone: the answer this server recorded for the same request (the graph's showcase) drawn
// still in the context's ink; sent, the answer that came is drawn in ink by the pen, its JSON beside it.
//
// Each knot of the drawing holds steps of the best path, and each step is one object of the JSON's `path.steps`
// (answerLines.ts). Pointing at a knot or focusing it (the drawing is one tab stop: the arrow keys go along the walk)
// shows its reading as a hint and marks its step's lines with a bar of ink at their left, bringing them into the text's
// view; pointing at a step's lines rings its knot (the answer's shared highlight). A press does nothing more. The step
// marked is said under the drawing, with its lines.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ConversionResult } from "../../api/types";
import { createHighlight } from "../../lib/highlight";
import { journeySteps } from "../../lib/path/steps";
import { lineageOf } from "../../lib/path/lineage";
import { reducedMotion } from "../../lib/motion";
import { plural } from "../../lib/numbers";
import { pathKeyOf } from "../path/key";
import { rangeText } from "../../lib/values";
import { useVocabulary } from "../../lib/vocabularyContext";
import { PathDrawing, type PathStepEvent } from "../path/PathDrawing";
import { Plate } from "../figure/Plate";
import { useWidth } from "../figure/useWidth";
import { Mono } from "../ui";
import { answerText, claimOf, drawable, type AnswerLine } from "./answerLines";

/** Pointing away clears the mark this long after, so the pointer can go from a knot to its lines. */
const UNMARK_MS = 160;
/** Lines of context kept above a step's first line when it is brought into the text's view. */
const ABOVE = 1;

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

/** The api's index of each step of the best path, in the order of `journeySteps` (a knot of the text is a place in it). */
function orderOf(result: ConversionResult): number[] {
  const best = result.candidates.find((c) => c.best);
  return best ? [...best.path, ...best.final_path] : [];
}

export interface DrawnAnswerProps {
  /** The answer's text as sent (null: not sent yet; the answer this server recorded is drawn still, alone). */
  raw: string | null;
  /** The answer read from its text (`conversionOf`), or the recorded answer. */
  result: ConversionResult;
  /** The request it answers (`GET …`). */
  request: string;
  /** What is drawn, for the pen's once a page session (a new answer draws again). */
  penKey: string;
  /** The text's region, named. */
  what: string;
}

/** Whether two ends stand at one place for one release. */
function sameEnd(a: { release: number; x: number }, b: { release: number; x: number } | undefined): boolean {
  return b?.x === a.x && b.release === a.release;
}

/** The two releases under the drawing's two ends, each under its mark (the release read and the release answered, in
 *  the order of time). */
function useEnds(frame: { readonly current: HTMLDivElement | null }, width: number, result: ConversionResult) {
  const [ends, setEnds] = useState<{ release: number; x: number }[]>([]);
  useLayoutEffect(() => {
    const root = frame.current;
    const lineage = lineageOf(result);
    if (!root || !lineage) return;
    const knots = [...root.querySelectorAll<SVGGElement>(".pd-knot")];
    const svg = root.querySelector("svg");
    const first = knots[0];
    const last = knots[knots.length - 1];
    if (!svg || !first || !last || typeof first.getBoundingClientRect !== "function") return;
    const left = svg.getBoundingClientRect().left;
    const at = (k: SVGGElement) => {
      const r = k.getBoundingClientRect();
      return r.left + r.width / 2 - left;
    };
    const marks = [
      { release: lineage.read, x: at(first) },
      { release: lineage.answered, x: at(last) },
    ].sort((a, b) => a.x - b.x);
    // Read after the drawing is laid out (a frame later), so the numbers stand under the marks as painted.
    const frameId = requestAnimationFrame(() => {
      setEnds((now) => (now.length === marks.length && now.every((e, i) => sameEnd(e, marks[i])) ? now : marks));
    });
    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [frame, width, result]);
  return ends;
}

export function DrawnAnswer({ raw, result, request, penKey, what }: DrawnAnswerProps) {
  const sent = raw !== null;
  const text = useMemo(() => (raw === null ? null : answerText(raw, result)), [raw, result]);
  const steps = useMemo(() => journeySteps(result), [result]);
  const order = useMemo(() => orderOf(result), [result]);
  const vocabulary = useVocabulary();
  const legend = useMemo(() => pathKeyOf([result], "row", undefined, vocabulary), [result, vocabulary]);
  const highlight = useMemo(() => createHighlight(), []);
  const [marked, setMarked] = useState<number | null>(null);
  const pane = useRef<HTMLPreElement>(null);
  const timer = useRef<number | null>(null);
  // Whether the last press on the drawing was a finger's.
  const touched = useRef(false);
  const { ref: frame, width } = useWidth<HTMLDivElement>(480);
  const ends = useEnds(frame, width, result);
  const range = marked === null ? null : (text?.knots.find((k) => k.knot === marked) ?? null);

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);
  /** Mark a step (its place in `journeySteps`): its lines in the text, its knot ringed in the drawing. */
  const mark = useCallback(
    (knot: number | null) => {
      clearTimer();
      setMarked(knot);
      highlight.setStep(knot === null ? null : (order[knot] ?? null));
    },
    [highlight, order],
  );
  // Escape (which hides the knot's hint, the drawing's) and leaving the drawing clear the step's mark.
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") mark(null);
    };
    const leave = () => {
      mark(null);
    };
    const pointer = (event: PointerEvent) => {
      touched.current = event.pointerType === "touch";
    };
    root.addEventListener("keydown", escape);
    root.addEventListener("focusout", leave);
    root.addEventListener("pointerdown", pointer);
    return () => {
      root.removeEventListener("keydown", escape);
      root.removeEventListener("focusout", leave);
      root.removeEventListener("pointerdown", pointer);
    };
  });
  const unmarkSoon = useCallback(
    (event?: { pointerType?: string }) => {
      // A finger's touch marks a step until the next touch (its pointer leaves as it lifts).
      if (event?.pointerType === "touch") return;
      clearTimer();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setMarked(null);
        highlight.setStep(null);
      }, UNMARK_MS);
    },
    [highlight],
  );

  /** Bring a step's lines into the text's view (from the drawing; never while pointing at the text). */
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

  /** A knot pointed at or focused in the drawing: its step's lines marked and shown. */
  const onStep = (event: PathStepEvent | null) => {
    const step = event?.step ?? null;
    if (!sent) return;
    if (step === null) {
      // A finger's touch marks a step until the next touch (its pointer leaves the drawing as it lifts); the drawing
      // lets its knot go a moment after the pointer leaves it, and a pointer that went on to the text keeps the step
      // its lines mark.
      if (!touched.current && !pane.current?.matches(":hover")) unmarkSoon();
      return;
    }
    const knot = order.indexOf(step);
    if (knot < 0) return;
    clearTimer();
    setMarked(knot);
    show(knot);
  };
  /** Pointing at a step's lines rings its knot; other lines clear the mark. */
  const pointAtLine = (event: { target: EventTarget; pointerType?: string }) => {
    const line = (event.target as Element).closest("[data-line]");
    const knot = line?.getAttribute("data-knot");
    if (knot === null || knot === undefined) unmarkSoon(event);
    else mark(Number(knot));
  };

  const step = marked === null ? null : steps[marked];
  const summary = `The answer's best path drawn: ${plural(steps.length, "step")}, read at release ${result.read_at ? rangeText(result.read_at) : "none"} and answered at release ${String(result.to_release)}${sent ? ", beside the answer's JSON" : ""}.`;
  const json =
    text && raw !== null ? (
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
    ) : null;
  // An answer read and answered at one release, on one gene, is its text alone (nothing is drawn that holds no
  // history).
  if (!drawable(result)) return json ? <div className="api-first__json drawn--text">{json}</div> : null;
  return (
    <>
      {json ? (
        <div className="api-first__json">
          {json}
          <p className="drawn__note" aria-hidden="true">
            {step && range && marked !== null ? (
              <>
                Step {marked + 1} of {steps.length}: <Mono>{step.kind}</Mono>
                {step.reason !== step.kind ? (
                  <>
                    , <Mono>{step.reason}</Mono>
                  </>
                ) : null}
                ; lines {range.first + 1} to {range.last + 1}
              </>
            ) : null}
          </p>
        </div>
      ) : null}
      <Plate
        className={`drawn api-first__plate${sent ? "" : " drawn--still"}`}
        claim={claimOf(result, sent)}
        legend={legend}
        request={request}
        summary={summary}
      >
        <div className="drawn__figure" ref={frame}>
          <PathDrawing
            result={result}
            scale="row"
            width={width}
            gutter={false}
            highlight={highlight}
            tone={sent ? "ink" : "context"}
            interactive={sent}
            onStep={onStep}
            {...(sent ? { pen: "now" as const, penKey } : { label: summary })}
          />
          <span className="drawn__ends mono" aria-hidden="true">
            {ends.map((e) => (
              <span key={`${String(e.release)}-${String(e.x)}`} className="drawn__end" style={{ left: e.x }}>
                {e.release}
              </span>
            ))}
          </span>
        </div>
      </Plate>
    </>
  );
}
