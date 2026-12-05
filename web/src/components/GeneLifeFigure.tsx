// A gene id's life, drawn (the gene's page, pages/GenePage.tsx): the graph's releases as a lineage field lays them, the
// id's thread over every run of releases a version of it is listed at, a version's tick where it changes version, a
// cap after its last release where the graph lists it no longer; Ensembl's events with other gene ids as the path
// drawing's history steps (`Mark`): the links of one release step meet the thread at one knot on its boundary (a disc
// for a split or a merge, a tick for a replacement, framed where the step crosses an assembly), each other id a loose
// end on a lane of its own, the earlier ids above the thread and the later below, their ids in the plate's gutter, each
// a link to its own page (set over the drawing as text, which the drawing itself is hidden from a screen reader as).
// From the api's answer alone (lib/genePage.ts). No pen: nothing was walked; the drawing fades in once.
import type { GeneLife, GraphDescription } from "../api/types";
import { geneHref, geneView, versionSuffix, type GeneView } from "../lib/genePage";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Bands, ReleaseTicks } from "./figure/axis";
import { ruleSpan } from "./figure/gutter";
import type { LegendEntry } from "./figure/legendEntries";
import { Plate } from "./figure/Plate";
import { assemblyBands, releaseScale, type ReleaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { lifeSwatch, markSwatch, threadSwatch } from "./path/lifeKey";
import { Mark } from "./path/marks";
import { Link } from "./ui";

/** The other ids drawn on each side (the rest are counted under them, every one is in the table of events). */
export const OTHERS_DRAWN = 6;
/** A lane's height, and the room over the lanes for the assemblies' names. */
const ROW = 28;
const TOP = 24;
/** Half the widest mark at row size: the first and last releases stand that far inside the rule's ends. */
const INSET = 5;
/** The advance of one character of the figures' text (11 px in the monospaced face). */
const CHAR = 6.7;
/** A loose end's level length, and the reach of the curve that brings it to the knot. */
const STUB = 12;

/** The lanes: the earlier ids drawn, the id itself, the later ids drawn; and the ids counted on each side. */
function lanesOf(view: GeneView): {
  ids: { id: string; label: string; side: "before" | "after" | null }[];
  more: Record<"before" | "after", number>;
} {
  const more = { before: 0, after: 0 };
  const label = new Map<string, string>();
  for (const fan of view.fans)
    for (const link of fan.links) if (!label.has(link.otherStable)) label.set(link.otherStable, link.other);
  const side = (s: "before" | "after") => {
    const all = view.others.filter((o) => o.side === s);
    more[s] = Math.max(0, all.length - OTHERS_DRAWN);
    return all.slice(0, OTHERS_DRAWN).map((o) => ({ id: o.id, label: label.get(o.id) ?? o.id, side: s }));
  };
  const before = side("before");
  const after = side("after");
  return { ids: [...before, { id: view.gene, label: view.gene, side: null }, ...after], more };
}

/** The x of the boundary between two releases of an event (the middle of the step). */
function boundary(scale: ReleaseScale, old: number, next: number): number {
  return (scale.x(old) + scale.x(next)) / 2;
}

/** The Key: exactly the marks drawn. */
function legendOf(view: GeneView): LegendEntry[] {
  const entries: LegendEntry[] = [
    {
      key: "thread",
      swatch: threadSwatch(),
      text: "The gene id, over the releases at which a version of it is listed",
    },
  ];
  if (view.own.some((m) => m.kind === "version"))
    entries.push({ key: "version", lights: "version", swatch: markSwatch("version"), text: "A new version of it" });
  if (view.own.some((m) => m.kind === "loop"))
    entries.push({
      key: "loop",
      lights: "loop",
      swatch: markSwatch("loop"),
      text: "A re-mapping of a version to itself",
    });
  if (view.retired !== null)
    entries.push({
      key: "cap",
      swatch: lifeSwatch(
        <>
          <path className="pd-thread" d="M2,8H15" />
          <path className="pd-thread gene-life__cap" d="M15,2V14" />
        </>,
      ),
      text: "Its last release: the next lists it no longer",
    });
  if (view.fans.length)
    entries.push({
      key: "other",
      swatch: lifeSwatch(<path className="pd-loose" d="M2,8H28" />),
      text: "Another gene id, which passed into it or to which it passed",
    });
  if (view.fans.some((f) => f.kind === "event"))
    entries.push({ key: "event", lights: "event", swatch: markSwatch("event"), text: "A split, a merge, or both" });
  if (view.fans.some((f) => f.kind === "replacement"))
    entries.push({ key: "replacement", lights: "version", swatch: markSwatch("replacement"), text: "A replacement" });
  if (view.fans.some((f) => f.crossing) || view.own.some((m) => m.crossing))
    entries.push({
      key: "handoff",
      lights: "handoff",
      swatch: lifeSwatch(<Mark kind="event" x={15} y={8} scale="row" framed />),
      text: "A step between two genome assemblies",
    });
  return entries;
}

export function GeneLifeFigure({
  life,
  description,
  organism,
  marked,
  request,
  summary,
}: {
  life: GeneLife;
  description: GraphDescription;
  /** The graph's organism, whose gene pages the other ids link to. */
  organism: string;
  /** The version the address names (null: none), labelled strong. */
  marked: string | null;
  request: string;
  summary: string;
}) {
  const view = geneView(life);
  const { ref, width: measured } = useWidth<HTMLDivElement>(1232);
  const width = Math.max(240, measured);
  const span = ruleSpan(width);
  const phone = span.gutter === 0;
  const scale = releaseScale(description.releases, span.x0 + INSET, span.x1 - INSET);
  const half = scale.step / 2;
  const years = useYearRow(description.releases, span.x1 - span.x0);
  const bands = assemblyBands(description);
  const { ids, more } = lanesOf(view);
  // On a phone each lane's id stands over its lane, so the lanes are a row of text apart further.
  const row = phone ? ROW + 8 : ROW;
  const laneY = new Map(ids.map((lane, i) => [lane.id, TOP + i * row + row / 2 + (phone ? 6 : 0)]));
  const y = laneY.get(view.gene) ?? TOP;
  const counted = (more.before ? 1 : 0) + (more.after ? 1 : 0);
  const height = TOP + ids.length * row + (phone ? 6 : 0) + counted * 14 + 6;
  const reach = Math.max(STUB, Math.min(28, scale.step * 1.5));
  // The versions' labels, left to right; one that would touch the one before it gives way (the version the address
  // names never does): every version is in the table under the figure.
  const labelled: { gene: string; x: number; end: number }[] = [];
  for (const v of view.versions) {
    const first = v.runs[0];
    if (!first) continue;
    const x = scale.x(first[0]) - half + 2;
    const next = { gene: v.gene, x, end: x + versionSuffix(v.gene).length * CHAR };
    const last = labelled[labelled.length - 1];
    if (last && x < last.end + 4) {
      if (last.gene === marked) continue;
      labelled.pop();
    }
    labelled.push(next);
  }
  // The id's own lane is named in the drawing; another id's name is a link set over the drawing at the same place.
  const label = (text: string, ly: number, key: string) =>
    phone ? (
      <text key={key} className="fig-text gene-life__label fig-text--strong" x={0} y={ly - 9}>
        {text}
      </text>
    ) : (
      <text
        key={key}
        className="fig-text gene-life__label fig-text--strong"
        x={span.gutter - 12}
        y={ly + 4}
        textAnchor="end"
      >
        {text}
      </text>
    );
  const linkAt = (ly: number) =>
    phone ? { left: 0, top: ly - 21 } : { left: 0, width: span.gutter - 12, top: ly - 8, textAlign: "end" as const };
  return (
    <Plate
      className="gene-life"
      claim={
        <>
          <span className="mono">{view.gene}</span> through the graph&rsquo;s releases
        </>
      }
      request={request}
      summary={summary}
      legend={legendOf(view)}
      rule={
        <svg className="gene-life__rule" width={width} height={26 + YEAR_ROW} aria-hidden="true" focusable="false">
          <ReleaseTicks
            scale={scale}
            y={0.5}
            releases={description.releases}
            bounds={[span.x0, span.x1]}
            years={years}
          />
        </svg>
      }
    >
      <div className="gene-life__figure" ref={ref}>
        <svg className="gene-life__svg pd pd--row" width={width} height={height} aria-hidden="true" focusable="false">
          <Bands bands={bands} scale={scale} top={0} bottom={height} labelY={13} ranges={false} />
          {/* The other ids: a loose end each, brought by one curve to the knot of its release step. */}
          {view.fans.map((fan) =>
            fan.links.map((link, k) => {
              const ly = laneY.get(link.otherStable);
              if (ly === undefined) return null;
              const xb = boundary(scale, fan.old, fan.next);
              const far = fan.side === "before" ? xb - reach : xb + reach;
              const end = fan.side === "before" ? far - STUB : far + STUB;
              const mid = (far + xb) / 2;
              const d = `M${String(end)},${String(ly)}H${String(far)}C${String(mid)},${String(ly)} ${String(mid)},${String(y)} ${String(xb)},${String(y)}`;
              return (
                <path key={`${fan.side}|${String(fan.old)}|${link.other}|${String(k)}`} className="pd-loose" d={d} />
              );
            }),
          )}
          {/* The id's own thread, run by run, and its cap after its last release where the graph lists it no longer. */}
          {view.runs.map(([a, b]) => (
            <path
              key={`${String(a)}-${String(b)}`}
              className="pd-thread gene-life__thread"
              data-run={`${String(a)}-${String(b)}`}
              d={`M${String(scale.x(a) - half)},${String(y)}H${String(scale.x(b) + half)}`}
            />
          ))}
          {view.retired !== null && view.runs.length ? (
            <path
              className="pd-thread gene-life__cap"
              d={`M${String(scale.x(view.runs[view.runs.length - 1]?.[1] ?? 0) + half)},${String(y - 6)}V${String(y + 6)}`}
            />
          ) : null}
          {/* Each version's label over its first stretch (under it on a phone, where the lane's id stands over it), the
              version the address names strong. */}
          {labelled.map(({ gene, x }) => {
            const strong = gene === marked;
            return (
              <text
                key={gene}
                className={`fig-text gene-life__version${strong ? " fig-text--strong" : ""}`}
                data-version={gene}
                x={x}
                y={phone ? y + 14 : y - 7}
              >
                {versionSuffix(gene)}
              </text>
            );
          })}
          {view.own.map((m) => (
            <g key={`${String(m.old)}-${String(m.next)}-${m.kind}`} className="gene-life__own" data-release={m.next}>
              <Mark
                kind={m.kind}
                x={m.kind === "loop" ? scale.x(m.next) : boundary(scale, m.old, m.next)}
                y={y}
                scale="row"
                framed={m.crossing}
              />
            </g>
          ))}
          {view.fans.map((fan) => (
            <g
              key={`${fan.side}|${String(fan.old)}`}
              className="gene-life__knot"
              data-side={fan.side}
              data-release={fan.next}
            >
              <Mark kind={fan.kind} x={boundary(scale, fan.old, fan.next)} y={y} scale="row" framed={fan.crossing} />
            </g>
          ))}
          {label(view.gene, y, view.gene)}
          {(["before", "after"] as const).map((s, i) =>
            more[s] ? (
              <text
                key={s}
                className="fig-text pd-label--more"
                x={phone ? 0 : span.gutter - 12}
                y={TOP + ids.length * row + (phone ? 6 : 0) + 11 + i * 14}
                textAnchor={phone ? "start" : "end"}
              >
                +{more[s]} more {s === "before" ? "earlier" : "later"} ids
              </text>
            ) : null,
          )}
        </svg>
        {ids.map((lane) =>
          lane.side === null ? null : (
            <span key={lane.id} className="gene-life__name" style={linkAt(laneY.get(lane.id) ?? 0)}>
              <Link className="gene-life__link" to={geneHref(organism, lane.label)}>
                {lane.label}
              </Link>
            </span>
          ),
        )}
      </div>
    </Plate>
  );
}
