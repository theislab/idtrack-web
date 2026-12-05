// The life of an identifier that converts to nothing (`unresolved`): what it was at the release it is read at, and
// over which releases each gene it named there exists, drawn on the release axis over the assembly bands, with the
// names the external databases gave each gene there. Read from the api alone: the same identifier converted at the
// release it is read at, with its path (each gene's `active` releases and places), and the names of each gene at that
// release (`/names-of`), at most three genes. The end of a gene's life in the direction asked (its last release for a
// walk forward, its first for a walk back in time) is read from the releases at which it exists, as everywhere in the
// figures, with where the gene lies; IDTrack's note that explains the status says why nothing is reached at the target
// release.
import type { ConversionResult, GraphDescription, PathNode } from "../api/types";
import { api } from "../api/client";
import { assemblyNames, assemblyText } from "../lib/pathReading";
import { useRequest } from "../lib/useRequest";
import { Bands, ReleaseTicks } from "./figure/axis";
import { Mark } from "./path/marks";
import { lifeSwatch, markSwatch, threadSwatch } from "./path/lifeKey";
import { ruleSpan } from "./figure/gutter";
import { assemblyBands, releaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { Plate } from "./figure/Plate";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Mono } from "./ui";
import { databaseLabel } from "../lib/databases";
import { readRelease } from "../lib/values";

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

/** A chromosome's name as Ensembl writes it: a number, or a sex chromosome or the mitochondrion's letters. */
const CHROMOSOME = /^(\d+[A-Z]?|X|Y|W|Z|MT)$/;

/** Where a gene lies, in words: a chromosome of the reference sequence by its name ("chromosome 5"), another region
 *  of the reference by its name, a region outside it (a patch, a haplotype) said so. */
function placeWords(place: { region: string; reference: boolean }): string {
  if (!place.reference) return `on ${place.region}, outside the reference sequence`;
  return CHROMOSOME.test(place.region) ? `on chromosome ${place.region}` : `on ${place.region}`;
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
          <Mono strong>{m.name}</Mono> <span className="muted">in {databaseLabel(m.database)}</span>
        </span>
      ))}
    </>
  );
}

