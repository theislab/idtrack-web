// The life of an identifier that converts to nothing (`no_conversion`): what it was at the release it is read at, and
// over which releases each gene it named there exists, drawn on the release axis over the assembly bands, with the
// names the external databases gave each gene there. Read from the api alone: the same identifier converted at the
// release it is read at, with its path (each gene's `active` releases and places), and the names of each gene at that
// release (`/names-of`), at most three genes. The end of a gene's life in the direction asked (its last release for a
// walk forward, its first for a walk back in time) is read from the releases at which it exists, as everywhere in the
// figures, with where the gene lies; the result's own reason says why nothing is reached at the target release.
import type { ConversionResult, GraphDescription, PathNode } from "../api/types";
import { api } from "../api/client";
import { assemblyNames, assemblyText } from "../lib/pathReading";
import { useRequest } from "../lib/useRequest";
import { Bands, ReleaseTicks } from "./figure/axis";
import { GeneBar, StepGlyph } from "./figure/glyphs";
import { FigureCaption } from "./figure/Legend";
import { CaptionMore } from "./v2/CaptionMore";
import { assemblyBands, releaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { Plate } from "./figure/Plate";
import { usePhone } from "../lib/usePhone";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Mono } from "./ui";

/** The genes of a life drawn at most (an identifier that named more is said by count). */
const LIFE_GENES = 3;

const ROW = 30;
const TOP = 22;

