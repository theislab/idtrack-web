// An organism's History tab, its first view: the graph's lineage field (`GET /organisms/{organism}/lineages`,
// laid out in the page's worker, lib/explore/lineageLoad.ts, and drawn by components/explore/field.ts),
// here to be read: every line one gene id of whole families over the releases at which a version of it is active, a
// tick at each new version, a curve for each history edge between rows, a knot where a split or merge meets. The field is built once per answer (the
// request's state is stable from one render to the next) and its tab keeps it drawn while another tab is shown. It is
// a plate: over the drawing its tools (Find an id; the View menu) and the readout, which reads the line pointed at, in
// focus or found (its id, its words and a link that converts it); the field itself takes no press. An id can be found by
// name, and the address's `?id=` lifts it at once. An SVG over the canvas holds the keyboard's focus: the arrow keys
// move along a line's releases (← →) and between the lines of a release (↑ ↓), Home and End to the line's first and
// last release, + and − zoom. Under the drawing its own release rule with its row of years. Every value is the api's.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { GraphDescription } from "../../api/types";
import { convertHref, plainConversion } from "../../lib/convertParameters";
import { idAt, layoutLineages, runsOf, stableName, type LineageLayout } from "../../lib/explore/lineageLayout";
import { api, ApiError } from "../../api/client";
import { useLineageLayout } from "../../lib/explore/useLineageLayout";
import {
  familyDrawing,
  AXIS_ROOM,
  idsStarting,
  keyMove,
  LEAST_SPAN,
  linePath,
  lineWords,
  moveView,
  releaseFor,
  viewFrame,
  type Picked,
} from "../../lib/explore/lineageView";
import { groupedInteger } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { href, navigate, useViewName } from "../../lib/router";
import { fieldKey } from "./fieldKey";
import { deviceRatio, readInks, reducedMotion, watchTheme, watchVisible, type Inks, type Rgb } from "../figure/canvas";
import {
  createField,
  fieldAt,
  fieldCounts,
  LINES_DRAWN,
  placeOf,
  fansWords,
  type Field,
  type FieldFrame,
} from "./field";
import { Bands, ReleaseTicks } from "../figure/axis";
import { Plate } from "../figure/Plate";
import { assemblyBands, type ReleaseScale } from "../figure/releases";
import { useYearRow, YEAR_ROW } from "../../lib/useYearRow";
import { ErrorPanel } from "../ErrorPanel";
import { Button, Link, Mono, Skeleton } from "../ui";
import { Menu } from "../v2/Menu";

/** The theme's inks (components/figure/canvas.ts); in the light theme the version grains (the history hue) are set a
 *  step toward the paper, so that the columns of grains of a busy release do not read as a grid over the lines. */
function inks(element: Element): Inks {
  const read = readInks(element);
  if (read.dark) return read;
  return { ...read, history: read.history.map((c, i) => c + ((read.paper[i] ?? 1) - c) * 0.35) as Rgb };
}

export function LineageField({
  description,
  id = null,
  release = null,
}: {
  description: GraphDescription;
  /** An id to lift at once (the address's `?id=`), at `release` where it is active there. */
  id?: string | null;
  release?: number | null;
}) {
  const bands = useMemo(() => assemblyBands(description), [description]);
  const answer = useLineageLayout(description);
  if (answer.state === "failed")
    return <ErrorPanel error={answer.error} onRetry={answer.retry} context="The lineages of this graph" level={3} />;
  if (answer.state !== "done") return <FieldReserve />;
  return (
    <FieldView description={description} layout={answer.answer.data} bands={bands} asked={id} askedRelease={release} />
  );
}

/** The field's room while its layout comes, in the plate's own parts: its tools' line and its readout, its box (the
 *  same height, by the same rule), its rule and its signature line, so that nothing below moves when it is drawn. */
