// The list's strip (DESIGN.md, "The batch and the names"; lib/batchStrip.ts): one cell for each identifier, in the
// order of the list, the table's map, drawn as one thread: a 1 px line of ink through the answered cells, a tick
// rising from it in the warning ink for an answer with a warning (open for a tie), and where there is no answer the
// thread breaks at a stem in the danger ink under an open ring: the eye goes only to what needs care.
// Pointing at a cell names its identifier, status and answer in a note (a hint: a press does nothing more; a row is
// opened from the table; a touch shows the note). One tab stop: the arrow keys move along the cells, Escape hides the
// note. The row under the pointer in the table lights its cell (lib/lit.ts). The cells are uncovered from left to right once, as the answer arrives.
import { EvidenceGlyph } from "./Evidence";
import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import {
  answerWords,
  cellAt,
  cellBox,
  stripKind,
  cellText,
  stripLayout,
  stripMarks,
  STRIP_ROW,
  TICK_RISE,
  TICK_WIDTH,
  type CellKind,
} from "../lib/batchStrip";
import type { BatchRow } from "../lib/batchTable";
import { useDrawAlong } from "../lib/drawAlong";
import { timesOf, warningKinds } from "../lib/warnings";
import { usePhone } from "../lib/usePhone";
import { light, litKey, unlight, useLitKey } from "../lib/lit";
import { capitalized, titleOf } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { FigureNote } from "./figure/FigureNote";
import { useDismiss, useHover } from "./figure/roving";
import { useWidth } from "./figure/useWidth";
import { Mono } from "./ui";

/** The drawing's padding over the strip (tables.css `.strip__drawing`): a 44 px target on a phone. */
const PAD = 2;
const PHONE_PAD = 16;

/** A key for each answer of a list, held by its first result (the run keeps the results for the session), so that its
 *  cells are uncovered once in the page session however often the result is drawn again. */
const keys = new WeakMap<object, string>();
let drawnAnswers = 0;
function answerKey(first: object | undefined): string | null {
  if (!first) return null;
  let key = keys.get(first);
  if (key === undefined) {
    drawnAnswers += 1;
    key = `strip-${String(drawnAnswers)}`;
    keys.set(first, key);
  }
  return key;
}

/** The ring of no answer: 9 px across (its stroke included), over its stem. */
const RING_R = (TICK_RISE - 1) / 2;

/** A tick of the strip at `x` (`width` wide) on the row whose top is `y`: a warning's rising tick, a tie's open tick,
 *  or no answer's stem under its ring (`ring`: the ring's centre, over a run of such cells). */
function Tick({
  kind,
  x,
  width,
  y,
  ring,
}: {
  kind: Exclude<CellKind, "answer">;
  x: number;
  width: number;
  y: number;
  ring?: number | undefined;
}) {
  const base = y + STRIP_ROW;
  if (kind === "care")
    return <rect className="strip__care" x={x} y={base - TICK_RISE} width={width} height={TICK_RISE} />;
  if (kind === "tie")
    return (
      <rect
        className="strip__tie"
        x={x + 0.5}
        y={base - TICK_RISE + 0.5}
        width={Math.max(0.5, width - 1)}
        height={TICK_RISE - 1}
      />
    );
  return (
    <>
      <rect className="strip__stem" x={x} y={y + TICK_RISE - 1} width={width} height={STRIP_ROW - TICK_RISE + 1} />
      {ring === undefined ? null : <circle className="strip__none" cx={ring} cy={y + RING_R + 0.5} r={RING_R} />}
    </>
  );
}

/** The strip's marks: the one thread through the answered cells, and the ticks that rise from it or break it. */
function Cells({
  kinds,
  layout,
  dpr,
}: {
  kinds: readonly CellKind[];
  layout: ReturnType<typeof stripLayout>;
  dpr: number;
}) {
  const marks = useMemo(() => stripMarks(kinds, layout, dpr), [kinds, layout, dpr]);
  return (
    <g className="strip__cells">
      {marks.thread ? <path className="strip__thread" d={marks.thread} /> : null}
      {marks.ticks.map((tick) => {
        const y = tick.row * (STRIP_ROW + 4);
        return (
          <g key={tick.from} data-from={tick.from} data-to={tick.to} data-kind={tick.kind}>
            <Tick
              kind={tick.kind}
              x={tick.x}
              width={tick.width}
              y={y}
              ring={tick.kind === "none" ? tick.x + tick.width / 2 : undefined}
            />
          </g>
        );
      })}
    </g>
  );
}

/** A ring round a cell (its focus, or the light of the row under the pointer), at least 3 px wide. */
function Ring({
  layout,
  index,
  className,
}: {
  layout: ReturnType<typeof stripLayout>;
  index: number;
  className: string;
}) {
  const box = cellBox(layout, index);
  const width = Math.max(3, box.width);
  return (
    <rect
      className={className}
      x={box.x + box.width / 2 - width / 2 - 1}
      y={box.y - 2}
      width={width + 2}
      height={STRIP_ROW + 4}
    />
  );
}

