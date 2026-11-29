// Explore's graphs as fields: each graph of this server a band of its lineage field (`GET /organisms/{organism}/
// lineages?limit=1500`, laid out by the home's worker and drawn by the home's renderer, `createBands` of
// components/hero/field.ts, seen square on), all on one release axis (lib/explore/graphsField.ts), so that a graph
// whose releases begin later begins further right; each change of a graph's serving assembly a dashed hairline in its
// band with the assembly's name over it. One WebGL2 context draws every band (the still on a 2D canvas without a GPU
// and under reduced motion); the bands reveal together along time once and then hold still. The pointer brightens a
// line's family and names its id; a press on a band opens that graph's page. An SVG over the canvas holds the
// keyboard's focus: ← → along a line's releases, ↑ ↓ to the lines beside it (and on into the next band), Enter opens
// the band's graph. The figure is one plate under the release rule shared by all the bands.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { GraphDescription } from "../../api/types";
import { erasOf } from "../../lib/explore/useLineageLayout";
import { graphsGeometry, type GraphBand } from "../../lib/explore/graphsField";
import { FIG_TEXT, placeLabels, type PlacedLabel } from "../figure/labels";
import { shortNames } from "../figure/releases";
import { keyMove, linePath, lineWords, type Picked } from "../../lib/explore/lineageView";
import { loadLineageLayout } from "../../lib/explore/lineageLoad";
import type { LineageLayout } from "../../lib/explore/lineageLayout";
import { groupedInteger } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import { href, nameView, navigate } from "../../lib/router";
import { useRequest } from "../../lib/useRequest";
import { useYearRow, YEAR_ROW } from "../../lib/useYearRow";
import { exposeClock, readInks, reducedMotion, STEPPED, watchTheme, watchVisible } from "../figure/canvas";
import {
  bandAt,
  bandLift,
  bandsPlace,
  createBands,
  fieldAt,
  LINES_DRAWN,
  type Bands,
  type FieldPlace,
} from "./field";
import { ReleaseTicks } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { Plate } from "../figure/Plate";
import { useWidth } from "../figure/useWidth";
import { ErrorPanel } from "../ErrorPanel";

/** The size of every band's lineages, the size the server holds ready. */
const BAND_LIMIT = 1_500;

/** A line picked in a band, at a release index. */
interface BandPick extends Picked {
  band: number;
}

