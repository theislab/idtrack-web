// The list's strip (DESIGN.md, "The batch and the names"; lib/batchStrip.ts): one cell for each identifier, in the
// order of the list, the table's map. Quiet ink for an answer, the warning ink raised for an answer with a caution, an
// outline for a tie, an open dot in the danger ink where there is no answer: the eye goes only to what needs care.
// Pointing at a cell names its identifier, status and answer; a press brings its row into view and opens it. One tab
// stop: the arrow keys move along the cells, Enter opens the row, Escape hides the note. The row under the pointer in
// the table lights its cell (lib/lit.ts). The cells are uncovered from left to right once, as the answer arrives.
import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import {
  answerWords,
  cellAt,
  cellBox,
  stripKind,
  cellText,
  stripLayout,
  stripRuns,
  STRIP_ROW,
  type CellKind,
} from "../lib/batchStrip";
import type { BatchRow } from "../lib/batchTable";
import { useDrawAlong } from "../lib/drawAlong";
import { light, litKey, unlight, useLitKey } from "../lib/lit";
import { statusTitle } from "../lib/vocabulary";
import { FigureNote } from "./figure/FigureNote";
import { useDismiss, useHover } from "./figure/roving";
import { useWidth } from "./figure/useWidth";
import { Mono } from "./ui";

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

function Mark({ kind, x, width, y }: { kind: CellKind; x: number; width: number; y: number }) {
  const base = y + STRIP_ROW;
  if (kind === "answer")
    return <line className="strip__answer" x1={x} x2={x + width} y1={base - 1.5} y2={base - 1.5} />;
  if (kind === "care") return <rect className="strip__care" x={x} y={base - 9} width={width} height={9} />;
  if (kind === "tie")
    return <rect className="strip__tie" x={x + 0.5} y={base - 8.5} width={Math.max(0.5, width - 1)} height={8} />;
  return <circle className="strip__none" cx={x + width / 2} cy={base - 1.5} r={1.5} />;
}

/** The marks of the cells: neighbours of one kind as one mark where the cells stand without a gap; an open dot for
 *  each identifier without an answer. */
function Cells({ kinds, layout }: { kinds: readonly CellKind[]; layout: ReturnType<typeof stripLayout> }) {
  const runs = useMemo(() => stripRuns(kinds, layout), [kinds, layout]);
  return (
    <g className="strip__cells">
      {runs.map((run) => {
        const y = run.row * (STRIP_ROW + 4);
        if (run.kind !== "none")
          return (
            <g key={run.from} data-from={run.from} data-to={run.to} data-kind={run.kind}>
              <Mark kind={run.kind} x={run.x} width={run.width} y={y} />
            </g>
          );
        const dots: ReactNode[] = [];
        for (let i = run.from; i <= run.to; i++) {
          const box = cellBox(layout, i);
          dots.push(<Mark key={i} kind="none" x={box.x} width={box.width} y={box.y} />);
        }
        return (
          <g key={run.from} data-from={run.from} data-to={run.to} data-kind="none">
            {dots}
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
  onOpen,
  label,
}: {
  rows: readonly BatchRow[];
  /** The name beside a gene (its symbol), where the names have come. */
  symbolOf: (gene: string) => string | undefined;
  /** Bring the row into view and open it. */
  onOpen: (index: number) => void;
  /** The strip's accessible name. */
  label: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(960);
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
  const at = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return cellAt(layout, rows.length, event.clientX - box.left, event.clientY - box.top);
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
      Enter: () => {
        onOpen(active);
      },
      " ": () => {
        onOpen(active);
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
        aria-valuetext={rows[active] ? cellText(rows[active], symbolOf) : undefined}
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
      >
        <svg
          className="strip__svg"
          width={width}
          height={layout.height}
          viewBox={`0 0 ${String(width)} ${String(layout.height)}`}
          aria-hidden="true"
          focusable="false"
          onPointerMove={(event) => {
            point(at(event));
          }}
          onPointerLeave={() => {
            const id = pointer.hover === null ? null : rows[pointer.hover]?.result.query_id;
            pointer.leave();
            if (id) unlight(id);
          }}
          onClick={(event) => {
            const index = at(event);
            if (index === null) return;
            // A first tap on a touch screen shows the cell; a second opens its row.
            if (event.nativeEvent instanceof globalThis.PointerEvent && event.nativeEvent.pointerType === "touch") {
              if (pointer.hover !== index) {
                point(index);
                return;
              }
            }
            setActive(index);
            onOpen(index);
          }}
        >
          <Cells kinds={kinds} layout={layout} />
          {litCells.slice(0, 40).map((i) => (
            <Ring key={`lit-${String(i)}`} layout={layout} index={i} className="strip__lit" />
          ))}
          {focused ? <Ring layout={layout} index={active} className="fig-focus strip__focus" /> : null}
        </svg>
      </div>
      {note && noteBox ? (
        <FigureNote x={noteBox.x + noteBox.width / 2} y={layout.height + 8} width={width} pointer={pointer.note}>
          <CellNote row={note} symbolOf={symbolOf} />
        </FigureNote>
      ) : null}
    </div>
  );
}

function CellNote({ row, symbolOf }: { row: BatchRow; symbolOf: (gene: string) => string | undefined }) {
  const answer = answerWords(row, symbolOf);
  const cautions = row.evidence.filter((m) => m.tone === "caution");
  return (
    <>
      <span className="fig-note__title">
        <span className="fig-note__quiet">#{row.index + 1}</span> <Mono>{row.result.query_id}</Mono>
      </span>
      <span>
        {statusTitle(row.result.status)}
        {answer ? (
          <>
            {" · "}
            <Mono>{answer}</Mono>
          </>
        ) : null}
      </span>
      {cautions.map((m) => (
        <span key={m.label} className="strip__note-caution">
          <span aria-hidden="true">▲ </span>
          {m.label}
        </span>
      ))}
    </>
  );
}

/** A cell's mark for the Key (the strip's own mark). */
export function CellSwatch({ kind }: { kind: CellKind }) {
  return (
    <svg
      className="strip__swatch"
      width={18}
      height={STRIP_ROW}
      viewBox={`0 0 18 ${String(STRIP_ROW)}`}
      aria-hidden="true"
    >
      <Mark kind={kind} x={kind === "none" ? 6 : 2} width={kind === "none" ? 6 : 14} y={0} />
    </svg>
  );
}
