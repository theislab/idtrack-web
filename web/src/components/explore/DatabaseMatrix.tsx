// What a conversion to each release can end in: one row per database, one column per release, a mark where the
// release's final databases include the database; the assembly bands behind the columns. The matrix is one tab stop:
// the arrow keys move from cell to cell (Home and End along a row), and the cell's value is announced and shown; the
// pointer shows the same note. Every row leads on: its name opens Convert set to end in that database (at its last
// release), and Enter or a press on a marked cell opens Convert set to end in it at that release. The databases of
// every release are folded into one row whose name is its own control ("23 databases at every release"): a press
// shows their rows. While its request is answered (`waiting`) the matrix holds its room, drawn empty, from the shape
// the graph's description gives (lib/explore/databaseMatrix.ts, `matrixPlaceholder`).
import { useCallback, useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { convertHref } from "../../lib/convertParameters";
import { databaseLabel } from "../../lib/databases";
import { navigate } from "../../lib/router";
import type { DatabaseMatrix as Matrix } from "../../lib/explore/databaseMatrix";
import { runs } from "../../lib/explore/runs";
import { releaseRanges } from "../../lib/numbers";
import { assemblyBands, releaseScale } from "../figure/releases";
import { Bands, ReleaseTicks } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { useWidth } from "../figure/useWidth";
import { Button, Link } from "../ui";

const HEAD = 34;
const FOOT = 30;
/** Below this width the matrix is drawn in one column, each database named above its row, so that every release
 *  fits the screen (no sideways scroll). */
const STACKED = 640;

/** A conversion set to end in a database at a release (no identifier yet: the form waits for one). */
function intoHref(organism: string, name: string, release: number): string {
  return convertHref(organism, {
    identifier: "",
    fromRelease: null,
    toRelease: release,
    finalDatabase: name,
    fromDatabase: null,
    allowBridges: true,
    explain: true,
  });
}

/** The rows' names beside the matrix (a wide screen): each a link to Convert into it, the pointer's way (the list for
 *  screen readers holds the same links, in the reading order); the folded row's name is its own press. */
function MatrixLabels({
  matrix,
  organism,
  row,
  shownRow,
  foldRow,
  waiting,
  label,
  unfold,
}: {
  matrix: Matrix;
  organism: string;
  row: number;
  shownRow: number | null;
  foldRow: number;
  waiting: boolean;
  label: (i: number, name: string) => string;
  unfold: ReactNode;
}) {
  return (
    <ul className="dbm__labels" style={{ paddingTop: HEAD }}>
      {matrix.databases.map((d, i) => {
        const href = d.releases.length ? intoHref(organism, d.name, Math.max(...d.releases)) : null;
        return (
          <li
            key={d.name}
            aria-hidden={i === foldRow && !waiting ? undefined : true}
            style={{ height: row }}
            className={`${shownRow === i ? "dbm__label--on" : ""}${i === matrix.partial && i > 0 ? " dbm__label--every" : ""}`}
          >
            {waiting ? null : i === foldRow ? (
              unfold
            ) : href ? (
              <a
                href={href}
                className="dbm__link"
                tabIndex={-1}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(href);
                }}
              >
                {label(i, d.name)}
              </a>
            ) : (
              label(i, d.name)
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What a cell of the matrix says: the database and the release, whether a conversion to it can end there, the
 *  releases it can, and where the cell leads. */
function CellNote({
  db,
  release,
  can,
  opens,
}: {
  db: Matrix["databases"][number];
  release: number;
  can: boolean;
  /** The row is a database of its own (not the folded row), so a press on a marked cell opens Convert into it. */
  opens: boolean;
}) {
  return (
    <>
      <p className="fig-note__title">
        {databaseLabel(db.name)} · release {release}
      </p>
      <p>{can ? "A conversion to this release can end in it." : "A conversion to this release cannot end in it."}</p>
      <p className="fig-note__quiet">
        Releases <span className="mono">{releaseRanges(db.releases)}</span>
        {db.form ? ` · through the ${db.form}` : ""}
      </p>
      {opens && can ? <p className="fig-note__quiet">Enter or a press: Convert into it at this release</p> : null}
    </>
  );
}

/** The matrix with the databases of every release folded into one row (where there are some, and others), and
 *  whether they are. */
function useFolded(full: Matrix) {
  const every = full.databases.length - full.partial;
  const foldable = full.partial > 0 && every > 1;
  const [unfolded, setUnfolded] = useState(false);
  const folded = foldable && !unfolded;
  const sample = full.databases[full.partial];
  const matrix = useMemo(
    () =>
      folded && sample
        ? {
            ...full,
            databases: [
              ...full.databases.slice(0, full.partial),
              { ...sample, name: `${String(every)} databases at every release`, form: null },
            ],
          }
        : full,
    [full, folded, every, sample],
  );
  return { matrix, every, foldable, folded, unfolded, setUnfolded };
}

/** The matrix for assistive technology: one database a line, its releases, a link to Convert into it. */
function MatrixList({ matrix, organism }: { matrix: Matrix; organism: string }) {
  return (
    <ul className="visually-hidden" aria-label="The matrix, one database a line">
      {matrix.databases.map((d) => (
        <li key={d.name}>
          {d.releases.length ? (
            <Link to={intoHref(organism, d.name, Math.max(...d.releases))}>{databaseLabel(d.name)}</Link>
          ) : (
            databaseLabel(d.name)
          )}
          : releases {releaseRanges(d.releases)}
        </li>
      ))}
    </ul>
  );
}

/** The matrix's width before it is measured: the window's, less the page's edges. */
const firstGuess = () => (typeof window === "undefined" ? 900 : Math.max(0, window.innerWidth - 32));

export function DatabaseMatrix({
  matrix: full,
  description,
  waiting = false,
}: {
  matrix: Matrix;
  description: GraphDescription;
  /** Drawn empty, holding its room, until the api's rows come. */
  waiting?: boolean;
}) {
  // The databases of every release repeat one fact: folded into one band under the rows that differ, shown on request.
  const { matrix, every, foldable, folded, unfolded, setUnfolded } = useFolded(full);
  const { ref, width: viewport } = useWidth<HTMLDivElement>(900);
  // Until its frame is measured, the matrix takes the window's width less the page's edges for its own, so that the
  // first frame painted is already laid out as a phone's or a wide screen's.
  const { ref: outerRef, width: outerWidth } = useWidth<HTMLDivElement>(firstGuess());
  const stacked = outerWidth < STACKED;
  const ROW = stacked ? 30 : 20;
  const releases = matrix.releases;
  const first = releases[0] ?? 0;
  const last = releases[releases.length - 1] ?? 0;
  const columns = last - first + 1;
  const room = stacked ? outerWidth : viewport;
  const cell = stacked ? (room - 8) / Math.max(1, columns) : Math.max(9, Math.floor((room - 8) / Math.max(1, columns)));
  const width = columns * cell + 8;
  const height = HEAD + matrix.databases.length * ROW + FOOT;
  /** The centre of a row's strip. */
  const stripY = (i: number) => HEAD + i * ROW + (stacked ? 21 : ROW / 2);
  const scale = releaseScale(releases, 4, 4 + columns * cell);
  const bands = assemblyBands(description);
  const sets = useMemo(() => matrix.databases.map((d) => new Set(d.releases)), [matrix]);
  const [active, setActive] = useState<{ row: number; col: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);
  const [scrolled, setScrolled] = useState(0);
  const shown = hover ?? (focused ? (active ?? { row: 0, col: 0 }) : null);

  const words = useCallback(
    (row: number, col: number) => {
      const db = matrix.databases[row];
      const release = first + col;
      if (!db) return "";
      const can = sets[row]?.has(release) ?? false;
      return `${databaseLabel(db.name)} at release ${release}: ${can ? "a conversion to this release can end in it" : "not a database a conversion to this release can end in"}`;
    },
    [matrix, sets, first],
  );

  const into = (name: string, release: number) => intoHref(description.organism, name, release);
  // The row a database is: one of the matrix's own (the folded row of every release's databases is none).
  const real = (row: number) => !(folded && row === matrix.databases.length - 1);
  const open = (cell: { row: number; col: number }) => {
    const db = matrix.databases[cell.row];
    const release = first + cell.col;
    if (db && real(cell.row) && sets[cell.row]?.has(release)) navigate(into(db.name, release));
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const at = active ?? { row: 0, col: 0 };
    if (event.key === "Enter") {
      event.preventDefault();
      open(at);
      return;
    }
    const rows = matrix.databases.length;
    const moves: Record<string, () => { row: number; col: number }> = {
      ArrowRight: () => ({ row: at.row, col: Math.min(columns - 1, at.col + 1) }),
      ArrowLeft: () => ({ row: at.row, col: Math.max(0, at.col - 1) }),
      ArrowDown: () => ({ row: Math.min(rows - 1, at.row + 1), col: at.col }),
      ArrowUp: () => ({ row: Math.max(0, at.row - 1), col: at.col }),
      Home: () => ({ row: at.row, col: 0 }),
      End: () => ({ row: at.row, col: columns - 1 }),
      PageDown: () => ({ row: rows - 1, col: at.col }),
      PageUp: () => ({ row: 0, col: at.col }),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setHover(null);
    const next = move();
    setActive(next);
    // Keep the cell in view in a matrix that scrolls sideways.
    const frame = ref.current;
    if (frame) {
      const x = scale.x(first + next.col);
      if (x < frame.scrollLeft + 20) frame.scrollLeft = x - 40;
      else if (x > frame.scrollLeft + frame.clientWidth - 20) frame.scrollLeft = x - frame.clientWidth + 40;
    }
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const col = Math.floor((x - 4) / cell);
    const row = Math.floor((y - HEAD) / ROW);
    if (col < 0 || col >= columns || row < 0 || row >= matrix.databases.length) setHover(null);
    else if (hover?.row !== row || hover.col !== col) setHover({ row, col });
  };

  const shownDb = shown ? matrix.databases[shown.row] : undefined;
  const noteX = shown ? scale.x(first + shown.col) - scrolled : 0;

  const label = (i: number, name: string) =>
    waiting ? "" : folded && i === matrix.databases.length - 1 ? name : databaseLabel(name);
  // The folded row's name is the press that shows its rows.
  const foldRow = folded ? matrix.databases.length - 1 : -1;
  const unfold = (
    <button
      type="button"
      className="dbm__unfold"
      aria-expanded={false}
      onClick={() => {
        setUnfolded(true);
      }}
    >
      {every} databases at every release
    </button>
  );
  return (
    <>
      <div className={`dbm fig${stacked ? " dbm--stacked" : ""}`} ref={outerRef}>
        {stacked ? null : (
          <MatrixLabels
            matrix={matrix}
            organism={description.organism}
            row={ROW}
            shownRow={shown?.row ?? null}
            foldRow={foldRow}
            waiting={waiting}
            label={label}
            unfold={unfold}
          />
        )}
        <div className="dbm__frame-outer">
          <div
            className="dbm__frame"
            ref={ref}
            onScroll={(e) => {
              setScrolled(e.currentTarget.scrollLeft);
            }}
          >
            <svg
              width={width}
              height={height}
              tabIndex={waiting ? -1 : 0}
              aria-hidden={waiting ? true : undefined}
              role="group"
              aria-label={`Release by database: ${matrix.databases.length} databases, releases ${first} to ${last}. Arrow keys move from cell to cell.`}
              className="dbm__svg"
              onKeyDown={onKeyDown}
              onFocus={() => {
                setFocused(true);
              }}
              onBlur={() => {
                setFocused(false);
              }}
              onPointerMove={onPointerMove}
              onPointerDown={onPointerMove}
              onClick={() => {
                if (hover) open(hover);
              }}
              onPointerLeave={() => {
                setHover(null);
              }}
            >
              <Bands bands={bands} scale={scale} top={0} bottom={height - FOOT + 4} labelY={13} outerY={27} />
              {matrix.databases.map((d, i) => (
                <g key={d.name}>
                  {i % 2 === 0 ? (
                    <rect
                      x={scale.x0}
                      y={HEAD + i * ROW}
                      width={scale.x1 - scale.x0}
                      height={ROW}
                      className="dbm__zebra"
                    />
                  ) : null}
                  {runs(d.releases).map(([a, b]) => (
                    // A run of releases is a thread of the path's weight (3 px), never a bar.
                    <line
                      key={a}
                      x1={scale.x(a - 0.5) + 0.5}
                      x2={scale.x(a - 0.5) + 0.5 + Math.max(1, scale.x(b + 0.5) - scale.x(a - 0.5) - 1)}
                      y1={stripY(i)}
                      y2={stripY(i)}
                      className="dbm__run"
                    />
                  ))}
                  {stacked && i !== foldRow ? (
                    <text
                      x={scale.x0}
                      y={HEAD + i * ROW + 13}
                      className={`fig-text fig-text--sans dbm__name${shown?.row === i ? " dbm__name--on" : ""}`}
                    >
                      {label(i, d.name)}
                    </text>
                  ) : null}
                </g>
              ))}
              {matrix.partial > 0 && matrix.partial < matrix.databases.length ? (
                <line
                  x1={scale.x0}
                  x2={scale.x1}
                  y1={HEAD + matrix.partial * ROW}
                  y2={HEAD + matrix.partial * ROW}
                  className="dbm__divide"
                />
              ) : null}
              {/* The end labels inside the svg with 3 px to spare: a browser whose digits are wider than measured still
                  draws them within the frame. */}
              <ReleaseTicks scale={scale} y={height - FOOT + 4} releases={releases} bounds={[1, width - 3]} />
              {shown ? (
                <rect
                  x={scale.x(first + shown.col - 0.5)}
                  y={HEAD + shown.row * ROW + 1}
                  width={cell}
                  height={ROW - 2}
                  className="dbm__focus"
                  aria-hidden="true"
                />
              ) : null}
            </svg>
          </div>
          {stacked && foldRow >= 0 && !waiting ? (
            <span className="dbm__unfold-place" style={{ top: HEAD + foldRow * ROW }}>
              {unfold}
            </span>
          ) : null}
          {shown && shownDb ? (
            <FigureNote x={noteX} y={HEAD + shown.row * ROW + ROW + 4} width={Math.min(viewport, width)}>
              <CellNote
                db={shownDb}
                release={first + shown.col}
                can={sets[shown.row]?.has(first + shown.col) ?? false}
                opens={real(shown.row)}
              />
            </FigureNote>
          ) : null}
        </div>
        <p className="visually-hidden" aria-live="polite">
          {focused && active && !hover ? words(active.row, active.col) : ""}
        </p>
        {waiting ? null : <MatrixList matrix={full} organism={description.organism} />}
      </div>
      {foldable && unfolded ? (
        <p className="dbm__fold">
          <Button
            variant="quiet"
            onClick={() => {
              setUnfolded(false);
            }}
          >
            Fold the {every} databases of every release into one row
          </Button>
        </p>
      ) : null}
    </>
  );
}