/** The lineages of every graph laid out, one request's answer (each graph's own request, held for the page session). */
function useBandLayouts(graphs: readonly GraphDescription[]) {
  const key = graphs.map((g) => `${g.organism}:${erasOf(g).join(",")}`).join("|");
  return useRequest(`graphs-field|${BAND_LIMIT}|${key}`, async (signal, fresh) => {
    const answers = await Promise.all(
      graphs.map((g) => loadLineageLayout(g.organism, BAND_LIMIT, erasOf(g), signal, fresh)),
    );
    const first = answers[0];
    if (!first) throw new Error("no graph");
    return { ...first, data: answers.map((a) => a.data) };
  });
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
  const answer = useBandLayouts(graphs);
  const { ref, width } = useWidth<HTMLDivElement>(1200);
  const geometry = graphsGeometry(width, graphs);
  const years = useYearRow(geometry.scale.releases, width);
  const first = geometry.scale.first;
  const last = geometry.scale.last;
  const layouts = answer.state === "done" ? answer.answer.data : null;
  const shown = layouts ? [...new Set(layouts.map((l) => l.shown))] : [];
  const claim =
    shown.length === 1 && shown[0] !== undefined
      ? `${groupedInteger(shown[0])} gene ids of each of ${String(graphs.length)} graphs, Ensembl ${String(first)} to ${String(last)}`
      : `The lineages of ${String(graphs.length)} graphs, Ensembl ${String(first)} to ${String(last)}`;
  return (
    <Plate
      claim={claim}
      request={`GET /api/v1/organisms/{organism}/lineages?limit=${String(BAND_LIMIT)}`}
      keyExtra={
        <ul className="fig-legend">
          <li>A line: a gene id, over the releases at which a version of it is active; its family beside it</li>
          <li>
            A band&apos;s height: the ids alive at a release; a fan of curves: a split or a merge of Ensembl&apos;s
            mapping
          </li>
          <li>A dashed hairline: the first release of another serving assembly, named over it</li>
        </ul>
      }
      more={
        <>
          Each band is one graph&apos;s lineages as this server holds them ready (its first {groupedInteger(BAND_LIMIT)}{" "}
          gene ids, whole families), each id a line at its own row from its first release, seen square on. {LINES_DRAWN}{" "}
          Every band stands on the one axis of releases under it, from its graph&apos;s first release to its last. Point
          at a line for its id, its releases and its family; a press opens that graph&apos;s page. Focus the figure: ← →
          along a line, ↑ ↓ to the lines beside it and on to the next band, Enter opens the graph.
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
      <div className="gfield" ref={ref} style={{ height: geometry.height }}>
        {answer.state === "failed" ? (
          <ErrorPanel error={answer.error} onRetry={answer.retry} context="The lineages of the graphs" level={3} />
        ) : layouts ? (
          <BandsView graphs={graphs} layouts={layouts} width={width} />
        ) : (
          <BandNames graphs={graphs} width={width} />
        )}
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
}: {
  graphs: readonly GraphDescription[];
  width: number;
  layouts?: readonly LineageLayout[];
}) {
  const geometry = graphsGeometry(width, graphs);
  return (
    <ol className={`gfield__names${geometry.narrow ? " gfield__names--narrow" : ""}`} aria-hidden="true">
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
            <em>{organismName(b.organism)}</em>
            {commonName(b.organism) ? <span className="gfield__common">{commonName(b.organism)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function BandsView({
  graphs,
  layouts,
  width,
}: {
  graphs: readonly GraphDescription[];
  layouts: readonly LineageLayout[];
  width: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const picture = useRef<Bands | null>(null);
  const geometry = graphsGeometry(width, graphs);
  const place: FieldPlace = useMemo(
    () =>
      bandsPlace(
        {
          left: geometry.scale.x(geometry.scale.first),
          right: geometry.scale.x(geometry.scale.last),
          first: geometry.scale.first,
          last: geometry.scale.last,
        },
        geometry.bands.map((b) => ({ releases: b.releases, top: b.top, bottom: b.bottom })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place is a function of the width and the graphs
    [width, graphs],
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
      stepped: STEPPED,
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
    const stopClock = exposeClock(
      (seconds) => {
        made.drawAt(seconds);
      },
      () => made.work(),
    );
    return () => {
      stopClock();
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

  // The line picked is lifted (its family in full ink).
  const frameOf = (band: number) => place.frames[band];
  const pointOf = (p: BandPick) => {
    const frame = frameOf(p.band);
    const layout = layouts[p.band];
    if (!frame || !layout) return null;
    return linePath(layout, p, frame).at;
  };
  useEffect(() => {
    const point = picked ? pointOf(picked) : null;
    picture.current?.setPointer(point, picked && point ? bandLift(picked.band, picked.id) : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the point is a function of the pick and the place
  }, [picked, place]);

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = box.current?.getBoundingClientRect();
    return rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 0, y: 0 };
  };
  const pickAtPoint = (x: number, y: number): BandPick | null => {
    const hit = bandAt(place, layouts, { x, y });
    const frame = hit ? frameOf(hit.band) : undefined;
    const layout = hit ? layouts[hit.band] : undefined;
    if (!hit || !frame || !layout) return null;
    const n = layout.releases.length;
    const at = fieldAt(frame, x, y);
    return { band: hit.band, id: hit.id, k: Math.max(0, Math.min(n - 1, Math.round(at.x * (n - 1)))) };
  };
  const bandUnder = (y: number) => geometry.bands.findIndex((b) => y >= b.top - 2 && y <= b.bottom + 2);
  // A press opens the band's graph, the band carried into that page's strip (the view transition's `field`): a copy of
  // the band's pixels, over the band, takes the name for the change of page.
  const open = (band: number) => {
    const graph = graphs[band];
    if (!graph) return;
    lendBand(box.current, picture.current?.element ?? null, geometry.bands[band]);
    navigate(href(`/organisms/${graph.organism}`));
  };

  // The keyboard: a line's releases and its neighbours by the field's own moves; past a band's edge, the next band.
  const firstPick = (band: number, at = 0.5): BandPick | null => {
    const layout = layouts[band];
    if (!layout) return null;
    const n = layout.releases.length;
    const k = Math.round(at * (n - 1));
    const column = layout.columns[k] ?? new Int32Array();
    const middle = column[Math.floor(column.length / 2)];
    return middle === undefined ? null : { band, id: middle, k };
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const current = picked ?? firstPick(0);
    if (!current) return;
    const layout = layouts[current.band];
    if (!layout) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open(current.band);
      return;
    }
    const next = keyMove(layout, current, event.key);
    if (next === undefined) return;
    event.preventDefault();
    if (next) {
      setPicked({ ...next, band: current.band });
      return;
    }
    const n = layout.releases.length;
    const at = n > 1 ? current.k / (n - 1) : 0.5;
    const to = event.key === "ArrowDown" ? current.band + 1 : event.key === "ArrowUp" ? current.band - 1 : -1;
    const beyond = to >= 0 && to < layouts.length ? firstPick(to, at) : null;
    if (beyond) setPicked(beyond);
  };

  const pickedLayout = picked ? layouts[picked.band] : undefined;
  const pickedFrame = picked ? frameOf(picked.band) : undefined;
  const line = picked && pickedLayout && pickedFrame ? linePath(pickedLayout, picked, pickedFrame) : null;
  const words = picked && pickedLayout ? pickWords(pickedLayout, graphs[picked.band], picked) : "";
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
        if (event.button !== 0) return;
        const band = bandUnder(local(event).y);
        if (band >= 0) open(band);
      }}
    >
      <BandNames graphs={graphs} width={width} layouts={layouts} />
      <svg
        className="gfield__layer"
        width={width}
        height={geometry.height}
        role="application"
        tabIndex={0}
        aria-label={`The lineages of ${String(graphs.length)} graphs, one band each on one axis of releases. Arrow keys move along a line and between lines and bands; Enter opens the band's graph.`}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          if (!picked) setPicked(firstPick(0));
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
                <line x1={c.x} x2={c.x} y1={b.top} y2={b.bottom} className="gfield__hairline" />
                {label ? (
                  <text x={label.x} y={b.top - 4} textAnchor={label.anchor} className="fig-text gfield__assembly">
                    {label.text}
                  </text>
                ) : null}
              </g>
            );
          });
        })}
        {line && focused ? (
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
        <FigureNote x={line.at.x} y={line.at.y + 12} width={width}>
          <p className="fig-note__title mono">{pickedLayout?.ids[picked.id]}</p>
          <p>
            <em>{organismName(graphs[picked.band]?.organism ?? "")}</em> · release{" "}
            <span className="mono">{pickedLayout?.releases[picked.k]}</span>
          </p>
          <p className="fig-note__quiet">{pickedLayout ? lineWords(pickedLayout, picked.id) : ""}</p>
          <p className="fig-note__quiet">A press opens this graph&apos;s page.</p>
        </FigureNote>
      ) : null}
    </div>
  );
}