function FieldReserve() {
  const named = useViewName("field");
  return (
    <figure className="plate lineage-field lineage-field--reserve" aria-busy="true">
      <p className="visually-hidden">The lineages of this graph are being laid out.</p>
      <div className="plate__controls" aria-hidden="true">
        <div className="lineage-field__tools">
          <Skeleton width="12rem" height={40} />
        </div>
        <p className="lineage-field__readout">&nbsp;</p>
      </div>
      <div className="plate__drawing">
        <div className="lineage-field__box" aria-hidden="true" ref={named} />
      </div>
      <div className="plate__rule">
        <FieldRuleRoom />
      </div>
      <p className="plate__sign" aria-hidden="true">
        &nbsp;
      </p>
    </figure>
  );
}

/** A family the field does not draw, asked of the api by one of its ids (`GET …/lineages?id=`) and laid out alone,
 *  for the band above the field. */
async function loadFamily(organism: string, id: string, signal: AbortSignal) {
  const answer = await api.lineageOf(organism, stableName(id), { signal });
  return layoutLineages(answer.data);
}

/** An id of the layout by its name, with or without its version, in any letter case (-1: not drawn). */
function idIndex(layout: LineageLayout, name: string): number {
  const wanted = stableName(name);
  if (!wanted) return -1;
  return layout.ids.findIndex((x) => x.toUpperCase() === wanted);
}

/** An id picked at a release: the release given where the id is active there, else its last release. */
function pickAt(layout: LineageLayout, id: number, release: number | null): Picked {
  const k = release === null ? -1 : layout.releases.indexOf(release);
  const n = layout.releases.length;
  if (k >= 0 && !Number.isNaN(layout.y[id * n + k] ?? Number.NaN)) return { id, k };
  const runs = runsOf(layout, id);
  const last = runs[runs.length - 1]?.[1];
  return { id, k: Math.max(0, last === undefined ? n - 1 : layout.releases.indexOf(last)) };
}

/** The id lifted, held outside the figure's state: the pointer's every move changes it, and only what shows it (the
 *  canvas, the picked line over it, the readout) is drawn again, never the whole figure. */
interface PickedStore {
  get: () => Picked | null;
  set: (next: Picked | null) => void;
  subscribe: (listener: () => void) => () => void;
}

function pickedStore(initial: Picked | null): PickedStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      if (next?.id === current?.id && next?.k === current?.k) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The id lifted, read where it is shown. */
function usePicked(store: PickedStore): Picked | null {
  return useSyncExternalStore(store.subscribe, store.get);
}

/** The picked line and its family, over the canvas for the keyboard's focus and the pointer. */
function PickedMarks({
  store,
  layout,
  frame,
  width,
}: {
  store: PickedStore;
  layout: LineageLayout;
  frame: FieldFrame;
  width: number;
}) {
  const picked = usePicked(store);
  if (!picked) return null;
  const overlay = linePath(layout, picked, frame);
  return (
    <>
      <FamilyLit layout={layout} id={picked.id} frame={frame} width={width} />
      <path d={overlay.d} className="lineage-field__halo" />
      <path d={overlay.d} className="lineage-field__line" />
      <circle cx={overlay.at.x} cy={overlay.at.y} r={4.5} className="lineage-field__at" />
    </>
  );
}

/** The readout under the field: the id lifted with its words and the way to convert it, else `otherwise`. */
function PickedReadout({
  store,
  layout,
  organism,
  id,
  otherwise,
}: {
  store: PickedStore;
  layout: LineageLayout;
  organism: string;
  id: string;
  otherwise: ReactNode;
}) {
  const picked = usePicked(store);
  const pickedId = picked ? (layout.ids[picked.id] ?? "") : "";
  return (
    <p className="lineage-field__readout" id={id} aria-live="polite">
      {picked ? (
        <>
          <Mono strong>{pickedId}</Mono> <span className="lineage-field__words">{lineWords(layout, picked.id)}</span>{" "}
          <Link
            to={convertHref(organism, {
              ...plainConversion(pickedId),
              fromRelease: releaseFor(layout, picked.id, picked.k),
            })}
            className="lineage-field__open"
          >
            Convert it from release {releaseFor(layout, picked.id, picked.k)}
          </Link>
          <span className="visually-hidden">; at release {layout.releases[picked.k] ?? 0}</span>
        </>
      ) : (
        otherwise
      )}
    </p>
  );
}

