// Explore's graphs as fields: each graph of this server a band of its lineage field (`GET /organisms/{organism}/
// lineages?limit=1500`, laid out in the page's worker and drawn by `createBands` of
// components/explore/field.ts, seen square on), all on one release axis (lib/explore/graphsField.ts), so that a graph
// whose releases begin later begins further right; each change of a graph's serving assembly a dashed hairline in its
// band with the assembly's name over it. One 2D canvas draws every band; the bands reveal together along time once
// (at once under reduced motion) and then hold still. The pointer brightens a line's family and names its id; a
// band takes no press, a graph's name is the link to its page. An SVG over the canvas holds the keyboard's focus:
// ← → along a line's releases, ↑ ↓ through the ids alive at that release. The figure is one plate under the release
// rule shared by all the bands.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { GraphDescription } from "../../api/types";
import { graphsGeometry, type GraphBand } from "../../lib/explore/graphsField";
import { FIG_TEXT, placeLabels, type PlacedLabel } from "../figure/labels";
import { shortNames } from "../figure/releases";
import { keyMove, linePath, lineWords, type Picked } from "../../lib/explore/lineageView";
import { loadLineageLayout } from "../../lib/explore/lineageLoad";
import type { LineageLayout } from "../../lib/explore/lineageLayout";
import { groupedInteger } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import { href, nameView, navigate } from "../../lib/router";
import { nextAskOf, useRequest, type RequestState } from "../../lib/useRequest";
import { failureWords } from "../../lib/hero/failure";
import { useYearRow, YEAR_ROW } from "../../lib/useYearRow";
import { readInks, reducedMotion, watchTheme, watchVisible } from "../figure/canvas";
import {
  BAND_KNOT,
  bandAt,
  bandLift,
  bandsPlace,
  createBands,
  fieldAt,
  fieldCounts,
  flatFrame,
  fansWords,
  LINES_DRAWN,
  lineSampling,
  ticksDrawn,
  type Bands,
  type FieldPlace,
} from "./field";
import { fieldKey } from "./fieldKey";
import { noteAbove } from "../../lib/explore/strip";
import { ReleaseTicks } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { Plate } from "../figure/Plate";
import { useWidth } from "../figure/useWidth";
import { Button } from "../ui";

/** The size of every band's lineages, the size the server holds ready. */
const BAND_LIMIT = 1_500;

/** A line picked in a band, at a release index. */
interface BandPick extends Picked {
  band: number;
}

type BandAnswer = RequestState<LineageLayout> & { retry: () => void };

/** One graph's lineages laid out, its own request (the organism's strip asks the same, held for the page session):
 *  told to the figure, which draws every band that answered and says in its place why another did not. */
function BandLoad({
  graph,
  onAnswer,
}: {
  graph: GraphDescription;
  onAnswer: (organism: string, answer: BandAnswer) => void;
}) {
  const answer = useRequest(`lineage-layout|${graph.organism}|${String(BAND_LIMIT)}`, (signal, fresh) =>
    loadLineageLayout(graph.organism, BAND_LIMIT, signal, fresh),
  );
  useEffect(() => {
    onAnswer(graph.organism, answer);
  }, [graph.organism, answer, onAnswer]);
  return null;
}

/** The answers of every band, by graph: the layouts once every band has answered or failed (null: some are on their
 *  way), a band that failed null in its place. */
function useBandLayouts(graphs: readonly GraphDescription[]) {
  const [answers, setAnswers] = useState<Partial<Record<string, BandAnswer>>>({});
  const onAnswer = useCallback((organism: string, answer: BandAnswer) => {
    setAnswers((all) => (all[organism] === answer ? all : { ...all, [organism]: answer }));
  }, []);
  const states = useMemo(() => graphs.map((g) => answers[g.organism]), [graphs, answers]);
  const layouts = useMemo(
    () =>
      states.every((a) => a?.state === "done" || a?.state === "failed")
        ? states.map((a) => (a.state === "done" ? a.answer.data : null))
        : null,
    [states],
  );
  return { states, layouts, onAnswer };
}

