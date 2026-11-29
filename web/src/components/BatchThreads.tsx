// "Through the releases" (DESIGN.md, "The batch and the names"; lib/batchThreads.ts): each identifier with a path is
// one level thread from the release it is read at to its target, in the order of the list, its knots in their hues
// where its best path steps (from a pitch of 6 px; under it the histogram of steps under the threads carries them);
// read and answered at one release, a grain there. Above 140 threads they are added up on a 2D canvas, in slices, and
// mapped as the home's field maps density: a thousand identifiers are a field. Drawn along time once. Pointing at a
// thread names its row; a press opens it in the table. One tab stop: the arrow keys move along the threads, Enter
// opens the row, Escape hides the note.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { GraphDescription } from "../api/types";
import { addThreads, DENSE, inkTable, knotsOf, pitchOf, PITCH, threadsHeight, type Thread } from "../lib/batchThreads";
import type { BatchRow } from "../lib/batchTable";
import { useDrawAlong } from "../lib/drawAlong";
import { light, unlight } from "../lib/lit";
import { groupedInteger } from "../lib/numbers";
import { FigureNote } from "./figure/FigureNote";
import { GeneBar, StepGlyph } from "./figure/glyphs";
import { HUE } from "./figure/glyph";
import { Bands, ReleaseTicks } from "./figure/axis";
import { assemblyBands, releaseScale, type ReleaseScale } from "./figure/releases";
import { useDismiss, useHover } from "./figure/roving";
import { useWidth } from "./figure/useWidth";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Mono } from "./ui";

/** The words of a knot's glyph, for its note. */
const KNOT_WORDS: Record<string, string> = {
  version: "a new version or another id",
  event: "a split or a merge",
  loop: "a re-mapping",
  handoff: "a change of assembly",
  bridge: "a bridge",
  read: "read through an external database",
};

/** The height of a knot's glyph on a thin thread (glyphs.tsx: 7 px across). */
const KNOT_SPAN = 7;

/** The edges of a release's column on the scale. */
const edge = (scale: ReleaseScale, release: number, side: -1 | 1) => scale.x(release) + (side * scale.step) / 2;

function Lines({
  threads,
  scale,
  pitch,
  shown,
}: {
  threads: readonly Thread[];
  scale: ReleaseScale;
  pitch: number;
  shown: number | null;
}) {
  return (
    <g className={`threads__lines${shown === null ? "" : " has-shown"}`}>
      {threads.map((t, i) => {
        const y = (i + 0.5) * pitch;
        const { lo, hi } = t;
        const lit = shown === i;
        return (
          <g key={t.index} className={`threads__thread${lit ? " is-shown" : ""}`} data-row={t.index}>
            {t.grain ? (
              <circle className="threads__grain" cx={scale.x(t.from)} cy={y} r={Math.min(2.5, pitch / 2.4)} />
            ) : (
              <GeneBar
                x0={edge(scale, lo, -1)}
                x1={edge(scale, hi, 1)}
                y={y}
                weight={lit ? 3 : 1}
                className={lit ? "" : "threads__line"}
              />
            )}
            {pitch >= PITCH.knots
              ? t.knots.map((k) => {
                  const x =
                    k.glyph === "read" ? edge(scale, t.from, t.from <= t.to ? -1 : 1) : edge(scale, k.release, -1);
                  // A knot keeps its glyph and is drawn within its row: never taller than the pitch less a hairline.
                  const fit = Math.min(1, (pitch - 1.5) / KNOT_SPAN);
                  return (
                    <g
                      key={`${String(k.release)}-${k.glyph}`}
                      transform={
                        fit < 1
                          ? `translate(${String(x)} ${String(y)}) scale(${fit.toFixed(3)}) translate(${String(-x)} ${String(-y)})`
                          : undefined
                      }
                    >
                      <StepGlyph glyph={k.glyph} x={x} y={y} size="thin" event={k.event} />
                    </g>
                  );
                })
              : null}
          </g>
        );
      })}
    </g>
  );
}