function FieldView({
  description,
  layout,
  bands,
  asked,
  askedRelease,
}: {
  description: GraphDescription;
  layout: LineageLayout;
  bands: ReturnType<typeof assemblyBands>;
  asked: string | null;
  askedRelease: number | null;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement | null>(null);
  // The field is the strip's, carried in by the view transition (`field`) when the History tab is chosen.
  const fieldName = useViewName("field");
  const field = useRef<Field | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<[number, number]>([0, 1]);
  const viewNow = useRef(view);
  // Whether the renderer has been placed and inked (it is inked only once placed).
  const placed = useRef(false);
  useEffect(() => {
    viewNow.current = view;
  }, [view]);
  // The id the address names, lifted at once where it is drawn.
  const askedIndex = asked === null ? -1 : idIndex(layout, asked);
  const [store] = useState(() => pickedStore(askedIndex >= 0 ? pickAt(layout, askedIndex, askedRelease) : null));
  const setPicked = store.set;
  const [found, setFound] = useState<{ name: string; drawn: boolean } | null>(() =>
    asked === null ? null : { name: asked, drawn: askedIndex >= 0 },
  );
  const [query, setQuery] = useState(asked ?? "");
  const touch = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  // Escape lets go of the line lifted (a pointer has no other way to drop it).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && store.get()) setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, setPicked]);
  const [mode, setMode] = useState<string | null>(null);
  const n = layout.releases.length;
  const frame = useMemo(() => (size ? viewFrame(size.width, size.height, view) : null), [size, view]);
  const organism = description.organism;
  // How many of its rows the field draws at this size (field.ts, `fieldCounts`), said in its More.
  const counts = useMemo(() => (frame ? fieldCounts(layout, frame) : null), [layout, frame]);
  // An id searched (or named by the address) that the field does not draw: its family, asked of the API, drawn above.
  const absent = useAbsentFamily(organism, found && !found.drawn ? found.name : null);
  const family = absent?.state === "found" ? absent.layout : null;

  // The renderer, made once per layout; its canvas is the box's first child.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const canvas = document.createElement("canvas");
    canvas.className = "lineage-field__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    // The renderer says when its canvas changes; the canvas it draws on may then be one of its own in this one's place.
    let made: Field | null = null;
    const changed = () => {
      if (!made) return;
      made.element.setAttribute("aria-hidden", "true");
      setMode(made.mode);
    };
    const f = createField(canvas, layout, { reduced: reducedMotion(), changed });
    made = f;
    f.element.setAttribute("aria-hidden", "true");
    field.current = f;
    setMode(f.mode);
    // Inked once it is placed (the still draws on the first ink it is given, in the place it then has): at once where
    // its box has a size, else when the box first has one (a field made while its tab is hidden).
    const room = element.getBoundingClientRect();
    if (room.width > 0 && room.height > 0) {
      f.resize(room.width, room.height, viewFrame(room.width, room.height, viewNow.current));
      f.setColours(inks(element));
      placed.current = true;
    } else placed.current = false;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((s) => (s?.width === width && s.height === height ? s : { width, height }));
    };
    measure();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(element);
    // It draws only while on screen and while the page is shown; a change of theme redraws it in the theme's inks.
    const stopVisible = watchVisible(element, (on) => {
      f.setRunning(on);
    });
    const stopTheme = watchTheme(() => {
      if (placed.current) f.setColours(inks(element));
    });
    return () => {
      stopTheme();
      stopVisible();
      resize?.disconnect();
      f.destroy();
      f.element.remove();
      field.current = null;
    };
  }, [layout]);

  // The frame follows the box and the view.
  useEffect(() => {
    if (!size || !frame || size.width <= 0 || size.height <= 0) return;
    field.current?.resize(size.width, size.height, frame);
    if (!placed.current && box.current) {
      field.current?.setColours(inks(box.current));
      placed.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the frame is a function of the size and the view
  }, [size, view]);

  // The family lifted is the one picked (by the pointer or the keyboard), told to the canvas as it changes.
  useEffect(() => {
    const tell = () => {
      const picked = store.get();
      if (!frame || !picked) {
        field.current?.setPointer(null, -1);
        return;
      }
      const y = layout.y[picked.id * n + picked.k];
      const point = placeOf(frame, n > 1 ? picked.k / (n - 1) : 0.5, Number.isNaN(y) || y === undefined ? 0 : y);
      field.current?.setPointer(point, picked.id);
    };
    tell();
    return store.subscribe(tell);
  }, [store, frame, layout, n]);

  const pick = (x: number, y: number): Picked | null => {
    if (!frame) return null;
    const at = fieldAt(frame, x, y);
    if (at.x < 0 || at.x > 1 || Math.abs(at.y) > 0.5) return null;
    const found = idAt(layout, at.x, at.y);
    return found < 0 ? null : { id: found, k: Math.round(at.x * (n - 1)) };
  };
  const local = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    return rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 0, y: 0 };
  };
  const zoom = (factor: number, at?: number) => {
    setView((v) => moveView(v, { factor, at }));
  };
  const pan = (direction: -1 | 1) => {
    setView((v) => moveView(v, { delta: (direction * (v[1] - v[0])) / 2 }));
  };
  const find = () => {
    const i = idIndex(layout, query);
    setFound({ name: query.trim(), drawn: i >= 0 });
    keepInAddress(query, i >= 0 ? releaseFor(layout, i, pickAt(layout, i, null).k) : null);
    // A miss drops what was lifted before, so the readout says of the id searched that it is not drawn, never another
    // id's words.
    if (i < 0) {
      setPicked(null);
      return;
    }
    const p = pickAt(layout, i, null);
    setPicked(p);
    const x = n > 1 ? p.k / (n - 1) : 0.5;
    if (x < view[0] || x > view[1]) setView((v) => moveView(v, { delta: x < v[0] ? x - v[0] : x - v[1] }));
  };

  // Pointing at a line (or a touch) lifts it and reads it in the readout over the field, whose link converts it; the
  // field takes no press, and the View menu moves the view. The line last pointed at stays lifted when the pointer
  // crosses the paper between lines or leaves the field, so the readout's link can be reached and pressed; another
  // line pointed at or Escape replaces it.
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    const p = local(event);
    const found = pick(p.x, p.y);
    if (found) setPicked(found);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return;
    const p = local(event);
    setPicked(pick(p.x, p.y));
  };

  // The keyboard: the arrow keys move between lines and along releases, + and − zoom.
  const column = (k: number) => layout.columns[k] ?? new Int32Array();
  const firstPick = (): Picked | null => {
    const k = Math.round(((view[0] + view[1]) / 2) * (n - 1));
    const c = column(k);
    const middle = c[Math.floor(c.length / 2)];
    return middle === undefined ? null : { id: middle, k };
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const current = store.get() ?? firstPick();
    if (!current) return;
    const at = n > 1 ? current.k / (n - 1) : 0.5;
    if (event.key === "+" || event.key === "=" || event.key === "-" || event.key === "_") {
      zoom(event.key === "+" || event.key === "=" ? 0.5 : 2, at);
      event.preventDefault();
      return;
    }
    const next = keyMove(layout, current, event.key);
    if (next === undefined) return;
    event.preventDefault();
    if (!next) return;
    setPicked(next);
    // The view follows the line out of it.
    const x = n > 1 ? next.k / (n - 1) : 0.5;
    if (x < view[0] || x > view[1]) setView((v) => moveView(v, { delta: x < v[0] ? x - v[0] : x - v[1] }));
  };

  // The releases in view: the words over the field and the rule under it read them from one function.
  const inView = frame && size ? releasesInView(layout, frame, size.width) : [];
  const shownFrom = inView[0] ?? layout.releases[Math.round(view[0] * (n - 1))] ?? 0;
  const shownTo = inView[inView.length - 1] ?? layout.releases[Math.round(view[1] * (n - 1))] ?? 0;
  const whole = view[0] <= 0 && view[1] >= 1;
  const last = description.releases[description.releases.length - 1];
  return (
    <Plate
      className="lineage-field"
      claim={
        <>
          {groupedInteger(counts?.drawn ?? layout.shown)} of the {groupedInteger(layout.genes)} gene ids of the{" "}
          <em>{organismName(organism)}</em> graph
          {counts && counts.every > 1 ? `, one row in ${groupedInteger(counts.every)}` : ""}
        </>
      }
      request={`GET /api/v1/organisms/${organism}/lineages`}
      legend={fieldKey({ ticks: (counts?.ticks ?? 0) > 0 })}
      more={
        <>
          Whole families of ids joined by Ensembl&apos;s edges, those of the showcase&apos;s journeys first, then others
          in a fixed order; they hold <Mono>{groupedInteger(layout.counts.versions)}</Mono> new versions and{" "}
          <Mono>{groupedInteger(layout.counts.edges)}</Mono> history edges to another id (
          <Mono>{groupedInteger(layout.counts.fans)}</Mono> where Ensembl&apos;s mapping fans out or in). A history edge
          between two rows is a curve in the lines&apos; ink; one that continues an id on its own row is a tick on the
          boundary; a split or a merge has one knot where its curves meet, on the id they leave or reach. A new version
          is ticked where the rows drawn stand 6 pixels apart or more.
          {counts && counts.fansDrawn < counts.fans ? ` ${fansWords(counts)}.` : ""} {LINES_DRAWN}
          {counts && counts.every > 1
            ? ` At this size one row in ${groupedInteger(counts.every)} is drawn: ${groupedInteger(counts.drawn)} of the ${groupedInteger(counts.shown)} ids.`
            : ""}{" "}
          These are Ensembl&apos;s edges, not IDTrack&apos;s reading of a path. The View menu moves along the releases;
          focus the field and use the arrow keys to move along a line and between lines, + and − to zoom.
        </>
      }
      rule={frame && size ? <FieldRule layout={layout} frame={frame} width={size.width} /> : <FieldRuleRoom />}
      controls={
        <>
          <div className="lineage-field__tools">
            <p className="lineage-field__view">
              Releases <Mono>{shownFrom}</Mono>–<Mono>{shownTo}</Mono>
              {whole ? null : <span className="muted"> of {`${layout.releases[0] ?? ""}–${last ?? ""}`}</span>}
            </p>
            <form
              className="lineage-field__find"
              role="search"
              aria-label="Find an id in the field"
              onSubmit={(event) => {
                event.preventDefault();
                find();
              }}
            >
              <input
                type="search"
                className="input lineage-field__find-input"
                aria-label="An id of this graph"
                placeholder="Find an id"
                spellCheck={false}
                autoComplete="off"
                enterKeyHint="search"
                list={`${id}-ids`}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
              <datalist id={`${id}-ids`}>
                {idsStarting(layout, query).map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              {/* A phone finds by its keyboard's search key: its first screen holds the tabs, the views and the field. */}
              <Button type="submit" className="lineage-field__find-button">
                Find
              </Button>
            </form>
            <Menu
              className="lineage-field__view-menu"
              label="View: earlier or later releases, closer or wider, every release"
              trigger={<>View</>}
            >
              {(close) => {
                const act = (f: () => void) => () => {
                  f();
                  close();
                };
                return (
                  <div className="lineage-field__views">
                    <button type="button" disabled={view[0] <= 1e-9} onClick={act(() => pan(-1))}>
                      Earlier releases
                    </button>
                    <button type="button" disabled={view[1] >= 1 - 1e-9} onClick={act(() => pan(1))}>
                      Later releases
                    </button>
                    <button
                      type="button"
                      disabled={view[1] - view[0] <= LEAST_SPAN + 1e-9}
                      onClick={act(() => zoom(0.5))}
                    >
                      Closer
                    </button>
                    <button type="button" disabled={whole} onClick={act(() => zoom(2))}>
                      Wider
                    </button>
                    <button type="button" disabled={whole} onClick={act(() => setView([0, 1]))}>
                      All releases
                    </button>
                  </div>
                );
              }}
            </Menu>
          </div>
          <PickedReadout
            store={store}
            layout={layout}
            organism={organism}
            id={`${id}-readout`}
            otherwise={
              found && !found.drawn && family ? (
                <FamilyWords family={family} name={found.name} organism={organism} shown={layout.shown} />
              ) : found && !found.drawn ? (
                <AbsentWords name={found.name} organism={organism} said={absent} />
              ) : touch ? (
                <span className="muted">Tap a line for its id and the way to convert it.</span>
              ) : (
                <span className="muted">Point at a line for its id and the way to convert it.</span>
              )
            }
          />
        </>
      }
    >
      {family && size ? <FamilyBand family={family} name={found?.name ?? ""} view={view} width={size.width} /> : null}
      <div
        className="lineage-field__box"
        ref={(element) => {
          box.current = element;
          const release = fieldName(element);
          return () => {
            release();
            box.current = null;
          };
        }}
        data-mode={mode ?? undefined}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {frame && size ? <FieldAxis layout={layout} bands={bands} frame={frame} width={size.width} /> : null}
        <svg
          className="lineage-field__focus"
          role="application"
          aria-roledescription="lineage field"
          aria-label={`The lineages of ${groupedInteger(layout.shown)} gene ids of the ${organismName(organism)} graph. Arrow keys move along a line and between lines; plus and minus zoom; the line in focus is read above the field, with its way to Convert.`}
          aria-describedby={`${id}-readout`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => {
            if (!store.get()) setPicked(firstPick());
          }}
          onBlur={(event) => {
            // What the keyboard lifted is let go when focus leaves the figure (not for its readout's link, which
            // converts it), unless the address names it.
            const to = event.relatedTarget;
            const figure = event.currentTarget.closest("figure");
            if (to instanceof Node && figure?.contains(to)) return;
            if (!new URLSearchParams(window.location.search).get("id")) setPicked(null);
          }}
        >
          {frame && size ? <PickedMarks store={store} layout={layout} frame={frame} width={size.width} /> : null}
        </svg>
      </div>
    </Plate>
  );
}

