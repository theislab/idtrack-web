// "Through the releases" (DESIGN.md, "The batch and the names"; lib/batchThreads.ts; the path grammar's figure of
// lives): each identifier with an answer is one level thread on the plain linear rule over the graph's releases, from
// the plate's gutter to the column's edge (`ruleSpan`), in the order of the list; where the rows have room it carries
// its lineage folded flat, each mark the path engine's own (`Mark`, at the miniature's size), else the threads are lines
// alone. Above 140 threads, those read at one release and answered at one target, where they are more than 140, are one
// bundle (a heavy thread with its count), and the rest are lines, or, above 140, added up on a canvas (its backing
// store the box times the device's ratio, up to 3), each spread over its own row, and mapped as the lineage fields map
// density (`threadBlocks`). Under them, at each boundary where the best paths took a step of Ensembl's history, a stem in ink as tall
// as the identifiers that stepped there with the step's marks on its cap. Pointing at a thread names its row in a note
// (a hint: a press does nothing more; a row is opened from the table). One tab stop: the arrow keys move along the
// threads, Escape hides the note. Drawn along time once.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { GraphDescription } from "../api/types";
import {
  addThreads,
  blocksHeight,
  inkOf,
  KNOTS_FROM,
  marksDrawn,
  pitchOf,
  STEM_FAMILIES,
  threadBlocks,
  type Thread,
  type ThreadBlock,
} from "../lib/batchThreads";
import type { BatchRow, BatchSummary } from "../lib/batchTable";
import { useDrawAlong } from "../lib/drawAlong";
import { light, unlight } from "../lib/lit";
import { groupedInteger } from "../lib/numbers";
import { snap } from "../lib/path/geometry";
import type { KnotKind } from "../lib/path/lineage";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Mark } from "./path/marks";
import { Bands, ReleaseTicks } from "./figure/axis";
import { deviceRatio, devicePixels, readInks } from "./figure/canvas";
import { FigureNote } from "./figure/FigureNote";
import { ruleSpan } from "./figure/gutter";
import { assemblyBands, releaseScale, type ReleaseScale } from "./figure/releases";
import { useDismiss, useHover } from "./figure/roving";
import { useWidth } from "./figure/useWidth";
import { Mono } from "./ui";

/** The words of a mark, for a thread's note and its words for a screen reader. */
const MARK_WORDS: Record<KnotKind, string> = {
  read: "the release read",
  "read-external": "read through another database",
  version: "a new version",
  replacement: "a replacement by another id",
  event: "a split or a merge",
  loop: "a re-mapping",
  bridge: "a bridge (IDTrack's inference)",
  answer: "the answer",
  "answer-external": "the answer in another database",
  "no-answer": "no answer in the database asked",
};

/** The steps' stems under the threads: their height at most, and the gap above them. */
const STEMS = { height: 36, top: 22, gap: 8 } as const;

/** The scale of a plate of width `width`: the graph's releases over the rule's span. */
function useScale(description: GraphDescription, width: number): ReleaseScale {
  return useMemo(() => {
    // The plates' one rule (`ruleSpan`): on a phone from the column's left edge to its right, as every other plate.
    const span = ruleSpan(width);
    return releaseScale(description.releases, span.x0, span.x1);
  }, [description, width]);
}

/** A place along time (a release, at a share of its column), in px. */
const xAt = (scale: ReleaseScale, place: number) => scale.x(place);

/** One thread: its level line on its row, and its marks where the row has room. */
function ThreadLine({
  thread: t,
  scale,
  y,
  marks,
  lit,
}: {
  thread: Thread;
  scale: ReleaseScale;
  y: number;
  marks: boolean;
  lit: boolean;
}) {
  const x0 = xAt(scale, t.lo);
  const x1 = Math.max(x0 + 1, xAt(scale, t.hi));
  return (
    <g className={`threads__thread${lit ? " is-shown" : ""}`} data-row={t.index}>
      <path
        className={marks ? "pd-thread" : "threads__line"}
        d={`M${x0.toFixed(2)},${y.toFixed(2)}H${x1.toFixed(2)}`}
      />
      {lit ? <path className="pd-lit" d={`M${x0.toFixed(2)},${y.toFixed(2)}H${x1.toFixed(2)}`} /> : null}
      {marks
        ? t.marks.map((m, k) => (
            <Mark key={k} kind={m.kind} x={xAt(scale, m.r + m.at)} y={y} scale="mini" loopHalf={3} />
          ))
        : null}
    </g>
  );
}

/** The field of the threads, above 140 whose ends spread: their density on a canvas (device pixels, up to a ratio of
 *  3), drawn in slices between frames, at the top of its block. */