/** The field of the threads, above 140: their density on a canvas (device pixels), drawn in slices between frames. */
function Field({ threads, scale, width }: { threads: readonly Thread[]; scale: ReleaseScale; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const height = PITCH.span;
  // The ink is the theme's: the field is drawn again when the theme changes (the root's `data-theme`, the system's).
  const [tone, setTone] = useState(0);
  useEffect(() => {
    const again = () => {
      setTone((t) => t + 1);
    };
    const themes = new MutationObserver(again);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    system.addEventListener("change", again);
    return () => {
      themes.disconnect();
      system.removeEventListener("change", again);
    };
  }, []);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    element.width = w;
    element.height = h;
    const density = new Float32Array(w * h);
    const digits = /\d+(\.\d+)?/g;
    const [red = 0, green = 0, blue = 0] = (getComputedStyle(element).color.match(digits) ?? []).map(Number);
    const x = (release: number, side: -1 | 1) => edge(scale, release, side) * dpr;
    const thickness = Math.max(1, Math.round(dpr));
    let done = 0;
    let timer = 0;
    // Slices of threads, then of rows of pixels: no task holds the page.
    const SLICE = 100;
    const ROWS = 16;
    let row = 0;
    const image = context.createImageData(w, h);
    let ink = inkTable(1);
    const paint = () => {
      const until = performance.now() + 6;
      while (row < h && performance.now() < until) {
        const end = Math.min(h, row + ROWS);
        for (let p = row * w; p < end * w; p++) {
          const d = density[p] ?? 0;
          if (!d) continue;
          const o = p * 4;
          image.data[o] = red;
          image.data[o + 1] = green;
          image.data[o + 2] = blue;
          image.data[o + 3] = ink[Math.min(d, ink.length - 1)] ?? 255;
        }
        row = end;
      }
      if (row < h) timer = window.setTimeout(paint, 0);
      else context.putImageData(image, 0, 0);
    };
    const add = () => {
      addThreads({ density, width: w, height: h, x, thickness }, threads, done, done + SLICE);
      done += SLICE;
      if (done >= threads.length) {
        let max = 1;
        for (const d of density) if (d > max) max = d;
        ink = inkTable(max);
      }
      timer = window.setTimeout(done < threads.length ? add : paint, 0);
    };
    timer = window.setTimeout(add, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [threads, scale, width, height, tone]);
  return <canvas ref={canvas} className="threads__field" style={{ width, height }} aria-hidden="true" />;
}

export function BatchThreads({
  description,
  rows,
  threads,
  onOpen,
  drawKey,
  children,
}: {
  description: GraphDescription;
  rows: readonly BatchRow[];
  threads: readonly Thread[];
  onOpen: (index: number) => void;
  /** The answer drawn (it is drawn along time once). */
  drawKey: string;
  /** What stands under the threads on the same axis (the histogram of steps). */
  children?: ReactNode;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
  const scale = useMemo(() => releaseScale(description.releases, 0, width), [description, width]);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const dense = threads.length > DENSE;
  const pitch = dense ? PITCH.span / Math.max(1, threads.length) : pitchOf(threads.length);
  const height = threadsHeight(threads.length);
  const pointer = useHover<number>();
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const shown = pointer.hover ?? (focused ? active : null);
  const dismiss = useDismiss(shown !== null);
  const drawing = useRef<HTMLDivElement>(null);
  useDrawAlong(drawing, `threads-${drawKey}`, 900);
  const byIndex = useMemo(() => new Map(rows.map((r) => [r.index, r])), [rows]);
  const idOf = (i: number | null) => (i === null ? undefined : byIndex.get(threads[i]?.index ?? -1)?.result.query_id);
  const at = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const i = Math.floor((event.clientY - box.top) / pitch);
    return i >= 0 && i < threads.length ? i : null;
  };
  const point = (i: number | null) => {
    if (i === null || pointer.hover === i) return;
    pointer.enter(i);
    dismiss.reset();
    const id = idOf(i);
    if (id) light(id);
  };
  const move = (i: number) => {
    const next = Math.max(0, Math.min(threads.length - 1, i));
    setActive(next);
    pointer.drop();
    dismiss.reset();
  };
  const onKey = (event: KeyboardEvent) => {
    const page = Math.max(1, Math.round(threads.length / 10));
    const keys: Record<string, () => void> = {
      ArrowDown: () => {
        move(active + 1);
      },
      ArrowRight: () => {
        move(active + 1);
      },
      ArrowUp: () => {
        move(active - 1);
      },
      ArrowLeft: () => {
        move(active - 1);
      },
      PageDown: () => {
        move(active + page);
      },
      PageUp: () => {
        move(active - page);
      },
      Home: () => {
        move(0);
      },
      End: () => {
        move(threads.length - 1);
      },
      Enter: () => {
        const t = threads[active];
        if (t) onOpen(t.index);
      },
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };
  const note = shown === null || dismiss.dismissed ? null : threads[shown];
  const activeThread = threads[active];
  const activeRow = activeThread ? byIndex.get(activeThread.index) : undefined;
  const activeWords = activeThread && activeRow ? threadWords(activeThread, activeRow) : undefined;
  const noteRow = note ? byIndex.get(note.index) : undefined;
  return (
    <div className="threads" ref={ref}>
      <div
        className="threads__drawing"
        ref={drawing}
        role="slider"
        aria-roledescription="threads"
        aria-label={`${groupedInteger(threads.length)} identifiers, each a thread from the release it is read at to its target; the arrow keys move along them and Enter opens a row`}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, threads.length)}
        aria-valuenow={active + 1}
        aria-valuetext={activeWords}
        tabIndex={threads.length ? 0 : -1}
        onFocus={() => {
          setFocused(true);
          dismiss.reset();
        }}
        onBlur={() => {
          setFocused(false);
          const id = idOf(active);
          if (id) unlight(id);
        }}
        onKeyDown={onKey}
      >
        {dense ? <Field threads={threads} scale={scale} width={width} /> : null}
        <svg
          className={`threads__svg${dense ? " threads__svg--over" : ""}`}
          width={width}
          height={height}
          viewBox={`0 0 ${String(width)} ${String(height)}`}
          aria-hidden="true"
          focusable="false"
          onPointerMove={(event) => {
            point(at(event));
          }}
          onPointerLeave={() => {
            const id = idOf(pointer.hover);
            pointer.leave();
            if (id) unlight(id);
          }}
          onClick={(event) => {
            const i = at(event);
            const t = i === null ? undefined : threads[i];
            if (!t || i === null) return;
            setActive(i);
            onOpen(t.index);
          }}
        >
          {dense ? null : <Bands bands={bands} scale={scale} top={0} bottom={height} labels={false} />}
          {dense ? (
            note ? (
              <Lines threads={[note]} scale={scale} pitch={pitch} shown={0} />
            ) : null
          ) : (
            <Lines threads={threads} scale={scale} pitch={pitch} shown={shown} />
          )}
          {focused && threads[active] ? (
            <rect
              className="fig-focus"
              x={1}
              y={active * pitch - 1}
              width={Math.max(0, width - 2)}
              height={Math.max(pitch, 3) + 2}
            />
          ) : null}
        </svg>
        {children}
      </div>
      {note && noteRow ? (
        <FigureNote
          x={edge(scale, note.hi, 1)}
          y={(threads.indexOf(note) + 1) * pitch + 6}
          width={width}
          pointer={pointer.note}
        >
          <ThreadNote thread={note} row={noteRow} />
        </FigureNote>
      ) : null}
    </div>
  );
}

