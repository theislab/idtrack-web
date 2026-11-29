// The small release figures of the batch pages: a scale of the graph's releases with the assemblies that serve them,
// read by the list's inference. Each release is one cell of equal width (src/lib/releaseAxis.ts); labels are placed
// by the room measured, never cut.
import { placeLabels as place, placeYears, textWidth } from "./figure/labels";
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

/** The years of the row placed by the one rule of a row of years (`placeYears`). */
function yearLabels(
  row: readonly { release: number; year: number }[],
  at: (release: number) => number,
  width: number,
): { key: string; text: string; left: number }[] {
  if (!width || !row.length) return [];
  const placed = placeYears(row, (release) => at(release) * width, [0, width]);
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

/** The assemblies behind a lane or bars: a dashed hairline where the assembly changes; no band is filled. */
export function BandBackdrop({ bands }: { bands: Band[] }) {
  return (
    <>
      {bands.slice(1).map((band) => (
        <span
          key={`${band.assembly}-${band.first}`}
          className="rband"
          style={{ left: pct(band.left), width: pct(band.width) }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}