/** What the api said of an id the field does not draw: its family (`found`), that it is no gene id of the graph's
 *  history (`unknown`, the api's `unknown_identifier`), that it could not be asked (`failed`), or nothing yet. */
type AbsentFamily =
  { state: "waiting" } | { state: "found"; layout: LineageLayout } | { state: "unknown" } | { state: "failed" };

function useAbsentFamily(organism: string, name: string | null): AbsentFamily | null {
  const [got, setGot] = useState<{ name: string; said: AbsentFamily } | null>(null);
  useEffect(() => {
    if (!name) return;
    const control = new AbortController();
    loadFamily(organism, name, control.signal).then(
      (layout) => {
        setGot({
          name,
          said: idIndex(layout, name) >= 0 ? { state: "found", layout } : { state: "unknown" },
        });
      },
      (error: unknown) => {
        if (control.signal.aborted) return;
        const unknown = error instanceof ApiError && error.body.code === "unknown_identifier";
        setGot({ name, said: unknown ? { state: "unknown" } : { state: "failed" } });
      },
    );
    return () => {
      control.abort();
    };
  }, [organism, name]);
  if (!name) return null;
  return got?.name === name ? got.said : { state: "waiting" };
}

/** The address keeps the id found and its release (replacing the entry), so a reload or a shared link lifts it. */
function keepInAddress(name: string, release: number | null) {
  const search = new URLSearchParams(window.location.search);
  const id = stableName(name);
  navigate(
    href(window.location.pathname, {
      ...Object.fromEntries(search.entries()),
      tab: "history",
      id: id || null,
      release,
    }),
    { replace: true },
  );
}