function Field({
  threads,
  scale,
  width,
  height,
  top,
}: {
  threads: readonly Thread[];
  scale: ReleaseScale;
  width: number;
  height: number;
  top: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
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
    const { dpr, width: w, height: h } = devicePixels(width, height);
    element.width = w;
    element.height = h;
    const density = new Float32Array(w * h);
    const [red, green, blue] = readInks(element).ink.map((c) => Math.round(c * 255));
    const x = (place: number) => xAt(scale, place) * dpr;
    let done = 0;
    let timer = 0;
    // Slices by time, of threads and then of rows of pixels: no task holds the page.
    const image = context.createImageData(w, h);
    let row = 0;
    const paint = () => {
      const until = performance.now() + 6;
      while (row < h && performance.now() < until) {
        const end = Math.min(h, row + 16);
        for (let p = row * w; p < end * w; p++) {
          const d = density[p] ?? 0;
          if (!d) continue;
          const o = p * 4;
          image.data[o] = red ?? 0;
          image.data[o + 1] = green ?? 0;
          image.data[o + 2] = blue ?? 0;
          image.data[o + 3] = Math.round(255 * inkOf(d));
        }
        row = end;
      }
      if (row < h) timer = window.setTimeout(paint, 0);
      else context.putImageData(image, 0, 0);
    };
    const add = () => {
      const until = performance.now() + 6;
      while (done < threads.length && performance.now() < until) {
        addThreads({ density, width: w, height: h, x }, threads, done, done + 8);
        done += 8;
      }
      timer = window.setTimeout(done < threads.length ? add : paint, 0);
    };
    timer = window.setTimeout(add, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [threads, scale, width, height, tone]);
  return <canvas ref={canvas} className="threads__field" style={{ width, height, top }} aria-hidden="true" />;
}

/** A bundle: the threads read at one release and answered at one target, one heavy thread from the one to the other
 *  (a column wide where they are one release) with their number beside it, after its end where the plate has room. */
function Bundle({ block, scale, width }: { block: ThreadBlock; scale: ReleaseScale; width: number }) {
  const first = block.threads[0];
  if (!first) return null;
  const lo = Math.min(first.from, first.to);
  const hi = Math.max(first.from, first.to);
  const x0 = xAt(scale, lo === hi ? lo - 0.25 : lo);
  const x1 = Math.max(x0 + 2, xAt(scale, lo === hi ? hi + 0.25 : hi));
  const y = block.top + block.height / 2;
  const count = groupedInteger(block.threads.length);
  const after = x1 + 8 + 8 * count.length <= width;
  return (
    <g className="threads__bundle" data-count={block.threads.length}>
      <path className="threads__bundle-line" d={`M${x0.toFixed(2)},${y.toFixed(2)}H${x1.toFixed(2)}`} />
      <text
        className="fig-text threads__bundle-count"
        x={after ? x1 + 6 : x0 - 6}
        y={y + 4}
        textAnchor={after ? "start" : "end"}
      >
        {count}
      </text>
    </g>
  );
}

/** Where each thread stands: its block, and its row's pitch and place in it (a bundle's and a field's threads each
 *  over their own row of the block, so that the pointer and the arrow keys reach every one). */
interface Placed {
  block: ThreadBlock;
  k: number;
  pitch: number;
}
function placesOf(blocks: readonly ThreadBlock[]): Placed[] {
  return blocks.flatMap((block) => {
    const pitch = block.kind === "lines" ? pitchOf(block.threads.length) : block.height / block.threads.length;
    return block.threads.map((_, k) => ({ block, k, pitch }));
  });
}

/** The steps of Ensembl's history on the best paths: at each boundary where a path stepped (before the step's later
 *  release), a stem of 1 px in ink as tall as the identifiers that stepped there (the tallest `STEMS.height`), the
 *  marks of its families on its cap. Its counts are in the plate's More and in its words for a screen reader. */
function Stems({ summary, scale, width }: { summary: BatchSummary; scale: ReleaseScale; width: number }) {
  const dpr = deviceRatio();
  const base = STEMS.top + STEMS.height;
  const stems = [...summary.events.entries()].filter(([release]) => release >= scale.first && release <= scale.last);
  const max = Math.max(1, ...stems.map(([release]) => summary.eventRows.get(release) ?? 0));
  return (
    <svg
      className="threads__stems pd pd--mini"
      width={width}
      height={base + 1}
      viewBox={`0 0 ${String(width)} ${String(base + 1)}`}
      aria-hidden="true"
      focusable="false"
    >
      {stems.map(([release, kinds]) => {
        const n = summary.eventRows.get(release) ?? 0;
        const x = snap(xAt(scale, release - 0.5), 1, dpr);
        const h = Math.max(2, Math.round((STEMS.height * n) / max));
        const taken = STEM_FAMILIES.filter((f) => f.kinds.some((k) => (kinds.get(k as never) ?? 0) > 0));
        return (
          <g key={release} className="threads__stem" data-release={release} data-count={n}>
            <path className="threads__stem-line" d={`M${x.toFixed(2)},${String(base)}V${String(base - h)}`} />
            {taken.map((f, i) => (
              <Mark
                key={f.mark + String(i)}
                kind={f.mark}
                x={x}
                y={base - h - 6 - i * 9}
                scale="mini"
                framed={f.framed ?? false}
              />
            ))}
          </g>
        );
      })}
      <path className="threads__stem-base" d={`M${String(scale.x0)},${String(base + 0.5)}H${String(scale.x1)}`} />
    </svg>
  );
}

export function BatchThreads({
  description,
  rows,
  threads,
  summary,
  drawKey,
  onMarks,
}: {
  description: GraphDescription;
  rows: readonly BatchRow[];
  threads: readonly Thread[];
  summary: BatchSummary;
  /** Told whether the threads carry their marks at this width (the plate's Key names only the marks drawn). */
  onMarks?: (marks: boolean) => void;
  /** The answer drawn (it is drawn along time once). */
  drawKey: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
  const scale = useScale(description, width);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const blocks = useMemo(() => threadBlocks(threads), [threads]);
  // The threads in the order they are drawn (the bundles first), each with its place.
  const ordered = useMemo(() => blocks.flatMap((b) => b.threads), [blocks]);
  const places = useMemo(() => placesOf(blocks), [blocks]);
  const n = ordered.length;
  const height = blocksHeight(blocks);
  // The marks need room both ways: a row of `KNOTS_FROM` px and a release of `KNOTS_FROM` px (a phone's 68 releases
  // across 358 px leave 5: there the threads are lines alone, their steps in the stems under them).
  const roomy = scale.step >= KNOTS_FROM;
  const marksOf = (block: ThreadBlock) => block.kind === "lines" && roomy && marksDrawn(block.threads.length);
  useEffect(() => {
    onMarks?.(roomy);
  }, [roomy, onMarks]);
  const dpr = typeof window === "undefined" ? 1 : deviceRatio();
  // A row's level line on whole device pixels (the pitch solved first, then each row's y rounded).
  const yOf = (i: number) => {
    const p = places[i];
    if (!p) return 0;
    return p.block.top + snap((p.k + 0.5) * p.pitch, marksOf(p.block) ? 2 : 1, dpr);
  };
  const pointer = useHover<number>();
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const shown = pointer.hover ?? (focused ? active : null);
  const dismiss = useDismiss(shown !== null);
  const drawing = useRef<HTMLDivElement>(null);
  useDrawAlong(drawing, `threads-${drawKey}`, 900);
  const byIndex = useMemo(() => new Map(rows.map((r) => [r.index, r])), [rows]);
  const idOf = (i: number | null) => (i === null ? undefined : byIndex.get(ordered[i]?.index ?? -1)?.result.query_id);
  const at = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - box.top;
    let offset = 0;
    for (const block of blocks) {
      if (y >= block.top && y < block.top + block.height) {
        const k = Math.floor((y - block.top) / (places[offset]?.pitch ?? 1));
        return k >= 0 && k < block.threads.length ? offset + k : null;
      }
      offset += block.threads.length;
    }
    return null;
  };
  const point = (i: number | null) => {
    if (i === null || pointer.hover === i) return;
    const before = idOf(pointer.hover);
    if (before) unlight(before);
    pointer.enter(i);
    dismiss.reset();
    const id = idOf(i);
    if (id) light(id);
  };
  const move = (i: number) => {
    const next = Math.max(0, Math.min(n - 1, i));
    setActive(next);
    pointer.drop();
    dismiss.reset();
  };
  const onKey = (event: KeyboardEvent) => {
    const page = Math.max(1, Math.round(n / 10));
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
        move(n - 1);
      },
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };
  const note = shown === null || dismiss.dismissed ? null : (ordered[shown] ?? null);
  const noteAt = shown ?? 0;
  const activeThread = ordered[active];
  const activePlace = places[active];
  const activeRow = activeThread ? byIndex.get(activeThread.index) : undefined;
  const noteRow = note ? byIndex.get(note.index) : undefined;
  return (
    <div className="threads" ref={ref}>
      <div
        className="threads__drawing"
        ref={drawing}
        role="slider"
        aria-roledescription="threads"
        aria-label={`${groupedInteger(n)} identifiers, each a thread from the release it is read at to its target; the arrow keys move along them`}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, n)}
        aria-valuenow={active + 1}
        aria-valuetext={activeThread && activeRow ? threadWords(activeThread, activeRow) : undefined}
        tabIndex={n ? 0 : -1}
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
        {blocks.map((b) =>
          b.kind === "field" ? (
            <Field key="field" threads={b.threads} scale={scale} width={width} height={b.height} top={b.top} />
          ) : null,
        )}
        <svg
          className="threads__svg pd pd--mini"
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
        >
          {/* Each assembly's first release: a dashed hairline behind the threads (named on the rule under them). */}
          <Bands bands={bands} scale={scale} top={0} bottom={height} labels={false} />
          {blocks.map((b, bi) => {
            if (b.kind === "bundle")
              return <Bundle key={`bundle-${String(b.top)}`} block={b} scale={scale} width={width} />;
            if (b.kind === "field") return null;
            const offset = blocks.slice(0, bi).reduce((sum, x) => sum + x.threads.length, 0);
            return b.threads.map((t, k) => (
              <ThreadLine
                key={t.index}
                thread={t}
                scale={scale}
                y={yOf(offset + k)}
                marks={marksOf(b)}
                lit={shown === offset + k}
              />
            ));
          })}
          {/* A thread of a bundle or a field pointed at: its own line over the block. */}
          {note && places[noteAt]?.block.kind !== "lines" ? (
            <ThreadLine thread={note} scale={scale} y={yOf(noteAt)} marks={false} lit />
          ) : null}
          {focused && activeThread && activePlace ? (
            <rect
              className="fig-focus"
              x={scale.x0 + 1}
              y={Math.max(0, activePlace.block.top + activePlace.k * activePlace.pitch - 1)}
              width={Math.max(0, scale.x1 - scale.x0 - 2)}
              height={Math.max(activePlace.pitch, 3) + 2}
            />
          ) : null}
        </svg>
        {summary.paths && summary.events.size ? <Stems summary={summary} scale={scale} width={width} /> : null}
      </div>
      {note && noteRow ? (
        <FigureNote
          x={xAt(scale, note.hi)}
          y={yOf(noteAt) + Math.max(3, (places[noteAt]?.pitch ?? 0) / 2) + 6}
          width={width}
          pointer={pointer.note}
        >
          <ThreadNote thread={note} row={noteRow} />
        </FigureNote>
      ) : null}
    </div>
  );
}

