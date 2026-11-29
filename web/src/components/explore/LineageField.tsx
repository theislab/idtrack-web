// An organism's History tab, its first view: the lineage field of the home (`GET /organisms/{organism}/lineages`,
// laid out by the home's worker, lib/hero/lineageLoad.ts, and drawn by the home's renderer, components/hero/field.ts),
// here to be read: every line one gene id of whole families over the releases at which a version of it is active, a
// dot at each new version, a curve for each history edge to another id. The field is built once per answer (the
// request's state is stable from one render to the next) and its tab keeps it drawn while another tab is shown. The
// pointer lifts the family under it and names its id; a press (or Enter) opens that id in Convert at the release
// pointed at; an id can be found by name, and the address's `?id=` lifts it at once. The view zooms and pans along the
// releases (the buttons, earlier and later by half a view; a drag; the + and − keys). An SVG over the canvas holds the
// keyboard's focus: the arrow keys move along a line's releases (← →) and between the lines of a release (↑ ↓), Home
// and End to the line's first and last release, and its words are read out under the figure. Every value is the api's.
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
import { idAt, layoutLineages, runsOf, stableName, type LineageLayout } from "../../lib/hero/lineageLayout";
import { api } from "../../api/client";
import { erasOf, useLineageLayout } from "../../lib/explore/useLineageLayout";
import {
  familyDrawing,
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
import { readInks, reducedMotion, watchTheme, watchVisible, type Inks, type Rgb } from "../hero/canvas";
import {
  createField,
  fanSampling,
  fieldAt,
  LINES_DRAWN,
  placeOf,
  sampledGaps,
  type Field,
  type FieldFrame,
} from "../hero/field";
import { sampledWords } from "../../lib/hero/words";
import { FIG_TEXT, textWidth } from "../figure/labels";
import { assemblyBands } from "../figure/releases";
import { ErrorPanel } from "../ErrorPanel";
import { CaptionMore } from "../v2/CaptionMore";
import { Button, Link, Mono, Skeleton } from "../ui";

/** The theme's inks (components/hero/canvas.ts); in the light theme the version grains (the history hue) are set a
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

/** The field's room while its layout comes: its tools' line, its box (the same height, by the same rule), its readout
 *  and its caption, so that nothing below moves when it is drawn. */
function FieldReserve() {
  const named = useViewName("field");
  return (
    <figure className="lineage-field lineage-field--reserve" aria-busy="true">
      <p className="visually-hidden">The lineages of this graph are being laid out.</p>
      <div className="lineage-field__tools" aria-hidden="true">
        <Skeleton width="12rem" height={40} />
      </div>
      <div className="lineage-field__box" aria-hidden="true" ref={named} />
      <p className="lineage-field__readout" aria-hidden="true">
        &nbsp;
      </p>
      <p className="fig-caption" aria-hidden="true">
        &nbsp;
      </p>
    </figure>
  );
}

/** A family the field does not draw, asked of the api by one of its ids (`GET …/lineages?id=`) and laid out alone,
 *  for the band above the field. */
async function loadFamily(organism: string, id: string, eras: readonly number[], signal: AbortSignal) {
  const answer = await api.lineageOf(organism, stableName(id), { signal });
  return layoutLineages(answer.data, eras);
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
  get(): Picked | null;
  set(next: Picked | null): void;
  subscribe(listener: () => void): () => void;
}

function pickedStore(initial: Picked | null): PickedStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next) {
      if (next?.id === current?.id && next?.k === current?.k) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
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
      {overlay ? (
        <>
          <path d={overlay.d} className="lineage-field__halo" />
          <path d={overlay.d} className="lineage-field__line" />
          <circle cx={overlay.at.x} cy={overlay.at.y} r={4.5} className="lineage-field__at" />
        </>
      ) : null}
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
  const [focused, setFocused] = useState(false);
  const [mode, setMode] = useState<string | null>(null);
  const drag = useRef<{ x: number; view: [number, number]; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const n = layout.releases.length;
  const frame = useMemo(() => (size ? viewFrame(size.width, size.height, view) : null), [size, view]);
  const organism = description.organism;
  // The gaps whose fans' inner curves the field samples at this size (field.ts, `fanSampling`).
  const sampled = useMemo(
    () => (frame ? sampledGaps(layout, fanSampling(layout, frame, Math.min(2, window.devicePixelRatio || 1))) : []),
    [layout, frame],
  );
  // An id searched (or named by the address) that the field does not draw: its family, asked of the API, drawn above.
  const family = useAbsentFamily(organism, found && !found.drawn ? found.name : null, description);

  // The renderer, made once per layout; its canvas is the box's first child.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const canvas = document.createElement("canvas");
    canvas.className = "lineage-field__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    // The renderer says when its mode or canvas changes (its programs compiled, or WebGL given up); the canvas it draws
    // on may then be one of its own in this one's place.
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
  const open = (p: Picked) => {
    const identifier = layout.ids[p.id];
    if (!identifier) return;
    navigate(convertHref(organism, { ...plainConversion(identifier), fromRelease: releaseFor(layout, p.id, p.k) }));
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

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, view, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d && size) {
      const dx = event.clientX - d.x;
      if (Math.abs(dx) > 4 && !d.moved) {
        d.moved = true;
        setDragging(true);
      }
      if (d.moved) {
        const span = d.view[1] - d.view[0];
        setView(moveView(d.view, { delta: (-dx / Math.max(1, size.width - 32)) * span }));
        return;
      }
    }
    if (event.pointerType === "touch") return;
    const p = local(event);
    setPicked(pick(p.x, p.y));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || d.moved) return;
    const p = local(event);
    const hit = pick(p.x, p.y);
    if (!hit) return;
    // A touch picks first and opens on a second press of the same line; a mouse opens at once.
    if (event.pointerType === "touch" && store.get()?.id !== hit.id) setPicked(hit);
    else open(hit);
  };

  // The keyboard: the arrow keys move between lines and along releases, + and − zoom, Enter opens.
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
    if (event.key === "Enter" || event.key === " ") {
      open(current);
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

  const shownFrom = layout.releases[Math.round(view[0] * (n - 1))] ?? 0;
  const shownTo = layout.releases[Math.round(view[1] * (n - 1))] ?? 0;
  const whole = view[0] <= 0 && view[1] >= 1;
  const last = description.releases[description.releases.length - 1];
  return (
    <figure className="lineage-field" aria-labelledby={`${id}-caption`}>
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
          <Button variant="quiet" type="submit">
            Find
          </Button>
        </form>
        <div className="lineage-field__zoom" role="group" aria-label="Move along the releases">
          <Button
            variant="quiet"
            onClick={() => {
              pan(-1);
            }}
            disabled={view[0] <= 1e-9}
            aria-label="Earlier releases"
          >
            ←
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              pan(1);
            }}
            disabled={view[1] >= 1 - 1e-9}
            aria-label="Later releases"
          >
            →
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              zoom(2);
            }}
            disabled={whole}
            aria-label="Zoom out"
          >
            −
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              zoom(0.5);
            }}
            disabled={view[1] - view[0] <= LEAST_SPAN + 1e-9}
            aria-label="Zoom in"
          >
            +
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setView([0, 1]);
            }}
            disabled={whole}
          >
            All releases
          </Button>
        </div>
      </div>
      {family && size ? <FamilyBand family={family} name={found?.name ?? ""} view={view} width={size.width} /> : null}
      <div
        className={`lineage-field__box${dragging ? " is-dragging" : ""}`}
        ref={(element) => {
          box.current = element;
          const release = fieldName(element);
          return () => {
            release();
            box.current = null;
          };
        }}
        data-mode={mode ?? undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch" && !focused) setPicked(null);
        }}
      >
        {frame && size ? (
          <FieldAxis layout={layout} bands={bands} frame={frame} width={size.width} last={last} />
        ) : null}
        <svg
          className="lineage-field__focus"
          role="application"
          aria-roledescription="lineage field"
          aria-label={`The lineages of ${groupedInteger(layout.shown)} gene ids of the ${organismName(organism)} graph. Arrow keys move along a line and between lines; plus and minus zoom; Enter opens the id in Convert.`}
          aria-describedby={`${id}-readout`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => {
            setFocused(true);
            if (!store.get()) setPicked(firstPick());
          }}
          onBlur={() => {
            setFocused(false);
          }}
        >
          {frame && size ? <PickedMarks store={store} layout={layout} frame={frame} width={size.width} /> : null}
        </svg>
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
            <span className="muted">
              <Mono>{found.name}</Mono> is not among the <Mono>{groupedInteger(layout.shown)}</Mono> ids drawn (whole
              families, those of the showcase first);{" "}
              <Link to={convertHref(organism, plainConversion(found.name))}>convert it</Link> to see its path.
            </span>
          ) : touch ? (
            <span className="muted">
              Tap a line to name it, again to open it in Convert; the buttons move along the releases.
            </span>
          ) : (
            <span className="muted">
              Point at a line, or focus the field and use the arrow keys; a press opens its id in Convert. Drag or use
              the buttons to move along the releases.
            </span>
          )
        }
      />
      <figcaption id={`${id}-caption`} className="fig-caption">
        <CaptionMore
          lead={
            <>
              <Mono>{groupedInteger(layout.shown)}</Mono> of the <Mono>{groupedInteger(layout.genes)}</Mono> gene ids of
              the <em>{organismName(organism)}</em> graph, each a line over the releases at which a version of it is
              active ·{" "}
              <span className="lineage-field__key">
                <span className="lineage-field__key-dot" aria-hidden="true" /> a new version
              </span>{" "}
              ·{" "}
              <span className="lineage-field__key">
                <span className="lineage-field__key-curve lineage-field__key-curve--event" aria-hidden="true" /> a fan
                of Ensembl&apos;s mapping
              </span>{" "}
              ·{" "}
              <span className="lineage-field__key">
                <span className="lineage-field__key-curve" aria-hidden="true" /> one id continued by another
              </span>
            </>
          }
        >
          Whole families of ids joined by Ensembl&apos;s edges, those of the showcase&apos;s journeys first, then others
          in a fixed order: a dot at each of the <Mono>{groupedInteger(layout.counts.versions)}</Mono> new versions, a
          curve for each of the <Mono>{groupedInteger(layout.counts.edges)}</Mono> history edges to another id (
          <Mono>{groupedInteger(layout.counts.fans)}</Mono> where Ensembl&apos;s mapping fans out or in).
          {sampled.length
            ? ` Where a gap holds more fan curves than the field has pixels, each fan's two outer curves are drawn and one in so many of the others: ${sampled.map(sampledWords).join("; ")}.`
            : ""}{" "}
          {LINES_DRAWN} These are Ensembl&apos;s edges, not IDTrack&apos;s reading of a path. Source:{" "}
          <Mono>GET /api/v1/organisms/{organism}/lineages</Mono>.
        </CaptionMore>
      </figcaption>
    </figure>
  );
}

