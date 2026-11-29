// Method's stage: one real answer's path on one plate (lib/method/stagePlate.ts), drawn as far as the act in hand.
// What the acts played have drawn stands in ink; what is ahead stands as the context's thread (its knots without their
// hue), so the whole journey is seen from the first act and the pen inks it act by act. A play draws one act at a time
// with the site's one pen (components/figure/usePen.ts): the act's own threads in the order walked, its knots tied as
// the pen passes, its labels after their marks; Rank brings the other candidates in (the context first), the best
// answer's thread to its full weight, and ties each candidate's rank down the answers' column; Answer ends in one
// ring. The plate is one tab stop: the arrow keys move along what is drawn, each element's note holds its exact values.
import { useCallback, useMemo, type ReactNode, type RefObject } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { groupedInteger, pythonFloat } from "../../lib/numbers";
import { ACTS } from "../../lib/method/play";
import type { Stage } from "../../lib/method/cases";
import type { PlateGeometry, PlateKnot, PlateThread } from "../../lib/method/stagePlate";
import { prose } from "../../lib/values";
import { spaced } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { databaseLabel } from "../../lib/databases";
import { Bands, ReleaseTicks } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { answerHue, type Hue } from "../figure/glyph";
import { GeneBar, StepGlyph } from "../figure/glyphs";
import { Pen } from "../figure/Pen";
import { assemblyBands } from "../figure/releases";
import { useRoving } from "../figure/roving";
import { useYearRow, YEAR_ROW } from "../../lib/useYearRow";
import { penRole, type PenRole } from "../figure/usePen";

const at = (act: Stage) => ACTS.indexOf(act);

interface Item {
  key: string;
  x: number;
  y: number;
  label: string;
  note: () => ReactNode;
}

/** The pen's role of an element of `act` while `drawing` is played (none at rest: the plate stands finished). */
function role(act: Stage, drawing: Stage | null, kind: PenRole): PenRole | undefined {
  return drawing === act ? kind : undefined;
}

function hueOf(knot: PlateKnot, answer: Hue): string {
  if (knot.ink) return "ink";
  // The answer's mark in the one rule of every figure (`answerHue`): ink for an Ensembl id, else the external hue.
  if (knot.glyph === "final") return answer;
  if (knot.glyph === "bridge" || knot.glyph === "read") return "external";
  if (knot.glyph === "handoff") return "handoff";
  if (knot.glyph === "event") return "event";
  if (knot.glyph === "form") return "ink";
  return "history";
}

/** One thread of the best path, in ink at its weight (`weight` 3 once the answers are ranked), or as the context's
 *  thread ahead. */
function Thread({
  thread,
  weight,
  pen,
  ahead = false,
}: {
  thread: PlateThread;
  weight: 1 | 2 | 3;
  pen?: PenRole | undefined;
  ahead?: boolean;
}) {
  if (thread.gene) {
    const g = thread.gene;
    return (
      <GeneBar
        x0={g.x0}
        x1={Math.max(g.x0 + 2, g.x1)}
        y={g.y}
        weight={ahead ? 1 : weight}
        strong={!ahead}
        className={ahead ? "play__ahead" : ""}
        {...(pen ? { pen } : {})}
      />
    );
  }
  const cls = ahead
    ? "play__step play__ahead"
    : thread.dashed
      ? `fig-cross play__step${thread.ink ? " play__lead" : ""}`
      : `fig-link play__step fig-hue--${thread.hue ?? "history"}`;
  return <path d={thread.d} className={cls} {...penRole(pen, pen === "path" ? thread.order : undefined)} />;
}

function Knot({
  knot,
  answer,
  pen,
  ahead = false,
}: {
  knot: PlateKnot;
  answer: Hue;
  pen?: PenRole | undefined;
  ahead?: boolean;
}) {
  return (
    <g className={`fig-hue--${hueOf(knot, answer)}${ahead ? " play__ahead-knot" : ""}`}>
      <StepGlyph
        glyph={knot.glyph}
        x={knot.x}
        y={knot.y}
        event={knot.event}
        strong={!ahead}
        {...(pen ? { pen } : {})}
      />
    </g>
  );
}

type Steps = NonNullable<ConversionResult["path"]>["steps"];

