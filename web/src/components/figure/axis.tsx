// The release axis and the assemblies of every SVG figure (DESIGN.md, "The figure grammar"): an assembly is a dashed
// 1 px hairline at its first release with its name over it, in the monospaced face at 11 px, as the home and the five
// fields draw it; no band is filled. The names stand on one row above the drawing, the hairlines beginning under that
// row, so no line crosses a name. One rule names them at every width: each name begins at its hairline (the first at
// the rule's start) in the first of its forms (its name and releases, its name, its short name) that ends before the
// next assembly's hairline; a name with no such form is left out (the Key, the assemblies' row and the figure's words
// name every assembly), except the current assembly, which is always named and may run on to the rule's end. The
// release axis under it: a tick per release where there is room, longer every fifth, the first and last release and
// the round ones labelled where they do not touch.
import { assemblyNames } from "./assemblyNames";
import { bandRange, labelEvery, type Band, type ReleaseScale } from "./releases";
import { FIG_TEXT, placeLabels, placeYears, type LabelRequest, type PlacedLabel } from "./labels";
import { snap } from "../../lib/path/geometry";

/** The screen's pixel ratio now (a figure is drawn again when its width changes). */
function ratio(): number {
  return typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
}

/** A 1 px hairline's place on whole device pixels (both its edges on the device grid), so it is drawn crisp. */
function hairline(v: number): number {
  return snap(v, 1, ratio());
}

/** The assemblies of a figure: a dashed hairline at each change, from `top` (under the names' row where names are
 *  drawn) to `bottom`, and each assembly's name by the rule above, its baseline at `labelY`. `view`: the extent drawn
 *  (a zoomed figure). */
export function Bands({
  bands,
  scale,
  top,
  bottom,
  labels = true,
  ranges = true,
  labelY,
  view,
}: {
  bands: Band[];
  scale: ReleaseScale;
  top: number;
  bottom: number;
  labels?: boolean;
  /** Write each assembly's releases after its name where it has room (false: the name alone, its releases on
   *  pointing). */
  ranges?: boolean;
  labelY?: number;
  view?: [number, number];
}) {
  const [v0, v1] = view ?? [scale.x0, scale.x1];
  const placed = labels ? assemblyNames(bands, scale, [v0, v1], ranges) : new Map<string, PlacedLabel>();
  const baseline = labelY ?? top + 14;
  // The hairlines begin under the names' row, so that no line crosses a name.
  const lineTop = placed.size ? Math.max(top, baseline + 5) : top;
  return (
    <g className="fig-bands" aria-hidden="true">
      {bands.map((band, i) => {
        const x = hairline(scale.x(band.first - 0.5));
        if (i === 0 || x < v0 || x > v1) return null;
        return (
          <line
            key={`${band.assembly}-${band.first}`}
            x1={x}
            x2={x}
            y1={lineTop}
            y2={bottom}
            className="fig-band__edge"
          />
        );
      })}
      {bands.map((band) => {
        const key = `${band.assembly}-${band.first}`;
        const name = placed.get(key);
        if (!name) return null;
        return (
          <text key={`label-${key}`} x={name.x} y={baseline} className="fig-band__name">
            {ranges ? null : <title>{`${band.name}, releases ${bandRange(band)}`}</title>}
            {name.text.startsWith(`${band.name} `) ? (
              <>
                {band.name}
                <tspan className="fig-band__range"> {bandRange(band)}</tspan>
              </>
            ) : (
              name.text
            )}
          </text>
        );
      })}
    </g>
  );
}

/** The release axis: a hairline with a tick per release where there is room, longer every fifth and at a labelled
 *  release; the first and the last release labelled, then the round releases (every tenth, then every fifth) where
 *  they touch no label already placed; every label inside `bounds` (the figure's own box). `years` (lib/releaseDates.ts,
 *  `yearRow`): a quiet row of years under the releases, each at the first release published in it, placed by the
 *  one rule of a row of years (`placeYears`). */
export function ReleaseTicks({
  scale,
  y,
  releases,
  labels = true,
  bounds,
  years,
}: {
  scale: ReleaseScale;
  y: number;
  releases: readonly number[];
  labels?: boolean;
  bounds?: [number, number];
  years?: readonly { release: number; year: number }[];
}) {
  const every = labelEvery(scale.step);
  const first = releases[0];
  const last = releases[releases.length - 1];
  const box: [number, number] = bounds ?? [scale.x0 - scale.step / 2, scale.x1 + scale.step / 2];
  const requests: LabelRequest[] = [];
  const add = (r: number) =>
    requests.push({ key: String(r), anchor: scale.x(r), forms: [String(r)], align: "center", rows: ["axis"] });
  if (first !== undefined) add(first);
  if (last !== undefined && last !== first) add(last);
  for (const r of releases) if (r % (every * 2) === 0 && r !== first && r !== last) add(r);
  for (const r of releases) if (r % every === 0 && r % (every * 2) !== 0 && r !== first && r !== last) add(r);
  const placed = labels ? placeLabels(requests, { bounds: box, gap: 8 }) : new Map<string, PlacedLabel>();
  const yearsPlaced = labels && years?.length ? placeYears(years, scale.x, box) : new Map<string, PlacedLabel>();
  // The rule and its ticks on whole device pixels: the rule's row and each tick's column crisp at every ratio.
  const dpr = ratio();
  const row = hairline(y);
  const edge = (v: number) => Math.round(v * dpr) / dpr;
  return (
    <g className="fig-axis" aria-hidden="true">
      <line x1={edge(scale.x0)} x2={edge(scale.x1)} y1={row} y2={row} className="fig-axis__line" />
      {releases.map((r) => {
        const major = placed.has(String(r));
        const mid = r % 5 === 0;
        const size = major ? 6 : mid ? 4 : scale.step >= 4 ? 2.5 : 0;
        if (!size) return null;
        const x = hairline(scale.x(r));
        return <line key={r} x1={x} x2={x} y1={row} y2={edge(row + size)} className="fig-axis__tick" />;
      })}
      {[...placed.values()].map((p) => (
        <text key={p.key} x={p.x} y={y + 8 + FIG_TEXT} textAnchor={p.anchor} className="fig-axis__label">
          {p.text}
        </text>
      ))}
      {[...yearsPlaced.values()]
        .sort((a, b) => a.t0 - b.t0)
        .map((p) => (
          <text
            key={`year-${p.key}`}
            x={p.x}
            y={y + 12 + 2 * FIG_TEXT}
            textAnchor={p.anchor}
            className="fig-axis__year"
          >
            {p.text}
          </text>
        ))}
    </g>
  );
}