/** A gene's life in words: "62–75" (its releases), with "on" where it is still active at the graph's last release. */
function lifeText(active: PathNode["active"]): string {
  return active.map(([a, b]) => (b === null ? `${a} on` : a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

/** The last release of a gene, where its life ends inside the graph (null: still active). */
function lastOf(active: PathNode["active"]): number | null {
  if (!active.length || active.some(([, b]) => b === null)) return null;
  return Math.max(...active.map(([, b]) => b ?? 0));
}

/** The first release of a gene (null: none known). */
function firstOf(active: PathNode["active"]): number | null {
  return active.length ? Math.min(...active.map(([a]) => a)) : null;
}

/** Where a gene lies at a release, from its places: the sequence region, and whether it is the reference sequence. */
function placeAt(node: PathNode, release: number): { region: string; reference: boolean } | null {
  const place = node.places.find((p) => p.releases.some(([a, b]) => release >= a && release <= b));
  return place ? { region: place.region, reference: place.reference } : null;
}

function Names({ organism, gene, release }: { organism: string; gene: string; release: number }) {
  const names = useRequest(`names-of:${organism}:${gene}:${release}`, (signal, fresh) =>
    api.namesOf(organism, gene, release, { signal, fresh }),
  );
  if (names.state !== "done") return null;
  const matches = names.answer.data.matches.filter((m) => !m.synonym).slice(0, 4);
  if (!matches.length) return <span className="muted">no name in the graph&apos;s databases at {release}</span>;
  return (
    <>
      named{" "}
      {matches.map((m, i) => (
        <span key={`${m.database}|${m.name}`}>
          {i ? ", " : ""}
          <Mono strong>{m.name}</Mono> <span className="muted">({m.database})</span>
        </span>
      ))}
    </>
  );
}

export function RetiredLife({ result, description }: { result: ConversionResult; description: GraphDescription }) {
  const release = result.from_release;
  const read = result.graph_id;
  const organism = description.organism;
  const key = read !== null && release !== null ? `life:${organism}:${read}:${release}` : null;
  const at = useRequest(key, (signal, fresh) =>
    api.convert(
      organism,
      { identifier: read ?? "", from_release: release, to_release: release, explain: true, allow_bridges: false },
      { signal, fresh },
    ),
  );
  const { ref, width } = useWidth<HTMLDivElement>(0);
  if (release === null || read === null) return null;
  if (at.state !== "done") return <div className="life life--waiting" ref={ref} aria-hidden="true" />;
  const answer = at.answer.data;
  const nodes = new Map((answer.path?.nodes ?? []).map((n) => [n.id, n]));
  const genes = [...new Set(answer.candidates.map((c) => c.gene))]
    .map((id) => nodes.get(id))
    .filter((n): n is PathNode => Boolean(n?.active.length));
  if (!genes.length) return <div ref={ref} />;
  const shown = genes.slice(0, LIFE_GENES);
  const names = assemblyNames(description.assemblies);
  const bands = assemblyBands(description);
  const gutter = width >= 640 ? 190 : 0;
  const x0 = gutter + 8;
  const x1 = Math.max(x0 + 40, width - 16);
  const scale = releaseScale(description.releases, x0, x1);
  const rows = shown.length;
  const axisY = TOP + rows * ROW + 6;
  // The release asked is named on a row of its own under the axis, clear of the bands' names and the axis's labels.
  const height = axisY + 50;
  const to = result.to_release;
  const back = to < release;
  return (
    <figure className="life" aria-labelledby={`life-${read}`}>
      <p className="life__words" id={`life-${read}`}>
        At release <Mono>{release}</Mono>, <Mono>{result.query_id}</Mono>{" "}
        {genes.length === 1 ? "is the gene" : `names ${genes.length} genes`}
        {genes.length > LIFE_GENES ? ` (the first ${LIFE_GENES} drawn)` : ""}:
      </p>
      <ul className="life__genes">
        {shown.map((node) => {
          // The end of the gene's life in the direction asked: its first release for a walk back in time, its last
          // for a walk forward; and where it lies at the release read.
          const end = back ? firstOf(node.active) : lastOf(node.active);
          const assemblies = node.assemblies.map((a) => assemblyText(a, names));
          const place = placeAt(node, release);
          return (
            <li key={node.id}>
              <Mono strong>{node.label}</Mono>, at releases <Mono>{lifeText(node.active)}</Mono>
              {assemblies.length ? ` (${assemblies.join(", ")})` : ""}
              {place ? (
                <>
                  , on <Mono>{place.region}</Mono>
                  {place.reference ? "" : ", outside the reference sequence"}
                </>
              ) : null}
              {end !== null && (back ? end > to : end < to) ? (
                <>
                  ; its {back ? "first" : "last"} release is <Mono>{end}</Mono>
                </>
              ) : null}
              ; <Names organism={organism} gene={node.id} release={release} />.
            </li>
          );
        })}
      </ul>
      <div className="life__figure fig" ref={ref}>
        {width > 0 ? (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`The releases at which each gene exists, ${shown.map((n) => `${n.label}: ${lifeText(n.active)}`).join("; ")}; read at ${release}, asked at ${to}.`}
          >
            <Bands bands={bands} scale={scale} top={0} bottom={axisY} labelY={13} />
            {shown.map((node, i) => {
              const y = TOP + i * ROW + ROW / 2;
              const end = back ? firstOf(node.active) : lastOf(node.active);
              const cap = end === null ? null : back ? end - 0.5 : end + 0.5;
              return (
                <g key={node.id}>
                  {gutter ? (
                    <text className="fig-text life__label" x={gutter} y={y + 4} textAnchor="end">
                      {node.label}
                    </text>
                  ) : null}
                  {node.active.map(([a, b], j) => (
                    <GeneBar key={j} x0={scale.x(a - 0.5) + 1} x1={scale.x((b ?? scale.last) + 0.5) - 1} y={y} />
                  ))}
                  {cap !== null ? (
                    <line className="life__cap" x1={scale.x(cap)} x2={scale.x(cap)} y1={y - 8} y2={y + 8} />
                  ) : null}
                  <StepGlyph glyph="form" x={scale.x(release)} y={y} strong />
                </g>
              );
            })}
            <line className="life__target" x1={scale.x(to)} x2={scale.x(to)} y1={TOP - 4} y2={axisY + 32} />
            <text
              className="fig-text life__target-label"
              x={scale.x(to)}
              y={axisY + 44}
              textAnchor={scale.x(to) > width / 2 ? "end" : "start"}
            >
              asked: {to}, no gene
            </text>
            <ReleaseTicks scale={scale} y={axisY} releases={description.releases} bounds={[0, width]} />
          </svg>
        ) : null}
      </div>
      <FigureCaption>
        <CaptionMore
          lead={
            <>
              {`Each gene is a bar over the releases at which it exists, capped at its ${back ? "first" : "last"} release (the end a walk ${back ? "back in time" : "forward"} meets); the open circle is the release read (${release}), the line the release asked (${to}).`}
            </>
          }
        >
          The releases are those of the identifier converted at release {release} with its path (each gene&apos;s{" "}
          <Mono>active</Mono> releases); the names, <Mono>/names-of</Mono> at release {release}
          {genes.length > LIFE_GENES ? `; ${genes.length - LIFE_GENES} more genes are in that conversion` : ""}.
        </CaptionMore>
      </FigureCaption>
    </figure>
  );
}

/** The room of the thread of one gene: its gutter (the name) and the height of its drawing, px. */
const THREAD_GUTTER = 200;
const THREAD_HEIGHT = 58;
const THREAD_Y = 42;

/**
 * An answer read and answered at one release, whose answer is an Ensembl gene, has no walk to draw; its gene still has
 * a history. The gene's own thread over every release a version of it is active at (`GET …/lineages?id=`: its runs
 * and the releases at which it changed version, a tick each), the release read at marked by the open ring, and the
 * identifier read hanging over it as the open square of another database, where it was read in one. No pen: nothing
 * was walked; the thread fades in. Where the family cannot be read, the reading at one release is drawn instead
 * (`fallback`).
 */
export function GeneThread({
  result,
  description,
  gene,
  read,
  fallback,
  children,
}: {
  result: ConversionResult;
  description: GraphDescription;
  /** The answer's gene, with or without its version. */
  gene: string;
  /** The databases the identifier was read through (none: it is an Ensembl id itself). */
  read: readonly string[];
  fallback: React.ReactNode;
  /** What stands under the plate (the line that no history was walked, and the way to walk it). */
  children?: React.ReactNode;
}) {
  const organism = description.organism;
  const stable = gene.replace(/\.\d+$/, "");
  const lineage = useRequest(`lineage:${organism}:${stable}`, (signal, fresh) =>
    api.lineageOf(organism, stable, { signal, fresh }),
  );
  const phone = usePhone();
  const { ref, width: measured } = useWidth<HTMLDivElement>(1232);
  const plotW = Math.max(96, Math.max(240, measured) - (phone ? 0 : THREAD_GUTTER));
  const years = useYearRow(description.releases, plotW);
  if (lineage.state === "failed") return <>{fallback}</>;
  if (lineage.state !== "done") return <div className="gene-thread gene-thread--waiting" ref={ref} />;
  const family = lineage.answer.data;
  const index = family.ids.indexOf(stable);
  if (index < 0) return <>{fallback}</>;
  const runs = (family.active[index] ?? []).map((run): [number, number] => [run[0] ?? 0, run[run.length - 1] ?? 0]);
  const versions = family.versions[index] ?? [];
  const width = Math.max(240, measured);
  const left = phone ? 0 : THREAD_GUTTER;
  const scale = releaseScale(description.releases, 6, plotW - 6);
  const half = scale.step / 2;
  const at = result.from_release ?? result.to_release;
  const external = read.length > 0;
  const summary = `${stable} is active at releases ${runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}, with ${versions.length} new version${versions.length === 1 ? "" : "s"}; ${result.query_id} was read and answered at release ${at}.`;
  return (
    <div className="gene-thread" ref={ref}>
      <Plate
        className="gene-thread__plate"
        claim={
          <>
            <span className="mono">{stable}</span> over the releases a version of it is active at
          </>
        }
        request={`GET /api/v1/organisms/${organism}/lineages?id=${stable}`}
        summary={summary}
        legend={[
          { key: "thread", glyph: "gene-thin", text: "The gene over the releases a version of it is active at" },
          { key: "version", glyph: "version", text: "A new version of it" },
          { key: "form", glyph: "form", text: "The release the identifier is read and answered at" },
          ...(external
            ? [{ key: "read", glyph: "read" as const, text: "The identifier, an id of another database" }]
            : []),
        ]}
        rule={
          <svg
            className="gene-thread__rule"
            width={width}
            height={26 + (years.length ? YEAR_ROW : 0)}
            aria-hidden="true"
            focusable="false"
          >
            <g transform={`translate(${String(left)},0)`}>
              <ReleaseTicks scale={scale} y={0.5} releases={description.releases} bounds={[0, plotW]} years={years} />
            </g>
          </svg>
        }
      >
        <div className="gene-thread__row">
          <p className="gene-thread__name">
            <span className="mono">{stable}</span>
            <span className="gene-thread__kind">Ensembl gene</span>
          </p>
          <svg
            className="gene-thread__svg"
            width={plotW}
            height={THREAD_HEIGHT}
            viewBox={`0 0 ${String(plotW)} ${String(THREAD_HEIGHT)}`}
            aria-hidden="true"
            focusable="false"
          >
            {runs.map(([a, b]) => (
              <line
                key={`${a}-${b}`}
                className="gene-thread__line"
                data-run={`${a}-${b}`}
                x1={scale.x(a) - half}
                x2={scale.x(b) + half}
                y1={THREAD_Y}
                y2={THREAD_Y}
              />
            ))}
            {versions.map((r) => (
              <g key={r} className="gene-thread__version" data-release={r}>
                <StepGlyph glyph="version" x={scale.x(r) - half} y={THREAD_Y} size="thin" />
              </g>
            ))}
            {external ? (
              <g className="gene-thread__read">
                <line className="gene-thread__crossing" x1={scale.x(at)} x2={scale.x(at)} y1={14} y2={THREAD_Y - 5} />
                <StepGlyph glyph="read" x={scale.x(at)} y={12} size="thin" />
                <text
                  className="fig-text gene-thread__label"
                  x={scale.x(at) + (scale.x(at) > plotW - 120 ? -9 : 9)}
                  y={15.5}
                  textAnchor={scale.x(at) > plotW - 120 ? "end" : "start"}
                >
                  {result.query_id}
                </text>
              </g>
            ) : null}
            <g className="gene-thread__at">
              <StepGlyph glyph="form" x={scale.x(at)} y={THREAD_Y} size="thin" />
            </g>
          </svg>
        </div>
      </Plate>
      {children}
    </div>
  );
}