/** A band whose lineages could not be read, said in the band's place: which graph, what failed, what happens next. */
function BandFailure({ graph, band, answer }: { graph: GraphDescription; band: GraphBand; answer: BandAnswer }) {
  if (answer.state !== "failed") return null;
  const endpoint = `GET /api/v1/organisms/${graph.organism}/lineages`;
  return (
    <p className="gfield__failed" role="status" style={{ top: band.top, height: band.bottom - band.top }}>
      <span>
        The lines of the <em>{organismName(graph.organism)}</em> graph could not be drawn:{" "}
        {failureWords(endpoint, answer.error, nextAskOf(answer.error) ?? { by: "press", label: "Try again" })}
      </span>{" "}
      <Button onClick={answer.retry}>Try again</Button>
    </p>
  );
}

/** The words of a line picked, for its note and the screen reader. */
function pickWords(layout: LineageLayout, graph: GraphDescription | undefined, p: Picked): string {
  return `${layout.ids[p.id] ?? ""}, ${graph ? organismName(graph.organism) : ""}, release ${String(layout.releases[p.k] ?? "")}: ${lineWords(layout, p.id)}`;
}

/** The names of a band's assembly changes over it, by the figure grammar's placer: each its whole name after its
 *  hairline (or ending there where it has no room after it), else its short name, never over another nor out of the
 *  figure; a name with no room is left to the band's note and the graph's page. */
function changeNames(band: GraphBand, width: number): Map<string, PlacedLabel> {
  const short = shortNames(band.changes.map((c) => c.name));
  const placed = placeLabels(
    band.changes.map((c) => ({
      key: String(c.release),
      anchor: c.x + 3,
      forms: [c.name, short.get(c.name) ?? c.name].filter((f, i, all) => all.indexOf(f) === i),
      align: "start" as const,
      flip: true,
      rows: ["names"],
      size: FIG_TEXT,
      face: "mono" as const,
    })),
    { bounds: [2, width - 2] },
  );
  return placed;
}

/** A copy of one band's pixels in a canvas of its own over the band, named `field` for the change of page (where the
 *  renderer's canvas cannot be read, the copy is blank and the strip comes in by the page's own fade). */
function lendBand(
  host: HTMLElement | null,
  source: HTMLCanvasElement | null,
  band: { top: number; bottom: number } | undefined,
): void {
  if (!host || !source || !band || !source.width) return;
  const scale = source.width / Math.max(1, host.clientWidth);
  const top = Math.max(0, band.top - 4);
  const height = band.bottom - band.top + 8;
  const copy = document.createElement("canvas");
  copy.className = "gfield__lent";
  copy.setAttribute("aria-hidden", "true");
  copy.width = source.width;
  copy.height = Math.round(height * scale);
  try {
    copy
      .getContext("2d")
      ?.drawImage(source, 0, Math.round(top * scale), source.width, copy.height, 0, 0, copy.width, copy.height);
  } catch {
    return;
  }
  copy.style.setProperty("top", `${String(top)}px`);
  copy.style.setProperty("height", `${String(height)}px`);
  host.appendChild(copy);
  nameView(copy, "field");
}