/** The family of an id the field does not draw, asked of the api once the id is searched (null until it comes, and
 *  where the api gives none: an id the graph does not hold, or an api that answers no single family). */
function useAbsentFamily(organism: string, name: string | null, description: GraphDescription) {
  const eras = erasOf(description).join(",");
  const [got, setGot] = useState<{ name: string; layout: LineageLayout | null } | null>(null);
  useEffect(() => {
    if (!name) return;
    const control = new AbortController();
    loadFamily(organism, name, eras.split(",").filter(Boolean).map(Number), control.signal).then(
      (layout) => {
        setGot({ name, layout });
      },
      () => {
        if (!control.signal.aborted) setGot({ name, layout: null });
      },
    );
    return () => {
      control.abort();
    };
  }, [organism, name, eras]);
  return name && got?.name === name && got.layout && idIndex(got.layout, name) >= 0 ? got.layout : null;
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
 *  lines in full ink and its edges in the hue of their kind (the picked line itself is drawn over them). */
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
      {/* The veil stops above the release axis, whose names stay readable. */}
      <rect x={0} y={0} width={width} height={Math.max(0, frame.near.bottom + 12)} className="lineage-field__veil" />
      {drawn.edges.map((e, i) => (
        <path key={`e${i}`} d={e.d} className={`lineage-field__edge${e.fan ? " lineage-field__edge--fan" : ""}`} />
      ))}
      {drawn.lines.map((d, i) => (
        <path key={i} d={d} className="lineage-field__kin" />
      ))}
    </g>
  );
}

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
  // The same frame as the field's, for a box this tall (its axis room taken off by viewFrame).
  const frame = viewFrame(width, height + 40, view);
  const drawn = familyDrawing(family, index, frame);
  const own = linePath(family, { id: index, k: 0 }, frame).d;
  return (
    <svg className="lineage-field__band" width={width} height={height} aria-hidden="true">
      {drawn.edges.map((e, i) => (
        <path key={`e${i}`} d={e.d} className={`lineage-field__edge${e.fan ? " lineage-field__edge--fan" : ""}`} />
      ))}
      {drawn.lines.map((d, i) => (
        <path key={i} d={d} className="lineage-field__kin" />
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

/** The release axis under the field (each assembly's first release and name, the last release, those in view) and
 *  the assembly changes as faint rules through it. */
function FieldAxis({
  layout,
  bands,
  frame,
  width,
  last,
}: {
  layout: LineageLayout;
  bands: ReturnType<typeof assemblyBands>;
  frame: FieldFrame;
  width: number;
  last: number | undefined;
}) {
  const n = layout.releases.length;
  const xOf = (release: number) => placeOf(frame, n > 1 ? layout.releases.indexOf(release) / (n - 1) : 0.5, 0).x;
  // Each assembly's label on the first of two lines where it meets no label before it (a narrow band's name is set
  // under the one before it, never over it).
  const ends: number[] = [];
  const rows = bands.map((band) => {
    const x = xOf(band.first);
    const w = textWidth(`${band.first} ${band.name}`, FIG_TEXT, "sans") + 14;
    const row = ends.findIndex((end) => x > end + 4);
    const r = row < 0 ? Math.min(1, ends.length) : row;
    ends[r] = x + w;
    return r;
  });
  return (
    <>
      <div className="lineage-field__axis" aria-hidden="true">
        {bands.map((band, i) => {
          const x = xOf(band.first);
          if (x < -40 || x > width) return null;
          return (
            <span
              key={band.assembly}
              className={`lineage-field__tick${i === 0 ? " lineage-field__tick--first" : ""}${rows[i] ? " lineage-field__tick--low" : ""}`}
              style={{ left: x }}
            >
              <span className="mono">{band.first}</span> {band.name}
            </span>
          );
        })}
        {last !== undefined && xOf(last) <= width + 1 ? (
          <span className="lineage-field__tick lineage-field__tick--last" style={{ left: xOf(last) }}>
            <span className="mono">{last}</span>
          </span>
        ) : null}
      </div>
      {bands.slice(1).map((band) => (
        <span
          key={band.assembly}
          className="lineage-field__change"
          aria-hidden="true"
          style={{ left: xOf(band.first), top: frame.near.top, height: frame.near.bottom - frame.near.top }}
        />
      ))}
    </>
  );
}
