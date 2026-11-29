// The release axis and the assembly bands of every SVG figure (DESIGN.md, "The figure grammar"): the bands behind the
// drawing, alternately shaded, each named by one rule (its name and releases, its name, its short name, inside the
// band; else on the row under the names, centred on its band over a bracket that spans the band, the bands then
// beginning under that row so that no band's edge crosses a name), and the release axis under it (a tick per release where there is room,
// longer every fifth, the first and last release and the round ones labelled where they do not touch).
import { bandRange, labelEvery, shortNames, type Band, type ReleaseScale } from "./releases";
import { FIG_TEXT, placeLabels, type LabelRequest, type PlacedLabel } from "./labels";

/** The assembly bands as columns behind a figure. `labelY`: the baseline of the names inside the bands; `outerY`: the
 *  baseline of a second row of names, for the name of a band that has no room inside, with a bracket under it that spans
 *  its own band (none: such a band is named by its short name where it fits, and always in the figure's caption). `view`: the extent drawn (a zoomed figure). */
export function Bands({
  bands,
  scale,
  top,
  bottom,
  labels = true,
  ranges = true,
  labelY,
  outerY,
  view,
}: {
  bands: Band[];
  scale: ReleaseScale;
  top: number;
  bottom: number;
  labels?: boolean;
  /** Write each band's releases after its name where it has room (false: the name alone, its releases on pointing). */
  ranges?: boolean;
  labelY?: number;
  outerY?: number;
  view?: [number, number];
}) {
  const [v0, v1] = view ?? [scale.x0, scale.x1];
  const short = shortNames(bands.map((b) => b.name));
  const extent = (band: Band) => {
    const left = scale.x(band.first - 0.5);
    const right = scale.x(band.last + 0.5);
    return { left, right, l: Math.max(left, v0), r: Math.min(right, v1) };
  };
  const inside: LabelRequest[] = bands.map((band) => {
    const { l, r } = extent(band);
    const name = band.name;
    const forms = [...(ranges ? [`${name} ${bandRange(band)}`] : []), name, short.get(name) ?? name].filter(
      (f, i, all) => all.indexOf(f) === i,
    );
    return {
      key: `${band.assembly}-${band.first}`,
      anchor: l + 6,
      forms,
      align: "start",
      rows: ["in"],
      bounds: [l + 6, r - 4],
    };
  });
  const placedInside = labels ? placeLabels(inside, { bounds: [v0, v1] }) : new Map<string, PlacedLabel>();
  const outside: LabelRequest[] =
    labels && outerY !== undefined
      ? bands
          .filter((band) => !placedInside.has(`${band.assembly}-${band.first}`))
          .map((band) => {
            const { l, r } = extent(band);
            return {
              key: `${band.assembly}-${band.first}`,
              anchor: (l + r) / 2,
              forms: [band.name, short.get(band.name) ?? band.name],
              align: "center" as const,
              rows: ["out"],
            };
          })
          .filter((request) => request.anchor >= v0 && request.anchor <= v1)
      : [];
  const placedOutside = placeLabels(outside, {
    bounds: [v0, v1],
  });
  // A name set on the second row stands over its neighbours' place: the bands then begin under that row (and its
  // bracket), so that the name and every name above it stand on the figure's ground and no band's edge crosses one.
  const bandTop = placedOutside.size && outerY !== undefined ? Math.max(top, outerY + 6) : top;
  return (
    <g className="fig-bands" aria-hidden="true">
      {bands.map((band, i) => {
        const { left, right } = extent(band);
        return (
          <g key={`${band.assembly}-${band.first}`}>
            <rect
              x={left}
              y={bandTop}
              width={Math.max(0, right - left)}
              height={Math.max(0, bottom - bandTop)}
              className={i % 2 ? "fig-band fig-band--b" : "fig-band"}
            />
            {i > 0 ? <line x1={left} x2={left} y1={bandTop} y2={bottom} className="fig-band__edge" /> : null}
          </g>
        );
      })}
      {bands.map((band) => {
        const key = `${band.assembly}-${band.first}`;
        const inner = placedInside.get(key);
        const outer = placedOutside.get(key);
        return (
          <g key={`label-${key}`}>
            {inner ? (
              <text x={inner.x} y={labelY ?? top + 14} className="fig-band__name">
                {ranges ? null : <title>{`${band.name}, releases ${bandRange(band)}`}</title>}
                {inner.text.startsWith(`${band.name} `) ? (
                  <>
                    {band.name}
                    <tspan className="fig-band__range"> {bandRange(band)}</tspan>
                  </>
                ) : (
                  inner.text
                )}
              </text>
            ) : null}
            {outer && outerY !== undefined ? (
              <>
                {/* The name stands over its neighbours' ground: a bracket under it spans its own band, edge to edge,
                    so the name is read as that band's and no other's. */}
                <path
                  className="fig-band__bracket"
                  d={(() => {
                    const { l, r } = extent(band);
                    const y = outerY + 4;
                    return `M${(l + 1).toFixed(1)},${y - 3}V${y}H${(r - 1).toFixed(1)}V${y - 3}`;
                  })()}
                />
                <text x={outer.x} y={outerY} textAnchor={outer.anchor} className="fig-band__name fig-band__name--out">
                  {ranges ? null : <title>{`${band.name}, releases ${bandRange(band)}`}</title>}
                  {outer.text}
                </text>
              </>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

/** The release axis: a hairline with a tick per release where there is room, longer every fifth and at a labelled
 *  release; the first and the last release labelled, then the round releases (every tenth, then every fifth) where
 *  they touch no label already placed; every label inside `bounds` (the figure's own box). `years` (lib/releaseDates.ts,
 *  `yearRow`): a quiet row of years under the releases, each at the first release published in it, placed by the
 *  same rule (a year that touches one already placed is left out; the first is always tried first). */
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
  const yearsPlaced =
    labels && years?.length
      ? placeLabels(
          years.map((m) => ({
            key: String(m.year),
            anchor: scale.x(m.release),
            forms: [String(m.year)],
            align: "start" as const,
            rows: ["years"],
          })),
          { bounds: box, gap: 12 },
        )
      : new Map<string, PlacedLabel>();
  return (
    <g className="fig-axis" aria-hidden="true">
      <line x1={scale.x0} x2={scale.x1} y1={y} y2={y} className="fig-axis__line" />
      {releases.map((r) => {
        const major = placed.has(String(r));
        const mid = r % 5 === 0;
        const size = major ? 6 : mid ? 4 : scale.step >= 4 ? 2.5 : 0;
        if (!size) return null;
        return <line key={r} x1={scale.x(r)} x2={scale.x(r)} y1={y} y2={y + size} className="fig-axis__tick" />;
      })}
      {[...placed.values()].map((p) => (
        <text key={p.key} x={p.x} y={y + 8 + FIG_TEXT} textAnchor={p.anchor} className="fig-axis__label">
          {p.text}
        </text>
      ))}
      {[...yearsPlaced.values()].map((p) => (
        <text key={`year-${p.key}`} x={p.x} y={y + 12 + 2 * FIG_TEXT} textAnchor={p.anchor} className="fig-axis__year">
          {p.text}
        </text>
      ))}
    </g>
  );
}
