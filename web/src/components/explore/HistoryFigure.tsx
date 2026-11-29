// The Convert page's figure: one real answer of this server, drawn as its path through the releases. The gene
// versions of the best answer lie as bars over the releases the path holds each, joined by Ensembl's steps (a dot in
// the hue of the step's kind; a diamond where the step crosses from one assembly to the next; an arc for a re-mapping
// of a gene to itself), over the assembly bands; under it, Ensembl's mapping score of each step, and under that the
// product of the scores so far, falling step by step to the candidate's score (the score that ranks candidates). Every
// element is focusable with its exact values, as the api sent them. The pen draws the walk once when the figure comes
// into view; the replay is the same pen, stopping at each step: the steps walked in full ink, those ahead in the
// context's ink, the pen at the step in hand (under reduced motion, without the pen, each press of Next moves on).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import {
  figureHeight,
  previousOnLane,
  runningProduct,
  shortLabel,
  type FigureModel,
  type FigureStep,
} from "../../lib/explore/figureModel";
import { databaseLabel } from "../../lib/databases";
import { shortProduct } from "../../lib/explore/sketch";
import { groupedInteger, pythonFloat } from "../../lib/numbers";
import { ensemblSteps, stepSentence } from "../../lib/path/steps";
import { prose } from "../../lib/values";
import { spaced } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { assemblyBands, releaseScale } from "../figure/releases";
import { ReplayControls } from "../figure/Replay";
import { Pen } from "../figure/Pen";
import { penRole } from "../figure/penRole";
import { usePen } from "../figure/usePen";
import { Bands, ReleaseTicks } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { GeneBar, StepGlyph } from "../figure/glyphs";
import { isEvent, type Glyph } from "../figure/glyph";
import { placeLabels } from "../figure/labels";
import { HoverCard } from "../v2/HoverCard";
import { ForkStubs } from "./JourneysFigure";
import { ScoreTrack } from "../figure/ScoreTrack";
import { useRoving } from "../figure/roving";
import { useWidth } from "../figure/useWidth";
import { useYearRow, YEAR_ROW } from "../../lib/useYearRow";

/** A step of the two sides of a bridge (IDTrack's inference: no Ensembl score). */
const isBridge = (s: FigureStep) => s.step.kind === "bridge_near" || s.step.kind === "bridge_far";

/** How long the replay stands at a step before the next (ms). */
const REPLAY_STEP = 900;

/** Whether the person asked for less motion (a test's DOM without matchMedia: no). */
function prefersLessMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** A step's mark: its glyph and where it stands (a reading through another id above its lane), or none (the far side
 *  of a bridge, marked where the bridge leaves). */
function markOf(s: FigureStep, x: number, y: number): { glyph: Glyph; x: number; y: number; event: boolean } | null {
  if (s.step.kind === "bridge_far") return null;
  if (s.step.kind === "bridge_near") return { glyph: "bridge", x, y, event: false };
  if (s.family === "cross") return { glyph: "read", x, y: y - 26, event: false };
  const glyph: Glyph = s.handoff
    ? "handoff"
    : s.family === "self"
      ? "loop"
      : s.family === "event"
        ? "event"
        : "version";
  return { glyph, x, y, event: glyph === "handoff" && isEvent(s.step) };
}

/** The hue of a step's family. */
const hueOf = (s: FigureStep) => (s.family === "event" ? "event" : s.family === "cross" ? "external" : "history");

interface Item {
  key: string;
  x: number;
  y: number;
  label: string;
  /** The note, made only for the element shown. */
  note: () => ReactNode;
}

