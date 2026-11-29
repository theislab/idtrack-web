// The small release figures of the batch pages: a scale of the graph's releases with the assemblies that serve them,
// and bars of counts per release. Each release is one cell of equal width (src/lib/releaseAxis.ts); labels are placed
// by the room measured, never cut.
import { groupedInteger } from "../lib/numbers";
import { placeLabels as place, textWidth, type PlacedLabel } from "./figure/labels";
import { bandRange, shortNames, tickLabels, type Axis, type AxisBand as Band, type Run } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { spanOf } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { useYearRow } from "../lib/useYearRow";
import "../styles/release-date.css";

const pct = (fraction: number) => `${(fraction * 100).toFixed(4)}%`;

/** How wide a label of the scale is (its monospaced 11 px text, with a little room). */
const labelWidth = (text: string) => textWidth(text) + 6;

export interface ScaleMark {
  release: number;
  label: string;
  /** `target`: a line drawn strong; `run`: the edge of a highlighted run. */
  kind: "target" | "run";
}

const NO_MARKS: readonly ScaleMark[] = [];
const NO_RUNS: readonly Run[] = [];

/** The scale above a figure: the assemblies serving each release (bands, named where they have room), every release
 *  as a tick, the labelled releases, and marks (the target release, the edges of the runs pointed at). */