/** The release rule under the threads (the plate's rule): the assemblies named in their bands, then the releases. */
export function ThreadsRule({ description }: { description: GraphDescription }) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
  const scale = useMemo(() => releaseScale(description.releases, 0, width), [description, width]);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const years = useYearRow(description.releases, width);
  return (
    <div ref={ref}>
      <svg className="threads__rule" width={width} height={44 + (years.length ? YEAR_ROW : 0)} aria-hidden="true">
        <Bands bands={bands} scale={scale} top={0} bottom={16} labelY={11} ranges />
        <ReleaseTicks scale={scale} y={17} releases={scale.releases} bounds={[0, width]} years={years} />
      </svg>
    </div>
  );
}

/** A thread's knots: those it draws, or, in a field, its own read for its note. */
const knotsFor = (t: Thread, row: BatchRow) => (t.knots.length ? t.knots : knotsOf(row, t.from));

/** A thread in words: its row, its identifier, where it was read and answered, the kinds of step on its path. */
function threadWords(t: Thread, row: BatchRow): string {
  const answer = row.answers[0] ?? row.genes[0] ?? "";
  const kinds = [...new Set(knotsFor(t, row).map((k) => KNOT_WORDS[k.glyph] ?? k.glyph))];
  return [
    `#${String(t.index + 1)} ${row.result.query_id}`,
    t.grain ? `read and answered at ${String(t.from)}` : `read at ${String(t.from)}, answered at ${String(t.to)}`,
    answer,
    kinds.length ? `its path: ${kinds.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

function ThreadNote({ thread: t, row }: { thread: Thread; row: BatchRow }) {
  const answer = row.answers[0] ?? row.genes[0] ?? "";
  const kinds = [...new Set(knotsFor(t, row).map((k) => k.glyph))];
  return (
    <>
      <span className="fig-note__title">
        <span className="fig-note__quiet">#{t.index + 1}</span> <Mono>{row.result.query_id}</Mono>
      </span>
      <span>
        {t.grain ? (
          <>
            read and answered at <Mono>{t.from}</Mono>
          </>
        ) : (
          <>
            read at <Mono>{t.from}</Mono>, answered at <Mono>{t.to}</Mono>
          </>
        )}
        {answer ? (
          <>
            {" · "}
            <Mono>{answer}</Mono>
          </>
        ) : null}
      </span>
      {kinds.length ? (
        <span className="fig-note__quiet">
          {kinds.map((g) => (
            <span key={g} className={`threads__kind fig-hue--${HUE[g]}`}>
              {KNOT_WORDS[g] ?? g}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}