/** The releases a step joins, in words. */
function releasesOf(step: Steps[number] | undefined, to: number): string {
  const [a, b] = [step?.old_release ?? null, step?.new_release ?? null];
  if (a !== null && b !== null) return `${String(a)} → ${String(b)}`;
  return `release ${String(step?.release ?? to)}`;
}

function readItem(result: ConversionResult, geometry: PlateGeometry): Item[] {
  const read = geometry.knots.find((k) => k.key === "read");
  if (!read) return [];
  return [
    {
      key: "read",
      x: read.x,
      y: read.y,
      label: `${result.query_id}, read at release ${String(result.from_release ?? "")} as ${result.graph_id ?? ""}`,
      note: () => (
        <>
          <p className="fig-note__title mono">{result.query_id}</p>
          <p>
            Read at release <span className="mono">{result.from_release ?? "—"}</span> as{" "}
            <span className="mono">{result.graph_id ?? "—"}</span>
          </p>
          {result.match ? <p className="fig-note__quiet">match: {spaced(result.match)}</p> : null}
        </>
      ),
    },
  ];
}

function geneItems(
  result: ConversionResult,
  geometry: PlateGeometry,
  shown: (a: Stage) => boolean,
  last: number,
): Item[] {
  const nodes = new Map((result.path?.nodes ?? []).map((n) => [n.id, n]));
  return geometry.threads.flatMap((th) => {
    if (!th.gene || !shown(th.act)) return [];
    const g = th.gene;
    const active = (nodes.get(g.id)?.active ?? [])
      .map(([a, b]) =>
        b === null ? `${String(a)}–${String(last)}` : a === b ? String(a) : `${String(a)}–${String(b)}`,
      )
      .join(", ");
    return [
      {
        key: th.key,
        x: (g.x0 + g.x1) / 2,
        y: g.y,
        label: `${g.id}, a gene on the best path; exists at releases ${active}`,
        note: () => (
          <>
            <p className="fig-note__title mono">{g.id}</p>
            <p>
              Exists at releases <span className="mono">{active}</span>
            </p>
          </>
        ),
      },
    ];
  });
}

function knotItem(result: ConversionResult, k: PlateKnot, meaningOf: (reason: string) => string | null): Item {
  const step = k.step === null ? undefined : result.path?.steps[k.step];
  const meaning = step && k.key !== "answer" ? meaningOf(step.reason) : null;
  const releases = releasesOf(step, result.to_release);
  const weight = step?.weight ?? null;
  const score = weight === null ? null : pythonFloat(weight);
  const title =
    k.key === "answer"
      ? `The answer, in ${databaseLabel(result.final_database ?? "ensembl_gene")}`
      : spaced(step?.reason ?? "");
  const ids = k.id ?? `${step?.source ?? "—"} → ${step?.target ?? "—"}`;
  return {
    key: k.key,
    x: k.x,
    y: k.y,
    label: `${title}: ${ids}, ${releases}${score ? `, score ${score}` : ""}`,
    note: () => (
      <>
        <p className="fig-note__title">{title}</p>
        {meaning ? <p className="fig-note__quiet">{prose(meaning)}</p> : null}
        <p className="mono">{ids}</p>
        <p>
          <span className="mono">{releases}</span>
          {score ? (
            <>
              {" · "}
              <span className="mono">score {score}</span>
            </>
          ) : null}
        </p>
        {step && (step.splits || step.merges) ? (
          <p className="fig-note__quiet">
            {step.splits} other split, {step.merges} other merged
          </p>
        ) : null}
        {step?.databases.length ? <p className="fig-note__quiet">{step.databases.join(", ")}</p> : null}
      </>
    ),
  };
}

function rankItems(result: ConversionResult, geometry: PlateGeometry): Item[] {
  return geometry.ranks.map((r) => {
    const c = result.candidates[r.candidate];
    return {
      key: `rank:${String(r.candidate)}`,
      x: r.x,
      y: r.y,
      label: `Candidate ${String(r.rank)}${r.best ? ", the best" : ""}: ${r.target}`,
      note: () => (
        <>
          <p className="fig-note__title">
            Candidate {r.rank} of {groupedInteger(result.candidates.length)}
            {r.best ? ", the best" : ""}
          </p>
          <p className="mono">{r.target}</p>
          {c ? <p className="fig-note__quiet mono">score {pythonFloat(c.score)}</p> : null}
        </>
      ),
    };
  });
}

