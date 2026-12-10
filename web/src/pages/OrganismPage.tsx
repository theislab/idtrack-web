// Explore what the server's graphs hold: the graphs side by side (their releases and assemblies on one axis, with each
// assembly change and whether Ensembl maps it; Ensembl's id history of each graph, release by release; the counts of
// their builds), and each graph on its own page: its assemblies, its id history, the composition of its build, what a
// conversion to each release can end in (and what each database name holds), and the record of its build and file,
// with whether the benchmarks measured this very graph. Every value is the api's, IDTrack's documentation's or the
// benchmarks' published results'.
import { docsPage } from "../lib/links";
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, TimeoutError, UnreachableError, type AnyRequestError } from "../api/client";
import type { AssemblyDescription, GraphDescription, GraphVersion, HistoryResponse } from "../api/types";
import { GraphsField } from "../components/explore/GraphsField";
import { IdHistory } from "../components/explore/IdHistory";
import { BenchmarkProvenance } from "../components/method/BenchmarkProvenance";
import { ExploreStories, GeneIdPrimer } from "../components/explore/Stories";
import { Segmented } from "../components/v2/Segmented";
import { Tabs } from "../components/v2/Tabs";
import { Expandable } from "../components/v2/Expandable";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { LineageField } from "../components/explore/LineageField";
import { AssemblyFactsList, AssemblyNames } from "../components/explore/OrganismAssemblies";
import { CrosswalkFiles } from "../components/CrosswalkFiles";
import { GraphDownload } from "../components/GraphDownload";
import { OrganismStrip } from "../components/explore/OrganismStrip";
import { STRIP, stripScale } from "../lib/explore/strip";
import { loadLineageLayout } from "../lib/explore/lineageLoad";
import type { LineageLayout } from "../lib/explore/lineageLayout";
import { fansWords, fieldCounts, flatFrame, LINES_DRAWN, ticksDrawn } from "../components/explore/field";
import { fieldKey } from "../components/explore/fieldKey";
import { failureWords as endpointFailure } from "../lib/hero/failure";
import { FactsStrip } from "../components/explore/FactsStrip";
import { catalogueLine } from "../lib/explore/catalogue";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { momentWords } from "../lib/releaseDates";
import { Plate } from "../components/figure/Plate";
import type { LegendEntry } from "../components/figure/legendEntries";
import { SourceLine } from "../components/explore/SourceLine";
import {
  caseMarks,
  fansCounted,
  historyColumns,
  historyMaxima,
  historyHeight,
  kindWords,
  largestFan,
  tallest,
} from "../lib/explore/history";
import { ReleaseTicks } from "../components/figure/axis";
import { releaseScale } from "../components/figure/releases";
import { useWidth } from "../components/figure/useWidth";
import { CountsFigure } from "../components/explore/CountsFigure";
import { DatabaseMatrix } from "../components/explore/DatabaseMatrix";
import { Absent, Button, CopyButton, Link, Mono, Prose, Readout, Skeleton, TableFrame } from "../components/ui";
import docs from "../generated/idtrack_docs.json";
import { BENCHMARK_ORGANISMS, BENCHMARKS_META, measuredGraph } from "../lib/benchmarksMeta";
import {
  DATA_SOURCES_SOURCE,
  DATABASE_FILING_SOURCE,
  DATABASE_MEANINGS_SOURCE,
  describeDatabase,
  type DatabaseDescription,
} from "../lib/databaseMeanings";
import { databaseLabel } from "../lib/databases";
import { handoffsOf } from "../lib/explore/handoffs";
import {
  loadDatabaseMatrix,
  matrixPlaceholder,
  type DatabaseMatrix as DatabaseMatrixData,
} from "../lib/explore/databaseMatrix";
import { caseHref, caseQueryOf, releasesOf } from "../lib/home/links";
import { byteSize, groupedInteger, plural, releaseRanges } from "../lib/numbers";
import { commonName, organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { href, navigate, useLocation } from "../lib/router";
import { organismNamed } from "../lib/explore/organismAddress";
import { useRequest } from "../lib/useRequest";
import { usePhone } from "../lib/usePhone";
import { setTitleDetail } from "../lib/title";
import "../styles/explore.css";
import { NotFoundFigure } from "../components/NotFound";
import { rangeText } from "../lib/values";

/** Explore's Stories tab: the primer for a reader new to gene ids first (on a phone it follows the cases), then the
 *  stories. */
function StoriesPanel() {
  const phone = usePhone();
  return (
    <>
      {phone ? null : <GeneIdPrimer />}
      <ExploreStories />
    </>
  );
}

/** A swatch of a Key, drawn as its figure draws the mark. */
function keySwatch(children: ReactNode): ReactNode {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The strip's frame across its height (its rows drawn depend on its height alone, `lineSampling`). */
const STRIP_FRAME = flatFrame(0, 1, STRIP.INSET, STRIP.HEIGHT - STRIP.INSET);

/** The strip's claim: the ids it draws of the graph's (`fieldCounts` of its frame), and one row in how many; before
 *  the lineages come, the same sentence with its numbers' room held (nothing moves when they come). */
function StripClaim({ layout, organism }: { layout: LineageLayout | null; organism: string }) {
  if (!layout) {
    const held = (digits: string) => (
      <span aria-hidden="true" style={{ visibility: "hidden" }}>
        {digits}
      </span>
    );
    return (
      <>
        {held("000")} of the {held("000 000")} gene ids of the <em>{organismName(organism)}</em> graph, one row in{" "}
        {held("00")}
      </>
    );
  }
  const counts = fieldCounts(layout, STRIP_FRAME);
  return (
    <>
      {groupedInteger(counts.drawn)} of the {groupedInteger(layout.genes)} gene ids of the{" "}
      <em>{organismName(organism)}</em> graph{counts.every > 1 ? `, one row in ${groupedInteger(counts.every)}` : ""}
    </>
  );
}

/** The Key of the composition: a count, a dot on the logarithmic axis. */
const COMPOSITION_KEY: LegendEntry[] = [
  {
    key: "count",
    swatch: keySwatch(
      <>
        <line x1={2} x2={28} y1={8} y2={8} className="key-hairline" />
        <circle cx={18} cy={8} r={4.5} className="key-dot" />
      </>,
    ),
    text: "A count of the build, at its place on a logarithmic axis",
  },
];

/** The Key of the release-by-database matrix: a run, and an assembly's first release. */
const DATABASES_KEY: LegendEntry[] = [
  {
    key: "run",
    swatch: keySwatch(<line x1={2} x2={28} y1={8} y2={8} className="dbm__run" />),
    text: "A conversion to the release can end in the database",
  },
  {
    key: "assembly",
    swatch: keySwatch(<line x1={15} x2={15} y1={1} y2={15} className="fig-band__edge" />),
    text: "The first release of another genome assembly",
  },
];

/** The ids of a graph's strip: the size the server holds ready. */
const STRIP_LIMIT = 1_500;

/** Assemblies in the order they serve releases (the earliest first). */
function chronological(assemblies: readonly AssemblyDescription[]): AssemblyDescription[] {
  const start = (a: AssemblyDescription) => Math.min(...(a.serves.length ? a.serves : a.releases));
  return [...assemblies].sort((a, b) => start(a) - start(b));
}

/** A panel's heading, a section's (level 2) or a tab panel's (level 3): its figure's request is on the figure's
 *  signature line. */
function PanelHead({ id, title, level = 2 }: { id: string; title: string; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <div className="explore-head explore-head--plain">
      <H id={id}>{title}</H>
    </div>
  );
}

/** A graph's history from the server (`GET /organisms/{organism}/history`). */
function useHistory(organism: string) {
  return useRequest(`history|${organism}`, (signal) => api.history(organism, { signal }));
}

/** A swatch of the history figure's marks, drawn as the figure draws them. */
function HistorySwatch({ kind }: { kind: "version" | "id" | "retired" | "created" | "fan" | "kept" }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width="14" height="14" aria-hidden="true">
      {kind === "id" ? (
        <defs>
          <pattern id={id} width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={3} height={3} className="idh__hatch-ground" />
            <rect width={1.6} height={3} className="idh__hatch" />
          </pattern>
        </defs>
      ) : null}
      <rect
        x={kind === "created" || kind === "kept" ? 1.5 : 1}
        y={kind === "created" || kind === "kept" ? 1.5 : 1}
        width={kind === "created" || kind === "kept" ? 11 : 12}
        height={kind === "created" || kind === "kept" ? 11 : 12}
        className={`idh__${kind}`}
        fill={kind === "id" ? `url(#${id})` : undefined}
      />
    </svg>
  );
}

/** The Key of the graphs' rows of history (Explore's figure b): each mark as a row draws it. */
function RowsLegend() {
  const tick = (className: string, y1: number, y2: number) => (
    <svg width="14" height="14" aria-hidden="true">
      <line x1="7.5" x2="7.5" y1={y1} y2={y2} className={className} />
    </svg>
  );
  return (
    <ul className="fig-legend" aria-label="Legend">
      <li>
        {tick("idh__tick-moved", 13, 2)}A tick up: the ids changed into the release (a new version of the same id or of
        another id)
      </li>
      <li>{tick("idh__tick-retired", 13, 2)}On top of it, in grey: the ids retired</li>
      <li>{tick("idh__tick-created", 1, 12)}A tick down: the ids created</li>
      <li>
        <svg width="14" height="14" aria-hidden="true">
          <circle cx="7" cy="7" r="2" className="idh__knot fig-hue--event" />
        </svg>
        A knot at a tick&apos;s cap: Ensembl&apos;s mapping splits or merges versions there
      </li>
    </ul>
  );
}

function HistoryLegend({
  genes = true,
  marks = false,
  fans = true,
  kept = true,
}: {
  genes?: boolean;
  marks?: boolean;
  fans?: boolean;
  kept?: boolean;
}) {
  return (
    <ul className="fig-legend" aria-label="Legend">
      {genes ? (
        <li>
          <svg width="30" height="14" aria-hidden="true">
            <line x1="1" x2="29" y1="7" y2="7" className="idh__line" />
          </svg>
          Gene ids active at the release
        </li>
      ) : null}
      <li>
        <HistorySwatch kind="version" />A version followed by another version of the same id
      </li>
      <li>
        <HistorySwatch kind="id" />A version followed by a version of another id
      </li>
      <li>
        <HistorySwatch kind="retired" />
        An id retired
      </li>
      <li>
        <HistorySwatch kind="created" />
        Ids created (below the axis)
      </li>
      {fans ? (
        <li>
          <HistorySwatch kind="fan" />A version mapped to two or more (a split, above its line) or two or more mapped to
          one (a merge, below)
        </li>
      ) : null}
      {kept ? (
        <li>
          <HistorySwatch kind="kept" />
          An id and its version kept by Ensembl&apos;s mapping (re-mapped to itself)
        </li>
      ) : null}
      {marks ? (
        <li>
          <svg width="22" height="14" aria-hidden="true">
            <line x1="7" x2="7" y1="9" y2="14" className="idh__mark-stem" />
            <line x1="7" x2="7" y1="1" y2="9" className="fig-glyph fig-glyph--version fig-hue--history" />
            <text x="12" y="10" className="fig-text idh__mark-number">
              1
            </text>
          </svg>
          A conversion of this server, numbered as in the list below, at the release of its defining step (its
          kind&apos;s glyph)
        </li>
      ) : null}
    </ul>
  );
}

/** Why a history could not be read, in a few words for a row of a figure. */
function failureWords(error: AnyRequestError): string {
  if (error instanceof UnreachableError) return error.offline ? "the browser is offline" : "the API cannot be reached";
  if (error instanceof TimeoutError) return "no answer in time";
  if (error instanceof ApiError) return error.body.message;
  return error.message;
}

type Maxima = ReturnType<typeof historyMaxima>;

/** One graph's row of figure b: its name, then its history on the shared axis, in counts on the scale every row shares
 *  (`maxima`, the largest of the rows read so far), or in shares; it says its own largest counts to the figure. */
function HistoryRow({
  graph,
  releases,
  share,
  maxima,
  onMaxima,
}: {
  graph: GraphDescription;
  releases: number[];
  share: boolean;
  maxima: Maxima | null;
  onMaxima: (organism: string, maxima: Maxima) => void;
}) {
  const answer = useHistory(graph.organism);
  const own = useMemo(
    () => (answer.state === "done" ? historyMaxima(historyColumns(answer.answer.data)) : null),
    [answer],
  );
  useEffect(() => {
    if (own) onMaxima(graph.organism, own);
  }, [own, graph.organism, onMaxima]);
  return (
    <li>
      <div className="idh-rows__label">
        <Link to={href(`/organisms/${graph.organism}`)} className="arows__link">
          <em>{organismName(graph.organism)}</em>
          {commonName(graph.organism) ? <span className="arows__common">{commonName(graph.organism)}</span> : null}
        </Link>
      </div>
      {answer.state === "done" ? (
        <IdHistory
          history={answer.answer.data}
          description={graph}
          releases={releases}
          compact
          share={share}
          axis={false}
          maxima={maxima}
          label={`Ensembl's id history of the ${organismName(graph.organism)} graph, release by release${share ? ", as shares of the gene ids active" : ""}`}
        />
      ) : answer.state === "failed" ? (
        <p className="idh-rows__failed" role="status">
          The history of this graph could not be read: {failureWords(answer.error)}.{" "}
          <Button onClick={answer.retry}>Try again</Button>
        </p>
      ) : (
        <Skeleton height={historyHeight(true)} />
      )}
    </li>
  );
}

/** The largest of each count over the rows read (the fan only over those that count it). */
function sharedMaxima(all: readonly Maxima[]): Maxima | null {
  if (!all.length) return null;
  const fans = all.flatMap((m) => (m.fan === null ? [] : [m.fan]));
  return {
    up: Math.max(...all.map((m) => m.up)),
    down: Math.max(...all.map((m) => m.down)),
    fan: fans.length ? Math.max(...fans) : null,
  };
}

const MODES = [
  { value: "counts", words: "Counts", note: "every graph on one scale" },
  { value: "shares", words: "Share of the gene ids active", note: "every graph on one axis, 0 to 100 %" },
] as const;

function HistoryIndexPanel({ organisms, releases }: { organisms: GraphDescription[]; releases: number[] }) {
  const [mode, setMode] = useState<"counts" | "shares">("counts");
  const share = mode === "shares";
  // Every row in counts on one scale: the largest of each count over the graphs read.
  const [read, setRead] = useState<Record<string, Maxima>>({});
  const onMaxima = useCallback((organism: string, m: Maxima) => {
    setRead((r) => (r[organism] === m ? r : { ...r, [organism]: m }));
  }, []);
  const maxima = sharedMaxima(Object.values(read));
  const { ref, width } = useWidth<HTMLDivElement>(900);
  const years = useYearRow(releases, width);
  if (!organisms.length) return null;
  const scale = releaseScale(releases, 4, width - 8);
  return (
    <section className="explore-panel" aria-labelledby="graphs-history">
      <PanelHead id="graphs-history" title="Ensembl's id history, release by release" />
      <Segmented
        className="idh-mode"
        label="How the columns are measured"
        value={mode}
        onChange={setMode}
        options={MODES.map(({ value, words, note }) => ({
          value,
          label: (
            <>
              {words}
              <span className="visually-hidden">: {note}</span>
            </>
          ),
        }))}
      />
      <Plate
        claim="For each graph, what Ensembl's id history did at each release"
        request="GET /api/v1/organisms/{organism}/history"
        keyExtra={<RowsLegend />}
        rule={
          <div className="idh-rows__axis" ref={ref} aria-hidden="true">
            <svg width={width} height={26 + YEAR_ROW}>
              <ReleaseTicks scale={scale} y={2} releases={releases} years={years} />
            </svg>
          </div>
        }
        more={
          <>
            On the release axis drawn once under the rows, as the server counted it from the graph when it started: each
            release a 1 px tick. Above the line, the history edges that end at the release and change an id (a version
            followed by another version of its id or by a version of another id), in ink, with the ids retired on top in
            grey; below it, the ids created there. A knot in hue at a tick&apos;s cap marks a release where
            Ensembl&apos;s mapping maps a gene version to two or more (a split) or two or more to one (a merge); their
            counts are in the release&apos;s note.{" "}
            {share
              ? "As shares: what changed into a release over the gene ids active at the release before it, and the ids created over those active at the release, every graph on one axis from 0 to 100 %."
              : "As counts: every row on one scale, its largest values written above the rows, so that one height is one count in every row."}{" "}
            The edges that keep an id and its version (a re-mapping to itself) are counted in each release&apos;s note
            and drawn on each graph&apos;s page. The ids of a graph&apos;s first release are where the graph begins and
            are not drawn. The tallest columns are not all changes of assembly: each graph&apos;s page names its tallest
            and says which are. Focus a row and use the arrow keys for each release&apos;s exact counts; each
            graph&apos;s name opens its page, where its History tab gives them whole.
          </>
        }
      >
        <p className="idh-rows__scale">
          {share ? (
            "Every row on one axis: 0 to 100 % of the gene ids active"
          ) : maxima ? (
            <>
              Every row on one scale: <span className="mono">{groupedInteger(maxima.up)}</span> changed,{" "}
              <span className="mono">{groupedInteger(maxima.down)}</span> created
            </>
          ) : (
            "\u00a0"
          )}
        </p>
        <ul className="idh-rows">
          {organisms.map((o) => (
            <HistoryRow
              key={o.organism}
              graph={o}
              releases={releases}
              share={share}
              maxima={share ? null : maxima}
              onMaxima={onMaxima}
            />
          ))}
        </ul>
      </Plate>
    </section>
  );
}

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function ExploreHead() {
  return (
    <header className="page-head">
      <h1>Stories from Ensembl&apos;s history</h1>
      <p className="lede explore-lede">
        Real identifiers this server answered, and what Ensembl&apos;s history did to them.
      </p>
    </header>
  );
}

export function OrganismsIndex() {
  const { organisms } = useOrganisms();
  return (
    <div className="page page--explore">
      <ExploreHead />
      <Tabs
        label="Explore"
        param="tab"
        className="explore-tabs"
        items={[
          {
            id: "stories",
            label: "Stories",
            panel: () => <StoriesPanel />,
          },
          {
            id: "graphs",
            label: "The graphs",
            // Until the organisms arrive the tab holds its room (main keeps a screen's height): no figure of no graph.
            panel: () => (organisms.length ? <TheGraphs organisms={organisms} /> : null),
          },
        ]}
      />
    </div>
  );
}

/** One quiet line where IDTrack publishes graphs of organisms this server does not serve: how many of how many, and
 *  the catalogue's page. */
function CatalogueNote({ organisms }: { organisms: GraphDescription[] }) {
  const { version } = useOrganisms();
  const line = catalogueLine(
    version,
    organisms.map((o) => o.organism),
  );
  if (!line) return null;
  return (
    <p className="graphs-catalogue">
      This server serves {line.served} of the {line.published} organisms whose graphs IDTrack publishes; the package
      fetches each of them by name (
      <a href={docsPage("graphs.html#the-catalogue")}>
        the catalogue<span aria-hidden="true"> ↗</span>
      </a>
      ).
    </p>
  );
}

/** Every graph of the server side by side: one sentence of their sums (every sum one gesture away), their releases and
 *  assemblies on one axis, Ensembl's id history of each, and their builds' counts, each figure a plate. */
function TheGraphs({ organisms }: { organisms: GraphDescription[] }) {
  const releases = releasesOf(organisms);
  const columns: [string, string][] = [
    ["nodes", "Nodes"],
    ["history_edges", "History edges"],
    ["cross_reference_edges", "Cross-reference edges"],
  ];
  return (
    <>
      <section className="explore-graphs" aria-label="The graphs this server holds">
        <FactsStrip organisms={organisms} />
        <CatalogueNote organisms={organisms} />
      </section>

      <section className="explore-panel" aria-label="The graphs, one field each on one axis of releases">
        <GraphsField graphs={organisms} />
      </section>

      <HistoryIndexPanel organisms={organisms} releases={releases} />

      <section className="explore-panel" aria-labelledby="graphs-counts">
        <PanelHead id="graphs-counts" title="The builds side by side" />
        <TableFrame label="The graphs' builds">
          <table className="table table--cards explore-table">
            <thead>
              <tr>
                <th scope="col">Organism</th>
                <th scope="col">Releases</th>
                <th scope="col" className="num">
                  Assemblies
                </th>
                {columns.map(([key, label]) => (
                  <th key={key} scope="col" className="num">
                    {label}
                  </th>
                ))}
                <th scope="col" className="num">
                  External databases
                </th>
              </tr>
            </thead>
            <tbody>
              {organisms.map((o) => (
                <tr key={o.organism}>
                  <td data-label="Organism">
                    <Link to={href(`/organisms/${o.organism}`)}>
                      <em>{organismName(o.organism)}</em>
                    </Link>
                    {commonName(o.organism) ? (
                      <span className="explore-table__common">{commonName(o.organism)}</span>
                    ) : null}
                  </td>
                  <td data-label="Releases" className="cell-ranges">
                    <Mono>{releaseRanges(o.releases)}</Mono>
                  </td>
                  <td data-label="Assemblies" className="num">
                    <Mono>{o.assemblies.length}</Mono>
                  </td>
                  {columns.map(([key, label]) => {
                    const value = o.counts[key];
                    return (
                      <td key={key} data-label={label} className="num">
                        {value === undefined ? (
                          <Absent meaning="The graph file records no such count" />
                        ) : (
                          <Mono>{groupedInteger(value)}</Mono>
                        )}
                      </td>
                    );
                  })}
                  <td data-label="External databases" className="num">
                    <Mono>{o.external_databases.length}</Mono>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
        <SourceLine
          request="GET /api/v1/organisms"
          more={
            <>
              The counts are <span className="mono">counts</span> of the file, by IDTrack&apos;s names:{" "}
              <span className="mono">nodes</span>, <span className="mono">history_edges</span>,{" "}
              <span className="mono">cross_reference_edges</span>. They give the graphs&apos; sizes, which the fields
              above leave out: each band there is scaled to its own widest release.
            </>
          }
        />
      </section>
    </>
  );
}

export function OrganismPage() {
  const { organisms, version, status } = useOrganisms();
  const location = useLocation();
  // The answer of /organisms the page already holds (one request for every view), with the names each graph takes.
  const listed = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  const asked = decodeURIComponent(location.path.replace(/^\/organisms\//, "").replace(/\/$/, ""));
  const named = listed.state === "done" ? organismNamed(asked, listed.answer.data) : null;
  const description = organisms.find((o) => o.organism === named);
  // Another name of a graph (`PIG`, `Homo sapiens`) shows the graph at its own address, as the api reads the name.
  useEffect(() => {
    if (named !== null && named !== asked) navigate(href(`/organisms/${named}`), { replace: true });
  }, [named, asked]);
  // "No graph named" is said only once both answers are in (the organisms' status and the list with each graph's
  // names); until then the page's frame, the one prerender.tsx serves.
  if (status !== "done" || listed.state !== "done") return <OrganismReserve />;
  if (!description) return <UnknownOrganism asked={asked} organisms={organisms} />;
  const file = version?.graphs.find((g) => g.organism === description.organism) ?? null;
  return <OrganismDetail key={description.organism} description={description} file={file} />;
}

/** The organism page while the graph its address names is resolved: the page's frame, as the server serves it
 *  (prerender.tsx), held at the screen's height by `main`, so that the footer stays out of the first screen. */
function OrganismReserve() {
  return <div className="page page--organism" aria-busy="true" />;
}

/** An address that names no graph of this server: a page that says so under its own heading, titled "Not found". */
function UnknownOrganism({ asked, organisms }: { asked: string; organisms: GraphDescription[] }) {
  useEffect(() => {
    setTitleDetail("Not found");
    return () => {
      setTitleDetail(null);
    };
  }, []);
  return (
    <div className="page page--organism">
      <header className="page-head">
        <h1>
          No graph named <Mono>{asked}</Mono> here
        </h1>
        <p className="lede">
          This server holds {organisms.length === 1 ? "one graph" : `${organisms.length} graphs`}, one organism each:
        </p>
        <ul className="unknown-organism__graphs">
          {organisms.map((o) => (
            <li key={o.organism}>
              <Link to={href(`/organisms/${o.organism}`)}>
                <em>{organismName(o.organism)}</em>
              </Link>
              {commonName(o.organism) ? <span className="muted"> {commonName(o.organism)}</span> : null}
            </li>
          ))}
        </ul>
      </header>
      <NotFoundFigure />
    </div>
  );
}

function MatrixPanel({ description: d }: { description: GraphDescription }) {
  const matrix = useRequest(`matrix|${d.organism}`, (signal, fresh) => loadDatabaseMatrix(d.organism, signal, fresh));
  // Until the rows come, the matrix holds the room the graph's description gives it, drawn empty.
  const placeholder = useMemo(() => matrixPlaceholder(d), [d]);
  return (
    <section
      className="explore-panel"
      aria-label="What a conversion to each release can end in"
      aria-busy={matrix.state === "loading"}
    >
      {matrix.state === "failed" ? (
        <p className="muted">The databases of each release could not be read: {matrix.error.message}</p>
      ) : (
        <Plate
          claim="Where a conversion can end, by release"
          request={`GET /api/v1/organisms/${d.organism}/databases`}
          legend={DATABASES_KEY}
          more={
            <>
              A row per database (the names <span className="mono">final_database</span> takes), a column per release,
              as IDTrack&apos;s <span className="mono">API.final_databases(to_release)</span> gives them: the external
              databases of the assembly that serves the release, and Ensembl&apos;s own gene ids with and without
              version; the external databases of each assembly are listed with the assemblies above. The rows a
              conversion can end in at some releases only come first, by their first release, above a rule; those of
              every release after it, folded into one row whose name shows them. Focus the matrix and use the arrow keys
              for each cell. Below, what each name holds, in IDTrack&apos;s words.
            </>
          }
        >
          <DatabaseMatrix
            matrix={matrix.state === "done" ? matrix.answer.data : placeholder}
            description={d}
            waiting={matrix.state !== "done"}
          />
        </Plate>
      )}
      {matrix.state === "failed" ? null : (
        <DatabaseMeanings
          matrix={matrix.state === "done" ? matrix.answer.data : placeholder}
          organism={d.organism}
          waiting={matrix.state !== "done"}
        />
      )}
    </section>
  );
}

/** What each database name of the graph holds, for this organism: IDTrack's words for the name (its page of external
 *  databases), the resource it comes from (IDTrack's data sources) and the Ensembl form it is attached to (the api).
 *  The names IDTrack does not describe are named together once, never explained by the page. */
function DatabaseMeanings({
  matrix,
  organism,
  waiting = false,
}: {
  matrix: DatabaseMatrixData;
  organism: string;
  /** The matrix's rows are on their way: the row holds its place, its words come with them. */
  waiting?: boolean;
}) {
  const graph = { symbolDatabases: matrix.symbol_databases, commonName: commonName(organism) };
  const rows = matrix.databases.map((r) => ({ row: r, d: describeDatabase(r.name, graph) }));
  const said = rows.filter(({ d }) => d.meaning !== null || d.symbols !== null);
  const unsaid = rows.filter(({ d }) => d.meaning === null && d.symbols === null);
  if (waiting)
    return (
      <Expandable summary="What each name holds" meta={`${rows.length} names`}>
        <p className="small muted">The names are being read.</p>
      </Expandable>
    );
  return (
    <Expandable summary="What each name holds" meta={`${rows.length} names`}>
      <p className="small muted db-meanings__lead">
        In IDTrack&apos;s words (
        <a href={DATABASE_MEANINGS_SOURCE}>
          The names a graph lists<span aria-hidden="true"> ↗</span>
        </a>
        ; {said.length} of {rows.length} names described there), for this graph: its name authority is{" "}
        {matrix.symbol_databases[0] ? <span className="mono">{matrix.symbol_databases[0]}</span> : "not named"}
        {matrix.symbol_databases.length > 1 ? (
          <>
            , then <span className="mono">{matrix.symbol_databases.slice(1).join(", ")}</span> in IDTrack&apos;s order
          </>
        ) : null}
        ; each name&apos;s resource as IDTrack&apos;s{" "}
        <a href={DATA_SOURCES_SOURCE}>
          data sources<span aria-hidden="true"> ↗</span>
        </a>{" "}
        describe it.
      </p>
      <dl className="db-meanings">
        {said.map(({ row, d }) => (
          <div key={row.name} className="db-meanings__row">
            <dt className="mono">{databaseLabel(row.name)}</dt>
            <dd>
              <DatabaseHolds d={d} />
              <DatabaseFrom d={d} form={row.form} />
            </dd>
          </div>
        ))}
      </dl>
      {unsaid.length ? (
        <p className="db-meanings__unsaid small">
          IDTrack&apos;s page of databases does not describe{" "}
          {unsaid.length === 1 ? "one name of this graph" : `${unsaid.length} names of this graph`}; the page names them
          without a meaning of its own:{" "}
          {unsaid.map(({ row, d }, i) => (
            <span key={row.name}>
              {i ? "; " : ""}
              <span className="mono">{databaseLabel(row.name)}</span>
              {d.source || row.form ? (
                <span className="muted">
                  {" "}
                  (
                  {[
                    d.source ? d.source.resources.map((r) => r.name).join(" and ") : null,
                    row.form ? formWords(row.form) : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  )
                </span>
              ) : null}
            </span>
          ))}
          .
        </p>
      ) : null}
    </Expandable>
  );
}

const formWords = (form: string) => (form === "gene" ? "attached to the gene" : `attached to the gene's ${form}s`);

function DatabaseFrom({ d, form }: { d: DatabaseDescription; form: string | null | undefined }) {
  return (
    <span className="db-meanings__from">
      {d.source ? (
        <>
          {d.source.resources.map((r, i, all) => (
            <span key={r.name}>
              {i ? (i === all.length - 1 ? " and " : ", ") : ""}
              {r.url ? (
                <a href={r.url}>
                  {r.name}
                  <span aria-hidden="true"> ↗</span>
                </a>
              ) : (
                r.name
              )}
            </span>
          ))}
          : {d.source.description}.{" "}
        </>
      ) : null}
      {form ? `${capitalized(formWords(form))}.` : null}
    </span>
  );
}

function DatabaseHolds({ d }: { d: DatabaseDescription }) {
  const symbols = d.symbols;
  if (symbols?.role === "projected")
    return (
      <span className="db-meanings__holds">
        {capitalized(symbols.phrase)} (
        <a href={DATABASE_FILING_SOURCE}>
          IDTrack&apos;s words<span aria-hidden="true"> ↗</span>
        </a>
        ); this organism&apos;s name authority is <span className="mono">{symbols.authority}</span>.
      </span>
    );
  if (symbols?.role === "other")
    return (
      <span className="db-meanings__holds">
        The symbol of {symbols.of ? `the ${symbols.of} name authority` : "another organism's name authority"}, as
        Ensembl attaches it to this organism&apos;s genes; not this organism&apos;s name authority
        {symbols.authority ? (
          <>
            {" "}
            (<span className="mono">{symbols.authority}</span> is)
          </>
        ) : null}
        .
      </span>
    );
  if (!d.meaning) return null;
  return (
    <span className="db-meanings__holds">
      <Prose text={d.meaning.holds} />
      {symbols?.role === "authority" ? null : d.meaning.note ? (
        <span className="muted"> ({d.meaning.note})</span>
      ) : null}
      {d.meaning.described !== d.name ? (
        <span className="muted">
          {" "}
          (as <span className="mono">{d.meaning.described}</span>, of which it is a kind)
        </span>
      ) : null}
      .
    </span>
  );
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A release the address names, read as the graph's: a release of the graph, or what is wrong with it (not a whole
 *  number; a whole number the graph does not hold); null where the address names none. */
function askedRelease(text: string | null, d: GraphDescription) {
  if (text === null || text === "") return null;
  const n = Number(text);
  if (!/^\d+$/.test(text.trim()) || !Number.isInteger(n)) return { text, release: null, problem: "number" as const };
  if (!d.releases.includes(n)) return { text, release: null, problem: "graph" as const };
  return { text, release: n, problem: null };
}

/** The History tab: the lineage field (every id a line) or the counts per release, one at a time; an address that
 *  names a release (`?release=`) opens on the counts, focused there, and one that names an id (`?id=`) on the field,
 *  the id lifted. A release the graph does not hold is said, as Convert says it, and nothing is focused. */
/** The History tab's first view, as the address names it: the counts where it names a release and no id. */
function historyViewOf(search: URLSearchParams, d: GraphDescription): HistoryView {
  return askedRelease(search.get("release"), d) && !search.get("id") ? "counts" : "lineages";
}

type HistoryView = "lineages" | "counts";

function HistoryTab({
  description: d,
  view,
  setView,
  assemblies,
}: {
  description: GraphDescription;
  view: HistoryView;
  setView: (view: HistoryView) => void;
  /** The assemblies' row, under the field (the strip's place is closed while the field is shown). */
  assemblies: ReactNode;
}) {
  const search = useLocation().search;
  const asked = askedRelease(search.get("release"), d);
  const id = search.get("id");
  const first = d.releases[0];
  const last = d.releases[d.releases.length - 1];
  return (
    <div className="history-tab" id="history">
      {asked?.problem ? (
        <div className="notice notice--danger" role="alert">
          <h3 className="notice__title">
            {asked.problem === "number" ? "Not a release" : "Not a release of this graph"}: {asked.text}
          </h3>
          <p>
            {asked.problem === "number" ? "A release is a whole number; the " : "The "}
            <em>{organismName(d.organism)}</em> graph holds releases <Mono>{first}</Mono> to <Mono>{last}</Mono>.
          </p>
          <div className="notice__actions">
            <Button
              onClick={() => {
                const next = new URLSearchParams(window.location.search);
                next.delete("release");
                const text = next.toString();
                navigate(`${window.location.pathname}${text ? `?${text}` : ""}#history`, { replace: true });
              }}
            >
              Show every release
            </Button>
          </div>
        </div>
      ) : null}
      <Segmented
        className="history-tab__views"
        label="How the history is drawn"
        value={view}
        onChange={setView}
        options={[
          // The counts of the field are its caption's claim, not the option's.
          { value: "lineages", label: "Ids" },
          { value: "counts", label: "Counts" },
        ]}
      />
      {/* The field stays drawn while the counts are shown, so that coming back to it is a paint. */}
      <div hidden={view !== "lineages"}>
        <ErrorBoundary part="The lineage field" resetKey={d.organism}>
          <LineageField description={d} id={id} release={asked?.release ?? null} />
        </ErrorBoundary>
        {assemblies ? <div className="history-tab__assemblies">{assemblies}</div> : null}
      </div>
      {view === "counts" ? <HistoryCounts description={d} focusRelease={asked?.release ?? null} /> : null}
    </div>
  );
}

function HistoryCounts({
  description: d,
  focusRelease,
}: {
  description: GraphDescription;
  focusRelease: number | null;
}) {
  const answer = useHistory(d.organism);
  const showcase = useRequest(`showcase|${d.organism}`, (signal) => api.showcase(d.organism, { signal }));
  const marks = useMemo(() => (showcase.state === "done" ? caseMarks(showcase.answer.data.cases) : []), [showcase]);
  const data: HistoryResponse | null = answer.state === "done" ? answer.answer.data : null;
  const top = data ? tallest(historyColumns(data), d.serving_assembly) : [];
  const fan = data ? largestFan(historyColumns(data)) : null;
  return (
    <section className="explore-panel" aria-labelledby="history-counts" aria-busy={answer.state === "loading"}>
      <PanelHead id="history-counts" level={3} title="Ensembl's id history, release by release" />
      <Plate
        claim="What Ensembl's stable id history of genes did at each release of the graph"
        request={`GET /api/v1/organisms/${d.organism}/history`}
        keyExtra={
          <HistoryLegend
            marks={marks.some((m) => m.release !== null)}
            fans={data ? fansCounted(historyColumns(data)) : true}
          />
        }
        more={
          <>
            Counted in {data ? <Mono>{String(data.compute_seconds)}</Mono> : "some"} seconds. From the top: the gene ids
            with a version active at the release (every assembly and region the graph holds); the history edges that end
            at the release and change or retire an id (a version followed by another version of its id, by a version of
            another id, or an id retired); below that axis, the ids created there (those of the first release are where
            the graph begins and are not drawn); the fan of Ensembl&apos;s mapping, the gene versions it maps to two or
            more (a split, above its line) and those that two or more are mapped to (a merge, below); and the edges that
            keep an id and its version with Ensembl&apos;s score (a re-mapping to itself). Each part has its own linear
            scale, from 0 to the value written at its left.
            {top.length ? (
              <>
                {" "}
                The tallest columns of changed or retired ids:{" "}
                {top.map((t, i) => (
                  <span key={t.release}>
                    {i ? ", " : ""}
                    <Mono>{t.release}</Mono> (<Mono>{groupedInteger(t.changed)}</Mono>
                    {t.newAssembly ? ", the first release of a new assembly" : ""})
                  </span>
                ))}
                {top.every((t) => t.newAssembly)
                  ? "."
                  : `; ${top
                      .filter((t) => !t.newAssembly)
                      .map((t) => t.release)
                      .join(
                        ", ",
                      )} ${top.filter((t) => !t.newAssembly).length === 1 ? "is a release" : "are releases"} within one assembly.`}
              </>
            ) : null}
            {fan ? (
              <>
                {" "}
                The largest fan is at release <Mono>{fan.release}</Mono>: <Mono>{groupedInteger(fan.fanOut ?? 0)}</Mono>{" "}
                versions mapped to two or more, <Mono>{groupedInteger(fan.fanIn ?? 0)}</Mono> two or more mapped to one.
              </>
            ) : null}{" "}
            These are plain facts of Ensembl&apos;s records, counted from the ends of its edges, not IDTrack&apos;s
            reading of them: a conversion&apos;s path names its own steps a split or a merge by IDTrack&apos;s rules.
            Focus the figure and use the arrow keys for each release&apos;s exact counts, the pairs of releases its
            edges join and the conversions of this server through it.
          </>
        }
      >
        {data ? (
          <IdHistory
            history={data}
            description={d}
            marks={marks}
            focusRelease={focusRelease}
            label={`Ensembl's id history of the ${organismName(d.organism)} graph, release by release. Arrow keys move between the releases.`}
          />
        ) : answer.state === "failed" ? (
          <p className="muted">
            The history could not be read: {failureWords(answer.error)}.{" "}
            <Button onClick={answer.retry}>Try again</Button>
          </p>
        ) : (
          <Skeleton height={historyHeight(false)} />
        )}
      </Plate>
      {marks.length ? (
        <Expandable summary="Conversions of this server through this history" meta={`${marks.length}`}>
          <ol className="idh-cases">
            {marks.map((m) => (
              <li key={m.number}>
                <span className="idh-cases__n mono" aria-hidden="true">
                  {m.number}
                </span>
                <span className="idh-cases__body">
                  <Link to={caseHref(caseQueryOf(d.organism, m.case.query))} className="idh-cases__id">
                    <Mono>{m.case.query.identifier}</Mono>
                  </Link>
                  <span className="idh-cases__what">
                    {kindWords(m.case.kind)}
                    {m.release !== null ? `, at release ${m.release}` : ""}
                    {m.case.result
                      ? m.case.result.read_at === null
                        ? `; converted to ${m.case.result.to_release}`
                        : `; read at ${rangeText(m.case.result.read_at)}, converted to ${m.case.result.to_release}`
                      : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Expandable>
      ) : null}
    </section>
  );
}

/** The version a graph file records, in words: IDTrack writes a statement in its place for a graph built from a
 *  source folder ("none: built from a source folder, not an installed idtrack"), which is "no released version" here
 *  and quoted as the file states it in the build's More. */
function VersionWords({ text }: { text: string }) {
  if (text.startsWith("none:")) return <>no released version</>;
  return (
    <>
      version <Mono>{text}</Mono>
    </>
  );
}

/** A graph's facts in one line, from its description, whole at the first paint ("68 releases, 3 assemblies."); its
 *  count of gene ids is the strip's claim, once its lineages have come. */
function graphFacts(d: GraphDescription): string {
  return `${plural(d.releases.length, "release")}, ${plural(d.assemblies.length, "assembly", "assemblies")}.`;
}

/** Why the strip's lines are not drawn, in its place, in the words of the home's picture: what failed and what happens
 *  next, with a way to ask again. */
function StripFailure({ organism, error, retry }: { organism: string; error: AnyRequestError; retry: () => void }) {
  return (
    <p className="ostrip__failed" role="status">
      <span>The lines could not be drawn: {endpointFailure(`GET /api/v1/organisms/${organism}/lineages`, error)}</span>{" "}
      <Button onClick={retry}>Try again</Button>
    </p>
  );
}

function OrganismDetail({ description: d, file }: { description: GraphDescription; file: GraphVersion | null }) {
  const handoffs = handoffsOf(d);
  const assemblies = chronological(d.assemblies);
  // The graph's lineages laid out, the strip's (the phone's History field asks the same, shared); its count of gene ids
  // is the lede's.
  const lineages = useRequest(`lineage-layout|${d.organism}|${String(STRIP_LIMIT)}`, (signal, fresh) =>
    loadLineageLayout(d.organism, STRIP_LIMIT, signal, fresh),
  );
  const layout = lineages.state === "done" ? lineages.answer.data : null;
  const { ref: plateRef, width } = useWidth<HTMLDivElement>(1200);
  // An address that names a release of the history (`?release=`) opens on the History tab.
  const location = useLocation();
  const initial =
    (location.search.get("release") || location.search.get("id")) && !location.search.get("tab")
      ? "history"
      : undefined;
  const [historyView, setHistoryView] = useState<HistoryView>(() => historyViewOf(location.search, d));
  // While the History tab shows the field, the strip's place closes (the field is on the page once, with its own rule
  // and the assemblies' names under it): the tabs follow the lede.
  const tab = location.search.get("tab") ?? initial ?? "composition";
  const fieldShown = tab === "history" && historyView === "lineages";
  const scale = stripScale(d.releases, width);
  const years = useYearRow(d.releases, width);
  const headRule = (
    <svg className="ostrip__axis" width={width} height={26 + YEAR_ROW} aria-hidden="true">
      <ReleaseTicks scale={scale} y={2} releases={d.releases} bounds={[0, width]} years={years} />
    </svg>
  );
  return (
    <div className="page page--organism">
      <header className="page-head">
        <h1>
          <em>{organismName(d.organism)}</em>, release by release
        </h1>
        <p className="lede">{graphFacts(d)}</p>
      </header>

      <section
        className="organism-figure"
        aria-labelledby="organism-figure"
        ref={plateRef}
        hidden={fieldShown}
        data-closed={fieldShown ? "" : undefined}
      >
        <h2 id="organism-figure" className="visually-hidden">
          The graph and its assemblies
        </h2>
        {fieldShown ? null : (
          <Plate
            legend={fieldKey({ ticks: layout ? ticksDrawn(layout, STRIP_FRAME) > 0 : false })}
            claim={
              // One line from the first paint, whether the lineages have come or not: their counts are in More.
              lineages.state === "failed" ? "" : <StripClaim layout={layout} organism={d.organism} />
            }
            request={`GET /api/v1/organisms/${d.organism}/lineages?limit=${String(STRIP_LIMIT)}`}
            more={
              <>
                A line is a gene id over the releases at which a version of it is active; behind the lines, each
                assembly over the releases it serves, a dashed hairline where it changes.{" "}
                {layout
                  ? `${groupedInteger(fieldCounts(layout, STRIP_FRAME).drawn)} of the graph's ${groupedInteger(layout.genes)} gene ids are drawn, of the ${groupedInteger(layout.shown)} given: `
                  : ""}
                the graph&apos;s lineages as this server holds them ready (its first {groupedInteger(STRIP_LIMIT)} gene
                ids, whole families), each id one level line on a row of its own for its whole life, the row of an id
                retired taken by an id born later, so that the strip is as tall as the most ids alive at one release.{" "}
                {LINES_DRAWN}{" "}
                {layout && fieldCounts(layout, STRIP_FRAME).fans > 0
                  ? `${fansWords(fieldCounts(layout, STRIP_FRAME))}. `
                  : ""}
                The assemblies stand in the order they serve releases; the assembly that serves a release is the one
                whose annotation counts there. An identifier exists at a release only on the assembly that serves it; an
                identifier of an earlier assembly converts to the gene of the assembly that serves the target release,
                through Ensembl&apos;s history across the assembly change (
                <a href={docsPage("concepts.html#concept-releases-assemblies")}>
                  IDTrack&apos;s documentation<span aria-hidden="true"> ↗</span>
                </a>
                ). In IDTrack&apos;s words: <Prose text={docs.assemblyMapping.lead} />{" "}
                <a href={docs.assemblyMapping.source}>
                  {docs.assemblyMapping.title}
                  <span aria-hidden="true"> ↗</span>
                </a>{" "}
                Each assembly&apos;s facts: its key, the releases it serves and holds, the change from the assembly
                before it with whether Ensembl maps it, and its external databases.
                <AssemblyFactsList description={d} assemblies={assemblies} handoffs={handoffs} />
              </>
            }
            rule={headRule}
            summary={`The ${organismName(d.organism)} graph's gene ids as lines over its releases ${String(d.releases[0] ?? "")} to ${String(d.releases[d.releases.length - 1] ?? "")}, on the bands of its ${String(assemblies.length)} assemblies.`}
          >
            {lineages.state === "failed" ? (
              <StripFailure organism={d.organism} error={lineages.error} retry={lineages.retry} />
            ) : null}
            <OrganismStrip description={d} layout={layout} width={width} />
          </Plate>
        )}
        {/* The way on to the graph's stories, once, quietly, directly under the strip's signature line. */}
        {fieldShown ? null : (
          <p className="organism-onward">
            <Link to={href("/organisms", { organism: d.organism })}>The stories of this graph</Link>
          </p>
        )}
      </section>

      <Tabs
        label={`The ${organismName(d.organism)} graph in detail`}
        param="tab"
        {...(initial ? { initial } : {})}
        className={`organism-tabs${fieldShown ? " organism-tabs--first" : ""}`}
        items={[
          {
            id: "composition",
            label: "Composition",
            panel: () => (
              <section className="explore-panel" aria-label="The composition of the graph">
                <Plate
                  legend={COMPOSITION_KEY}
                  claim="The counts of the build, as the graph file records them, largest first"
                  request={`GET /api/v1/organisms/${d.organism}`}
                  more={
                    <>
                      Each count on a logarithmic axis beside its exact value. The counts are{" "}
                      <span className="mono">counts</span> of the file, by IDTrack&apos;s names, from{" "}
                      <span className="mono">GET /api/v1/organisms/{d.organism}</span>. Under the figure, what IDTrack
                      says the counted things are: its page of concepts for the nodes and the two kinds of edge (
                      <a href={docs.counts.concepts}>
                        The graph<span aria-hidden="true"> ↗</span>
                      </a>
                      ), the description its code gives of the part of the graph of the same name for the others (
                      <a href={docs.counts.source}>
                        where the build counts them<span aria-hidden="true"> ↗</span>
                      </a>
                      ); a count it says no more of is said to be named only.
                    </>
                  }
                >
                  <CountsFigure counts={d.counts} />
                </Plate>
              </section>
            ),
          },
          { id: "build", label: "Build", panel: () => <BuildPanel description={d} file={file} /> },
          {
            id: "databases",
            label: "Databases by release",
            short: "Databases",
            panel: () => <MatrixPanel description={d} />,
          },
          {
            id: "history",
            label: "History",
            keep: true,
            transition: true,
            panel: () => (
              <HistoryTab
                description={d}
                view={historyView}
                setView={setHistoryView}
                assemblies={
                  fieldShown ? <AssemblyNames description={d} assemblies={assemblies} handoffs={handoffs} /> : null
                }
              />
            ),
          },
        ]}
      />
      {/* Where the strip is closed (History's field), the way on to the graph's stories stands at the page's foot. */}
      {fieldShown ? (
        <p className="organism-onward organism-onward--foot">
          <Link to={href("/organisms", { organism: d.organism })}>The stories of this graph</Link>
        </p>
      ) : null}
    </div>
  );
}

/** What the benchmarks did with a graph of this content digest, and how to check a file of one's own: each a row a
 *  press opens, its answer in a word at its end. */
const BUILD_CHECKS: {
  title: string;
  shown: (d: GraphDescription) => boolean;
  meta: (d: GraphDescription) => ReactNode;
  body: (d: GraphDescription, file: GraphVersion | null) => ReactNode;
}[] = [
  {
    title: "Measured by the benchmarks",
    shown: () => true,
    meta: (d) =>
      measuredGraph(d.organism, d.content_digest)
        ? "this graph"
        : BENCHMARK_ORGANISMS.includes(d.organism)
          ? "another graph"
          : "not this organism",
    body: (d) => <BenchmarkProvenance organism={d.organism} digest={d.content_digest} />,
  },
  {
    title: "Rebuild it",
    shown: (d) => measuredGraph(d.organism, d.content_digest),
    meta: () => `IDTrack ${BENCHMARKS_META.tree.answers.release}`,
    body: (d) => <RebuildIt description={d} />,
  },
  {
    title: "Check a graph file of yours",
    shown: () => true,
    meta: () => undefined,
    body: (d, file) => (
      <>
        {file ? (
          <span className="build-panel__file">
            This server&apos;s file: <GraphFile file={file} />
          </span>
        ) : null}
        <span className="build-panel__file">
          <FileFacts description={d} file={file} />
        </span>
        <span className="cli">
          <code>idtrack verify &lt;graph file&gt;</code>
        </span>{" "}
        recomputes the content digest from the file&apos;s content and compares it with the one the file records; this
        graph&apos;s is the digest above (IDTrack&apos;s command line,{" "}
        <a href={docsPage("cli.html")}>
          its documentation<span aria-hidden="true"> ↗</span>
        </a>
        ).
      </>
    ),
  },
];

/** What the graph file is: its format, its Ensembl forms, its size in bytes and the version it records. */
function FileFacts({ description: d, file }: { description: GraphDescription; file: GraphVersion | null }) {
  const statement = d.package_version ?? d.package_version_note ?? null;
  return (
    <>
      Its format is {d.format_version === null ? "none (a graph made in memory)" : <Mono>{d.format_version}</Mono>}; it
      holds the Ensembl forms {d.forms.join(", ")}
      {file ? (
        <>
          , in <Mono>{groupedInteger(file.file.size)}</Mono> bytes
        </>
      ) : null}
      .
      {statement ? (
        <>
          {" "}
          The version it records: <Mono>{statement}</Mono>.
        </>
      ) : null}
    </>
  );
}

/** How to build this very graph from public code: the released IDTrack whose builder made this content digest again in
 *  the benchmarks (their record), the commands, what the build costs (IDTrack's measures of its performance page) and
 *  what `idtrack verify` then prints. Shown only for a graph the benchmarks rebuilt (`measuredGraph`). */
export function RebuildIt({ description: d }: { description: GraphDescription }) {
  const release = BENCHMARKS_META.tree.answers.release;
  const first = d.releases[0] ?? d.snapshot_release;
  const file = `idtrack_cache/graph_${d.organism}_assembly${String(d.primary_assembly)}_min${String(first)}_max${String(d.snapshot_release)}.npz`;
  const commands = [
    `pip install idtrack==${release}`,
    `idtrack build ${d.organism} ${String(d.snapshot_release)} --first-release ${String(first)}`,
    `idtrack verify ${file}`,
  ].join("\n");
  const cost = (docs.buildCosts.items as Record<string, { time: string; memory: string } | undefined>)[d.organism];
  return (
    <div className="build-panel__part">
      <p>
        With IDTrack {release}, whose builder made this content digest again in the benchmarks (at{" "}
        <Mono>{BENCHMARKS_META.tree.commit}</Mono>; their record:{" "}
        <a href={`${BENCHMARKS_META.repository}/tree/${BENCHMARKS_META.commit}`}>
          idtrack-reproducibility<span aria-hidden="true"> ↗</span>
        </a>
        ):
      </p>
      <pre className="raw" aria-label="The commands that build this graph">
        {commands}
      </pre>
      <CopyButton text={commands} what="the commands that build this graph" />
      <p>
        {cost ? (
          <>
            The build takes {cost.time} at a peak of {cost.memory} with Ensembl&apos;s tables on disk; a first build
            downloads them too (
            <a href={docs.buildCosts.source}>
              IDTrack&apos;s measures<span aria-hidden="true"> ↗</span>
            </a>
            ).{" "}
          </>
        ) : null}
        Then <Mono>idtrack verify</Mono> prints <Mono>content digest: ok ({d.content_digest ?? ""})</Mono> and{" "}
        <Mono>verified</Mono>. Where Ensembl&apos;s MySQL ports are closed, set{" "}
        <Mono>IDTRACK_ENSEMBL_ACCESS=https</Mono> first.
      </p>
    </div>
  );
}

/** The graph file the server loaded: its path in the store and its SHA-256, verified when the server started (said
 *  once: where the file is named by its digest, the name is said to be it), with a copy of the digest. */
function GraphFile({ file }: { file: GraphVersion }) {
  const named = file.file.key.includes(file.file.sha256);
  return (
    <>
      <Mono>{file.file.key}</Mono>
      <span className="readout__sub">
        {named ? (
          "Its name is its SHA-256, verified at start."
        ) : (
          <>
            SHA-256, verified at start: <Mono>{file.file.sha256}</Mono>
          </>
        )}
      </span>
    </>
  );
}

/** The record of the graph and its build: what the file records of itself and what the server checked, as readouts;
 *  what the benchmarks did with a graph of this digest and how to check a file of one's own, each a row a press opens
 *  (its answer in a word at the row's end). */
function BuildPanel({ description: d, file }: { description: GraphDescription; file: GraphVersion | null }) {
  const phone = usePhone();
  const statement = d.package_version ?? d.package_version_note ?? null;
  return (
    <section className="explore-panel build-panel" aria-label="The graph and its build">
      <dl className="readouts">
        <Readout label="Content digest" wide>
          {d.content_digest ? (
            <span className="digest">
              <Mono>{d.content_digest}</Mono> <CopyButton text={d.content_digest} what="content digest" />
            </span>
          ) : (
            <Absent meaning="Not recorded in the graph file" />
          )}
        </Readout>
        <Readout label="Built">
          {d.build_date ? (
            <time dateTime={d.build_date}>{momentWords(d.build_date)}</time>
          ) : (
            <Absent meaning="Not recorded in the graph file" />
          )}
        </Readout>
        <Readout label="Built by IDTrack">
          {d.package_commit ? (
            <>
              commit <Mono>{d.package_commit.slice(0, 12)}</Mono>
            </>
          ) : (
            <span className="muted">commit not recorded</span>
          )}
          {statement ? (
            <span className="readout__sub">
              <VersionWords text={statement} />
            </span>
          ) : null}
        </Readout>
        {file ? <Readout label="Size">{byteSize(file.file.size)}</Readout> : null}
      </dl>
      <SourceLine request={`GET /api/v1/organisms/${d.organism} · GET /api/v1/version`} />
      <div className="build-panel__rows">
        {file ? <GraphDownload file={file} /> : null}
        {file ? <CrosswalkFiles graph={file} /> : null}
        {phone ? (
          // On a phone the checks are one row: the first screen holds the tabs, the digest and it.
          <Expandable summary="How it was checked, and how to rebuild it">
            {BUILD_CHECKS.filter((c) => c.shown(d)).map((c) => (
              <div key={c.title} className="build-panel__part">
                <h4>{c.title}</h4>
                {c.body(d, file)}
              </div>
            ))}
          </Expandable>
        ) : (
          BUILD_CHECKS.filter((c) => c.shown(d)).map((c) => (
            <Expandable key={c.title} summary={c.title} meta={c.meta(d)}>
              {c.body(d, file)}
            </Expandable>
          ))
        )}
      </div>
    </section>
  );
}