/** The release rule under the threads (the plate's rule, on the gutter): the assemblies named, then the releases with
 *  the row of years. */
export function ThreadsRule({ description }: { description: GraphDescription }) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
  const scale = useScale(description, width);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const years = useYearRow(description.releases, scale.x1 - scale.x0);
  return (
    <div ref={ref}>
      <svg className="threads__rule" width={width} height={44 + YEAR_ROW} aria-hidden="true">
        {/* Each assembly named at the start of its span; its hairline carries the boundary (no range numbers). */}
        <Bands bands={bands} scale={scale} top={0} bottom={16} labelY={11} ranges={false} />
        <ReleaseTicks scale={scale} y={17} releases={scale.releases} bounds={[0, width]} years={years} />
      </svg>
    </div>
  );
}

/** The kinds of a thread's marks between its two ends (its steps), in words. */
function stepWords(t: Thread): string[] {
  const inner = t.marks.slice(1, -1).map((m) => MARK_WORDS[m.kind]);
  return [...new Set(inner)];
}

/** A thread in words: its row, its identifier, where it was read and answered, the kinds of step on its path. */
function threadWords(t: Thread, row: BatchRow): string {
  const answer = row.answers[0] ?? row.genes[0] ?? "";
  const kinds = stepWords(t);
  return [
    `#${String(t.index + 1)} ${row.result.query_id}`,
    t.from === t.to
      ? `read and answered at ${String(t.from)}`
      : `read at ${String(t.from)}, answered at ${String(t.to)}`,
    answer,
    kinds.length ? `its path: ${kinds.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

function ThreadNote({ thread: t, row }: { thread: Thread; row: BatchRow }) {
  const answer = row.answers[0] ?? row.genes[0] ?? "";
  const kinds = stepWords(t);
  return (
    <>
      <span className="fig-note__title">
        <span className="fig-note__quiet">#{t.index + 1}</span> <Mono>{row.result.query_id}</Mono>
      </span>
      <span>
        {t.from === t.to ? (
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
      {kinds.length ? <span className="fig-note__quiet">{kinds.join(" · ")}</span> : null}
    </>
  );
}