/** The notes of the plate's elements, in the order a reader meets them (only what is drawn by the act in hand). */
function useItems(result: ConversionResult, geometry: PlateGeometry, act: Stage, graph: GraphDescription): Item[] {
  const vocabulary = useVocabulary();
  return useMemo(() => {
    const shown = (a: Stage) => at(a) <= at(act);
    const last = graph.releases[graph.releases.length - 1] ?? result.to_release;
    const meaningOf = (reason: string) => vocabulary.stepReasons.get(reason) ?? null;
    return [
      ...readItem(result, geometry),
      ...geneItems(result, geometry, shown, last),
      ...geometry.knots.filter((k) => k.key !== "read" && shown(k.act)).map((k) => knotItem(result, k, meaningOf)),
      ...(shown("rank") ? rankItems(result, geometry) : []),
    ];
  }, [result, geometry, act, graph, vocabulary]);
}

/** The route of Rank's pen: down the answers' column, through each candidate's rank in order. */
function rankTrack(geometry: PlateGeometry): string | null {
  const points = [...geometry.ranks].sort((a, b) => a.rank - b.rank);
  if (points.length < 2) return null;
  return points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${(p.y - 4).toFixed(1)}`).join("");
}

export interface StageDrawingProps {
  result: ConversionResult;
  graph: GraphDescription;
  geometry: PlateGeometry;
  /** The act in hand: every act up to it stands drawn. */
  act: Stage;
  /** The act the pen is drawing (its elements carry their roles), or null at rest. */
  drawing: Stage | null;
  svgRef: RefObject<SVGSVGElement | null>;
  summary: string;
}

/** The plate's drawing (its release rule is drawn apart, under it: `StageRule`). */
export function StageDrawing({ result, graph, geometry, act, drawing, svgRef, summary }: StageDrawingProps) {
  const answer = answerHue(result.final_database);
  const g = geometry;
  const shown = (a: Stage) => at(a) <= at(act);
  const ranked = shown("rank");
  const bands = assemblyBands(graph);
  const svg = useCallback(() => svgRef.current, [svgRef]);
  const items = useItems(result, g, act, graph);
  const roving = useRoving(items.length, svg);
  const note = roving.shown === null ? null : items[roving.shown];
  const bind = (key: string) => {
    const index = items.findIndex((it) => it.key === key);
    return index < 0 ? {} : { ...roving.bind(index), role: "img" as const, "aria-label": items[index]?.label };
  };
  const walked = g.threads.filter((th) => th.act !== "read" && th.act !== "answer");
  const track = drawing === "rank" ? rankTrack(g) : null;
  return (
    <div className="play__drawing fig">
      <svg
        ref={svgRef}
        width={g.width}
        height={g.height}
        viewBox={`0 0 ${String(g.width)} ${String(g.height)}`}
        role="group"
        aria-label={`${summary} Arrow keys move along what is drawn.`}
        className={`play__svg${drawing === "rank" ? " play__svg--ranking" : ""}`}
      >
        <g>
          <Bands
            bands={bands}
            scale={g.scale}
            top={g.bandsTop}
            bottom={g.height}
            labelY={13}
            outerY={27}
            ranges={false}
            view={[g.scale.x0 - g.scale.step / 2, g.scale.x1 + g.scale.step / 2]}
          />
        </g>
        {/* What is ahead: the whole best path as the context's thread, its knots without their hue. */}
        <g className="play__ahead-layer" aria-hidden="true">
          {g.threads
            .filter((th) => !shown(th.act))
            .map((th) => (
              <Thread key={th.key} thread={th} weight={1} ahead />
            ))}
          {g.knots
            .filter((k) => !shown(k.act))
            .map((k) => (
              <Knot key={k.key} knot={k} answer={answer} ahead />
            ))}
        </g>
        {/* Rank: every other candidate, in the context's ink. */}
        {ranked ? (
          <g className="play__others" {...penRole(role("rank", drawing, "context"))} aria-hidden="true">
            {g.context.steps.map((s) => (
              <path key={s.key} d={s.d} className={`play__other${s.dashed ? " play__other--dashed" : ""}`} />
            ))}
            {g.context.genes.map((c) => (
              <GeneBar key={c.key} x0={c.x0} x1={Math.max(c.x0 + 2, c.x1)} y={c.y} weight={1} strong={false} />
            ))}
            {g.context.bridges.map((b) => (
              <rect key={b.key} x={b.x - 3} y={b.y - 3} width={6} height={6} className="play__other-id" />
            ))}
          </g>
        ) : null}
        {/* What the acts played have drawn, in ink: the best path, at its full weight once the answers are ranked. */}
        <g className="fig-path">
          {walked
            .filter((th) => shown(th.act))
            .map((th) => (
              <g key={th.key} className="fig-target" {...(th.gene ? bind(th.key) : {})}>
                <Thread thread={th} weight={ranked && drawing !== "rank" ? 3 : 2} pen={role(th.act, drawing, "path")} />
              </g>
            ))}
          {drawing === "rank" ? (
            <g {...penRole("context")}>
              {walked
                .filter((th) => th.gene)
                .map((th) => (
                  <Thread key={th.key} thread={th} weight={3} />
                ))}
            </g>
          ) : null}
          {g.threads
            .filter((th) => (th.act === "read" || th.act === "answer") && shown(th.act))
            .map((th) => (
              <Thread key={th.key} thread={th} weight={2} pen={role(th.act, drawing, "path")} />
            ))}
          {g.knots
            .filter((k) => shown(k.act))
            .map((k) => (
              <g key={k.key} className="fig-target" {...bind(k.key)}>
                <Knot knot={k} answer={answer} pen={role(k.act, drawing, "knot")} />
              </g>
            ))}
        </g>
        {ranked ? (
          <g className="play__ranks">
            {g.ranks
              // Each rank is written while the act in hand is Rank; then the best answers' alone stay beside their
              // marks (every rank on focus, and at Rank).
              .filter((r) => r.written && (act === "rank" || r.best))
              .map((r) => (
                <text
                  key={r.candidate}
                  x={r.x}
                  y={r.y + 4}
                  textAnchor={g.backward ? "end" : "start"}
                  className={`fig-label play__rank${r.best ? " play__rank--best" : ""}`}
                  {...bind(`rank:${String(r.candidate)}`)}
                  {...penRole(role("rank", drawing, "label"))}
                >
                  {r.rank}
                </text>
              ))}
          </g>
        ) : null}
        <g className="fig-labels" aria-hidden="true">
          <text x={g.typed.x} y={g.typed.y + 4} className="fig-label play__typed">
            {g.typed.text}
          </text>
          {g.labels
            .filter((l) => shown(l.act))
            .map((l) => (
              <text
                key={l.key}
                x={l.x}
                y={l.y}
                textAnchor={l.anchor}
                className="fig-label play__label"
                {...penRole(role(l.act, drawing, "label"))}
              >
                {l.text}
              </text>
            ))}
        </g>
        {track ? <path d={track} className="pen-track" {...penRole("track")} /> : null}
        {roving.focused !== null && items[roving.focused] ? (
          <circle
            cx={items[roving.focused]?.x}
            cy={items[roving.focused]?.y}
            r={12}
            className="fig-focus"
            aria-hidden="true"
          />
        ) : null}
        <Pen />
      </svg>
      {note ? (
        <FigureNote x={note.x} y={note.y + 18} width={g.width} pointer={roving.note}>
          {note.note()}
        </FigureNote>
      ) : null}
    </div>
  );
}

/** The plate's release rule: the window's releases, on the drawing's scale. */
export function StageRule({ geometry }: { geometry: PlateGeometry }) {
  const years = useYearRow(geometry.window, geometry.width);
  const height = 30 + YEAR_ROW;
  return (
    <svg
      width={geometry.width}
      height={height}
      viewBox={`0 0 ${String(geometry.width)} ${String(height)}`}
      className="play__rule"
      aria-hidden="true"
    >
      <ReleaseTicks
        scale={geometry.scale}
        y={4}
        releases={geometry.window}
        bounds={[0, geometry.width]}
        years={years}
      />
    </svg>
  );
}