export function RetiredLife({ result, description }: { result: ConversionResult; description: GraphDescription }) {
  const release = readRelease(result);
  const read = result.graph_id;
  const organism = description.organism;
  const key = read !== null && release !== null ? `life:${organism}:${read}:${release}` : null;
  const at = useRequest(key, (signal, fresh) =>
    api.convert(
      organism,
      { identifier: read ?? "", from_release: release, to_release: release, explain: true, inference: false },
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
  // The one place of the rule (`ruleSpan`): the gene's name in the gutter before it, edge to edge on a phone.
  const span = ruleSpan(width);
  const gutter = span.gutter;
  // The releases inset by a mark's half width, so that a mark at the first or last release stands whole on the plate.
  const scale = releaseScale(description.releases, span.x0 + MARK_INSET, span.x1 - MARK_INSET);
  const rows = shown.length;
  const axisY = TOP + rows * ROW + 6;
  // The rule's numbers under the axis (the release asked is named by the Key).
  const height = axisY + 30;
  const to = result.to_release;
  const back = to < release;
  const gene = (node: PathNode) => {
    // The end of the gene's life in the direction asked (its first release for a walk back in time, its last for a
    // walk forward), where it lies at the release read, and its names there: one line of facts.
    const end = back ? firstOf(node.active) : lastOf(node.active);
    const assemblies = node.assemblies.map((a) => assemblyText(a, names));
    const place = placeAt(node, release);
    return (
      <>
        active at releases <Mono>{lifeText(node.active)}</Mono>
        {assemblies.length ? ` on ${assemblies.join(", ")}` : ""}
        {place ? `, ${placeWords(place)}` : ""}
        {end !== null && (back ? end > to : end < to) ? (
          <>
            ; its {back ? "first" : "last"} release is <Mono>{end}</Mono>
          </>
        ) : null}
        ; <Names organism={organism} gene={node.id} release={release} />.
      </>
    );
  };
  const one = shown.length === 1 && genes.length === 1 ? shown[0] : undefined;
  return (
    <div className="life">
      {one ? (
        <p className="life__words">
          At release <Mono>{release}</Mono>, <Mono>{one.label}</Mono> is a gene {gene(one)}
        </p>
      ) : (
        <>
          <p className="life__words">
            At release <Mono>{release}</Mono>, <Mono>{result.query_id}</Mono> names {genes.length} genes
            {genes.length > LIFE_GENES ? `, the first ${LIFE_GENES} drawn` : ""}:
          </p>
          <ul className="life__genes">
            {shown.map((node) => (
              <li key={node.id}>
                <Mono strong>{node.label}</Mono>, {gene(node)}
              </li>
            ))}
          </ul>
        </>
      )}
      <Plate
        claim={
          <>
            <span className="mono">
              <bdi>{result.query_id}</bdi>
            </span>{" "}
            over the releases at which it exists, and the release asked
          </>
        }
        request={`GET /api/v1/organisms/${organism}/convert?identifier=${read}&from_release=${String(release)}&to_release=${String(release)}&explain=true&inference=false`}
        summary={`The releases at which each gene exists, ${shown.map((n) => `${n.label}: ${lifeText(n.active)}`).join("; ")}; read at ${String(release)}, asked at ${String(to)}.`}
        legend={[
          { key: "gene", swatch: threadSwatch(), text: "A gene, over the releases at which it exists" },
          {
            key: "cap",
            swatch: lifeSwatch(
              <>
                <path className="pd-thread" d="M2,8H15" />
                <path className="pd-thread life__cap" d="M15,2V14" />
              </>,
            ),
            text: back
              ? "Its first release: where a walk back in time ends"
              : "Its last release: where a walk forward ends",
          },
          { key: "form", glyph: "form", swatch: markSwatch("read"), text: `The release read, ${String(release)}` },
          {
            key: "asked",
            glyph: "final",
            swatch: markSwatch("no-answer", { thread: false }),
            text: `The release asked, ${String(to)}: no gene there`,
          },
        ]}
        more={
          <>
            The releases are those of the identifier converted at release {release} with its path (each gene&apos;s{" "}
            <Mono>active</Mono> releases); the names, <Mono>/names-of</Mono> at release {release}
            {genes.length > LIFE_GENES ? `; ${genes.length - LIFE_GENES} more genes are in that conversion` : ""}.
          </>
        }
      >
        <div className="life__figure fig" ref={ref}>
          {width > 0 ? (
            <svg className="pd pd--row" width={width} height={height} aria-hidden="true" focusable="false">
              {/* The assemblies by name alone: the rule under them writes their releases. */}
              <Bands bands={bands} scale={scale} top={0} bottom={axisY} labelY={13} ranges={false} />
              {shown.map((node, i) => {
                const y = TOP + i * ROW + ROW / 2;
                const end = back ? firstOf(node.active) : lastOf(node.active);
                const cap = end === null ? null : back ? end - 0.5 : end + 0.5;
                return (
                  <g key={node.id}>
                    {gutter ? (
                      <text className="fig-text life__label" x={gutter - 12} y={y + 4} textAnchor="end">
                        {node.label}
                      </text>
                    ) : null}
                    {node.active.map(([a, b], j) => (
                      <path
                        key={j}
                        className="pd-thread"
                        d={`M${String(scale.x(a - 0.5) + 1)},${String(y)}H${String(scale.x((b ?? scale.last) + 0.5) - 1)}`}
                      />
                    ))}
                    {cap !== null ? (
                      <path
                        className="pd-thread life__cap"
                        d={`M${String(scale.x(cap))},${String(y - 6)}V${String(y + 6)}`}
                      />
                    ) : null}
                    <Mark kind="read" x={scale.x(release)} y={y} scale="row" />
                    <Mark kind="no-answer" x={scale.x(to)} y={y} scale="row" />
                  </g>
                );
              })}
              <ReleaseTicks scale={scale} y={axisY} releases={description.releases} bounds={[0, width]} />
            </svg>
          ) : null}
        </div>
      </Plate>
    </div>
  );
}

/** How far the first and last release stand inside the rule's ends: half the widest mark at row size (the read's ring,
 *  the answer's square), px. */
const MARK_INSET = 5;

/** The height of the thread of one gene and its line, px. */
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
  const { ref, width: measured } = useWidth<HTMLDivElement>(1232);
  // The one place of the rule (`ruleSpan`): the gene's id in the gutter, edge to edge on a phone.
  const gutter = ruleSpan(Math.max(240, measured)).gutter;
  const plotW = Math.max(96, Math.max(240, measured) - gutter);
  const years = useYearRow(description.releases, plotW);
  if (lineage.state === "failed") return <>{fallback}</>;
  if (lineage.state !== "done") return <div className="gene-thread gene-thread--waiting" ref={ref} />;
  const family = lineage.answer.data;
  const index = family.ids.indexOf(stable);
  if (index < 0) return <>{fallback}</>;
  const runs = (family.active[index] ?? []).map((run): [number, number] => [run[0] ?? 0, run[run.length - 1] ?? 0]);
  const versions = family.versions[index] ?? [];
  const width = Math.max(240, measured);
  const left = gutter;
  const scale = releaseScale(description.releases, MARK_INSET, plotW - MARK_INSET);
  const half = scale.step / 2;
  const at = readRelease(result) ?? result.to_release;
  // Read at one release and answered at another (the gene unchanged between them): each its own mark, named for what it
  // is; read and answered at one release, the one mark.
  const answered = result.to_release !== at ? result.to_release : null;
  const answerKind = result.final_database?.startsWith("ensembl") === false ? "answer-external" : "answer";
  const external = read.length > 0;
  const summary = `${stable} is active at releases ${runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}, with ${versions.length} new version${versions.length === 1 ? "" : "s"}; ${result.query_id} was ${answered === null ? `read and answered at release ${at}` : `read at release ${at} and answered at release ${answered}`}.`;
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
          { key: "thread", swatch: threadSwatch(), text: "The gene over the releases a version of it is active at" },
          ...(versions.length
            ? [
                {
                  key: "version",
                  glyph: "version" as const,
                  swatch: markSwatch("version"),
                  text: "A new version of it",
                },
              ]
            : []),
          {
            key: "form",
            glyph: "form",
            swatch: markSwatch("read"),
            text:
              answered === null
                ? "The release the identifier is read and answered at"
                : "The release the identifier is read at",
          },
          ...(answered === null
            ? []
            : [
                {
                  key: "answer",
                  glyph: "final" as const,
                  ...(answerKind === "answer" ? {} : { hue: "external" as const }),
                  swatch: markSwatch(answerKind),
                  text: "The release it is answered at",
                },
              ]),
          ...(external
            ? [
                {
                  key: "read",
                  glyph: "read" as const,
                  swatch: markSwatch("read-external", { thread: false }),
                  text: "The identifier, an id of another database",
                },
              ]
            : []),
        ]}
        rule={
          <svg className="gene-thread__rule" width={width} height={26 + YEAR_ROW} aria-hidden="true" focusable="false">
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
            className="gene-thread__svg pd pd--row"
            width={plotW}
            height={THREAD_HEIGHT}
            viewBox={`0 0 ${String(plotW)} ${String(THREAD_HEIGHT)}`}
            aria-hidden="true"
            focusable="false"
          >
            {runs.map(([a, b]) => (
              <path
                key={`${a}-${b}`}
                className="pd-thread gene-thread__line"
                data-run={`${a}-${b}`}
                d={`M${String(scale.x(a) - half)},${String(THREAD_Y)}H${String(scale.x(b) + half)}`}
              />
            ))}
            {versions.map((r) => (
              <g key={r} className="gene-thread__version" data-release={r}>
                <Mark kind="version" x={scale.x(r) - half} y={THREAD_Y} scale="row" />
              </g>
            ))}
            {external ? (
              <g className="gene-thread__read">
                <path className="pd-loose" d={`M${String(scale.x(at))},${String(15)}V${String(THREAD_Y - 4)}`} />
                <Mark kind="read-external" x={scale.x(at)} y={12} scale="row" />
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
              <Mark kind="read" x={scale.x(at)} y={THREAD_Y} scale="row" />
            </g>
            {answered === null ? null : (
              <g className="gene-thread__answered" data-release={answered}>
                <Mark kind={answerKind} x={scale.x(answered)} y={THREAD_Y} scale="row" />
              </g>
            )}
          </svg>
        </div>
      </Plate>
      {children}
    </div>
  );
}