/** Releases as ranges ("50–54"), an open end as the graph's last release. */
function activeText(active: readonly [number, number | null][], last: number): string {
  return active.map(([a, b]) => (b === null ? `${a}–${last}` : a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

export function HistoryFigure({ model, description }: { model: FigureModel; description: GraphDescription }) {
  const vocabulary = useVocabulary();
  const { ref, width } = useWidth<HTMLDivElement>();
  const assemblyName = useMemo(() => {
    const names = new Map(description.assemblies.map((a) => [a.assembly, a.name ?? String(a.assembly)]));
    return (key: number | null) => (key === null ? "—" : `${names.get(key) ?? key} (${key})`);
  }, [description]);
  const releases = description.releases;
  const lastRelease = releases[releases.length - 1] ?? model.span[1];
  const phone = width < 640;
  const left = phone ? 34 : 44;
  const scale = releaseScale(releases, left, width - (phone ? 6 : 12));
  const laneY = (lane: number) => 96 + lane * 44;
  const lastLane = laneY(model.lanes - 1);
  const hasScores = model.steps.some((s) => s.family !== "cross");
  const scoreTop = lastLane + 62;
  const scoreBottom = scoreTop + 48;
  // The running product: its own track under the scores, 1.0 at its top, its floor the tenth under the candidate's
  // score (0.9 at most), so that the fall to the candidate's score is drawn whole.
  const products = useMemo(() => runningProduct(model.steps), [model]);
  const productTop = scoreBottom + 38;
  const productBottom = productTop + 34;
  const productFloor = Math.max(0, Math.min(0.9, Math.floor(Math.min(1, ...products.values()) * 10) / 10));
  const productY = (p: number) => productTop + ((1 - p) / (1 - productFloor || 1)) * (productBottom - productTop);
  const axisY = hasScores ? productBottom + 18 : scoreBottom + 18;
  const years = useYearRow(releases, width);
  const height = figureHeight(model.lanes, hasScores) + YEAR_ROW;
  const bands = assemblyBands(description);

  const laneOf = useMemo(() => new Map(model.genes.map((g) => [g.node.id, g.lane])), [model]);
  const stepLane = (s: FigureStep) => laneOf.get(s.step.target) ?? laneOf.get(s.step.source ?? "") ?? 0;
  const jointX = (s: FigureStep) => (s.hi > s.lo ? scale.x(s.lo + 0.5) : scale.x(s.lo));

  // Gene labels, by the figure grammar's placer: the first gene by its full id, each next one by its version where it
  // keeps the id (".6"); in the first of four rows (above, below, further above, further below) where it touches no
  // other label; a label with no room is left to the element's note and the caption.
  const placed = useMemo(() => {
    const offsets: Record<string, number> = { a0: -14, b0: 22, a1: -27, b1: 35 };
    const rows = phone ? ["a0", "b0"] : ["a0", "b0", "a1", "b1"];
    // The rows below one lane and above the next lie at the same height: they are one row of the placer, so that two
    // labels there never meet.
    const rowKey = (lane: number, r: string) =>
      r.startsWith("b") ? `gap${r.slice(1)}:${lane}` : lane > 0 ? `gap${r.slice(1)}:${lane - 1}` : `top${r.slice(1)}`;
    // A reading step's glyph stands above its lane (its leader down to the lane): no label covers it.
    const taken = new Map<string, [number, number][]>();
    for (const st of model.steps) {
      if (st.family !== "cross" || isBridge(st)) continue;
      const lane = laneOf.get(st.step.target) ?? laneOf.get(st.step.source ?? "") ?? 0;
      const x = jointX(st);
      for (const r of ["a0", "a1"]) {
        const key = rowKey(lane, r);
        taken.set(key, [...(taken.get(key) ?? []), [x - 7, x + 7]]);
      }
    }
    const labels = placeLabels(
      model.genes.map((g, i) => {
        // A label is read along its lane: a gene keeps only its version (".6") where the bar before it on the same lane
        // is a version of the same stable id; otherwise its whole id. The path's order can differ from a lane's (a
        // bridge joins two ids), so the bar before is found on the lane, by release.
        const previous = previousOnLane(model.genes, i)?.node.id ?? null;
        const centre = (scale.x(g.first - 0.5) + scale.x(g.last + 0.5)) / 2;
        return {
          key: String(i),
          anchor: centre,
          forms: [shortLabel(g.node.id, previous)],
          align: "center" as const,
          rows: rows.map((r) => rowKey(g.lane, r)),
          weight: i === 0 ? 600 : 400,
        };
      }),
      { bounds: [scale.x0 - scale.step / 2, scale.x1 + scale.step / 2], taken },
    );
    return model.genes.map((g, i) => {
      const label = labels.get(String(i));
      if (!label) return { text: "", x: 0, y: null };
      const row = rows.find((r) => rowKey(g.lane, r) === label.row) ?? "a0";
      return { text: label.text, x: label.x, y: laneY(g.lane) + (offsets[row] ?? 0) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the scale changes with the width only; the model fixes the rest
  }, [model, width]);

  // The elements in the order of the walk: a gene, the step that leaves it, the next gene, ...
  const items: Item[] = [];
  const geneIndex = new Map(model.genes.map((g, i) => [g.node.id, i]));
  const pushGene = (i: number) => {
    const g = model.genes[i];
    if (!g) return;
    const node = g.node;
    const held = g.first === g.last ? `release ${g.first}` : `releases ${g.first}–${g.last}`;
    const places = () =>
      node.places.map(
        (p) =>
          `${assemblyName(p.assembly)}: region ${p.region}, bases ${groupedInteger(p.start)}–${groupedInteger(p.end)}, strand ${p.strand}`,
      );
    items.push({
      key: `g${i}`,
      x: (scale.x(g.first - 0.5) + scale.x(g.last + 0.5)) / 2,
      y: laneY(g.lane),
      label: `${node.id}: on this path at ${held}; exists at releases ${activeText(node.active, lastRelease)}`,
      note: () => (
        <>
          <p className="fig-note__title mono">{node.id}</p>
          <p>
            On this path at <span className="mono">{held}</span>
          </p>
          <p>
            Exists at releases <span className="mono">{activeText(node.active, lastRelease)}</span>
          </p>
          {places().map((p) => (
            <p key={p} className="fig-note__quiet">
              {p}
            </p>
          ))}
        </>
      ),
    });
  };
  const seen = new Set<number>();
  if (model.genes.length) {
    pushGene(0);
    seen.add(0);
  }
  for (const s of model.steps) {
    const step = s.step;
    const meaning = vocabulary.stepReasons.get(step.reason) ?? null;
    const score = step.weight === null ? null : pythonFloat(step.weight);
    const releasesText =
      step.old_release !== null && step.new_release !== null
        ? `${step.old_release} → ${step.new_release}`
        : step.release !== null
          ? `release ${step.release}`
          : "—";
    items.push({
      key: `s${s.number}`,
      x: jointX(s),
      y: laneY(stepLane(s)),
      label: `Step ${s.number} of ${model.steps.length}: ${spaced(step.reason)}, ${step.source ?? ""} to ${step.target}, ${releasesText}${
        s.family === "cross" ? "" : score === null ? ", no score" : `, score ${score}`
      }${s.handoff ? `, assembly ${assemblyName(step.old_assembly)} to ${assemblyName(step.assembly)}` : ""}`,
      note: () => (
        <>
          <p className="fig-note__title">
            Step {s.number} of {model.steps.length} · {spaced(step.reason)}
          </p>
          {meaning ? <p className="fig-note__quiet">{prose(meaning)}</p> : null}
          <p className="mono">
            {step.source ?? "—"} → {step.target}
          </p>
          <p>
            {step.old_release !== null ? "Releases " : ""}
            <span className="mono">{releasesText}</span>
            {s.family === "cross" ? null : (
              <>
                {" · "}
                {score === null ? "no score" : <span className="mono">score {score}</span>}
              </>
            )}
          </p>
          {s.handoff ? (
            <p>
              Assembly <span className="mono">{assemblyName(step.old_assembly)}</span> →{" "}
              <span className="mono">{assemblyName(step.assembly)}</span>
            </p>
          ) : null}
          {products.has(s.number) ? (
            <p className="fig-note__quiet">
              Product of the scores so far{" "}
              <span className="mono">{shortProduct(pythonFloat(products.get(s.number) ?? 1))}</span>
            </p>
          ) : null}
          {step.places ? <p className="fig-note__quiet">Places: {spaced(step.places)}</p> : null}
          {step.splits || step.merges ? (
            <p className="fig-note__quiet">
              {step.splits} other split, {step.merges} other merged
            </p>
          ) : null}
          {step.databases.length ? <p className="fig-note__quiet">{step.databases.join(", ")}</p> : null}
        </>
      ),
    });
    const next = geneIndex.get(step.target);
    if (next !== undefined && !seen.has(next)) {
      pushGene(next);
      seen.add(next);
    }
  }
  model.genes.forEach((_, i) => {
    if (!seen.has(i)) pushGene(i);
  });

  // The replay: a release cursor walks the path step by step, the steps behind it in full, the releases ahead veiled,
  // the step it stands on written out under the figure. Under reduced motion it does not run by itself: each press of
  // "Next step" moves it.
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
  const cursorStep = cursor !== null && cursor < total ? model.steps[cursor] : null;

  // The walk as the pen draws it: from the outer edge of the first gene's bar, along each lane to the joint of the next
  // step and onto the lane that step enters, then on to the outer edge of the answer's bar. Segment k ends at step k
  // (the last at the answer), so the replay stands the pen at a step by the share of the walk that ends there.
  const back = model.result.from_release !== null && model.result.to_release < model.result.from_release;
  const edge = (g: FigureModel["genes"][number] | undefined, start: boolean) => {
    if (!g) return scale.x0;
    const gap = Math.min(2.5, scale.step / 4);
    const left = scale.x(g.first - 0.5) + gap;
    const right = scale.x(g.last + 0.5) - gap;
    return start !== back ? left : right;
  };
  const walk = useMemo(() => {
    const geneOf = new Map(model.genes.map((g) => [g.node.id, g]));
    const firstGene = model.genes[0];
    let x = edge(firstGene, true);
    let y = laneY(firstGene?.lane ?? 0);
    const segments: { d: string; length: number; bridge: boolean }[] = [];
    for (const st of model.steps) {
      const jx = jointX(st);
      const jy = laneY(stepLane(st));
      // A bridge's far side is its crossing, dashed as the path draws it (IDTrack's inference, not a step of
      // Ensembl's): straight from where the bridge leaves to the gene it enters.
      const bridge = st.step.kind === "bridge_far";
      segments.push({
        d: bridge
          ? `M${x.toFixed(1)},${y.toFixed(1)}L${jx.toFixed(1)},${jy.toFixed(1)}`
          : `M${x.toFixed(1)},${y.toFixed(1)}L${jx.toFixed(1)},${y.toFixed(1)}L${jx.toFixed(1)},${jy.toFixed(1)}`,
        length: bridge ? Math.hypot(jx - x, jy - y) : Math.abs(jx - x) + Math.abs(jy - y),
        bridge,
      });
      [x, y] = [jx, jy];
    }
    const lastStep = model.steps[model.steps.length - 1];
    const end = edge(geneOf.get(lastStep?.step.target ?? "") ?? model.genes[model.genes.length - 1], false);
    segments.push({
      d: `M${x.toFixed(1)},${y.toFixed(1)}L${end.toFixed(1)},${y.toFixed(1)}`,
      length: Math.abs(end - x),
      bridge: false,
    });
    const totalLength = segments.reduce((t, sg) => t + sg.length, 0) || 1;
    let run = 0;
    const shares = segments.map((sg) => (run += sg.length) / totalLength);
    return { segments, shares };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the scale changes with the width only; the model fixes the rest
  }, [model, width]);
  const penRoot = useRef<SVGGElement>(null);
  const pen = usePen(penRoot, {
    key: `upclose|${model.result.query_id}|${String(model.result.from_release)}|${String(model.result.to_release)}`,
    start: "view",
  });
  // A draw in hand was laid along the walk as it was drawn then: where the walk is drawn again (the figure's width
  // changed), the draw is let go, so the next one follows the walk on the page.
  const laid = useRef(walk);
  useEffect(() => {
    if (laid.current === walk) return;
    laid.current = walk;
    pen.finish();
  }, [walk, pen]);
  // The pen follows the replay: on to the step in hand (from where it stands), or back to it.
  const before = useRef<number | null>(null);
  useEffect(() => {
    const was = before.current;
    before.current = cursor;
    if (cursor === null) return;
    const share = cursor >= total ? 1 : (walk.shares[cursor] ?? 1);
    if (was !== null && cursor < was) pen.seek(share);
    else pen.play(share);
  }, [cursor, total, walk, pen]);
  // While the pen draws or the replay stands at a step, the path behind it is in the context's ink.
  const walking = cursor !== null || pen.state !== "idle";
  const ahead = (k: number) => (cursor !== null && k > cursor ? " is-ahead" : "");
  // Each step in words first (what Ensembl recorded, or what the walk did, in Ensembl's terms), then its ids and values
  // on a quieter line; at the end, the answer and the candidate's score, cut for reading with its exact value one press
  // away.
  const directions = useMemo(() => new Map(ensemblSteps(model.result).map((e) => [e.step, e.backward])), [model]);
  const readout = (() => {
    if (cursor === null) return null;
    if (!cursorStep) {
      const score = pythonFloat(model.answer.score);
      const short = shortProduct(score);
      return {
        words: `The answer at release ${model.result.to_release}: ${model.answer.target}. Its score is the product of Ensembl's scores along the path.`,
        values: (
          <>
            {model.answer.target} · score{" "}
            {short === score ? (
              short
            ) : (
              <HoverCard
                className="replay__exact"
                triggerClassName="replay__exact-button mono"
                label={`Score ${short}: the exact value`}
                trigger={short}
              >
                <p className="mono">{score}</p>
                <p className="small muted">The candidate&apos;s score as the API gives it.</p>
              </HoverCard>
            )}
          </>
        ),
      };
    }
    const st = cursorStep.step;
    const handoff: [string, string] | null = cursorStep.handoff
      ? [assemblyName(st.old_assembly), assemblyName(st.assembly)]
      : null;
    return {
      words: `Step ${cursorStep.number} of ${total}. ${stepSentence(st, { backward: directions.get(st) ?? false, assembly: handoff })}`,
      values: `${st.source ?? "—"} → ${st.target}${
        cursorStep.family === "cross" || isBridge(cursorStep)
          ? st.databases.length
            ? ` · ${st.databases.map(databaseLabel).join(", ")}`
            : ""
          : st.weight === null
            ? " · no score"
            : ` · Ensembl's score ${pythonFloat(st.weight)}`
      }${
        products.has(cursorStep.number)
          ? ` · product so far ${shortProduct(pythonFloat(products.get(cursorStep.number) ?? 1))}`
          : ""
      }`,
    };
  })();

  // A step's mark as the path draws it (and the walk again over it, in full ink): its glyph, the dashed crossing of a
  // bridge to the gene it enters, a reading's leader to its lane, a step joining releases apart, a split's or a
  // merge's stubs.
  const markNode = (s: FigureStep): ReactNode => {
    const x = jointX(s);
    const y = laneY(stepLane(s));
    const at = markOf(s, x, y);
    // The far side of a bridge: its target's lane, where the walk enters the other gene.
    const far =
      s.step.kind === "bridge_near"
        ? model.steps.find((o) => o.number > s.number && o.step.kind === "bridge_far" && laneOf.has(o.step.target))
        : undefined;
    return s.step.kind === "bridge_far" ? null : s.step.kind === "bridge_near" ? (
      <>
        {far ? (
          <line
            x1={x}
            x2={jointX(far)}
            y1={y}
            y2={laneY(laneOf.get(far.step.target) ?? 0)}
            className="fig-cross fig-bridge"
          />
        ) : null}
        {at ? <StepGlyph glyph={at.glyph} x={at.x} y={at.y} /> : null}
      </>
    ) : s.family === "cross" ? (
      <>
        <line x1={x} x2={x} y1={y - 22} y2={y - 5} className="fig-cross" />
        {at ? <StepGlyph glyph={at.glyph} x={at.x} y={at.y} /> : null}
      </>
    ) : (
      <>
        {s.family !== "self" && s.hi - s.lo > 1 ? (
          <line x1={scale.x(s.lo + 0.5)} x2={scale.x(s.hi - 0.5)} y1={y} y2={y} className="fig-link" />
        ) : null}
        <ForkStubs x={x} y={y} splits={s.step.splits} merges={s.step.merges} reach={1.5} />
        {at ? <StepGlyph glyph={at.glyph} x={at.x} y={at.y} event={at.event} /> : null}
      </>
    );
  };

  const svg = useCallback(() => ref.current?.querySelector("svg") ?? null, [ref]);
  const roving = useRoving(items.length, svg);
  const shown = roving.shown === null ? null : items[roving.shown];
  const itemIndex = new Map(items.map((it, i) => [it.key, i]));

  return (
    <>
      <div className="hero-figure__plot fig" ref={ref} style={{ height }}>
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={`The path of ${model.result.query_id} from release ${model.result.from_release ?? "—"} to ${model.result.to_release}: ${model.steps.length} steps. Arrow keys move along its genes and steps.`}
          className={`hero-figure__svg${walking ? " is-walking" : ""}`}
        >
          <Bands bands={bands} scale={scale} top={0} bottom={axisY} labelY={14} />
          {hasScores ? (
            <ScoreTrack
              items={model.steps
                .filter((st) => st.family !== "cross" || st.step.kind === "bridge_near")
                .map((st) => ({
                  key: String(st.number),
                  x: jointX(st),
                  // A bridge has no score of Ensembl's: its open mark.
                  weight: st.family === "cross" ? null : st.step.weight,
                  hue: st.family === "event" ? ("event" as const) : ("history" as const),
                }))}
              x0={scale.x0}
              x1={scale.x1}
              top={scoreTop}
              bottom={scoreBottom}
              labelX={scale.x0 - 6}
            />
          ) : null}
          {hasScores ? (
            <g className="fig-score fig-product" aria-hidden="true">
              <line x1={scale.x0} x2={scale.x1} y1={productTop} y2={productTop} className="fig-score__line" />
              <line x1={scale.x0} x2={scale.x1} y1={productBottom} y2={productBottom} className="fig-score__floor" />
              <text x={0} y={productTop - 12} className="fig-score__tick fig-score__name">
                product
              </text>
              <text x={scale.x0 - 6} y={productTop + 4} textAnchor="end" className="fig-score__tick">
                1.0
              </text>
              <text x={scale.x0 - 6} y={productBottom + 4} textAnchor="end" className="fig-score__tick">
                {pythonFloat(productFloor)}
              </text>
              <path
                className="fig-product__line"
                d={(() => {
                  let d = `M${scale.x0.toFixed(1)},${productY(1).toFixed(1)}`;
                  for (const st of model.steps) {
                    const p = products.get(st.number);
                    if (p === undefined) continue;
                    const x = jointX(st).toFixed(1);
                    d += `H${x}V${productY(p).toFixed(1)}`;
                  }
                  return `${d}H${scale.x1.toFixed(1)}`;
                })()}
              />
              <circle
                cx={scale.x1}
                cy={productY(products.size ? ([...products.values()].pop() ?? 1) : 1)}
                r={2.4}
                className="fig-product__end"
              />
            </g>
          ) : null}
          <ReleaseTicks scale={scale} y={axisY} releases={releases} bounds={[0, width]} years={years} />

          <g className="fig-path">
            {model.genes.map((g, i) => {
              const gap = Math.min(2.5, scale.step / 4);
              const x = scale.x(g.first - 0.5) + gap;
              const w = Math.max(2, scale.x(g.last + 0.5) - scale.x(g.first - 0.5) - 2 * gap);
              const index = itemIndex.get(`g${i}`) ?? 0;
              const item = items[index];
              return (
                <g key={g.node.id} role="img" aria-label={item?.label} className="fig-target" {...roving.bind(index)}>
                  <rect x={x - 2} y={laneY(g.lane) - 12} width={w + 4} height={24} className="fig-hit" />
                  <GeneBar x0={x} x1={x + w} y={laneY(g.lane)} />
                </g>
              );
            })}
            {model.steps.map((s) => {
              const x = jointX(s);
              const y = laneY(stepLane(s));
              const index = itemIndex.get(`s${s.number}`) ?? 0;
              const item = items[index];
              const mark = markNode(s);
              return (
                <g
                  key={s.number}
                  role="img"
                  aria-label={item?.label}
                  className={`fig-target fig-hue--${hueOf(s)}`}
                  {...roving.bind(index)}
                >
                  <rect x={x - 12} y={y - 30} width={24} height={42} className="fig-hit" />
                  <g className="fig-mark">{mark}</g>
                </g>
              );
            })}
          </g>

          {/* The walk in full ink over the path, as the pen draws it: a segment to each step, its knot, then on to the
              answer; the steps ahead of the replay's are left to the path in the context's ink beneath. */}
          <g ref={penRoot} className="hist-walk" aria-hidden="true">
            {walk.segments.map((sg, k) => (
              <path
                key={k}
                d={sg.d}
                className={`hist-walk__thread${sg.bridge ? " hist-walk__thread--bridge" : ""}${ahead(k)}`}
                {...penRole("path", k)}
              />
            ))}
            {model.steps.map((st, k) =>
              st.step.kind === "bridge_far" ? null : (
                <g key={st.number} className={`hist-walk__knot fig-hue--${hueOf(st)}${ahead(k)}`} {...penRole("knot")}>
                  {markNode(st)}
                </g>
              ),
            )}
            <Pen />
          </g>
          <g className="fig-labels" aria-hidden="true">
            {placed.map((p, i) =>
              p.y === null ? null : (
                <text
                  key={i}
                  x={p.x}
                  y={p.y}
                  textAnchor="middle"
                  className={`fig-label${i === 0 ? " fig-label--first" : ""}`}
                >
                  {p.text}
                </text>
              ),
            )}
          </g>
          {roving.focused !== null && items[roving.focused] ? (
            <circle
              cx={items[roving.focused]?.x}
              cy={items[roving.focused]?.y}
              r={12}
              className="fig-focus"
              aria-hidden="true"
            />
          ) : null}
        </svg>
        {shown ? (
          <FigureNote x={shown.x} y={shown.y + 18} width={width} pointer={roving.note}>
            {shown.note()}
          </FigureNote>
        ) : null}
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
          readout ? (
            <>
              <span className="replay__words">{readout.words}</span>{" "}
              <span className="replay__values mono">{readout.values}</span>
            </>
          ) : null
        }
      />
    </>
  );
}