export function GraphsField({ graphs }: { graphs: readonly GraphDescription[] }) {
  const { states, layouts, onAnswer } = useBandLayouts(graphs);
  const { ref, width } = useWidth<HTMLDivElement>(1200);
  const geometry = graphsGeometry(width, graphs);
  const years = useYearRow(geometry.scale.releases, width);
  const first = geometry.scale.first;
  const last = geometry.scale.last;
  const drawn = layouts?.filter((l): l is LineageLayout => l !== null) ?? [];
  // Whether a band draws a tick of the history hue at its height (field.ts, `ticksDrawn`), and the ids the bands draw
  // (`fieldCounts` of each band's frame): the Key and the claim say what is drawn.
  let ticks = false;
  let drawnIds = 0;
  const fans = { fans: 0, fansDrawn: 0 };
  (layouts ?? []).forEach((l, i) => {
    const band = geometry.bands[i];
    if (l === null || band === undefined) return;
    const frame = flatFrame(0, 1, band.top, band.bottom);
    if (ticksDrawn(l, frame) > 0) ticks = true;
    const counts = fieldCounts(l, frame, BAND_KNOT);
    drawnIds += counts.drawn;
    fans.fans += counts.fans;
    fans.fansDrawn += counts.fansDrawn;
  });
  const claim = drawn.length
    ? `${groupedInteger(drawnIds)} gene ids drawn of ${String(drawn.length)} graphs, Ensembl ${String(first)} to ${String(last)}`
    : `The lineages of ${String(graphs.length)} graphs, Ensembl ${String(first)} to ${String(last)}`;
  return (
    <Plate
      claim={claim}
      request={`GET /api/v1/organisms/{organism}/lineages?limit=${String(BAND_LIMIT)}`}
      legend={fieldKey({ ticks, knot: BAND_KNOT })}
      more={
        <>
          Each band is one graph&apos;s lineages as this server holds them ready (its first {groupedInteger(BAND_LIMIT)}{" "}
          gene ids, whole families), each id a line at its own row from its first release, seen square on; a band is as
          tall as the most ids alive at one release of its graph, so the bands' heights do not compare. {LINES_DRAWN}{" "}
          {fans.fans > 0 ? `${fansWords(fans)}. ` : ""}
          Every band stands on the one axis of releases under it, from its graph&apos;s first release to its last. Point
          at a line for its id, its releases and its family; a graph&apos;s name opens its page. Focus the figure: ← →
          along a line&apos;s releases, ↑ ↓ to the line drawn beside it at that release and past a band&apos;s edge to
          the next band.
        </>
      }
      rule={
        <svg className="gfield__axis" width={width} height={26 + YEAR_ROW} aria-hidden="true">
          <ReleaseTicks
            scale={geometry.scale}
            y={2}
            releases={geometry.scale.releases}
            bounds={[0, width]}
            years={years}
          />
        </svg>
      }
      summary={`${claim}: each graph a band of its gene ids as lines over the releases, on one axis.`}
    >
      {graphs.map((g) => (
        <BandLoad key={g.organism} graph={g} onAnswer={onAnswer} />
      ))}
      <div className="gfield" ref={ref} style={{ height: geometry.height }}>
        {layouts && drawn.length ? (
          <BandsView graphs={graphs} layouts={layouts} width={width} />
        ) : (
          <BandNames graphs={graphs} width={width} />
        )}
        {geometry.bands.map((b, i) => {
          const graph = graphs[i];
          const state = states[i];
          return graph && state ? <BandFailure key={b.organism} graph={graph} band={b} answer={state} /> : null;
        })}
      </div>
    </Plate>
  );
}

/** The names of the graphs, each at its band: the species in italics over its common name (in the gutter; over the
 *  band on a phone); each a link to the graph's page. */