export function ReleaseScale({
  axis,
  bands,
  marks = NO_MARKS,
  highlight = NO_RUNS,
  label,
  position = "above",
}: {
  axis: Axis;
  bands: Band[];
  marks?: readonly ScaleMark[];
  /** Runs drawn over the scale (those of a lane pointed at), with their first and last release named. */
  highlight?: readonly Run[];
  label?: string;
  /** Above a figure (band names first) or below a plot (ticks first). */
  position?: "above" | "below";
}) {
  const { ref, width } = useWidth<HTMLDivElement>(0);
  const n = axis.releases.length;
  const perRelease = n ? width / n : 0;
  const gap = perRelease ? Math.max(2, Math.ceil(labelWidth("000") / perRelease)) : 10;
  const labels = width ? tickLabels(axis, gap) : [];
  const edges = highlight.flatMap((run) =>
    run.first === run.last
      ? [{ release: run.first, at: run.left + run.width / 2 }]
      : [
          { release: run.first, at: run.left + 0.5 / n },
          { release: run.last, at: run.left + run.width - 0.5 / n },
        ],
  );
  const at = (release: number) => ((axis.index.get(release) ?? 0) + 0.5) / n;
  // The row of years under the ticks (DESIGN.md, "Release dates"), and the span said with the scale.
  const { dates } = useReleaseDates();
  const span = spanOf(dates, axis.releases);
  const years = yearLabels(useYearRow(axis.releases, width), at, width);
  const shorts = shortNames(bands.map((b) => b.name));
  const placed = width
    ? placeLabels(
        [
          ...marks.map((m) => ({
            key: `m-${m.kind}-${m.release}`,
            at: at(m.release),
            text: m.label,
            className: `rscale__mark rscale__mark--${m.kind}`,
          })),
          ...edges.map((e, i) => ({
            key: `e-${e.release}-${i}`,
            at: e.at,
            text: String(e.release),
            className: "rscale__edge",
          })),
          ...labels.map((r) => ({
            key: `l-${r}`,
            at: at(r),
            text: String(r),
            className: `rscale__label ${edges.length ? "rscale__label--quiet" : ""}`,
          })),
        ],
        width,
      )
    : [];
  return (
    <div
      className={`rscale rscale--${position} release-axis`}
      ref={ref}
      role="img"
      aria-label={`${label ?? scaleWords(axis, bands)}${span ? ` (${span})` : ""}`}
    >
      <div className="rscale__bands" aria-hidden="true">
        {bands.map((band) => {
          const px = band.width * width;
          const range = bandRange(band);
          const full = `${band.name} ${range}`;
          const short = shorts.get(band.name) ?? band.name;
          const text = [full, band.name, short].find((t) => px >= labelWidth(t) + 4) ?? "";
          return (
            <span
              key={`${band.assembly}-${band.first}`}
              className="rscale__band"
              style={{ left: pct(band.left), width: pct(band.width) }}
              title={`${band.name} (assembly ${band.assembly}) serves releases ${range}`}
            >
              {text}
            </span>
          );
        })}
      </div>
      <div className="rscale__ticks" aria-hidden="true">
        {perRelease >= 3
          ? axis.releases.map((r, i) => (
              <span
                key={r}
                className={`rscale__tick ${r % 10 === 0 ? "rscale__tick--ten" : r % 5 === 0 ? "rscale__tick--five" : ""}`}
                style={{ left: pct((i + 0.5) / n) }}
              />
            ))
          : null}
        {highlight.map((run) => (
          <span key={`h-${run.first}`} className="rscale__run" style={{ left: pct(run.left), width: pct(run.width) }} />
        ))}
        {placed.map((item) => (
          <span key={item.key} className={item.className} style={{ left: `${item.left.toFixed(2)}px` }}>
            {item.text}
          </span>
        ))}
      </div>
      {years.length ? (
        <div className="rscale__years" aria-hidden="true">
          {years.map((y) => (
            <span key={y.key} className="rscale__year" style={{ left: `${y.left.toFixed(2)}px` }}>
              {y.text}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The years of the row placed by the figure grammar's placer, each starting at its first release, left out where it
 *  would touch one placed before it. */
function yearLabels(
  row: readonly { release: number; year: number }[],
  at: (release: number) => number,
  width: number,
): { key: string; text: string; left: number }[] {
  if (!width || !row.length) return [];
  const placed = place(
    row.map((m) => ({
      key: String(m.year),
      anchor: at(m.release) * width,
      forms: [String(m.year)],
      align: "start" as const,
      rows: ["years"],
    })),
    { bounds: [0, width], gap: 12 },
  );
  return [...placed.values()].map((p) => ({ key: p.key, text: p.text, left: p.t0 }));
}

interface LabelItem {
  key: string;
  /** The place of the label's anchor, as a fraction of the axis. */
  at: number;
  text: string;
  className: string;
}

/** Place labels in the order given (the first has the highest priority) by the figure grammar's placer: each centred
 *  on its place, shifted inside the scale at its ends, and left out where it would touch a label already placed. */
function placeLabels(items: LabelItem[], width: number): (LabelItem & { left: number })[] {
  const placed = place(
    items.map((item) => ({
      key: item.key,
      anchor: item.at * width,
      forms: [item.text],
      align: "center" as const,
      rows: ["scale"],
    })),
    { bounds: [0, width], gap: 9 },
  );
  return items.flatMap((item) => {
    const label = placed.get(item.key);
    return label ? [{ ...item, left: label.t0 - 3 }] : [];
  });
}

function scaleWords(axis: Axis, bands: Band[]): string {
  const first = axis.releases[0];
  const last = axis.releases[axis.releases.length - 1];
  const served = bands
    .map((b) => `${b.name} serves ${b.first === b.last ? b.first : `${b.first} to ${b.last}`}`)
    .join("; ");
  return `Releases ${String(first)} to ${String(last)}. ${served}.`;
}

/** The assembly bands behind a lane or bars: the second, fourth... band shaded, a hairline where the assembly changes. */
export function BandBackdrop({ bands }: { bands: Band[] }) {
  return (
    <>
      {bands.map((band, i) => (
        <span
          key={`${band.assembly}-${band.first}`}
          className={`rband ${i % 2 ? "rband--alt" : ""} ${i ? "rband--edge" : ""}`}
          style={{ left: pct(band.left), width: pct(band.width) }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

/** The steps of Ensembl's history on a batch's best paths, release by release: a column at each release where a path
 *  took a step, as tall as the number of identifiers that stepped there, stacked by kind in its family's hue (history,
 *  splits and merges, assembly changes; DESIGN.md, the figure grammar). The tallest columns carry the number of identifiers that stepped there, where
 *  they have room. */
export function EventStrip({
  axis,
  bands,
  events,
  rows,
  label,
}: {
  axis: Axis;
  bands: Band[];
  events: Map<number, Map<string, number>>;
  /** The identifiers that stepped at each release (each once), written on the tallest columns. */
  rows: Map<number, number>;
  label: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(0);
  const n = axis.releases.length;
  const height = 96;
  const top = 16;
  const base = height - 2;
  const columns = [...events.entries()].filter(([release]) => axis.index.has(release));
  // A column is as tall as the identifiers that stepped at its release, each once (the number written on it); an
  // identifier whose step is of several kinds shares its height among their hues, so height and number agree.
  const totals = columns.map(([release, kinds]) => [release, rows.get(release) ?? sumOf(kinds)] as const);
  const max = Math.max(1, ...totals.map(([, t]) => t));
  const cell = width / Math.max(1, n);
  const barWidth = Math.max(2, Math.min(10, cell - 1));
  const scale = (count: number) => ((base - top) * count) / max;
  const x = (release: number) => (((axis.index.get(release) ?? 0) + 0.5) / n) * width;
  const order: [string, string][] = [
    ["handoff", "handoff"],
    ["split", "event"],
    ["merge", "event"],
    ["replaced", "history"],
    ["version", "history"],
    ["remap", "history"],
  ];
  const tallest = [...totals].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6);
  const named = (release: number) => groupedInteger(rows.get(release) ?? 0);
  const placed = width
    ? place(
        tallest.map(([release]) => ({
          key: String(release),
          anchor: x(release),
          forms: [named(release)],
          align: "center" as const,
          rows: ["top"],
        })),
        { bounds: [0, width], gap: 6 },
      )
    : new Map<string, PlacedLabel>();
  return (
    <div className="events" ref={ref} role="img" aria-label={label}>
      {width ? (
        <svg className="events__plot" width={width} height={height} aria-hidden="true">
          {bands.map((band, i) =>
            i % 2 ? (
              <rect
                key={`r-${band.first}`}
                className="travel__band"
                x={band.left * width}
                y={0}
                width={band.width * width}
                height={base}
              />
            ) : null,
          )}
          {bands.map((band, i) =>
            i ? (
              <line
                key={band.first}
                className="travel__edge"
                x1={band.left * width}
                x2={band.left * width}
                y1={0}
                y2={base}
              />
            ) : null,
          )}
          {columns.map(([release, kinds]) => {
            let y = base;
            const cx = x(release);
            const stepped = rows.get(release) ?? sumOf(kinds);
            const share = stepped / Math.max(1, sumOf(kinds));
            return (
              <g key={release}>
                {order.map(([kind, hue]) => {
                  const count = kinds.get(kind) ?? 0;
                  if (!count) return null;
                  const h = Math.max(1.5, scale(count * share));
                  y -= h;
                  return (
                    <rect
                      key={kind}
                      className={`events__bar events__bar--${hue}`}
                      x={cx - barWidth / 2}
                      y={y}
                      width={barWidth}
                      height={h}
                    />
                  );
                })}
              </g>
            );
          })}
          <line className="travel__axis" x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} />
        </svg>
      ) : null}
      {tallest.map(([release, total]) => {
        const p = placed.get(String(release));
        if (!p) return null;
        return (
          <span
            key={release}
            className="travel__count"
            style={{
              left: `${(p.t0 - 1).toFixed(2)}px`,
              top: `${Math.max(0, base - scale(total) - 15).toFixed(2)}px`,
            }}
            aria-hidden="true"
          >
            {named(release)}
          </span>
        );
      })}
    </div>
  );
}

const sumOf = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