export function BatchStrip({
  rows,
  symbolOf,
  label,
}: {
  rows: readonly BatchRow[];
  /** The name beside a gene (its symbol), where the names have come. */
  symbolOf: (gene: string) => string | undefined;
  /** The strip's accessible name. */
  label: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
  const vocabulary = useVocabulary();
  const phone = usePhone();
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const layout = useMemo(() => stripLayout(rows.length, width, dpr), [rows.length, width, dpr]);
  const kinds = useMemo(() => rows.map(stripKind), [rows]);
  const lit = useLitKey();
  const litCells = useMemo(
    () => (lit === null ? [] : rows.filter((r) => litKey(r.result.query_id) === lit).map((r) => r.index)),
    [lit, rows],
  );
  const pointer = useHover<number>();
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const shown = pointer.hover ?? (focused ? active : null);
  const dismiss = useDismiss(shown !== null);
  const drawing = useRef<HTMLDivElement>(null);
  useDrawAlong(drawing, answerKey(rows[0]?.result), 320);
  // The pointer is read on the whole drawing, its padding included (a 44 px target on a phone), as a place on the
  // svg: above or below the strip it names the cell of the nearest row.
  const svg = useRef<SVGSVGElement>(null);
  const at = (event: MouseEvent<HTMLDivElement>) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return null;
    const y = Math.min(Math.max(event.clientY - box.top, 0), Math.max(0, layout.height - 1));
    return cellAt(layout, rows.length, event.clientX - box.left, y);
  };
  const point = (index: number | null) => {
    if (index === null) return;
    if (pointer.hover !== index) {
      pointer.enter(index);
      dismiss.reset();
      const id = rows[index]?.result.query_id;
      if (id) light(id);
    }
  };
  const move = (index: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, index));
    setActive(next);
    pointer.drop();
    dismiss.reset();
    const id = rows[next]?.result.query_id;
    if (id) light(id);
  };
  const onKey = (event: KeyboardEvent) => {
    const step = layout.rows > 1 ? layout.perRow : Math.max(1, Math.round(rows.length / 10));
    const keys: Record<string, () => void> = {
      ArrowRight: () => {
        move(active + 1);
      },
      ArrowLeft: () => {
        move(active - 1);
      },
      ArrowDown: () => {
        move(active + step);
      },
      ArrowUp: () => {
        move(active - step);
      },
      Home: () => {
        move(0);
      },
      End: () => {
        move(rows.length - 1);
      },
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };
  const note = shown === null || dismiss.dismissed ? null : rows[shown];
  const noteBox = shown === null ? null : cellBox(layout, shown);
  return (
    <div className="strip" ref={ref}>
      <div
        className="strip__drawing"
        ref={drawing}
        role="slider"
        aria-roledescription="strip"
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={rows.length}
        aria-valuenow={active + 1}
        aria-valuetext={rows[active] ? cellText(rows[active], symbolOf, vocabulary) : undefined}
        tabIndex={0}
        onFocus={() => {
          setFocused(true);
          dismiss.reset();
        }}
        onBlur={() => {
          setFocused(false);
          const id = rows[active]?.result.query_id;
          if (id) unlight(id);
        }}
        onKeyDown={onKey}
        onPointerMove={(event) => {
          point(at(event));
        }}
        onPointerLeave={() => {
          const id = pointer.hover === null ? null : rows[pointer.hover]?.result.query_id;
          pointer.leave();
          if (id) unlight(id);
        }}
        onClick={(event) => {
          // A touch shows the cell's note, as pointing does; a press opens nothing.
          point(at(event));
        }}
      >
        <svg
          ref={svg}
          className="strip__svg"
          width={width}
          height={layout.height}
          viewBox={`0 0 ${String(width)} ${String(layout.height)}`}
          aria-hidden="true"
          focusable="false"
        >
          <Cells kinds={kinds} layout={layout} dpr={dpr} />
          {litCells.slice(0, 40).map((i) => (
            <Ring key={`lit-${String(i)}`} layout={layout} index={i} className="strip__lit" />
          ))}
          {focused ? <Ring layout={layout} index={active} className="fig-focus strip__focus" /> : null}
        </svg>
      </div>
      {note && noteBox ? (
        <FigureNote
          x={noteBox.x + noteBox.width / 2}
          y={(phone ? PHONE_PAD : PAD) + layout.height + 8}
          width={width}
          pointer={pointer.note}
        >
          <CellNote row={note} symbolOf={symbolOf} />
        </FigureNote>
      ) : null}
    </div>
  );
}

function CellNote({ row, symbolOf }: { row: BatchRow; symbolOf: (gene: string) => string | undefined }) {
  const vocabulary = useVocabulary();
  const answer = answerWords(row, symbolOf);
  const kinds = warningKinds(row.notes);
  return (
    <>
      <span className="fig-note__title">
        <span className="fig-note__quiet">#{row.index + 1}</span> <Mono>{row.result.query_id}</Mono>
      </span>
      <span>
        {capitalized(titleOf(vocabulary, "statuses", row.result.status))}
        {answer ? (
          <>
            {" · "}
            <Mono>{answer}</Mono>
          </>
        ) : null}
      </span>
      {kinds.map(({ code, count }) => (
        <span key={code} className="strip__note-caution">
          <EvidenceGlyph tone="warning" /> {titleOf(vocabulary, "notes", code)}
          {timesOf(count)}
        </span>
      ))}
    </>
  );
}

/** A cell's mark for the Key and the counts (the strip's own mark on a short stretch of its thread). */
export function CellSwatch({ kind }: { kind: CellKind }) {
  const width = 14;
  const centre = width / 2;
  return (
    <svg
      className="strip__swatch"
      width={width}
      height={STRIP_ROW}
      viewBox={`0 0 ${String(width)} ${String(STRIP_ROW)}`}
      aria-hidden="true"
    >
      {kind === "none" ? null : <path className="strip__thread" d={`M0 ${String(STRIP_ROW - 0.5)}H${String(width)}`} />}
      {kind === "answer" ? null : (
        <Tick
          kind={kind}
          x={centre - (kind === "none" ? 0.5 : kind === "tie" ? 1.5 : TICK_WIDTH / 2)}
          width={kind === "none" ? 1 : kind === "tie" ? 3 : TICK_WIDTH}
          y={0}
          ring={centre}
        />
      )}
    </svg>
  );
}