function BandNames({
  graphs,
  width,
  layouts,
  onOpen,
}: {
  graphs: readonly GraphDescription[];
  width: number;
  layouts?: readonly (LineageLayout | null)[];
  /** Before the graph's page opens (its band is lent to the change of page). */
  onOpen?: (band: number) => void;
}) {
  const geometry = graphsGeometry(width, graphs);
  return (
    <ol className={`gfield__names${geometry.narrow ? " gfield__names--narrow" : ""}`} aria-label="The graphs">
      {geometry.bands.map((b, i) => {
        const layout = layouts?.[i];
        return (
          <li
            key={b.organism}
            style={{ top: b.nameTop }}
            data-organism={b.organism}
            data-ids={layout ? String(layout.shown) : undefined}
            data-first-id={layout?.ids[0]}
            data-last-id={layout?.ids[layout.ids.length - 1]}
            data-x0={b.x0.toFixed(1)}
          >
            <a
              href={href(`/organisms/${b.organism}`)}
              className="gfield__name"
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onOpen?.(i);
                navigate(href(`/organisms/${b.organism}`));
                window.scrollTo({ top: 0 });
              }}
            >
              <em>{organismName(b.organism)}</em>
            </a>
            {commonName(b.organism) ? <span className="gfield__common">{commonName(b.organism)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function BandsView({
  graphs,
  layouts: all,
  width,
}: {
  graphs: readonly GraphDescription[];
  /** Each graph's layout, null for a band that failed (drawn without it, its failure said in its place). */
  layouts: readonly (LineageLayout | null)[];
  width: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const picture = useRef<Bands | null>(null);
  const geometry = graphsGeometry(width, graphs);
  // The bands drawn (the graphs that answered), in order; the renderer and its place know only these.
  const drawn = useMemo(() => all.flatMap((l, i) => (l ? [i] : [])), [all]);
  const layouts = useMemo(() => all.filter((l): l is LineageLayout => l !== null), [all]);
  const place: FieldPlace = useMemo(
    () =>
      bandsPlace(
        {
          left: geometry.scale.x(geometry.scale.first),
          right: geometry.scale.x(geometry.scale.last),
          first: geometry.scale.first,
          last: geometry.scale.last,
        },
        drawn.flatMap((i) => {
          const b = geometry.bands[i];
          return b ? [{ releases: b.releases, top: b.top, bottom: b.bottom }] : [];
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place is a function of the width and the graphs
    [width, graphs, drawn],
  );
  const sizeRef = useRef({ width, height: geometry.height, place });
  // Whether the renderer has been placed and inked (it is inked only once placed).
  const inked = useRef(false);
  const [picked, setPicked] = useState<BandPick | null>(null);
  const [focused, setFocused] = useState(false);

  // The renderer, made once for the layouts: its canvas is the box's first child.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const canvas = document.createElement("canvas");
    canvas.className = "gfield__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    const made = createBands(canvas, layouts, {
      reduced: reducedMotion(),
      changed: () => {
        picture.current?.element.setAttribute("aria-hidden", "true");
      },
    });
    picture.current = made;
    // Placed before it is inked: the still draws on the first ink it is given, in the place it then has.
    inked.current = sizeRef.current.width > 0;
    if (inked.current) {
      made.resize(sizeRef.current.width, sizeRef.current.height, sizeRef.current.place);
      made.setColours(readInks(element));
    }
    const stopVisible = watchVisible(element, (on) => {
      made.setRunning(on);
    });
    const stopTheme = watchTheme(() => {
      if (inked.current) made.setColours(readInks(element));
    });
    return () => {
      stopTheme();
      stopVisible();
      made.destroy();
      made.element.remove();
      picture.current = null;
    };
  }, [layouts]);

  useEffect(() => {
    sizeRef.current = { width, height: geometry.height, place };
    if (width <= 0) return;
    picture.current?.resize(width, geometry.height, place);
    if (!inked.current && box.current) {
      picture.current?.setColours(readInks(box.current));
      inked.current = true;
    }
  }, [width, geometry.height, place]);

  // The line picked is lifted (its family in full ink). A pick's band is its graph's; the renderer's, its place among
  // the bands drawn.
  const frameOf = (band: number) => place.frames[drawn.indexOf(band)];
  const layoutOf = (band: number) => all[band] ?? undefined;
  const pointOf = (p: BandPick) => {
    const frame = frameOf(p.band);
    const layout = layoutOf(p.band);
    if (!frame || !layout) return null;
    return linePath(layout, p, frame).at;
  };
  useEffect(() => {
    const point = picked ? pointOf(picked) : null;
    picture.current?.setPointer(point, picked && point ? bandLift(drawn.indexOf(picked.band), picked.id) : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the point is a function of the pick and the place
  }, [picked, place]);

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = box.current?.getBoundingClientRect();
    return rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 0, y: 0 };
  };
  const pickAtPoint = (x: number, y: number): BandPick | null => {
    const hit = bandAt(place, layouts, { x, y });
    const band = hit ? (drawn[hit.band] ?? -1) : -1;
    const frame = hit ? place.frames[hit.band] : undefined;
    const layout = hit ? layouts[hit.band] : undefined;
    if (!hit || !frame || !layout || band < 0) return null;
    const n = layout.releases.length;
    const at = fieldAt(frame, x, y);
    return { band, id: hit.id, k: Math.max(0, Math.min(n - 1, Math.round(at.x * (n - 1)))) };
  };
  // A graph's name opens its page, the band carried into that page's strip (the view transition's `field`): a copy
  // of the band's pixels, over the band, takes the name for the change of page.
  const lend = (band: number) => {
    lendBand(box.current, picture.current?.element ?? null, geometry.bands[band]);
  };

  // The keyboard: a line's releases and its neighbours by the field's own moves; past a band's edge, the next band.
  const firstPick = (band: number, at = 0.5): BandPick | null => {
    const layout = layoutOf(band);
    if (!layout) return null;
    const n = layout.releases.length;
    const k = Math.round(at * (n - 1));
    const column = layout.columns[k] ?? new Int32Array();
    const middle = column[Math.floor(column.length / 2)];
    return middle === undefined ? null : { band, id: middle, k };
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const current = picked ?? firstPick(drawn[0] ?? 0);
    if (!current) return;
    const layout = layoutOf(current.band);
    if (!layout) return;
    const bandFrame = frameOf(current.band);
    const next = keyMove(layout, current, event.key, bandFrame ? lineSampling(layout, bandFrame) : 1);
    if (next === undefined) return;
    event.preventDefault();
    if (next) {
      setPicked({ ...next, band: current.band });
      return;
    }
    const n = layout.releases.length;
    const at = n > 1 ? current.k / (n - 1) : 0.5;
    // The next band drawn, past a band that failed.
    const along = drawn.indexOf(current.band) + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0);
    const to = event.key === "ArrowDown" || event.key === "ArrowUp" ? (drawn[along] ?? -1) : -1;
    const beyond = to >= 0 ? firstPick(to, at) : null;
    if (beyond) setPicked(beyond);
  };

  const pickedLayout = picked ? layoutOf(picked.band) : undefined;
  const pickedFrame = picked ? frameOf(picked.band) : undefined;
  const line = picked && pickedLayout && pickedFrame ? linePath(pickedLayout, picked, pickedFrame) : null;
  const words = picked && pickedLayout ? pickWords(pickedLayout, graphs[picked.band], picked) : "";
  // The card stands clear of the next band: under its point only where it ends inside the point's own band.
  const pickedBand = picked ? geometry.bands[picked.band] : undefined;
  return (
    <div
      ref={box}
      className="gfield__box"
      onPointerMove={(event) => {
        if (event.pointerType === "touch") return;
        const p = local(event);
        setPicked(pickAtPoint(p.x, p.y));
      }}
      onPointerLeave={() => {
        if (!focused) setPicked(null);
      }}
      onPointerUp={(event) => {
        // A touch reads the line under it (a hint), as pointing does; the graphs' names are the links.
        if (event.pointerType === "touch") {
          const p = local(event);
          setPicked(pickAtPoint(p.x, p.y));
        }
      }}
    >
      <BandNames graphs={graphs} width={width} layouts={all} onOpen={lend} />
      <svg
        className="gfield__layer"
        width={width}
        height={geometry.height}
        role="application"
        tabIndex={0}
        aria-label={`The lineages of ${String(graphs.length)} graphs, one band each on one axis of releases. Arrow keys move along a line and between lines and bands.`}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          if (!picked) setPicked(firstPick(drawn[0] ?? 0));
        }}
        onBlur={() => {
          setFocused(false);
          setPicked(null);
        }}
      >
        {geometry.bands.map((b) => {
          const names = changeNames(b, width);
          return b.changes.map((c) => {
            const label = names.get(String(c.release));
            return (
              <g key={`${b.organism}-${String(c.release)}`} className="gfield__change">
                <line x1={c.x} x2={c.x} y1={b.top} y2={b.bottom} className="fig-band__edge" />
                {label ? (
                  <text x={label.x} y={b.top - 4} textAnchor={label.anchor} className="fig-band__name">
                    {label.text}
                  </text>
                ) : null}
              </g>
            );
          });
        })}
        {line ? (
          // What is picked, by the pointer or the keyboard, in every mode (with motion or without): its line and ring.
          <g className="gfield__picked" aria-hidden="true">
            <path d={line.d} className="gfield__line" />
            <circle cx={line.at.x} cy={line.at.y} r={4} className="gfield__at" />
          </g>
        ) : null}
      </svg>
      <p className="visually-hidden" aria-live="polite">
        {focused ? words : ""}
      </p>
      {picked && line ? (
        <FigureNote
          x={line.at.x}
          {...(noteAbove(line.at.y - (pickedBand?.top ?? 0), (pickedBand?.bottom ?? 0) - (pickedBand?.top ?? 0))
            ? { y: line.at.y - 12, above: true }
            : { y: line.at.y + 12 })}
          width={width}
        >
          <p className="fig-note__title mono">{pickedLayout?.ids[picked.id]}</p>
          <p>
            <em>{organismName(graphs[picked.band]?.organism ?? "")}</em> · release{" "}
            <span className="mono">{pickedLayout?.releases[picked.k]}</span>
          </p>
          <p className="fig-note__quiet">{pickedLayout ? lineWords(pickedLayout, picked.id) : ""}</p>
        </FigureNote>
      ) : null}
    </div>
  );
}