/** The family of the id lifted, lit over the field: the rest of the field veiled to a fifth of its ink, the family's
 *  lines hairlines of one device pixel in full ink (no two within the row pitch), its edges curves, a knot of the event
 *  hue where a fan's curves meet (the picked line itself is drawn over them). */
function FamilyLit({
  layout,
  id,
  frame,
  width,
}: {
  layout: LineageLayout;
  id: number;
  frame: FieldFrame;
  width: number;
}) {
  const drawn = useMemo(() => familyDrawing(layout, id, frame), [layout, id, frame]);
  return (
    <g className="lineage-field__family" aria-hidden="true">
      {/* The veil lies over the lines alone: the assemblies' names over them and the release axis under them stay
          readable. */}
      <rect
        x={0}
        y={Math.max(0, frame.near.top - 4)}
        width={width}
        height={Math.max(0, frame.near.bottom + 12 - Math.max(0, frame.near.top - 4))}
        className="lineage-field__veil"
      />
      {drawn.edges.map((e, i) => (
        <path key={`e${i}`} d={e.d} className={`lineage-field__edge${e.fan ? " lineage-field__edge--fan" : ""}`} />
      ))}
      {drawn.lines.map((d, i) => (
        <path key={i} d={d} className="lineage-field__kin" style={{ strokeWidth: 1 / deviceRatio() }} />
      ))}
      {drawn.knots.map((k, i) => (
        <circle key={`k${i}`} cx={k.x} cy={k.y} r={2} className="lineage-field__knot" />
      ))}
    </g>
  );
}

