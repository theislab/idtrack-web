// One journey up close: one real answer of this server drawn by the site's one path drawing at its full scale
// (`PathDrawing`, components/path/), over the graph's assemblies; pointing at a knot or focusing it reads it (a hint);
// the pen draws the walk once when the figure comes into view. Under it the one replay control: the same pen, stopping
// at each step, and a readout of the step in hand (what Ensembl recorded, in its own terms, then its ids and Ensembl's
// score, a value of the step; at the end the answer and what decided it). Under reduced motion the replay does not run
// by itself: each press of Next moves it.
import { useEffect, useMemo, useRef, useState } from "react";
import type { GraphDescription } from "../../api/types";
import type { FigureModel, FigureStep } from "../../lib/explore/figureModel";
import { databaseLabel } from "../../lib/databases";
import { pythonFloat } from "../../lib/numbers";
import { ensemblSteps, stepSentence } from "../../lib/path/steps";
import { titleOf } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { assemblyBands } from "../figure/releases";
import { ReplayControls } from "../figure/Replay";
import type { PenControl } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { PathDrawing } from "../path/PathDrawing";
import { rangeText } from "../../lib/values";

/** A step of the two sides of a bridge (IDTrack's inference: no Ensembl score). */
const isBridge = (s: FigureStep) => s.step.kind === "shared_identifier";

/** How long the replay stands at a step before the next (ms). */
const REPLAY_STEP = 900;

/** Whether the person asked for less motion (a test's DOM without matchMedia: no). */
function prefersLessMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HistoryFigure({ model, description }: { model: FigureModel; description: GraphDescription }) {
  const vocabulary = useVocabulary();
  const { ref, width } = useWidth<HTMLDivElement>();
  const bands = useMemo(() => assemblyBands(description), [description]);
  const assemblyName = useMemo(() => {
    const names = new Map(description.assemblies.map((a) => [a.assembly, a.name ?? String(a.assembly)]));
    // An assembly by its name, as the graph names it (its key only where it has none).
    return (key: number | null) => (key === null ? "—" : (names.get(key) ?? String(key)));
  }, [description]);
  const [pen, setPen] = useState<PenControl | null>(null);

  // The replay: a cursor walks the path step by step; the pen stands at the step in hand.
  const total = model.steps.length;
  const [cursor, setCursor] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(
      () => {
        setCursor((c) => {
          const next = c === null ? 0 : c + 1;
          if (next >= total) setRunning(false);
          return Math.min(next, total);
        });
      },
      cursor === null ? 0 : REPLAY_STEP,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [running, cursor, total]);
  // The pen follows the replay: on to the step in hand (from where it stands), or back to it. The drawing's walk ends
  // a stretch at each of its steps (`stops`); where it holds another count of stretches, the share is the step's.
  const before = useRef<number | null>(null);
  useEffect(() => {
    const was = before.current;
    if (cursor === was) return;
    before.current = cursor;
    if (cursor === null || !pen) return;
    const stops = pen.stops();
    const share = cursor >= total ? 1 : stops.length === total + 1 ? (stops[cursor] ?? 1) : (cursor + 1) / (total + 1);
    if (was !== null && cursor < was) pen.seek(share);
    else pen.play(share);
  }, [cursor, total, pen]);
  const replay = () => {
    if (running) {
      setRunning(false);
      return;
    }
    const restart = cursor === null || cursor >= total;
    if (prefersLessMotion()) {
      setCursor(restart ? 0 : cursor);
      return;
    }
    if (restart) setCursor(null);
    setRunning(true);
  };

  // Each step in words first (what Ensembl recorded, or what the walk did, in Ensembl's terms), then its ids and values
  // on a quieter line; at the end, the answer and what decided it, by its title.
  const directions = useMemo(() => new Map(ensemblSteps(model.result).map((e) => [e.step, e.backward])), [model]);
  const readoutAt = (at: number) => {
    const cursorStep = at < total ? model.steps[at] : null;
    if (!cursorStep) {
      const decided = model.result.decided_by;
      return {
        words: `The answer at release ${String(model.result.to_release)}: ${model.answer.target}.`,
        values: `${model.answer.target}${decided ? ` · decided by ${titleOf(vocabulary, "decidedBy", decided)}` : ""}`,
      };
    }
    const st = cursorStep.step;
    const handoff: [string, string] | null = cursorStep.handoff
      ? [assemblyName(st.old_assembly), assemblyName(st.assembly)]
      : null;
    return {
      words: `Step ${String(cursorStep.number)} of ${String(total)}. ${stepSentence(st, vocabulary, { backward: directions.get(st) ?? false, assembly: handoff })}`,
      values: `${st.source ?? "—"} → ${st.target}${
        cursorStep.family === "cross" || isBridge(cursorStep)
          ? st.databases.length
            ? ` · ${st.databases.map(databaseLabel).join(", ")}`
            : ""
          : st.weight === null
            ? " · no score"
            : ` · Ensembl's score ${pythonFloat(st.weight)}`
      }`,
    };
  };
  // The readout keeps the room of its longest step from the first paint: every step's words stand in one cell, the
  // one in hand seen, the others holding their room unseen (and unread), so nothing under it moves as it steps.
  const steps = Array.from({ length: total + 1 }, (_, at) => at);

  return (
    <>
      <div className="upclose__drawing" ref={ref}>
        <PathDrawing
          result={model.result}
          scale="full"
          width={width}
          bands={bands}
          interactive
          pen="view"
          penKey={`upclose|${model.result.query_id}|${model.result.read_at ? rangeText(model.result.read_at) : ""}|${String(model.result.to_release)}`}
          onPen={setPen}
        />
      </div>
      <ReplayControls
        label="Replay the path"
        start="Replay the path"
        cursor={cursor}
        total={total}
        running={running}
        onPlay={replay}
        onBack={() => {
          setRunning(false);
          setCursor((c) => (c === null ? null : Math.max(0, c - 1)));
        }}
        onForward={() => {
          setRunning(false);
          setCursor((c) => (c === null ? 0 : Math.min(total, c + 1)));
        }}
        readout={
          <span className="replay__room">
            {steps.map((at) => {
              const r = readoutAt(at);
              const seen = at === cursor;
              return (
                <span key={at} className={`replay__state${seen ? "" : " replay__state--room"}`} aria-hidden={!seen}>
                  <span className="replay__words">{r.words}</span>{" "}
                  <span className="replay__values mono">{r.values}</span>
                </span>
              );
            })}
          </span>
        }
      />
    </>
  );
}