/** The frame of a family's band: the field's releases and view across (the same x as the field's), its rows inside
 *  the band's own box, `FAMILY_PAD` px from its top and its foot, so that no line of the family is cut. */
export function familyFrame(width: number, height: number, view: readonly [number, number]): FieldFrame {
  const field = viewFrame(width, height, view);
  const rows = { top: FAMILY_PAD, bottom: Math.max(FAMILY_PAD, height - FAMILY_PAD) };
  return { far: { ...field.far, ...rows }, near: { ...field.near, ...rows } };
}

/** How far a family's rows stand inside its band, px. */
const FAMILY_PAD = 8;

/** A family the field does not draw, on a band of its own above it, on the field's releases and view: its ids' lines,
 *  its edges, the id searched strongest. */
function FamilyBand({
  family,
  name,
  view,
  width,
}: {
  family: LineageLayout;
  name: string;
  view: [number, number];
  width: number;
}) {
  const index = idIndex(family, name);
  const height = Math.max(56, Math.min(140, 16 + family.widest * 10));
  const frame = familyFrame(width, height, view);
  const drawn = familyDrawing(family, index, frame);
  const own = linePath(family, { id: index, k: 0 }, frame).d;
  return (
    <svg className="lineage-field__band" width={width} height={height} aria-hidden="true">
      {drawn.edges.map((e, i) => (
        <path key={`e${i}`} d={e.d} className={`lineage-field__edge${e.fan ? " lineage-field__edge--fan" : ""}`} />
      ))}
      {drawn.lines.map((d, i) => (
        <path key={i} d={d} className="lineage-field__kin" style={{ strokeWidth: 1 / deviceRatio() }} />
      ))}
      {drawn.knots.map((k, i) => (
        <circle key={`k${i}`} cx={k.x} cy={k.y} r={2} className="lineage-field__knot" />
      ))}
      <path d={own} className="lineage-field__halo" />
      <path d={own} className="lineage-field__line" />
    </svg>
  );
}

/** The readout of an id not drawn in the field, whose family stands above it. */
function FamilyWords({
  family,
  name,
  organism,
  shown,
}: {
  family: LineageLayout;
  name: string;
  organism: string;
  shown: number;
}) {
  const i = idIndex(family, name);
  const id = family.ids[i] ?? name;
  const release = releaseFor(family, i, family.releases.length - 1);
  return (
    <>
      <Mono strong>{id}</Mono> <span className="lineage-field__words">{lineWords(family, i)}</span>{" "}
      <span className="muted">
        (its family above the field: not among its <Mono>{groupedInteger(shown)}</Mono> ids)
      </span>{" "}
      <Link
        to={convertHref(organism, { ...plainConversion(id), fromRelease: release })}
        className="lineage-field__open"
      >
        Convert it from release {release}
      </Link>
    </>
  );
}

/** An id searched that the field does not draw, while its family is asked, and where the api has none: in the api's
 *  own meaning (an `unknown_identifier` is no gene id of the graph's history: a symbol, a typing), with the way on. */
function AbsentWords({ name, organism, said }: { name: string; organism: string; said: AbsentFamily | null }) {
  const convert = <Link to={convertHref(organism, plainConversion(name))}>convert it</Link>;
  if (said?.state === "unknown")
    return (
      <>
        <Mono>{name}</Mono> is no gene id of this graph: {convert} to find its gene.
      </>
    );
  if (said?.state === "failed")
    return (
      <>
        The family of <Mono>{name}</Mono> could not be read; {convert} to see its path.
      </>
    );
  return (
    <span className="muted">
      Looking for <Mono>{name}</Mono> in the graph&apos;s history…
    </span>
  );
}

/** The room of the field's release rule while the field is not yet placed. */
function FieldRuleRoom() {
  return <div className="lineage-field__rule" style={{ height: 26 + YEAR_ROW }} aria-hidden="true" />;
}

/** The releases in view on the field (their x inside its width): the words over it and its rule say these. */
export function releasesInView(layout: LineageLayout, frame: FieldFrame, width: number): number[] {
  return layout.releases.filter((r) => {
    const x = fieldX(layout, frame, r);
    return x >= -0.5 && x <= width + 0.5;
  });
}

/** The x of a release on the field as it is viewed (a fraction of a release between two: the graph's releases are
 *  consecutive). */
function fieldX(layout: LineageLayout, frame: FieldFrame, release: number): number {
  const n = layout.releases.length;
  const first = layout.releases[0] ?? release;
  return placeOf(frame, n > 1 ? (release - first) / (n - 1) : 0.5, 0).x;
}

/** A release scale of the field's own x (its view, zoomed or not), over [x0, x1], for the figures' rules of names and
 *  years. */
function fieldScale(releases: readonly number[], x: (release: number) => number, x0: number, x1: number): ReleaseScale {
  const sorted = [...releases].sort((a, b) => a - b);
  return {
    first: sorted[0] ?? 0,
    last: sorted[sorted.length - 1] ?? 0,
    x0,
    x1,
    x,
    step: Math.abs(x(1) - x(0)),
    releases: sorted,
  };
}

/** The assemblies over the field: a dashed hairline at each change of the serving assembly, through the field, on the
 *  boundary between two releases, and each assembly's name on one row over the lines, by the figures' one drawing of
 *  assemblies (`Bands`, its names by `assemblyNames`; a name without room takes its short form or is left to the
 *  assemblies' row under the field). */
function FieldAxis({
  layout,
  bands,
  frame,
  width,
}: {
  layout: LineageLayout;
  bands: ReturnType<typeof assemblyBands>;
  frame: FieldFrame;
  width: number;
}) {
  const x = (release: number) => fieldX(layout, frame, release);
  // The site's one drawing of assemblies (`Bands`): each hairline on the boundary between the last release of one
  // assembly and the first of the next (where every line of the field breaks), its name at its head.
  const scale = fieldScale(layout.releases, x, 0, width);
  return (
    <svg className="lineage-field__axis" width={width} height={frame.near.bottom} aria-hidden="true">
      <Bands
        bands={bands}
        scale={scale}
        top={frame.near.top}
        bottom={frame.near.bottom}
        labels
        ranges={false}
        labelY={AXIS_ROOM - 8}
        view={[2, width - 2]}
      />
    </svg>
  );
}

/** The field's release rule, directly under it: a tick a release in view, labelled by the rule of every release rule
 *  of the site, and the row of years under it; it follows the view as the field is zoomed and moved. */
function FieldRule({ layout, frame, width }: { layout: LineageLayout; frame: FieldFrame; width: number }) {
  const x = (release: number) => fieldX(layout, frame, release);
  const shown = releasesInView(layout, frame, width);
  // The hairline spans the drawing: from its first release (or the field's left edge, zoomed in) to its last.
  const ends = [layout.releases[0] ?? 0, layout.releases[layout.releases.length - 1] ?? 0];
  const scale = fieldScale(shown, x, Math.max(0, x(ends[0] ?? 0)), Math.min(width, x(ends[1] ?? 0)));
  const years = useYearRow(shown, width);
  return (
    <svg className="lineage-field__rule" width={width} height={26 + YEAR_ROW} aria-hidden="true">
      <ReleaseTicks scale={scale} y={2} releases={shown} bounds={[0, width]} years={years} />
    </svg>
  );
}
