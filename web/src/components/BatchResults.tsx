// The answer of a batch: a summary (the identifiers and the setting; the statuses as one proportional bar with their
// counts; how the batch was answered, a press away), then tabs: the table, one row per identifier with the gene at the
// target release and its symbol, its id in the database asked, how it was read, what decided it and the evidence it
// rests on, sortable and filterable, each row opening to its answer (every candidate and the decision between the first
// two); the identifiers' way through the releases (the release each was read at, and the steps of Ensembl's history
// their paths crossed); the identifiers with no answer. The files to download and the sentence to cite are in a
// drawer. Every number is counted from the api's answer or read from its headers; the api's JSON is its bytes, and
// every other file says where it came from.
import {
  Fragment,
  memo,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "../api/client";
import docs from "../generated/idtrack_docs.json";
import type { BatchRequest, Candidate, ConversionResult, GraphDescription } from "../api/types";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { Evidence } from "./Evidence";
import { bestWords, noTargetOf } from "../lib/noTarget";
import { groupedInteger, pythonFloat } from "../lib/numbers";
import { convertHref } from "../lib/convertParameters";
import { parseServerTiming } from "../lib/serverTiming";
import {
  batchProvenance,
  methodsSentence,
  rowTable,
  tableNotes,
  type BatchProvenance,
  type BatchSource,
  type GeneNames,
  type OtherRequest,
  type TableFormat,
} from "../lib/batchExport";
import {
  batchRow,
  batchRows,
  countBy,
  DECIDED_ALONE,
  DECIDED_NO_ANSWER,
  DECIDED_TIE,
  decidedKey,
  linkShared,
  CROSSINGS,
  eventCount,
  EVENT_WORDS,
  filterRows,
  leadsToOthers,
  matchLabel,
  READ_WORDS,
  isCopy,
  readAt,
  readAtCounts,
  reachedGenes,
  readingDiffers,
  readingOf,
  listReading,
  cautionSaysReading,
  type Reading,
  renamedRows,
  type RenamedRow,
  sortRows,
  spreadsheetDate,
  statusCounts,
  summaryOf,
  tieWords,
  type BatchRow,
  type BatchSummary,
  type Crossing,
  type ReadKind,
  type Sort,
  type SortKey,
} from "../lib/batchTable";
import { axisOf, bandsOf } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { GlyphSwatch } from "./figure/glyphs";
import { useRowWindow } from "../lib/useRowWindow";
import { organismName } from "../lib/organismNames";
import { saveText } from "../lib/save";
import { navigate, useLocation } from "../lib/router";
import { light, unlight, useLit } from "../lib/lit";
import { useAction, useRequest } from "../lib/useRequest";
import { ABSENT, criterionValue, firstWords, yesNo } from "../lib/values";
import { criterionOf, matchParts, spaced, statusTitle, type Vocabulary } from "../lib/vocabulary";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { readDraft, writeDraft, isText } from "../lib/drafts";
import { authorityOf } from "../lib/symbols";
import { citationOf } from "../lib/answerProvenance";
import { limitationAt, LIMITATION_OF } from "../lib/evidence";
import { EventStrip } from "./ReleaseScale";
import { BatchThreads, ThreadsRule } from "./BatchThreads";
import { DENSE, GAIN, knotsDrawn, PITCH, pitchOf, stillAt, threadsOf } from "../lib/batchThreads";
import { Plate } from "./figure/Plate";
import { lifeText, useRetiredLives, type Life, type Lives } from "../lib/batchLives";
import type { PartAnswer, PathsRefused } from "../lib/batchRun";
import { CiteReference } from "./CiteReference";
import { ListLine, PartsNote } from "./BatchListLine";
import { tsvInParts } from "../lib/batchParts";
import { useRowPath } from "../lib/batchRowPath";
import { fromListWords, ListReleaseContext, useListRelease, type ListLineActions } from "../lib/batchInference";
import { SettingsLine } from "./SettingsLine";
import { settingPieces } from "../lib/settingWords";
import { NO_DATES } from "../lib/releaseDates";
import { ErrorPanel } from "./ErrorPanel";
import { ScoreValue } from "./ResultParts";
import { Button, Link, Mono, Prose, Select, StatusBadge, TableFrame, TextInput } from "./ui";
import { Drawer } from "./v2/Drawer";
import { Expandable } from "./v2/Expandable";
import { Hint, HoverCard } from "./v2/HoverCard";
import { Segmented } from "./v2/Segmented";
import { Tabs } from "./v2/Tabs";
import { BatchStrip, CellSwatch } from "./BatchStrip";
import { CELL_WORDS } from "../lib/batchStrip";

/** How many ids a cell shows before "and N more" (the rest are in the opened row). */
const SHOWN = 3;

/** The first sentence of a text (a meaning shown in a cell; the whole on a press). */
const firstSentence = (text: string) =>
  /^.*?[.;:](\s|$)/
    .exec(text)?.[0]
    .replace(/[;:]\s*$/, ".")
    .trim() ?? text;

export interface BatchAnswer {
  results: ConversionResult[];
  /** The api's `count`. */
  count: number;
  request: Required<BatchRequest>;
  /** The api's answer as sent. */
  raw: string;
  serverTiming: string | null;
  requestId: string | null;
  /** When the answer came (ISO 8601), for the provenance. */
  answeredAt: string | null;
  /** The column of the list or table the identifiers were read from, with the person's own cells. */
  source: BatchSource | null;
  /** The batch was answered without its paths, and why. */
  pathsRefused: PathsRefused | null;
  /** A list asked in parts: each request (null: one request). */
  parts?: PartAnswer[] | null;
}

/** The answer of a batch, drawn again only when the answer or the graph changes (never at a keystroke of the form). */
export const BatchResults = memo(function BatchResults({
  description,
  answer,
  list,
  onChangeSetting,
}: {
  description: GraphDescription;
  answer: BatchAnswer;
  /** The list read again at the release IDTrack's source inference gives it, or each identifier at its own. */
  list?: ListLineActions;
  /** Open the form with the setting unfolded. */
  onChangeSetting?: () => void;
}) {
  const { count, request, pathsRefused } = answer;
  // The head is drawn with the answer's first frame; the panels, which read every result and its paths, in a
  // transition after it, so that a large answer never holds the page in one long task.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    startTransition(() => {
      setReady(true);
    });
  }, []);
  const [downloads, setDownloads] = useState(false);
  const target = request.to_release ?? description.snapshot_release;
  const distinct = useMemo(() => new Set(answer.results.map((r) => r.query_id)).size, [answer.results]);
  return (
    <div className="batch-results">
      <header className="batch-figure-head">
        <div className="batch-figure-head__top">
          <h2 className="batch-figure-head__line" id="batch-summary" tabIndex={-1}>
            <Mono>{groupedInteger(count)}</Mono> {count === 1 ? "identifier" : "identifiers"} of{" "}
            <i>{organismName(description.organism)}</i>
          </h2>
          <Button
            className="batch-figure-head__downloads"
            aria-haspopup="dialog"
            onClick={() => {
              setDownloads(true);
            }}
          >
            Download and cite
          </Button>
        </div>
        <p className="batch-figure-head__setting">
          {distinct !== count ? (
            <span className="batch-figure-head__distinct">
              <Mono>{groupedInteger(distinct)}</Mono> different (a repeated one is answered at each of its places)
              ·{" "}
            </span>
          ) : null}
          <SettingsLine
            label={null}
            action="Change"
            name="Change the list or the setting"
            pieces={settingPieces(
              {
                from: request.from_release,
                to: target,
                snapshot: description.snapshot_release,
                releases: description.releases,
                // A request sent holds releases of the graph only (a year is never sent): no date is needed to tell one.
                dates: NO_DATES,
                finalDatabase: request.final_database,
                fromDatabase: request.from_database,
                allowBridges: request.allow_bridges,
                many: true,
                paths: request.explain ? "every" : "none",
              },
              true,
            )}
            expanded={false}
            controls="batch-form"
            onPress={() => onChangeSetting?.()}
            className="batch-figure-head__change"
          />
          {answer.parts ? (
            <>
              {" "}
              <PartsNote parts={answer.parts} />
            </>
          ) : null}
          {!request.explain && pathsRefused ? (
            <>
              {" "}
              <HoverCard
                triggerClassName="batch-figure-head__refused"
                label="Without the paths: why"
                trigger={<>(why?)</>}
              >
                {
                  <span className="toggletip__text">
                    {pathsRefused.chosen ? (
                      <>
                        The batch was asked with every path and refused for time: <Prose text={pathsRefused.message} />{" "}
                        (<span className="code-quiet">{pathsRefused.code}</span>). You asked again without the paths:
                        the table is whole, and what the paths crossed (the evidence read from them, Through the
                        releases) is not shown.
                      </>
                    ) : (
                      <>
                        The batch was asked with every path, and the server would not send them:{" "}
                        <Prose text={pathsRefused.message} /> (<span className="code-quiet">{pathsRefused.code}</span>).
                        It was asked again without them, as the API advises: the table is whole, and what the paths
                        crossed (the evidence read from them, Through the releases) is not shown.
                      </>
                    )}
                  </span>
                }
              </HoverCard>
            </>
          ) : null}
        </p>
        <ListLine
          description={description}
          request={request}
          results={answer.results}
          source={answer.source}
          actions={list}
        />
      </header>
      {ready ? (
        <ListReleaseContext value={answer.source?.inferred ?? null}>
          <BatchPanels
            description={description}
            answer={answer}
            downloads={downloads}
            closeDownloads={() => {
              setDownloads(false);
            }}
          />
        </ListReleaseContext>
      ) : (
        <p className="batch-loading">Reading the answer…</p>
      )}
    </div>
  );
});

/** The rows of a batch, read from its results a slice at a time between frames (a few milliseconds each), so that
 *  reading a thousand answers with their paths never holds the page; null until every row is read. */
function useBatchRows(results: ConversionResult[], vocabulary: Vocabulary): BatchRow[] | null {
  const small = results.length <= 150;
  const [read, setRead] = useState<{ results: ConversionResult[]; vocabulary: Vocabulary; rows: BatchRow[] } | null>(
    null,
  );
  const now = useMemo(() => (small ? batchRows(results, vocabulary) : null), [small, results, vocabulary]);
  useEffect(() => {
    if (small) return;
    const rows: BatchRow[] = [];
    let timer = 0;
    const step = () => {
      const until = performance.now() + 12;
      while (rows.length < results.length && performance.now() < until) {
        const i = rows.length;
        const result = results[i];
        if (result) rows.push(batchRow(result, i, vocabulary));
      }
      if (rows.length < results.length) timer = window.setTimeout(step, 0);
      else
        startTransition(() => {
          setRead({ results, vocabulary, rows: linkShared(rows) });
        });
    };
    timer = window.setTimeout(step, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [small, results, vocabulary]);
  if (now) return now;
  return read?.results === results && read.vocabulary === vocabulary ? read.rows : null;
}

/** The batch's answer under its head: the summary (statuses and counts), then the tabs (the table, the way through the
 *  releases, the identifiers with no answer), and the drawer of the files and the citation. Every count, row and figure
 *  is read from the results. The table's filter is one state: the counts' Show, the chips of Filter and sort and the
 *  search set it, and the drawer offers the rows it shows. */
function BatchPanels({
  description,
  answer,
  downloads,
  closeDownloads,
}: {
  description: GraphDescription;
  answer: BatchAnswer;
  downloads: boolean;
  closeDownloads: () => void;
}) {
  const { results, request } = answer;
  const vocabulary = useVocabulary();
  const statusOrder = useMemo(() => [...vocabulary.statuses.keys()], [vocabulary]);
  const counts = useMemo(() => statusCounts(results, statusOrder), [results, statusOrder]);
  const rows = useBatchRows(results, vocabulary);
  const summary = useMemo(() => summaryOf(rows ?? []), [rows]);
  const names = useGeneNames(description, rows ?? [], request);
  const renamed = useMemo(
    () => renamedOf(description, request, rows ?? [], names),
    [description, request, rows, names],
  );
  const lives = useRetiredLives(description, rows ?? [], names.authority);
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [find, setFind] = useState("");
  // The tab is kept in the address (`view`: the table, the default, is left out), as an answer keeps its tab.
  const location = useLocation();
  const asked = location.search.get("view");
  const tab = asked === "releases" || asked === "none" ? asked : "table";
  const setTab = useCallback((id: string) => {
    const search = new URLSearchParams(window.location.search);
    if (id === "table") search.delete("view");
    else search.set("view", id);
    const text = search.toString();
    navigate(`${window.location.pathname}${text ? `?${text}` : ""}`, { replace: true });
  }, []);
  // The filters and the sort of the tables fold behind one toggle on the tab row, so that the rows come first.
  const [toolsOpen, setToolsOpen] = useState(false);
  // A row the strip asked to open: the table brings it into view and opens it.
  const [opening, setOpening] = useState<Opening | null>(null);
  // The api's TSV, once asked: kept here, so that the provenance names it whenever the drawer is opened again.
  const [tsvAsked, setTsvAsked] = useState<TsvAsked | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const target = request.to_release ?? description.snapshot_release;
  const unanswered = useMemo(() => (rows ?? []).filter((r) => r.answers.length === 0), [rows]);
  const counted = useCounts(summary, request, target, renamed);
  const renamedIndices = useMemo(
    () => (renamed?.state === "done" ? new Set(renamed.rows.map((r) => r.index)) : null),
    [renamed],
  );
  // The rows the table shows under its filter and search (in the order given), which the drawer offers to save.
  const shown = useMemo(() => {
    const all = rows ?? [];
    if (!isFiltered(filter) && !find.trim()) return null;
    const visible = filterRows(all, {
      ...filter,
      text: find,
      only: filter.renamed ? (renamedIndices ?? new Set()) : null,
    });
    return { rows: visible, of: all.length, words: filterWords(filter, find, counted) };
  }, [rows, filter, find, renamedIndices, counted]);
  if (!rows) return <p className="batch-loading">Reading the answer…</p>;
  // A row opened from a figure (the strip, a thread): the table's tab chosen, the row brought into view and opened.
  const openRow = (index: number) => {
    // A filter or a search that hides the row is cleared first.
    if (shown && !shown.rows.some((r) => r.index === index)) {
      setFilter(NO_FILTER);
      setFind("");
    }
    setTab("table");
    setOpening({ index, at: performance.now() });
  };
  // A count's rows, shown in the table: the filter set, the table's tab chosen and brought into view.
  const show = (next: Filter) => {
    setFilter(next);
    setTab("table");
    window.requestAnimationFrame(() => {
      tabs.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    });
  };
  return (
    <>
      <Summary
        organism={description.organism}
        rows={rows}
        counts={counts}
        counted={counted}
        filter={filter}
        show={show}
        target={target}
        names={names}
        onOpen={openRow}
      />
      <div className="batch-tabs" ref={tabs}>
        <Tabs
          label="The results"
          value={tab}
          onChange={setTab}
          tools={
            tab === "table" || tab === "none" ? (
              <FilterToggle
                toolsOpen={toolsOpen}
                setToolsOpen={setToolsOpen}
                controls={`batch-tools-${tab}`}
                filtered={tab === "table" && shown !== null}
              />
            ) : null
          }
          items={[
            {
              id: "table",
              label: "Table",
              count: { n: rows.length },
              panel: () => (
                <ResultsTable
                  description={description}
                  rows={rows}
                  counts={counts}
                  statusOrder={statusOrder}
                  request={request}
                  filter={filter}
                  setFilter={setFilter}
                  find={find}
                  setFind={setFind}
                  counted={counted}
                  names={names}
                  renamed={renamedIndices}
                  lives={lives}
                  toolsOpen={toolsOpen}
                  opening={opening}
                />
              ),
            },
            {
              id: "releases",
              label: "Through the releases",
              panel: () => (
                <Releases
                  description={description}
                  rows={rows}
                  onOpen={openRow}
                  results={results}
                  summary={summary}
                  request={request}
                  filter={filter}
                  show={show}
                />
              ),
            },
            ...(unanswered.length
              ? [
                  {
                    id: "none",
                    label: "No answer",
                    count: { n: unanswered.length },
                    panel: () => (
                      <ResultsTable
                        description={description}
                        rows={unanswered}
                        counts={statusCounts(
                          unanswered.map((r) => r.result),
                          statusOrder,
                        )}
                        statusOrder={statusOrder}
                        request={request}
                        names={names}
                        renamed={renamedIndices}
                        lives={lives}
                        label="No answer"
                        toolsOpen={toolsOpen}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </div>
      <Drawer
        open={downloads}
        onClose={closeDownloads}
        title="Download and cite"
        subtitle="The table, the API's own answers and the provenance as files, and a sentence for a methods section."
        className="batch-downloads-drawer"
      >
        <Downloads
          description={description}
          answer={answer}
          rows={rows}
          shown={shown}
          names={names}
          lives={lives}
          counts={counts}
          tsvAsked={tsvAsked}
          setTsvAsked={setTsvAsked}
        />
      </Drawer>
    </>
  );
}

/** The toggle of the tables' tools, on the tab row after the tabs (the filters, the database beside each gene and the
 *  sort, which open above the rows); it says when a filter is on. */
function FilterToggle({
  toolsOpen,
  setToolsOpen,
  controls,
  filtered,
}: {
  toolsOpen: boolean;
  setToolsOpen: (open: boolean) => void;
  /** The id of the tools the toggle opens. */
  controls: string;
  filtered: boolean;
}) {
  return (
    <div className="batch-table-tools">
      <button
        type="button"
        className="batch-tools__toggle"
        aria-expanded={toolsOpen}
        aria-controls={controls}
        onClick={() => {
          setToolsOpen(!toolsOpen);
        }}
      >
        <span className="batch-tools__mark" aria-hidden="true" />
        Filter and sort
        {filtered ? <span className="batch-tools__summary-state"> · a filter is on</span> : null}
      </button>
    </div>
  );
}

/** The database whose ids stand beside each gene (the organism's symbols by default), in Filter and sort. */
function BesideSelect({
  description,
  request,
  names,
}: {
  description: GraphDescription;
  request: Required<BatchRequest>;
  names: NamesState;
}) {
  const target = request.to_release ?? description.snapshot_release;
  const database = request.final_database ?? "ensembl_gene";
  const finalOptions = useMemo(() => {
    const listed = sortDatabases(description.final_databases).filter((d) => d !== "ensembl_gene" && d !== database);
    const first = names.authority && listed.includes(names.authority) ? [names.authority] : [];
    return [...first, ...listed.filter((d) => d !== names.authority)];
  }, [description, database, names.authority]);
  return (
    <div className="batch-names">
      <span className="field__head">
        <label className="batch-names__label" htmlFor="batch-names">
          Beside each gene
        </label>
        <Hint descriptionId="batch-names-hint" label="Beside each gene">
          {names.state === "loading"
            ? "Asking the server…"
            : names.state === "failed"
              ? "The server did not give them."
              : request.final_database !== null && request.final_database === (names.authority ?? "")
                ? `The answers are in ${databaseLabel(request.final_database)}, the organism's symbols: nothing more is asked.`
                : `Its id in this database, for every gene a row reaches. ${names.authority ? `${databaseLabel(names.authority)} gives the organism's symbols. ` : ""}One more request of the same endpoint, with the genes as identifiers, read and answered at release ${String(target)}.`}
        </Hint>
      </span>
      <Select
        id="batch-names"
        className="batch-names__select"
        value={names.database ?? NONE}
        aria-describedby="batch-names-hint"
        onChange={(e) => {
          names.setDatabase(e.target.value === NONE ? null : e.target.value);
        }}
      >
        {finalOptions.map((d) => (
          <option key={d} value={d}>
            {databaseLabel(d)}
            {d === names.authority ? " (the organism's symbols)" : ""}
          </option>
        ))}
        <option value={NONE}>no other database</option>
      </Select>
      {names.state === "loading" ? <span className="batch-names__state muted">asking the server…</span> : null}
      {names.state === "failed" ? (
        <span className="batch-names__state">
          The server did not give them.{" "}
          <button type="button" className="link-button" onClick={names.retry}>
            Try again
          </button>
        </span>
      ) : null}
    </div>
  );
}

/** The rows whose identifier, read as a name of a database of names, that database names otherwise at the target: the
 *  database asked where the answers are in one (its answers are the names), else the database beside the genes; none
 *  where neither is a database of names (the graph's `synonym_databases`). */
type Renamed =
  | { state: "loading" | "failed"; database: string; fromAnswers: boolean }
  | { state: "done"; database: string; fromAnswers: boolean; rows: RenamedRow[] };

function renamedOf(
  description: GraphDescription,
  request: Required<BatchRequest>,
  rows: readonly BatchRow[],
  names: NamesState,
): Renamed | null {
  const namesDatabases = new Set(description.synonym_databases);
  const asked = request.final_database;
  if (asked !== null && namesDatabases.has(asked))
    return { state: "done", database: asked, fromAnswers: true, rows: renamedRows(rows, asked, null) };
  const beside = names.database;
  if (beside === null || !namesDatabases.has(beside)) return null;
  if (names.state === "failed") return { state: "failed", database: beside, fromAnswers: false };
  if (names.state !== "done" || !names.names) return { state: "loading", database: beside, fromAnswers: false };
  return { state: "done", database: beside, fromAnswers: false, rows: renamedRows(rows, beside, names.names.names) };
}

interface Filter {
  statuses: Set<string>;
  reads: Set<ReadKind>;
  decided: Set<string>;
  crossings: Set<Crossing>;
  care: boolean;
  shared: boolean;
  several: boolean;
  elsewhere: boolean;
  dates: boolean;
  byScore: boolean;
  renamed: boolean;
  copies: boolean;
}
const NO_FILTER: Filter = {
  statuses: new Set(),
  reads: new Set(),
  decided: new Set(),
  crossings: new Set(),
  care: false,
  shared: false,
  several: false,
  elsewhere: false,
  dates: false,
  byScore: false,
  renamed: false,
  copies: false,
};
const isFiltered = (f: Filter) =>
  f.statuses.size + f.reads.size + f.decided.size + f.crossings.size > 0 ||
  f.care ||
  f.shared ||
  f.several ||
  f.elsewhere ||
  f.dates ||
  f.byScore ||
  f.renamed ||
  f.copies;
/** A count's Show: only its rows, or every row when they are already all the filter shows (a second press). */
const showOnly = (current: Filter, count: Count): Filter =>
  count.on(current) && !isFiltered(count.set(current, false)) ? NO_FILTER : count.set(NO_FILTER, true);
const onlyCrossing = (current: Filter, kind: Crossing): Filter =>
  current.crossings.has(kind) && current.crossings.size === 1 && !isFiltered({ ...current, crossings: new Set() })
    ? NO_FILTER
    : { ...NO_FILTER, crossings: new Set([kind]) };

/** The filter in words, for the files and the sentence that hold only the rows it shows: each part of it, the counts'
 *  by their names ("those that need care; status converted"). */
function filterWords(filter: Filter, find: string, counted: readonly Count[]): string {
  const parts: string[] = [];
  const byCount = counted.filter((c) => c.on(filter));
  for (const c of byCount) parts.push(lowerFirst(c.label));
  // A crossing a count already names (a split or merge, a bridge) is not said again.
  const named = new Set(
    byCount.flatMap((c) => (c.key === "events" ? ["split", "merge"] : c.key === "bridge" ? ["bridge"] : [])),
  );
  if (filter.statuses.size)
    parts.push(`status ${[...filter.statuses].map((s) => statusTitle(s).toLowerCase()).join(" or ")}`);
  if (filter.reads.size) parts.push(`read ${[...filter.reads].map((k) => READ_WORDS[k]).join(" or ")}`);
  if (filter.decided.size)
    parts.push(`decided by ${[...filter.decided].map((code) => DECIDED_WORDS[code] ?? spaced(code)).join(" or ")}`);
  const crossings = [...filter.crossings].filter((k) => !named.has(k));
  if (crossings.length) parts.push(`whose path crosses ${crossings.map((k) => CROSSING_WORDS[k]).join(" or ")}`);
  if (find.trim()) parts.push(`holding "${find.trim()}"`);
  return parts.join("; ") || "every row";
}

// ---- The names of the genes in another database ------------------------------------------------------------------

interface NamesState {
  /** The database whose ids stand beside each gene (by default the organism's name authority), or none. */
  database: string | null;
  /** The organism's name authority at the target release (HGNC Symbol for human genes), where the graph has one. */
  authority: string | null;
  setDatabase: (database: string | null) => void;
  state: "idle" | "loading" | "done" | "failed";
  names: GeneNames | null;
  /** The genes asked and the release they were read and answered at. */
  asked: { genes: number; release: number };
  error: unknown;
  retry: () => void;
}

const NONE = "none";

/**
 * The ids of the genes of the rows (the best answers' and the others reached) in a database, at the target release:
 * by default the organism's name authority (IDTrack's `SYMBOL_DATABASES`, the first the graph can convert to there, as
 * the answer page's symbols), else a database the person chooses, or none. One more batch of the same endpoint with
 * the genes as identifiers, read and answered at the target release (each gene is its own answer there; its ids are
 * those the database attaches to it), split into requests of the server's bound; nothing is asked where the database
 * is the one the batch answered in (its answers are those ids). The choice is kept for the organism's session.
 */
function useGeneNames(description: GraphDescription, rows: readonly BatchRow[], request: Required<BatchRequest>) {
  const organism = description.organism;
  const limits = useLimits();
  const key = `batch.names.${organism}`;
  const [chosen, setChosen] = useState<string | null>(() => readDraft(key, isText) ?? null);
  const setDatabase = (value: string | null) => {
    setChosen(value ?? NONE);
    writeDraft(key, value ?? NONE);
  };
  const target = request.to_release ?? description.snapshot_release;
  const matrix = useRequest(`${organism}|databases`, (signal, fresh) => api.databases(organism, { signal, fresh }));
  const authority =
    matrix.state === "done"
      ? authorityOf(matrix.answer.data.symbol_databases, matrix.answer.data.databases, target)
      : null;
  const database = chosen === NONE ? null : (chosen ?? authority);
  const genes = useMemo(() => reachedGenes(rows), [rows]);
  const bound = limits?.batch_max ?? 1000;
  const fromAnswers = database !== null && database === request.final_database;
  const asked =
    database && genes.length && !fromAnswers ? `${organism}|${database}|${String(target)}|${genes.join(",")}` : null;
  const answer = useRequest(asked, async (signal) => {
    const names = new Map<string, string[] | null>();
    const requestIds: (string | null)[] = [];
    let last: { requestId: string | null; serverTiming: string | null } = { requestId: null, serverTiming: null };
    for (let i = 0; i < genes.length; i += bound) {
      const part = genes.slice(i, i + bound);
      const reply = await api.batch(
        organism,
        {
          identifiers: part,
          from_release: target,
          to_release: target,
          final_database: database,
          from_database: null,
          explain: false,
          allow_bridges: false,
          read_copies: false,
        },
        signal,
      );
      last = reply;
      requestIds.push(reply.requestId);
      reply.data.results.forEach((r, k) => {
        const gene = part[k];
        if (gene === undefined) return;
        names.set(
          gene,
          r.no_target
            ? []
            : r.candidates.length
              ? [...new Set(r.candidates.filter((c) => c.best).map((c) => c.target))]
              : null,
        );
      });
    }
    return { data: { names, requestIds }, raw: "", requestId: last.requestId, serverTiming: last.serverTiming };
  });
  const state: NamesState = {
    database: fromAnswers ? null : database,
    authority,
    setDatabase,
    state:
      asked === null
        ? database && !fromAnswers && matrix.state !== "done" && chosen === null
          ? "loading"
          : "idle"
        : answer.state === "done"
          ? "done"
          : answer.state === "failed"
            ? "failed"
            : "loading",
    names:
      answer.state === "done" && database
        ? { database, names: answer.answer.data.names, requestIds: answer.answer.data.requestIds }
        : null,
    asked: { genes: genes.length, release: target },
    error: answer.state === "failed" ? answer.error : null,
    retry: answer.retry,
  };
  return state;
}

/** The names of a gene beside it (each once), or none. */
const namesOfGene = (names: NamesState, gene: string): string[] => names.names?.names.get(gene) ?? [];

// ---- Panel a ----------------------------------------------------------------------------------------------------

/** A count of rows of the summary: its number, its name, a line of plain words, how it is counted (on a press), and the
 *  flag of the table's filter that shows only its rows (`on`, `set`), which is also its chip in Filter and sort under
 *  its short name (`chip`); `value` null where it cannot be counted (said in `sub`). */
interface Count {
  key: string;
  label: string;
  /** Its name as a chip of the filter. */
  chip: string;
  value: number | null;
  /** The rows it counts (the chip's number): its value, or for answers shared the rows that share them. */
  rows: number | null;
  unit?: string | undefined;
  sub: ReactNode;
  how: ReactNode;
  /** The filter shows only its rows. */
  on: (f: Filter) => boolean;
  /** The filter with its rows' flag on or off. */
  set: (f: Filter, on: boolean) => Filter;
}

/** A count whose rows are one flag of the filter. */
const flagged = (flag: "care" | "shared" | "several" | "elsewhere" | "dates" | "byScore" | "renamed" | "copies") => ({
  on: (f: Filter) => f[flag],
  set: (f: Filter, on: boolean): Filter => ({ ...f, [flag]: on }),
});

/** A count whose rows are those whose best paths cross some kinds of step. */
const crossing = (kinds: readonly Crossing[]) => ({
  on: (f: Filter) => kinds.every((k) => f.crossings.has(k)),
  set: (f: Filter, on: boolean): Filter => {
    const next = new Set(f.crossings);
    for (const k of kinds) {
      if (on) next.add(k);
      else next.delete(k);
    }
    return { ...f, crossings: next };
  },
});

/** Every count of the batch, in the summary's order: the rows that need care, reach other genes, were ranked by score
 *  alone, crossed a split or merge or a bridge, are named otherwise at the target, share an answer, were read elsewhere,
 *  look like a spreadsheet's date, were read as a copy. */
function useCounts(
  summary: BatchSummary,
  request: Required<BatchRequest>,
  target: number,
  renamed: Renamed | null,
): Count[] {
  const vocabulary = useVocabulary();
  return useMemo(() => {
    const noPaths = "The batch was answered without its paths, so this is not counted.";
    const of = (c: Omit<Count, "rows">): Count => ({ ...c, rows: c.value });
    return [
      of({
        key: "care",
        label: "Answers that need care",
        chip: "Needs care",
        value: summary.care,
        sub: "a caution in their evidence (the column Cautions)",
        how: (
          <>
            Answers whose evidence holds a caution: a bridge, a step that puts the gene elsewhere, places not compared
            across assemblies, a step without Ensembl&rsquo;s score, a target attached at another release, a reading at
            another release than the one given, a synonym, letter case or separators ignored, a version newer than the
            graph, another item&rsquo;s copy, another meaning at other releases, another reading.
          </>
        ),
        ...flagged("care"),
      }),
      of({
        key: "several",
        label: "Other genes reached",
        chip: "Other genes reached",
        value: summary.several,
        sub: "one gene ranked best; the others are named in the row",
        how: (
          <>
            Converted answers whose candidates below the best are other genes (<Mono>candidates[].gene</Mono> where{" "}
            <Mono>best</Mono> is no): the identifier leads to them too, through a split, another reading or a bridge.
            The row names them, and the opened row says what put the best first.
          </>
        ),
        ...flagged("several"),
      }),
      of({
        key: "score",
        label: "Another gene ranked by score alone",
        chip: "Ranked by score alone",
        value: summary.byScore,
        sub: "the runner-up is another gene, equal to the best in every criterion before Ensembl's score",
        how: (
          <>
            Converted answers decided by the criterion <em>score</em> (<Mono>decided_by</Mono>) whose runner-up is
            another gene: the two are equal in every criterion before it, and the gene with the higher product of
            Ensembl&rsquo;s mapping scores along its path is the answer. The column <em>Decided by</em> gives both
            scores, exactly as the API sends them; for a count matrix, keeping both genes may be wiser where they are
            close.
          </>
        ),
        ...flagged("byScore"),
      }),
      of({
        key: "events",
        label: "Through a split or a merge",
        chip: "Through a split or merge",
        value: summary.paths ? summary.splitOrMerge : null,
        sub: summary.paths ? "a step of Ensembl's history on the best path" : "the paths were not sent",
        how: summary.paths ? (
          <>
            Answers whose best path holds a split or a merge of Ensembl&rsquo;s history (
            <Mono>path.steps[].reason</Mono> split, merge, or both).
          </>
        ) : (
          noPaths
        ),
        ...crossing(["split", "merge"]),
      }),
      of({
        key: "bridge",
        label: "Through a bridge",
        chip: "Through a bridge",
        value: summary.bridged,
        sub: "IDTrack's inference where Ensembl's history ends",
        how: (
          <>
            Answers whose best candidate crosses a bridge (<Mono>candidates[].bridges</Mono> above 0): an id two genes
            carry, where Ensembl&rsquo;s history gives the first no successor. No record of Ensembl states it.
          </>
        ),
        ...crossing(["bridge"]),
      }),
      ...(renamed ? [renamedCount(renamed, target)] : []),
      {
        key: "shared",
        label: "Answers shared",
        chip: "Shared",
        value: summary.shared.answers,
        rows: summary.shared.rows,
        unit: summary.shared.answers ? `in ${groupedInteger(summary.shared.rows)} rows` : undefined,
        sub: "the best answer of more than one different identifier",
        how: (
          <>
            Targets that are the best answer of several different identifiers: rows that would become one feature of a
            count matrix.
          </>
        ),
        ...flagged("shared"),
      },
      of(
        request.from_release === null
          ? {
              key: "elsewhere",
              label: "Read at a release inferred",
              chip: "Read at an inferred release",
              value: summary.inferred,
              sub: "no release given: each read where IDTrack infers",
              how: (
                <>
                  No release was given, so IDTrack chose the release each identifier is read at (
                  <Mono>from_release_inferred</Mono>): a symbol is read with its meaning at that release.{" "}
                  {limitationAt(LIMITATION_OF.other_release)?.lead ?? ""} For a dataset, give the Ensembl release of its
                  annotation.
                </>
              ),
              ...flagged("elsewhere"),
            }
          : {
              key: "elsewhere",
              label: `Read elsewhere than ${String(request.from_release)}`,
              chip: `Read elsewhere than ${String(request.from_release)}`,
              value: summary.fallback,
              sub: "the graph does not hold them at the release given",
              how: (
                <>
                  <Prose
                    text={
                      vocabulary.reasons.get("read_at_another_release") ??
                      "The graph does not hold the identifier at the release given."
                    }
                  />{" "}
                  (<Mono>from_release_fallback</Mono>)
                </>
              ),
              ...flagged("elsewhere"),
            },
      ),
      of({
        key: "dates",
        label: "In the form of a date",
        chip: "Like a spreadsheet date",
        value: summary.dates,
        sub: "a spreadsheet's date made of a symbol: not found",
        how: <>{DATE_HOW}</>,
        ...flagged("dates"),
      }),
      of({
        key: "copies",
        label: "Read as another item's copy",
        chip: "Another item's copy",
        value: summary.copies,
        sub: "a name with a separator and a number after another item of the list (-1, .2, _3)",
        how: <Prose text={vocabulary.matchPrefixes.get("copy") ?? "Results whose match carries the prefix copy."} />,
        ...flagged("copies"),
      }),
    ];
  }, [summary, request, target, renamed, vocabulary]);
}

/** How the rows in the form of a date are counted, and what a person does about them. */
const DATE_HOW =
  "Identifiers not found whose text has the form of a date a spreadsheet makes of a cell (1-Mar, Sep-2, 2023-09-02): a symbol such as MARCH1 or SEPT2 opened in a spreadsheet becomes one. The form alone is judged; no symbol is guessed back. Convert the column as its source wrote it, before a spreadsheet opened it.";

/** The count of the rows named otherwise at the target, as far as it is known. */
function renamedCount(renamed: Renamed, target: number): Count {
  const value = renamed.state === "done" ? renamed.rows.length : null;
  return {
    key: "renamed",
    label: `Named otherwise at ${String(target)}`,
    chip: "Named otherwise",
    value,
    rows: value,
    sub:
      renamed.state === "done" ? (
        renamed.rows.length ? (
          <RenamedPairs pairs={renamed.rows} />
        ) : (
          `a name of ${databaseLabel(renamed.database)} that names its answer so at ${String(target)} too`
        )
      ) : renamed.state === "failed" ? (
        `${databaseLabel(renamed.database)} at ${String(target)}: the server did not give it`
      ) : (
        `asking ${databaseLabel(renamed.database)} at ${String(target)}…`
      ),
    how: (
      <>
        Identifiers read as a name of {databaseLabel(renamed.database)} (the database is among the result&rsquo;s{" "}
        <Mono>from_databases</Mono>) whose answer that database names otherwise at release <Mono>{target}</Mono>: none
        of the gene&rsquo;s ids there is the name as read (<Mono>graph_id</Mono>).
        {renamed.fromAnswers
          ? " The names at the target are the batch's own answers."
          : " The names at the target are those beside the genes in the table (one more request)."}{" "}
        A name read through a synonym or in another letter case is compared as the graph holds it.
      </>
    ),
    ...flagged("renamed"),
  };
}

function Summary({
  organism,
  rows,
  counts,
  counted,
  filter,
  show,
  target,
  names,
  onOpen,
}: {
  organism: string;
  rows: readonly BatchRow[];
  counts: [string, number][];
  counted: readonly Count[];
  filter: Filter;
  show: (f: Filter) => void;
  target: number;
  names: NamesState;
  onOpen: (index: number) => void;
}) {
  const vocabulary = useVocabulary();
  const total = rows.length;
  const endpoint = `POST /api/v1/organisms/${organism}/convert/batch`;
  // The counts that hold rows are drawn; those of none are named on one quiet line (a spreadsheet's dates and copies
  // only where there are any: they are rare and their absence says nothing); those that cannot be counted, on another.
  const shown = counted.filter((c) => (c.value === null ? c.key === "renamed" : c.value > 0));
  const none = counted.filter((c) => c.value === 0 && c.key !== "dates" && c.key !== "copies");
  const unknown = counted.filter((c) => c.value === null && c.key !== "renamed");
  const careCount = counted.find((c) => c.key === "care");
  const care = careCount?.value ?? 0;
  const symbolOf = (gene: string) => namesOfGene(names, gene)[0];
  const countsWords = counts.map(([st, n]) => `${groupedInteger(n)} ${statusTitle(st).toLowerCase()}`).join(" · ");
  return (
    <section className="batch-summary" aria-label="What came back">
      {/* The strip: one cell per identifier in the order of the list; beside it the statuses counted, the answers
          that need care (a press shows only them), and the Key of its marks and of the statuses. */}
      <figure className="batch-strip-line">
        <BatchStrip
          rows={rows}
          symbolOf={symbolOf}
          onOpen={onOpen}
          label={`The list's ${groupedInteger(total)} identifiers in the order given: ${counts
            .map(([s, n]) => `${groupedInteger(n)} ${statusTitle(s).toLowerCase()}`)
            .join(", ")}; the arrow keys move along them and Enter opens a row`}
        />
        <figcaption className="batch-strip-line__key">
          <HoverCard
            className="batch-key"
            triggerClassName="batch-key__button"
            label={`${countsWords}: the key of the strip and what each status means`}
            trigger={<StatusCounts counts={counts} />}
          >
            <p className="batch-key__lead">
              One cell for each of the {groupedInteger(total)} identifiers, in the order of the list; pointing at a cell
              names it, a press opens its row.
            </p>
            <ul className="batch-key__marks">
              {(["answer", "care", "tie", "none"] as const).map((kind) => (
                <li key={kind}>
                  <CellSwatch kind={kind} /> {CELL_WORDS[kind]}
                </li>
              ))}
            </ul>
            <dl className="batch-key__terms">
              {counts.map(([status]) => (
                <div key={status} className="batch-key__term">
                  <dt>{statusTitle(status)}</dt>
                  <dd>
                    <Prose text={vocabulary.statuses.get(status) ?? "The API gives no text for this status."} />
                  </dd>
                </div>
              ))}
            </dl>
            <p className="batch-key__source">
              The meanings are the API&rsquo;s (<Mono>GET /api/v1/vocabulary</Mono>); the cells are drawn from the
              answer of <Mono>{endpoint}</Mono>.
            </p>
          </HoverCard>
          {care && careCount ? (
            <button
              type="button"
              className="batch-care"
              aria-pressed={careCount.on(filter)}
              onClick={() => {
                show(showOnly(filter, careCount));
              }}
            >
              <CellSwatch kind="care" />
              <Mono>{groupedInteger(care)}</Mono> need care
              <span className="visually-hidden">: show only these rows</span>
            </button>
          ) : null}
        </figcaption>
      </figure>
      <Expandable className="batch-counts" summary="How the batch was answered">
        <div className="counts" role="group" aria-label="How the batch was answered">
          {shown.length ? (
            <ul className="counts__list">
              {shown.map((c) => (
                <CountRow
                  key={c.key}
                  count={c}
                  pressed={c.on(filter)}
                  onShow={() => {
                    show(showOnly(filter, c));
                  }}
                />
              ))}
            </ul>
          ) : null}
          {none.length ? (
            <p className="counts__none">
              <span className="counts__none-label">None</span>{" "}
              {none.map((c, i) => (
                <Fragment key={c.key}>
                  {i ? (i === none.length - 1 ? " or " : ", ") : ""}
                  <HoverCard
                    triggerClassName="counts__term"
                    label={`How it is counted: ${c.label}`}
                    trigger={<>{lowerFirst(c.label)}</>}
                  >
                    {<span className="toggletip__text">{c.how}</span>}
                  </HoverCard>
                </Fragment>
              ))}
              .
            </p>
          ) : null}
          {unknown.length ? (
            <p className="counts__none">
              <span className="counts__none-label">Not counted</span>{" "}
              {unknown.map((c) => lowerFirst(c.label)).join(", ")}: the batch was answered without its paths.
            </p>
          ) : null}
        </div>
        <p className="fig-caption">
          Counts of rows, from the answer of <Mono>{endpoint}</Mono> at release <Mono>{target}</Mono>; <em>Show</em>{" "}
          shows only a count&rsquo;s rows in the table (its chip in <em>Filter and sort</em> lights), a count&rsquo;s
          name says how it is counted.
        </p>
      </Expandable>
    </section>
  );
}

/** The statuses counted in words, the strip's key ("7 converted · 1 not found"). */
function StatusCounts({ counts }: { counts: readonly [string, number][] }) {
  return (
    <span className="batch-strip-line__counts">
      {counts.map(([status, n], i) => (
        <span key={status} className="nowrap">
          {i ? <span className="batch-strip-line__dot">· </span> : null}
          <Mono>{groupedInteger(n)}</Mono> {statusTitle(status).toLowerCase()}
        </span>
      ))}
    </span>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A few of the names read and what the database names their answer at the target ("SEPT9 → SEPTIN9"), then how many
 *  more (every one is in its row). */
function RenamedPairs({ pairs }: { pairs: readonly RenamedRow[] }) {
  const shown = pairs.length > SHOWN + 1 ? pairs.slice(0, SHOWN) : pairs;
  return (
    <span className="counts__pairs">
      {shown.map((p, i) => (
        <Fragment key={p.index}>
          {i ? ", " : ""}
          <span className="nowrap">
            <Mono>{p.read}</Mono> → <Mono>{p.now.join(", ")}</Mono>
          </span>
        </Fragment>
      ))}
      {shown.length < pairs.length ? ` and ${groupedInteger(pairs.length - shown.length)} more` : ""}
    </span>
  );
}

/** One count of the summary: the number in the monospaced face, its unit beside it; its name, which opens how it is
 *  counted; a line of plain words; the button that shows only its rows. */
function CountRow({ count, pressed, onShow }: { count: Count; pressed: boolean; onShow: () => void }) {
  const { label, value, unit, sub, how } = count;
  return (
    <li className={`count ${pressed ? "is-pressed" : ""}`}>
      <span className="count__value">
        <span className="mono">{value === null ? "…" : groupedInteger(value)}</span>
      </span>
      <span className="count__text">
        <HoverCard triggerClassName="count__label" label={`How it is counted: ${label}`} trigger={<>{label}</>}>
          {<span className="toggletip__text">{how}</span>}
        </HoverCard>
        {unit ? <span className="count__unit"> {unit}</span> : null}
        <span className="count__sub">{sub}</span>
      </span>
      {value ? (
        <button
          type="button"
          className="count__show"
          aria-pressed={pressed}
          aria-label={`Show only these rows: ${label}, ${groupedInteger(value)}`}
          onClick={onShow}
        >
          Show
        </button>
      ) : (
        <span />
      )}
    </li>
  );
}

// ---- Panel b ----------------------------------------------------------------------------------------------------

/** A row to open, asked at a moment (the same row asked twice opens it again). */
interface Opening {
  index: number;
  at: number;
}

interface Column {
  key: string;
  title: string;
  sort?: SortKey;
  className?: string;
  /** The column's width, in px. */
  width: number;
}

/** The width of a monospaced cell of `chars` characters (13.5 px JetBrains Mono advances 0.6 em), with padding. */
const monoWidth = (chars: number) => Math.round(chars * 8.1 + 26);
const longest = (values: Iterable<string>, floor: number, ceiling: number) => {
  let n = floor;
  for (const v of values) n = Math.max(n, v.length);
  return Math.min(n, ceiling);
};

/** Whether a column has a value in some row: a column whose every cell is empty is not drawn (its name stays in
 *  Filter and sort, on its line of the columns not drawn). */
function columnsHeld(rows: readonly BatchRow[], database: string) {
  return {
    gene: rows.some(
      (r) =>
        r.genes.length > 0 ||
        r.shared.length > 0 ||
        noTargetOf(r.result) !== null ||
        (r.result.status === "no_conversion" && r.result.graph_id !== null),
    ),
    answer: database !== "ensembl_gene" && rows.some((r) => r.answers.length > 0),
    decided: rows.some((r) => r.result.decided_by !== null || r.result.tie),
  };
}

function ResultsTable({
  description,
  rows,
  counts,
  statusOrder,
  request,
  filter: shownFilter,
  setFilter: setShownFilter,
  find: shownFind,
  setFind: setShownFind,
  counted,
  names,
  renamed,
  lives,
  label = "Results",
  toolsOpen,
  opening = null,
}: {
  description: GraphDescription;
  rows: BatchRow[];
  counts: [string, number][];
  statusOrder: string[];
  request: Required<BatchRequest>;
  /** The filter, where the summary's counts set it too; none: the table's own. */
  filter?: Filter;
  setFilter?: (f: Filter) => void;
  /** The search, where the page holds it with the filter; none: the table's own. */
  find?: string;
  setFind?: (text: string) => void;
  /** The summary's counts, whose flags are the first chips of the filter (the table whose filter they set). */
  counted?: readonly Count[];
  names: NamesState;
  /** The rows named otherwise at the target (the filter of that count), where known. */
  renamed: ReadonlySet<number> | null;
  lives: Lives | null;
  /** The table's name ("Results", "No answer"), before the rows it shows. */
  label?: string;
  /** The filters and the sort are open (their toggle stands on the tab row). */
  toolsOpen: boolean;
  /** A row to bring into view and open (a press on the list's strip). */
  opening?: Opening | null;
}) {
  const [ownFilter, setOwnFilter] = useState<Filter>(NO_FILTER);
  const filter = shownFilter ?? ownFilter;
  const setFilter = setShownFilter ?? setOwnFilter;
  const vocabulary = useVocabulary();
  const organism = description.organism;
  const target = request.to_release ?? description.snapshot_release;
  const database = request.final_database ?? "ensembl_gene";
  const [sort, setSort] = useState<Sort>({ key: "order", descending: false });
  const [ownText, setOwnText] = useState("");
  const text = shownFind ?? ownText;
  const setText = setShownFind ?? setOwnText;
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [flash, setFlash] = useState<number | null>(null);
  const needle = useDeferredValue(text);
  const sorted = useMemo(() => sortRows(rows, sort, statusOrder), [rows, sort, statusOrder]);
  const visible = useMemo(
    () => filterRows(sorted, { ...filter, text: needle, only: filter.renamed ? (renamed ?? new Set()) : null }),
    [sorted, filter, needle, renamed],
  );
  const reads = useMemo(
    () =>
      countBy<ReadKind>(rows, (r) => r.read, [
        "written",
        "case",
        "separator",
        "synonym",
        "copy",
        "newer_version",
        "not_read",
      ]),
    [rows],
  );
  const criteria = useMemo(
    () =>
      countBy(rows, decidedKey, [
        ...vocabulary.criteria.map((c) => c.code),
        DECIDED_TIE,
        DECIDED_ALONE,
        DECIDED_NO_ANSWER,
      ]),
    [rows, vocabulary],
  );
  const fromList = useListRelease(request.from_release)?.release ?? null;
  // The list's reading is said once over the table; a row says only how its own differs (and where a caution of the
  // row already says it, the caution does).
  const reading = useMemo(() => listReading(rows, fromList), [rows, fromList]);
  const differs = useMemo(
    () => new Map(rows.map((r) => [r.index, readingDiffers(r, reading, fromList)])),
    [rows, reading, fromList],
  );
  const showRead = useMemo(() => [...differs.values()].some((d) => d !== null), [differs]);
  const held = useMemo(() => columnsHeld(rows, database), [rows, database]);
  const anyEvidence = useMemo(() => rows.some((r) => r.care), [rows]);
  // One row open at a time: opening another closes the one before.
  const toggleRow = (index: number) => {
    setOpen(open.has(index) ? new Set() : new Set([index]));
  };
  const table = useRef<HTMLTableElement>(null);
  const keys = useMemo(() => visible.map((row) => row.index), [visible]);
  // A row's height before it is drawn: a card on a phone, a line of the table elsewhere.
  const estimate = useCallback(
    () => (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches ? 170 : 56),
    [],
  );
  const span = useRowWindow(table, keys, estimate);
  // Another row named in a row ("also the answer of #3"): every row shown again if a filter hides it, then the row
  // brought into view, focused and marked for a moment.
  const [going, setGoing] = useState<number | null>(null);
  const goTo = (index: number) => {
    if (!keys.includes(index)) {
      setFilter(NO_FILTER);
      setText("");
    }
    setGoing(index);
  };
  useEffect(() => {
    if (going === null || !keys.includes(going)) return;
    const element = table.current;
    const wrap = element?.closest<HTMLElement>(".table-wrap");
    const offset = span.offsetOf(going);
    const head = element?.tHead?.getBoundingClientRect().height ?? 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const drawn = element?.querySelector<HTMLElement>(`[data-row="${String(going)}"]`);
    if (drawn) drawn.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    else if (wrap && offset !== null && getComputedStyle(wrap).overflowY !== "visible") wrap.scrollTop = offset;
    else if (element && offset !== null)
      window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY + head + offset - 120 });
    let frames = 0;
    let handle = 0;
    const focus = () => {
      const row = table.current?.querySelector<HTMLElement>(`[data-row="${String(going)}"] .batch-toggle`);
      if (row) {
        row.focus({ preventScroll: Boolean(drawn) });
        setFlash(going);
        setGoing(null);
        return;
      }
      if (frames++ < 30) handle = requestAnimationFrame(focus);
      else setGoing(null);
    };
    handle = requestAnimationFrame(focus);
    return () => {
      cancelAnimationFrame(handle);
    };
  }, [going, keys, span]);
  // A press on the strip: the row opened (the one before closed) and brought into view, focused and marked.
  const [opened, setOpened] = useState<Opening | null>(null);
  if (opening !== opened) {
    setOpened(opening);
    if (opening) {
      setOpen(new Set([opening.index]));
      setGoing(opening.index);
    }
  }
  useEffect(() => {
    if (flash === null) return;
    const timer = window.setTimeout(() => {
      setFlash(null);
    }, 1600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [flash]);
  // The columns' widths, measured once from every row of the answer (not only the rows drawn), so that nothing moves
  // while a long table scrolls, sorts or filters; again once the names beside the genes come.
  const columns = useMemo((): Column[] => {
    const all = rows.map((r) => r.result);
    const digits = String(rows.length).length;
    const geneChars = longest(
      rows.flatMap((r) => r.genes),
      14,
      24,
    );
    const nameChars =
      names.database && names.names
        ? longest(
            rows.flatMap((r) => r.genes.flatMap((g) => namesOfGene(names, g).slice(0, 1))),
            0,
            18,
          )
        : names.database
          ? 8
          : 0;
    const list: Column[] = [
      { key: "order", title: "#", sort: "order", className: "num", width: Math.round(digits * 8.1 + 52) },
      {
        key: "identifier",
        title: "Identifier",
        sort: "identifier",
        width: monoWidth(
          longest(
            all.flatMap((r) => [r.query_id, r.graph_id ?? ""]),
            // A row in the form of a spreadsheet's date says so in one line under its identifier.
            rows.some(spreadsheetDate) ? 22 : 10,
            26,
          ),
        ),
      },
      { key: "status", title: "Status", sort: "status", width: 124 },
    ];
    if (held.gene)
      list.push({
        key: "gene",
        title: `Gene at ${String(target)}`,
        sort: "answer",
        width: monoWidth(geneChars) + (nameChars ? Math.round(nameChars * 8.1 + 12) : 0),
      });
    if (held.answer)
      list.push({
        key: "answer",
        title: `In ${databaseLabel(database)}`,
        width: Math.max(
          120,
          monoWidth(
            longest(
              rows.flatMap((r) => r.answers),
              8,
              22,
            ),
          ),
        ),
      });
    if (showRead) list.push({ key: "read", title: "Read", sort: "release", width: 148 });
    // The runner-up a decided row names stands whole on its line (an id where no name is beside it).
    if (held.decided)
      list.push({
        key: "decided",
        title: "Decided by",
        sort: "decided",
        width: Math.max(
          132,
          monoWidth(
            longest(
              rows.flatMap((r) =>
                r.result.decided_by
                  ? r.result.candidates
                      .filter((c) => !c.best)
                      .slice(0, 1)
                      .flatMap((c) => [c.gene, ...namesOfGene(names, c.gene).slice(0, 1)])
                  : [],
              ),
              0,
              26,
            ),
          ),
        ),
      });
    if (anyEvidence) list.push({ key: "evidence", title: "Cautions", sort: "evidence", width: 196 });
    return list;
  }, [rows, target, database, names, showRead, held, anyEvidence]);
  // The columns not drawn, no row holding a value in them: named in Filter and sort.
  const notDrawn = [
    ...(held.gene ? [] : [`Gene at ${String(target)}`]),
    ...(database === "ensembl_gene" || held.answer ? [] : [`In ${databaseLabel(database)}`]),
    ...(showRead ? [] : ["Read"]),
    ...(held.decided ? [] : ["Decided by"]),
    ...(anyEvidence ? [] : ["Cautions"]),
  ];
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  // The table scrolls with the page, its head held under the masthead, wherever it fits its frame (and as cards on a
  // phone): no scrolling box inside the page. Only a table wider than its frame scrolls in a frame of its own, both
  // ways, so that its head stays in view as it scrolls sideways.
  const { ref: frameRef, width: frameWidth } = useWidth<HTMLDivElement>(1232);
  const phone = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
  const pageScroll = phone || tableWidth <= frameWidth;
  // Each row's place among the rows of the table (the head is row 1; an opened row's candidates are a row too).
  const rowIndex = useMemo(() => {
    const at = new Map<number, number>();
    let n = 2;
    for (const row of visible) {
      at.set(row.index, n);
      n += open.has(row.index) ? 2 : 1;
    }
    return { at, total: n - 1 };
  }, [visible, open]);
  const orderWords =
    sort.key === "order" && !sort.descending
      ? "in input order"
      : sort.key === "order"
        ? "in input order, reversed"
        : `by ${(columns.find((c) => c.sort === sort.key)?.title ?? sort.key).toLowerCase()}, ${sort.descending ? "descending" : "ascending"}`;
  const shownWords = `${visible.length === rows.length ? `All ${groupedInteger(rows.length)}` : `${groupedInteger(visible.length)} of ${groupedInteger(rows.length)}`} rows${isFiltered(filter) || needle.trim() ? " (filtered)" : ""}, ${orderWords}`;
  // The kinds of step the table's own rows cross, each with its rows (the No answer tab's rows cross none).
  const crossingCounts = useMemo(
    () =>
      CROSSINGS.flatMap((k): [Crossing, number][] => {
        const n = rows.filter((r) => r.crossed?.kinds.has(k)).length;
        return n > 0 ? [[k, n]] : [];
      }),
    [rows],
  );
  const beside = names.database;
  const columnCount = columns.length;
  const dated = useMemo(() => rows.filter(spreadsheetDate), [rows]);
  const noAnswer = label !== "Results";
  const chips = counted?.filter((c) => (c.rows ?? 0) > 0) ?? [];
  return (
    <section className="batch-table" aria-label={label === "Results" ? "The results, one row per identifier" : label}>
      {noAnswer ? (
        <p className="batch-lead">
          <NoAnswerWhy counts={counts} dated={dated} />
        </p>
      ) : reading || !anyEvidence || dated.length > 1 ? (
        <p className="batch-lead">
          {reading ? (
            <ReadingLead reading={reading} rows={rows} differs={showRead} fromList={fromList} target={target} />
          ) : null}
          {anyEvidence ? null : <> No row here has a caution.</>}
          {dated.length > 1 ? (
            <>
              {" "}
              <DatedRows dated={dated} />
            </>
          ) : null}
        </p>
      ) : null}
      <TableTools
        id={`batch-tools-${noAnswer ? "none" : "table"}`}
        open={toolsOpen}
        chips={chips}
        filter={filter}
        setFilter={setFilter}
        total={rows.length}
        counts={counts}
        reads={reads}
        criteria={criteria}
        crossings={crossingCounts}
        description={description}
        request={request}
        names={names}
        sort={sort}
        setSort={setSort}
        sorts={columns}
        text={text}
        setText={setText}
        notDrawn={notDrawn}
        guide={<TableGuide showRead={showRead} decided={held.decided} anyEvidence={anyEvidence} />}
      />
      {/* The rows shown, said where a filter or a sort makes them other than the tab's count in input order. */}
      <p className="batch-tools__shown" aria-live="polite">
        {isFiltered(filter) || needle.trim() || sort.key !== "order" || sort.descending ? `${shownWords}.` : null}
      </p>
      <div ref={frameRef}>
        <TableFrame
          label={`${label}: ${shownWords}`}
          className={`table-frame--cards ${
            pageScroll ? "table-frame--page" : visible.length + open.size * 4 > 24 ? "table-frame--tall" : ""
          }`}
        >
          <table
            className="table table--batch table--cards"
            ref={table}
            style={{ width: `max(100%, ${String(tableWidth)}px)` }}
            aria-rowcount={span.windowed ? rowIndex.total : undefined}
          >
            <colgroup>
              {columns.map((c) => (
                <col key={c.key} style={{ width: `${String(c.width)}px` }} />
              ))}
            </colgroup>
            {/* The head names the columns and marks the one the rows are sorted by; the sort is chosen in Filter and
                sort, the one place that orders and narrows the rows. */}
            <thead>
              <tr aria-rowindex={span.windowed ? 1 : undefined}>
                {columns.map((c) => {
                  const sorted =
                    c.sort !== undefined && sort.key === c.sort && !(c.sort === "order" && !sort.descending);
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      className={c.className}
                      aria-sort={sorted ? (sort.descending ? "descending" : "ascending") : undefined}
                    >
                      <span className="sort-state">
                        {c.title}
                        {c.key === "gene" && beside ? (
                          <span className="sort-state__beside"> · {databaseLabel(beside)}</span>
                        ) : null}
                        {sorted ? (
                          <span className="sort-state__mark" aria-hidden="true">
                            {sort.descending ? "↓" : "↑"}
                          </span>
                        ) : null}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            {span.above ? <Spacer height={span.above} span={columnCount} /> : null}
            {visible.slice(span.start, span.end).map((row) => (
              <Row
                key={row.index}
                row={row}
                organism={organism}
                request={request}
                database={database}
                names={names}
                life={lives?.byRow.get(row.index) ?? null}
                livesPending={lives === null}
                columns={columnCount}
                showRead={showRead}
                reading={differs.get(row.index) ?? null}
                held={held}
                showEvidence={anyEvidence}
                rowIndex={span.windowed ? rowIndex.at.get(row.index) : undefined}
                open={open.has(row.index)}
                flash={flash === row.index}
                onToggle={() => {
                  toggleRow(row.index);
                }}
                goTo={goTo}
                onSize={span.windowed ? span.measured : undefined}
              />
            ))}
            {span.below ? <Spacer height={span.below} span={columnCount} /> : null}
          </table>
        </TableFrame>
      </div>
      {visible.length === 0 ? <p className="empty empty--small">No result matches the filter.</p> : null}
    </section>
  );
}

/** The list's reading, said once over the table ("Each identifier read as written at 115, inferred."), with "unless
 *  its row says otherwise" where some row reads otherwise (in its Read, a caution, or its status: not read). */
function ReadingLead({
  reading,
  rows,
  differs,
  fromList,
  target,
}: {
  reading: Reading;
  rows: readonly BatchRow[];
  differs: boolean;
  fromList: number | null;
  target: number | null;
}) {
  const otherwise =
    differs || rows.some((r) => r.read !== reading.kind || readingOf(r, fromList).release !== reading.release);
  // The release is the target's (the setting says it): named so, not written again.
  const at = target !== null && reading.release?.startsWith(`at ${String(target)}, `);
  return (
    <>
      Read {READ_WORDS[reading.kind]}
      {reading.release
        ? at
          ? ` at the target, the release ${reading.release.slice(`at ${String(target)}, `.length)}`
          : ` ${reading.release}`
        : ""}
      {otherwise ? ", unless a row says otherwise" : ""}.
    </>
  );
}

/** How to read the table, at the head of its tools: what a row holds and how it opens. */
function TableGuide({ showRead, decided, anyEvidence }: { showRead: boolean; decided: boolean; anyEvidence: boolean }) {
  return (
    <>
      One row per identifier, in the order given (<Mono>#</Mono>); a row opens to its answer: its notes (exact facts
      that are no fault, such as the lowest of Ensembl&rsquo;s mapping scores on the path), every candidate ranked as
      IDTrack ranks them, and <em>Path</em>, the conversion with the path to each answer. A filled dot is a converted
      answer; every other status is written. Under a gene: the other genes the identifier leads to, the splits and
      merges of Ensembl&rsquo;s history on its path, and the other rows (<Mono>#</Mono>) whose answer it is too.
      {showRead ? (
        <>
          {" "}
          <em>Read</em> is how a row was read where it differs from the list.
        </>
      ) : null}
      {decided ? (
        <>
          {" "}
          <em>Decided by</em> is IDTrack&rsquo;s criterion that put the best answer before the runner-up.
        </>
      ) : null}
      {anyEvidence ? (
        <>
          {" "}
          <em>Cautions</em> are what the answer rests on beyond Ensembl&rsquo;s history that changes how far it can be
          trusted.
        </>
      ) : null}
    </>
  );
}

/** The tables' tools, folded behind Filter and sort: the counts' flags as chips (the summary's Show sets the same), the
 *  statuses, readings, deciding criteria and kinds of step, the database beside each gene, the sort and the search. */
function TableTools({
  id,
  open,
  chips,
  filter,
  setFilter,
  total,
  counts,
  reads,
  criteria,
  crossings,
  description,
  request,
  names,
  sort,
  setSort,
  sorts,
  text,
  setText,
  notDrawn,
  guide,
}: {
  id: string;
  open: boolean;
  chips: readonly Count[];
  filter: Filter;
  setFilter: (f: Filter) => void;
  total: number;
  counts: [string, number][];
  reads: [ReadKind, number][];
  criteria: [string, number][];
  crossings: [Crossing, number][];
  description: GraphDescription;
  request: Required<BatchRequest>;
  names: NamesState;
  sort: Sort;
  setSort: (sort: Sort) => void;
  /** The columns, those that sort the rows among them. */
  sorts: readonly Column[];
  text: string;
  setText: (text: string) => void;
  /** The columns not drawn, no row holding a value in them. */
  notDrawn: readonly string[];
  /** How to read the table. */
  guide: ReactNode;
}) {
  const toggle = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  };
  return (
    <div className="batch-tools" id={id} hidden={!open}>
      <div className="batch-tools__body">
        <p className="batch-tools__guide">{guide}</p>
        {notDrawn.length ? (
          <p className="counts__none">
            <span className="counts__none-label">Not drawn</span> {notDrawn.join(", ")}: no row holds a value there.
          </p>
        ) : null}
        {chips.length ? (
          <ChipGroup label="Counted">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                className="chip"
                aria-pressed={c.on(filter)}
                onClick={() => {
                  setFilter(c.set(filter, !c.on(filter)));
                }}
              >
                {c.chip} <span className="chip__count mono">{groupedInteger(c.rows ?? 0)}</span>
              </button>
            ))}
          </ChipGroup>
        ) : null}
        <ChipGroup label="Status">
          <button
            type="button"
            className="chip"
            aria-pressed={!isFiltered(filter)}
            onClick={() => {
              setFilter(NO_FILTER);
            }}
          >
            All <span className="chip__count mono">{groupedInteger(total)}</span>
          </button>
          {counts.map(([status, n]) => (
            <button
              key={status}
              type="button"
              className="chip"
              aria-pressed={filter.statuses.has(status)}
              onClick={() => {
                setFilter({ ...filter, statuses: toggle(filter.statuses, status) });
              }}
            >
              {statusTitle(status)} <span className="chip__count mono">{groupedInteger(n)}</span>
            </button>
          ))}
        </ChipGroup>
        {reads.length > 1 ? (
          <ChipGroup label="Read">
            {reads.map(([kind, n]) => (
              <button
                key={kind}
                type="button"
                className="chip"
                aria-pressed={filter.reads.has(kind)}
                onClick={() => {
                  setFilter({ ...filter, reads: toggle(filter.reads, kind) });
                }}
              >
                {READ_WORDS[kind]} <span className="chip__count mono">{groupedInteger(n)}</span>
              </button>
            ))}
          </ChipGroup>
        ) : null}
        {criteria.some(([code]) => code !== DECIDED_ALONE) ? (
          <ChipGroup label="Decided by">
            {criteria.map(([code, n]) => (
              <button
                key={code || "none"}
                type="button"
                className="chip"
                aria-pressed={filter.decided.has(code)}
                onClick={() => {
                  setFilter({ ...filter, decided: toggle(filter.decided, code) });
                }}
              >
                {DECIDED_WORDS[code] ?? spaced(code)} <span className="chip__count mono">{groupedInteger(n)}</span>
              </button>
            ))}
          </ChipGroup>
        ) : null}
        {crossings.length ? (
          <ChipGroup label="Path crosses">
            {crossings.map(([kind, n]) => (
              <button
                key={kind}
                type="button"
                className="chip"
                aria-pressed={filter.crossings.has(kind)}
                onClick={() => {
                  setFilter({ ...filter, crossings: toggle(filter.crossings, kind) });
                }}
              >
                {CROSSING_WORDS[kind]} <span className="chip__count mono">{groupedInteger(n)}</span>
              </button>
            ))}
          </ChipGroup>
        ) : null}
        <div className="batch-tools__line">
          <BesideSelect description={description} request={request} names={names} />
          <div className="batch-tools__sort">
            <label className="batch-tools__sort-label" htmlFor={`${id}-sort`}>
              Sort by
            </label>
            <Select
              id={`${id}-sort`}
              value={`${sort.key}|${sort.descending ? "desc" : "asc"}`}
              onChange={(e) => {
                const [key = "order", direction] = e.target.value.split("|");
                setSort({ key: key as SortKey, descending: direction === "desc" });
              }}
            >
              {sorts
                .filter((c) => c.sort)
                .flatMap((c) => [
                  <option key={`${c.key}|asc`} value={`${String(c.sort)}|asc`}>
                    {c.sort === "order" ? "Input order" : `${c.title}, ascending`}
                  </option>,
                  <option key={`${c.key}|desc`} value={`${String(c.sort)}|desc`}>
                    {c.sort === "order" ? "Input order, reversed" : `${c.title}, descending`}
                  </option>,
                ])}
            </Select>
          </div>
          <div className="batch-tools__find">
            <label className="batch-tools__sort-label" htmlFor={`${id}-find`}>
              Find
            </label>
            <TextInput
              id={`${id}-find`}
              className="input--mono input--small"
              placeholder="An identifier or an answer"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const CROSSING_WORDS: Record<Crossing, string> = {
  version: "a new version",
  replaced: "another id",
  split: "a split",
  merge: "a merge",
  handoff: "an assembly change",
  remap: "a re-mapping",
  bridge: "a bridge",
  external: "an external database",
};

/** The rows in the form of a spreadsheet's date, said once above the table with their items (each row says it in one
 *  line, its sentence in a hover card). */
function DatedRows({ dated }: { dated: readonly BatchRow[] }) {
  const items = dated.slice(0, 6).map((r) => r.result.query_id);
  return (
    <>
      {groupedInteger(dated.length)} rows look like spreadsheet dates (
      {items.map((item, i) => (
        <Fragment key={item}>
          {i ? ", " : ""}
          <Mono>{item}</Mono>
        </Fragment>
      ))}
      {dated.length > items.length ? ` and ${groupedInteger(dated.length - items.length)} more` : ""}).
    </>
  );
}

/** Why the rows of the No answer tab have none: each status with the first clause of the api's meaning of it, then the
 *  rows in the form of a spreadsheet's date. */
function NoAnswerWhy({ counts, dated }: { counts: readonly [string, number][]; dated: readonly BatchRow[] }) {
  const vocabulary = useVocabulary();
  return (
    <>
      {counts.map(([status, n], i) => {
        const meaning = vocabulary.statuses.get(status);
        return (
          <Fragment key={status}>
            {i ? "; " : ""}
            <Mono>{groupedInteger(n)}</Mono> {statusTitle(status).toLowerCase()}
            {meaning ? (
              <>
                : <Prose text={lowerFirst(firstSentence(meaning).replace(/\.$/, ""))} />
              </>
            ) : null}
          </Fragment>
        );
      })}
      .
      {dated.length ? (
        <>
          {" "}
          {dated.length === 1 ? (
            <>
              <Mono>{dated[0]?.result.query_id}</Mono> looks like a spreadsheet date.
            </>
          ) : (
            <DatedRows dated={dated} />
          )}
        </>
      ) : null}
    </>
  );
}

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="batch-tools__group" role="group" aria-label={`Show the rows by ${label.toLowerCase()}`}>
      <span className="batch-tools__group-label" aria-hidden="true">
        {label}
      </span>
      <div className="batch-tools__filters">{children}</div>
    </div>
  );
}

/** A gene id with its names beside it (each once). */
function GeneWithNames({ gene, names, strong }: { gene: string; names: NamesState; strong?: boolean }) {
  const own = namesOfGene(names, gene);
  return (
    <span className="cell-line gene-line">
      <Mono strong={strong ?? false}>{gene}</Mono>
      {names.database ? (
        names.state === "done" ? (
          own.length ? (
            <span className="gene-line__names mono">
              {own.slice(0, 2).join(", ")}
              {own.length > 2 ? " …" : ""}
            </span>
          ) : null
        ) : (
          <span className="gene-line__names muted">…</span>
        )
      ) : null}
    </span>
  );
}

/** A decimal of a criterion's text that is the api's float as IDTrack writes it (a score, a product of scores). */
const isScoreText = (text: string) => {
  const value = Number(text);
  return /^-?\d+\.\d+$/.test(text) && Number.isFinite(value) && pythonFloat(value) === text;
};

/** A value a criterion compared, as the row shows it: each decimal by the score component (IDTrack's text cut after
 *  its sixth significant digit with "…", never rounded; the whole on focus and to a screen reader), the rest as
 *  written ("steps without score 0, score 0.663413…"). */
function CriterionText({ text }: { text: string }) {
  const parts = text.split(/(-?\d+\.\d+)/);
  if (parts.length === 3 && parts[0] === "" && parts[2] === "" && isScoreText(parts[1] ?? ""))
    return <ScoreValue score={Number(parts[1])} />;
  return (
    <Mono>
      {parts.map((part, i) =>
        i % 2 && isScoreText(part) ? <ScoreValue key={i} score={Number(part)} /> : <Fragment key={i}>{part}</Fragment>,
      )}
    </Mono>
  );
}

/** The runner-up of a decision by its name beside the genes where it has one, else its id (both in the opened row). */
function RunnerUp({ gene, names }: { gene: string; names: NamesState }) {
  const own = names.state === "done" ? namesOfGene(names, gene) : [];
  return <Mono>{own[0] ?? gene}</Mono>;
}

/** A few genes with their names, then "and N more" (every one is in the opened row). */
function GeneList({ genes, names, strong }: { genes: readonly string[]; names: NamesState; strong?: boolean }) {
  const shown = genes.length > SHOWN + 1 ? genes.slice(0, SHOWN) : genes;
  return (
    <>
      {shown.map((g) => (
        <GeneWithNames key={g} gene={g} names={names} strong={strong ?? false} />
      ))}
      {shown.length < genes.length ? (
        <span className="sub">and {groupedInteger(genes.length - shown.length)} more (open the row)</span>
      ) : null}
    </>
  );
}

/** A few ids, then "and N more" (every one is in the opened row). */
function IdList({ ids, strong }: { ids: readonly string[]; strong?: boolean }) {
  const shown = ids.length > SHOWN + 1 ? ids.slice(0, SHOWN) : ids;
  return (
    <>
      {shown.map((id, k) => (
        <span key={`${id}|${k}`} className="cell-line">
          <Mono strong={strong ?? false}>{id}</Mono>
        </span>
      ))}
      {shown.length < ids.length ? (
        <span className="sub">and {groupedInteger(ids.length - shown.length)} more (open the row)</span>
      ) : null}
    </>
  );
}

/** The criteria in the order in which they decide, the one that decided marked: what "criterion 7 of 9" means. */
function CriteriaOrder({ vocabulary, decided }: { vocabulary: Vocabulary; decided: string }) {
  const criterion = criterionOf(vocabulary, decided);
  return (
    <span className="toggletip__text criteria-tip">
      {criterion?.meaning ? (
        <span className="criteria-tip__meaning">
          <Prose text={criterion.meaning} />
        </span>
      ) : null}
      <span className="criteria-tip__lead">
        IDTrack ranks the candidates by these criteria in turn; the first that differs between the best answer and the
        runner-up decides, and the later ones are not compared:
      </span>
      <ol className="criteria-tip__list">
        {vocabulary.criteria.map((c) => (
          <li key={c.code} className={c.code === decided ? "is-decided" : undefined}>
            {spaced(c.code)}
            {c.code === decided ? <span className="visually-hidden"> (decided this answer)</span> : null}
          </li>
        ))}
      </ol>
    </span>
  );
}

function Row({
  row,
  organism,
  request,
  database,
  names,
  life,
  livesPending,
  columns,
  showRead,
  reading,
  held,
  showEvidence,
  rowIndex,
  open,
  flash,
  onToggle,
  goTo,
  onSize,
}: {
  row: BatchRow;
  organism: string;
  request: Required<BatchRequest>;
  database: string;
  names: NamesState;
  /** What the identifier was at its release, where it converts to nothing and that was asked. */
  life: Life | null;
  livesPending: boolean;
  columns: number;
  showRead: boolean;
  /** How the row's reading differs from the list's, in words (null: it does not, or a caution says it). */
  reading: string | null;
  /** The columns drawn because some row holds a value there. */
  held: ReturnType<typeof columnsHeld>;
  showEvidence: boolean;
  rowIndex?: number | undefined;
  open: boolean;
  flash: boolean;
  onToggle: () => void;
  goTo: (index: number) => void;
  /** Told the height of the row (with its candidates when open) once drawn, in a table that draws rows in view. */
  onSize?: ((key: number, height: number) => void) | undefined;
}) {
  const r = row.result;
  const absent = noTargetOf(r);
  const detailId = `batch-detail-${row.index}`;
  // The row under the pointer lights its cell of the list's strip; a cell pointed at lights its row.
  const lit = useLit(r.query_id);
  // Answered without the paths: the opened row asks its own (lib/batchRowPath.ts).
  const withPath = useRowPath(organism, request, row, open);
  const measure = useCallback(
    (body: HTMLTableSectionElement | null) => {
      if (body && onSize) onSize(row.index, body.getBoundingClientRect().height);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the row opens or closes
    [onSize, row.index, open],
  );
  const answered = r.candidates.length > 0;
  const cautions = row.evidence.filter((m) => m.tone === "caution");
  const notes = row.evidence.length - cautions.length;
  return (
    <tbody
      ref={measure}
      data-row={row.index}
      className={flash ? "is-flash" : undefined}
      data-lit={lit ? "" : undefined}
      onPointerEnter={() => {
        light(r.query_id);
      }}
      onPointerLeave={() => {
        unlight(r.query_id);
      }}
    >
      <tr className={open ? "is-open" : undefined} aria-rowindex={rowIndex}>
        <td className="num batch-index b-index" data-label="#">
          <button
            type="button"
            className="batch-toggle"
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            onClick={onToggle}
          >
            <span className="batch-toggle__mark" aria-hidden="true" />
            <span className="mono batch-toggle__number">{row.index + 1}</span>
            <span className="visually-hidden">{`: ${open ? "close" : "open"} the candidates of ${r.query_id}`}</span>
          </button>
        </td>
        <td className="b-id" data-label="Identifier">
          <Mono>{r.query_id}</Mono>
          {r.graph_id !== null && r.graph_id !== r.query_id && !cautionSaysReading(row) ? (
            <span className="sub">
              read as <Mono>{r.graph_id}</Mono>
            </span>
          ) : null}
          {spreadsheetDate(row) ? (
            <span className="sub batch-date">
              looks like a spreadsheet date{" "}
              <Hint descriptionId={`batch-date-${String(row.index)}`} label="a spreadsheet date">
                <Mono>{r.query_id}</Mono> has the form of a date a spreadsheet makes of a symbol it opens; the symbol
                cannot be read back from it. Convert the column as its source wrote it, before a spreadsheet opened it.
              </Hint>
            </span>
          ) : null}
        </td>
        <td className="b-status" data-label="Status">
          <StatusMark status={r.status} />
          {r.error ? <span className="sub batch-why">{firstSentence(r.error.message)}</span> : null}
          {showRead && reading ? <span className="b-status__read">{reading}</span> : null}
        </td>
        {held.gene ? (
          <td
            className={`b-gene ${absent || row.genes.length || row.shared.length ? "" : "is-absent"}`}
            data-label={`Gene at ${String(r.to_release)}`}
          >
            <GeneCell row={row} names={names} database={database} life={life} livesPending={livesPending} goTo={goTo} />
          </td>
        ) : null}
        {held.answer ? (
          <td className="b-answer" data-label={`In ${databaseLabel(database)}`}>
            {row.answers.length ? (
              <IdList ids={row.answers} strong />
            ) : (
              <span className="muted" title="No answer">
                {ABSENT}
              </span>
            )}
          </td>
        ) : null}
        {showRead ? (
          <td className="b-read" data-label="Read">
            {reading ? <span>{reading}</span> : null}
          </td>
        ) : null}
        {held.decided ? (
          <td className={`b-decided ${r.decided_by || r.tie ? "" : "is-absent"}`} data-label="Decided by">
            <DecidedCell result={r} names={names} />
          </td>
        ) : null}
        {showEvidence ? (
          <td className={`b-evidence ${cautions.length ? "" : "is-absent"}`} data-label="Cautions">
            {cautions.length ? (
              <Evidence result={r} marks={cautions} compact max={3} label={`Evidence of ${r.query_id}`} />
            ) : null}
            {cautions.length ? null : (
              <span className="muted">
                <span aria-hidden="true">{ABSENT}</span>
                <span className="visually-hidden">
                  {answered ? "no caution" : "no answer, so no evidence"}
                  {notes ? `; ${notes === 1 ? "a note" : `${String(notes)} notes`} in the opened row` : ""}
                </span>
              </span>
            )}
          </td>
        ) : null}
      </tr>
      {open ? (
        <tr className="batch-detail" id={detailId} aria-rowindex={rowIndex === undefined ? undefined : rowIndex + 1}>
          <td colSpan={columns} data-label="">
            {withPath.asking ? <p className="batch-loading">Asking this row&rsquo;s path…</p> : null}
            <Detail
              row={withPath.row ?? row}
              names={names}
              path={<PathLink row={row} organism={organism} request={request} />}
              goTo={goTo}
            />
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

/** The status of a row: a converted answer is the filled dot alone (the list's default; its word for a screen
 *  reader), every other status its glyph and its word. */
function StatusMark({ status }: { status: string }) {
  if (status !== "converted") return <StatusBadge status={status} />;
  return (
    <span className="status" title={statusTitle(status)}>
      <span aria-hidden="true" className="status__glyph">
        ●
      </span>
      <span className="visually-hidden">{statusTitle(status)}</span>
    </span>
  );
}

/** The gene cell of a row: the Ensembl gene of the best answer at the target with its name beside it (or what an
 *  identifier that converts to nothing was), the other genes it leads to, the splits and merges on its path, and the
 *  other rows whose answer it is too. */
function GeneCell({
  row,
  names,
  database,
  life,
  livesPending,
  goTo,
}: {
  row: BatchRow;
  names: NamesState;
  database: string;
  life: Life | null;
  livesPending: boolean;
  goTo: (index: number) => void;
}) {
  const r = row.result;
  const absent = noTargetOf(r);
  const eventWords = splitsAndMerges(row);
  return (
    <>
      {absent ? (
        <span className="cell-line">
          <span className="sub-lead">
            No {databaseLabel(database)} for {bestWords(absent.best)}:
          </span>
          <GeneList genes={absent.best} names={names} />
          {absent.others.length ? (
            <span className="sub">{absent.others.length} other genes reached, not looked up in the database</span>
          ) : null}
        </span>
      ) : row.genes.length ? (
        <GeneList genes={row.genes} names={names} strong={database === "ensembl_gene"} />
      ) : r.status === "no_conversion" && r.graph_id !== null ? (
        <LifeLine life={life} pending={livesPending} />
      ) : (
        <span className="muted" title="No answer">
          {ABSENT}
        </span>
      )}
      {leadsToOthers(row) ? (
        <span className="sub batch-others">
          {row.otherGenes.length === 1
            ? "and 1 other gene reached:"
            : `and ${groupedInteger(row.otherGenes.length)} other genes reached:`}{" "}
          {row.otherGenes.slice(0, row.otherGenes.length > SHOWN + 1 ? SHOWN : SHOWN + 1).map((g, i) => {
            const own = namesOfGene(names, g);
            return (
              <Fragment key={g}>
                {i ? ", " : ""}
                <Mono>{g}</Mono>
                {own.length ? <span className="gene-line__names mono"> {own[0]}</span> : null}
              </Fragment>
            );
          })}
          {row.otherGenes.length > SHOWN + 1 ? ` and ${groupedInteger(row.otherGenes.length - SHOWN)} more` : ""}
        </span>
      ) : null}
      {eventWords.length ? (
        <span className="sub batch-events">
          <span className="batch-events__glyph" aria-hidden="true" />
          {eventWords.join("; ")}
        </span>
      ) : null}
      {row.shared.length ? (
        <span className="sub batch-shared">
          shared with{" "}
          {row.shared.slice(0, 4).map((j, i) => (
            <Fragment key={j}>
              {i ? ", " : ""}
              <button
                type="button"
                className="link-button batch-shared__go"
                onClick={() => {
                  goTo(j);
                }}
                aria-label={`Go to row ${String(j + 1)}, whose answer is the same`}
              >
                #{j + 1}
              </button>
            </Fragment>
          ))}
          {row.shared.length > 4 ? ` and ${groupedInteger(row.shared.length - 4)} more` : ""}
        </span>
      ) : null}
    </>
  );
}

/** The decision of a row: the criterion that put the best answer before the runner-up, with the two values it
 *  compared and the runner-up; a tie; or nothing to decide. */
function DecidedCell({ result: r, names }: { result: ConversionResult; names: NamesState }) {
  const vocabulary = useVocabulary();
  const criterion = criterionOf(vocabulary, r.decided_by);
  const decision = decisionOf(r, vocabulary);
  if (criterion)
    return (
      <span>
        <HoverCard
          triggerClassName="b-decided__term"
          label={`Decided by ${spaced(criterion.code)}, criterion ${String(criterion.index + 1)} of ${String(vocabulary.criteria.length)}: the order of the criteria`}
          trigger={<>{spaced(criterion.code)}</>}
        >
          {<CriteriaOrder vocabulary={vocabulary} decided={criterion.code} />}
        </HoverCard>
        <span className="sub">
          criterion {criterion.index + 1} of {vocabulary.criteria.length}
        </span>
        {decision ? (
          <>
            <span className="sub b-decided__values">
              <CriterionText text={decision.short?.a ?? decision.a} /> <span className="muted">vs</span>{" "}
              <CriterionText text={decision.short?.b ?? decision.b} />
            </span>
            <span className="sub b-decided__runner">
              ahead of <RunnerUp gene={decision.runnerUp.gene} names={names} />
            </span>
          </>
        ) : null}
      </span>
    );
  if (r.decided_by) return <span>{spaced(r.decided_by)}</span>;
  if (r.tie) return <span>a tie</span>;
  return (
    <span className="muted">
      <span aria-hidden="true">{ABSENT}</span>
      <span className="visually-hidden">
        {r.candidates.length ? "no runner-up: one answer, nothing to decide" : "no answer: nothing was decided"}
      </span>
    </span>
  );
}

/** The decision between the best answer and the runner-up: the deciding criterion, the two candidates compared and
 *  each one's value of the fields it compares. IDTrack compares the lineage criteria with the first best answer, and
 *  the criteria within a lineage (score, being the query, annotation) with the best successor of the runner-up's own
 *  entry gene (as lib/pathModel.ts decisionOf). Null without a runner-up. */
/** The chips of the rows no criterion decided (`decidedKey`). */
const DECIDED_WORDS: Record<string, string> = {
  [DECIDED_TIE]: "a tie",
  [DECIDED_ALONE]: "no runner-up",
  [DECIDED_NO_ANSWER]: "no answer",
};

const listWords = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;

/** Why a row is a tie, in a cell: what the best answers are equal in, and (of different entry genes) that the criteria
 *  of one entry gene's successors do not rank them. */
/** Why a row is a tie, whole: the Decision tab's sentence of the answer. */
function TieLong({ result }: { result: ConversionResult }) {
  const tie = tieWords(result, useVocabulary());
  if (tie.entries < 2)
    return (
      <>
        The {groupedInteger(tie.bests)} best answers are equal in every criterion: each is part of the best answer, in
        ascending order of gene id and target id.
      </>
    );
  return (
    <>
      The {groupedInteger(tie.bests)} best answers are equal in the {tie.lineage.length} criteria of lineage (
      {tie.lineage.map(spaced).join(", ")}). They descend from {groupedInteger(tie.entries)} different entry genes, and{" "}
      {listWords(tie.successor.map(spaced))}, which compare only successors of one entry gene, do not rank them
      {tie.scores.length ? (
        <>
          {" "}
          (their scores differ:{" "}
          {tie.scores.map((score, i) => (
            <span key={score}>
              {i ? ", " : ""}
              <ScoreValue score={score} />
            </span>
          ))}
          )
        </>
      ) : null}
      : each is part of the best answer, in ascending order of gene id and target id.
    </>
  );
}

function decisionOf(result: ConversionResult, vocabulary: Vocabulary) {
  const criterion = criterionOf(vocabulary, result.decided_by);
  if (!criterion || !result.decided_by) return null;
  const runnerUp = result.candidates.find((c) => !c.best);
  const bests = result.candidates.filter((c) => c.best);
  if (!runnerUp) return null;
  const within = ["score", "same_as_query", "annotation"].includes(result.decided_by);
  const best: Candidate | undefined =
    (within ? bests.find((c) => c.entry_gene === runnerUp.entry_gene) : undefined) ?? bests[0];
  if (!best) return null;
  // The cell gives the values of the first field the criterion compares in which the two differ (the score itself,
  // where the steps without a score are equal); the opened row gives every field.
  const one = (field: (typeof criterion.fields)[number]) => ({
    a: criterionValue({ ...criterion, fields: [field] }, best).text,
    b: criterionValue({ ...criterion, fields: [field] }, runnerUp).text,
  });
  const differing = criterion.fields.map(one).find((v) => v.a !== v.b);
  return {
    criterion,
    best,
    runnerUp,
    a: criterionValue(criterion, best).text,
    b: criterionValue(criterion, runnerUp).text,
    short: differing ?? null,
  };
}

/** The decision between the best answer and the runner-up in words: which criterion decided and what it means, each
 *  one's values of the fields it compares, which ranks first, and that the criteria after it are not compared. */
function DecisionWords({ result }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  const decision = decisionOf(result, vocabulary);
  if (!decision) return null;
  const { criterion, best, runnerUp, a, b } = decision;
  const order = criterion.fields.map(firstWords);
  return (
    <p className="batch-detail__decision">
      <span className="batch-detail__decision-label">Why the best is first</span> Decided by{" "}
      <strong>{spaced(criterion.code)}</strong> (criterion {criterion.index + 1} of {vocabulary.criteria.length}):{" "}
      <Mono>{best.gene}</Mono> has <CriterionText text={a} />, the runner-up <Mono>{runnerUp.gene}</Mono>{" "}
      <CriterionText text={b} />
      {order.length ? <> ({order.join("; ")})</> : null}.{" "}
      {criterion.meaning ? (
        <span className="batch-detail__meaning">
          {spaced(criterion.code)[0]?.toUpperCase()}
          {spaced(criterion.code).slice(1)}: <Prose text={criterion.meaning} />{" "}
        </span>
      ) : null}
      {criterion.index > 0
        ? `The ${String(criterion.index)} ${criterion.index === 1 ? "criterion" : "criteria"} before it are equal for the two; `
        : ""}
      the criteria after it are not compared.
    </p>
  );
}

/** What an identifier that converts to nothing was at its release: the last release of its gene, the assembly, and
 *  the name the organism's name authority gave it there. */
function LifeLine({ life, pending }: { life: Life | null; pending: boolean }) {
  if (!life)
    return pending ? <span className="sub muted">asking what it was…</span> : <span className="muted">{ABSENT}</span>;
  const [gene, ...others] = life.genes;
  if (!gene) return <span className="muted">{ABSENT}</span>;
  return (
    <span className="cell-line life-line">
      <span className="sub-lead">
        {gene.last !== null ? (
          <>
            last in release <Mono>{gene.last}</Mono>
          </>
        ) : (
          <>
            at releases <Mono>{lifeText(gene.active)}</Mono>
          </>
        )}
        {gene.assemblies.length ? ` (${gene.assemblies.join(", ")})` : ""}
      </span>
      {life.names?.length ? (
        <span className="sub">
          named <Mono>{life.names.slice(0, 2).join(", ")}</Mono>
          {life.names.length > 2 ? ` and ${String(life.names.length - 2)} more` : ""} at {life.release}
          {life.authority ? ` in ${databaseLabel(life.authority)}` : ""}
        </span>
      ) : life.names ? (
        <span className="sub">
          no name in {databaseLabel(life.authority ?? "")} at {life.release}
        </span>
      ) : null}
      {others.length ? (
        <span className="sub">
          and {others.length === 1 ? "1 other gene" : `${String(others.length)} other genes`} at {life.release}
        </span>
      ) : null}
    </span>
  );
}

/** The conversion of a row's identifier with its path (for an item read as another item's copy, of that item, whose
 *  answer the row's is: its `graph_id`), in the opened row. */
function PathLink({ row, organism, request }: { row: BatchRow; organism: string; request: Required<BatchRequest> }) {
  const r = row.result;
  if (r.graph_id === null) return null;
  const copy = isCopy(r);
  return (
    <p className="batch-detail__path">
      <Link
        className="row-link"
        to={convertHref(organism, {
          identifier: copy ? r.graph_id : r.query_id,
          fromRelease: request.from_release,
          toRelease: request.to_release,
          finalDatabase: request.final_database,
          fromDatabase: request.from_database,
          allowBridges: request.allow_bridges,
          explain: true,
        })}
      >
        Path
        <span className="visually-hidden">
          {copy ? ` of ${r.graph_id}, the item ${r.query_id} is read as a copy of` : ` of ${r.query_id}`}
        </span>
      </Link>{" "}
      <span className="muted">
        {copy ? (
          <>
            the conversion of <Mono>{r.graph_id}</Mono>, which this item is read as a copy of, with its path
          </>
        ) : (
          "the conversion with the path to each answer"
        )}
      </span>
    </p>
  );
}

/** Everything the result holds beyond its row: the way to its path, its evidence in words, how it was read, the
 *  decision, the other rows it shares an answer with, every candidate in rank order with its names and its score (the
 *  score component: six significant digits, the exact value on focus), every reason. */
function Detail({
  row,
  names,
  path,
  goTo,
}: {
  row: BatchRow;
  names: NamesState;
  path: ReactNode;
  goTo: (index: number) => void;
}) {
  const r = row.result;
  const vocabulary = useVocabulary();
  const fromList = useListRelease(r.from_release_given);
  const criterion = criterionOf(vocabulary, r.decided_by);
  const geneIsTarget = r.candidates.every((c) => c.gene === c.target);
  return (
    <div className="batch-detail__body">
      {path}
      <WhyLine result={r} />
      {row.evidence.length ? (
        <ul className="batch-detail__evidence">
          {row.evidence.map((m) => (
            <li key={`${m.kind}|${m.label}`} className={`emark-line emark-line--${m.tone}`}>
              <span className="emark-line__label">
                {m.tone === "caution" ? "Caution" : "Note"}: <Prose text={m.label} />
              </span>{" "}
              <Prose text={m.detail} />
              {m.kind === "lowest_score" ? (
                <span className="emark-line__meaning">
                  Ensembl&rsquo;s mapping score: <Prose text={`${docs.mappingScore.text.split(". ")[0] ?? ""}.`} />{" "}
                  <a href={docs.mappingScore.source} target="_blank" rel="noreferrer">
                    IDTrack&rsquo;s concepts
                    <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
                    <span aria-hidden="true"> ↗</span>
                  </a>
                </span>
              ) : null}
              {m.meaning ? (
                <span className="emark-line__meaning">
                  IDTrack: <Prose text={m.meaning} />{" "}
                  <span className="code-quiet" title="The field of the result">
                    {m.code}
                  </span>
                </span>
              ) : null}
              {m.limitation ? (
                <span className="emark-line__limitation">
                  A known limitation of IDTrack: {m.limitation.lead}{" "}
                  <a href={m.limitation.href} target="_blank" rel="noreferrer">
                    {m.limitation.title}
                    <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
                    <span aria-hidden="true"> ↗</span>
                  </a>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <DecisionWords result={r} />
      <dl className="batch-detail__facts">
        <Fact label="Read as">
          {r.graph_id === null ? <span className="muted">not in the graph</span> : <Mono>{r.graph_id}</Mono>}
          {r.match ? (
            <span className="batch-detail__match">
              {matchParts(vocabulary, r.match).map((part) => (
                <span key={`${part.role}-${part.code}`} className="tag">
                  {matchLabel(part.code, part.role)}
                </span>
              ))}
            </span>
          ) : null}
        </Fact>
        <Fact label="Read at">
          {readAt(r) === null ? (
            <span className="muted">no release</span>
          ) : (
            <>
              <Mono>{r.from_release}</Mono>{" "}
              <span className="muted">
                {r.from_release_fallback
                  ? `(release ${String(r.from_release_given)} was ${fromList ? "the list's" : "given"}; the graph does not hold the identifier there)`
                  : r.from_release_inferred
                    ? "(inferred)"
                    : fromList
                      ? `(${fromListWords(fromList)})`
                      : "(given)"}
              </span>
            </>
          )}
        </Fact>
        {r.from_databases.length ? <Fact label="Through">{r.from_databases.map(databaseLabel).join(", ")}</Fact> : null}
        <Fact label="Target">
          release <Mono>{r.to_release}</Mono>
          {r.final_database ? <>, {databaseLabel(r.final_database)}</> : null}
        </Fact>
        {r.decided_by ? (
          <Fact label="Decided by">
            {spaced(r.decided_by)}
            {criterion ? ` (criterion ${String(criterion.index + 1)} of ${String(vocabulary.criteria.length)})` : ""}
          </Fact>
        ) : null}
        {r.tie ? (
          <Fact label="Tie">
            <TieLong result={r} />
          </Fact>
        ) : null}
        {row.crossed?.events.length ? <Fact label="History on the path">{eventsText(row)}</Fact> : null}
        {row.shared.length ? (
          <Fact label="Also the answer of">
            {row.shared.map((j, i) => (
              <Fragment key={j}>
                {i ? ", " : ""}
                <button
                  type="button"
                  className="link-button batch-shared__go"
                  onClick={() => {
                    goTo(j);
                  }}
                  aria-label={`Go to row ${String(j + 1)}`}
                >
                  #{j + 1}
                </button>
              </Fragment>
            ))}
          </Fact>
        ) : null}
        {r.known_versions.length ? (
          <Fact label="Versions held">
            <Mono>{r.known_versions.join(", ")}</Mono>
          </Fact>
        ) : null}
        {r.alternative_locus_genes.length ? (
          <Fact label="Alternative loci">
            <Mono>{r.alternative_locus_genes.join(", ")}</Mono>
          </Fact>
        ) : null}
        {r.no_target_genes.length ? (
          <Fact label="Without an id there">
            <Mono>{r.no_target_genes.join(", ")}</Mono>
          </Fact>
        ) : null}
        {r.other_readings.length ? (
          <Fact label="Other readings">
            <Mono>{r.other_readings.length}</Mono> <span className="muted">(listed with the path)</span>
          </Fact>
        ) : null}
      </dl>
      {r.reasons.length ? (
        <ul className="batch-detail__reasons">
          {r.reasons.map((reason) => {
            const meaning = vocabulary.reasons.get(reason);
            return <li key={reason}>{meaning ? <Prose text={meaning} /> : spaced(reason)}</li>;
          })}
        </ul>
      ) : null}
      {r.candidates.length ? (
        <TableFrame label={`The candidates of ${r.query_id}`} className="batch-detail__candidates">
          <table className="table table--compact table--batch-candidates">
            <caption className="visually-hidden">The candidates of {r.query_id}, ranked</caption>
            <thead>
              <tr>
                <th scope="col" className="num">
                  Rank
                </th>
                <th scope="col">{r.no_target ? "Gene (no id in the database)" : geneIsTarget ? "Gene" : "Target"}</th>
                {geneIsTarget ? null : (
                  <th scope="col">
                    <FieldTerm vocabulary={vocabulary} field="gene">
                      Gene
                    </FieldTerm>
                  </th>
                )}
                {names.database ? <th scope="col">{databaseLabel(names.database)}</th> : null}
                <th scope="col">
                  <FieldTerm vocabulary={vocabulary} field="entry_gene">
                    Entry gene
                  </FieldTerm>
                </th>
                <th scope="col" className="num">
                  <FieldTerm vocabulary={vocabulary} field="score">
                    Score
                  </FieldTerm>
                </th>
                <th scope="col" className="num">
                  <FieldTerm vocabulary={vocabulary} field="history_steps">
                    History steps
                  </FieldTerm>
                </th>
                <th scope="col" className="num">
                  <FieldTerm vocabulary={vocabulary} field="bridges">
                    Bridges
                  </FieldTerm>
                </th>
                <th scope="col">Best</th>
              </tr>
            </thead>
            <tbody>
              {r.candidates.map((c, k) => (
                <tr key={`${c.gene}|${c.target}|${k}`} className={c.best ? "is-best" : undefined}>
                  <td className="num">
                    <Mono>{k + 1}</Mono>
                  </td>
                  <td>
                    <Mono strong={c.best}>{c.target}</Mono>
                  </td>
                  {geneIsTarget ? null : (
                    <td>
                      <Mono>{c.gene}</Mono>
                    </td>
                  )}
                  {names.database ? (
                    <td>
                      <Mono>{namesOfGene(names, c.gene).join(", ") || ABSENT}</Mono>
                    </td>
                  ) : null}
                  <td>
                    <Mono>{c.entry_gene}</Mono>
                  </td>
                  <td className="num">
                    <ScoreValue score={c.score} />
                  </td>
                  <td className="num">
                    <Mono>{c.history_steps}</Mono>
                  </td>
                  <td className="num">
                    <Mono>{c.bridges}</Mono>
                  </td>
                  <td>{yesNo(c.best)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      ) : null}
      {r.error ? (
        <p className="batch-detail__error">
          {r.error.message} <span className="code-quiet">{r.error.type}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Why a result has no answer, in the api's words (its status and the meaning of its reason). */
function WhyLine({ result: r }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  if (!r.reason || r.candidates.length) return null;
  return (
    <p className="batch-detail__why">
      {statusTitle(r.status)}: <Prose text={vocabulary.reasons.get(r.reason) ?? spaced(r.reason)} />
    </p>
  );
}

/** The splits and merges of a row's best path in words, each event once ("split and merge at 69 → 70"). */
function splitsAndMerges(row: BatchRow): string[] {
  const at = new Map<string, Set<string>>();
  for (const e of row.crossed?.events ?? []) {
    if (e.kind !== "split" && e.kind !== "merge") continue;
    const key = `${String(e.old)} → ${String(e.new)}`;
    at.set(key, (at.get(key) ?? new Set()).add(e.kind));
  }
  return [...at.entries()].map(
    ([releases, kinds]) => `${kinds.size === 2 ? "split and merge" : ([...kinds][0] ?? "")} at ${releases}`,
  );
}

/** The history steps of a row's best path in words, the kinds of one step together ("split and merge at 69 → 70"). */
function eventsText(row: BatchRow): string {
  const at = new Map<string, string[]>();
  for (const e of row.crossed?.events ?? []) {
    const key = `${String(e.old)} → ${String(e.new)}`;
    const kinds = at.get(key) ?? [];
    if (!kinds.includes(EVENT_WORDS[e.kind])) kinds.push(EVENT_WORDS[e.kind]);
    at.set(key, kinds);
  }
  return [...at.entries()].map(([releases, kinds]) => `${kinds.join(" and ")} at ${releases}`).join("; ");
}

/** A column head whose meaning is IDTrack's text of the Candidate field, on a press. */
function FieldTerm({ vocabulary, field, children }: { vocabulary: Vocabulary; field: string; children: string }) {
  const meaning = vocabulary.candidateFields.get(field);
  if (!meaning) return <>{children}</>;
  return (
    <HoverCard label={`${children}: what it means`} trigger={<>{children}</>}>
      {
        <span className="toggletip__text">
          <Prose text={meaning} />
        </span>
      }
    </HoverCard>
  );
}

/** The room of the rows a long table does not draw. */
function Spacer({ height, span }: { height: number; span: number }) {
  return (
    <tbody aria-hidden="true" className="batch-spacer">
      <tr>
        <td colSpan={span} style={{ height: `${height.toFixed(1)}px` }} />
      </tr>
    </tbody>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <dt className="fact__label">{label}</dt>
      <dd className="fact__value">{children}</dd>
    </div>
  );
}

// ---- Panel c ----------------------------------------------------------------------------------------------------

/** The glyph of each kind of step a path crosses (DESIGN.md, the figure grammar). */
const CROSSING_GLYPH: Record<
  Crossing,
  { glyph: "version" | "event" | "handoff" | "loop" | "bridge" | "read"; event?: boolean }
> = {
  version: { glyph: "version" },
  replaced: { glyph: "version" },
  split: { glyph: "event" },
  merge: { glyph: "event" },
  handoff: { glyph: "handoff" },
  remap: { glyph: "loop" },
  bridge: { glyph: "bridge" },
  external: { glyph: "read" },
};

const CROSSING_LONG: Record<Crossing, string> = {
  version: "a new version of the same id",
  replaced: "another id (a replacement)",
  split: "a split",
  merge: "a merge",
  handoff: "a change of assembly",
  remap: "a re-mapping of a gene to itself",
  bridge: "a bridge (IDTrack's inference)",
  external: "a reading through an external database",
};

function Releases({
  description,
  rows,
  results,
  summary,
  request,
  filter,
  show,
  onOpen,
}: {
  description: GraphDescription;
  rows: readonly BatchRow[];
  results: ConversionResult[];
  summary: BatchSummary;
  request: Required<BatchRequest>;
  filter: Filter;
  show: (f: Filter) => void;
  onOpen: (index: number) => void;
}) {
  const readAt = useMemo(() => readAtCounts(results), [results]);
  const axis = useMemo(() => axisOf(description.releases), [description]);
  const bands = useMemo(() => bandsOf(axis, description), [axis, description]);
  const threads = useMemo(() => {
    const drawn = threadsOf(rows, false);
    return knotsDrawn(drawn.length) ? threadsOf(rows) : drawn;
  }, [rows]);
  const target = request.to_release ?? description.snapshot_release;
  const endpoint = `POST /api/v1/organisms/${description.organism}/convert/batch`;
  const byRelease = [...readAt.byRelease.entries()].sort((a, b) => b[0] - a[0]);
  const still = stillAt(threads);
  const eventTotal = [...summary.events.values()].reduce((s, m) => s + [...m.values()].reduce((a, b) => a + b, 0), 0);
  const crossed = CROSSINGS.map((k): [Crossing, number] => [k, summary.crossings.get(k) ?? 0]);
  const most = Math.max(1, ...crossed.map(([, n]) => n));
  const n = threads.length;
  const claim =
    still !== null ? (
      <>
        {n === 1 ? "The one answered is" : `All ${groupedInteger(n)} answered are`} read and answered at release{" "}
        <Mono>{still}</Mono>.
      </>
    ) : (
      <>
        <Mono>{groupedInteger(n)}</Mono> answered, each a thread from the release it is read at to its target.
      </>
    );
  const glyphs = [...new Set(threads.flatMap((t) => t.knots.map((k) => k.glyph)))];
  return (
    <section className="batch-releases-panel" aria-label="Through the releases">
      {n ? (
        <Plate
          className="batch-threads"
          claim={claim}
          request={endpoint}
          summary={`${groupedInteger(n)} identifiers with an answer, each a thread from the release it is read at (${byRelease
            .map(([release, count]) => `${String(release)}: ${groupedInteger(count)}`)
            .join(
              ", ",
            )}) to release ${String(target)}${readAt.none ? `; ${groupedInteger(readAt.none)} read at no release` : ""}.`}
          legend={[
            { key: "thread", glyph: "gene-thin", text: "an identifier, from the release it is read at to its target" },
            {
              key: "grain",
              swatch: <GrainSwatch />,
              text: "read and answered at one release",
            },
            ...glyphs.map((g) => ({ key: g, glyph: g, text: KNOT_LEGEND[g] ?? g })),
          ]}
          keyExtra={
            <div className="batch-key__more">
              {n > DENSE ? (
                <p className="batch-key__lead">
                  Above {DENSE} identifiers the threads are added up: the ink is as dark as the threads over it are many
                  (1 − e<sup>−{GAIN} d</sup> for d threads); the steps are in the columns under them.
                </p>
              ) : pitchOf(n) < PITCH.knots ? (
                <p className="batch-key__lead">
                  At this pitch the knots are not drawn on the threads; the steps are in the columns under them.
                </p>
              ) : null}
              <div className="batch-key__lead">
                Each thread runs at the height of its row in the list (<Mono>#</Mono>), from the release its identifier
                is read at (<Mono>from_release</Mono>, only where the graph matched it) to the target,{" "}
                <Mono>{target}</Mono>. A knot is a step of its best path, at the first release of the step’s later id,
                in Ensembl’s direction.
                {summary.paths && eventTotal
                  ? " Under the threads, a column at each release where the best paths took a step of Ensembl's history, as tall as the identifiers that stepped there, each once, split among the hues of the step families in proportion to their kinds."
                  : ""}{" "}
                Behind, the assemblies that serve the releases.
                <span className="batch-readat__data batch-readat__line">
                  <span className="setting__label">read at</span>{" "}
                  {byRelease.map(([release, count], i) => (
                    <Fragment key={release}>
                      {i ? ", " : ""}
                      <span className="mono nowrap">
                        {release}&thinsp;({groupedInteger(count)})
                      </span>
                    </Fragment>
                  ))}
                  {readAt.none ? (
                    <span>
                      {byRelease.length ? "; " : ""}
                      <span className="mono">{groupedInteger(readAt.none)}</span> read at no release (the status says
                      why)
                    </span>
                  ) : null}
                </span>
                {summary.paths && eventTotal ? <EventData events={summary.events} /> : null}
              </div>
            </div>
          }
          rule={<ThreadsRule description={description} />}
        >
          <BatchThreads
            description={description}
            rows={rows}
            threads={threads}
            onOpen={onOpen}
            drawKey={`${description.organism}-${String(results.length)}-${results[0]?.query_id ?? ""}`}
          >
            {summary.paths && eventTotal ? (
              <EventStrip
                axis={axis}
                bands={bands}
                events={summary.events}
                rows={summary.eventRows}
                label="Steps of Ensembl's history on the best paths, by release"
              />
            ) : null}
          </BatchThreads>
        </Plate>
      ) : (
        <p className="batch-readat__all">No identifier was answered, so none is drawn here.</p>
      )}
      <section className="batch-crossed" aria-label="What the best paths crossed">
        <h3 className="batch-readat__title">What the best paths crossed</h3>
        {summary.paths ? (
          <>
            <ul className="crossed" aria-label="Identifiers whose best path crosses each kind of step">
              {crossed
                .filter(([, count]) => count > 0)
                .map(([kind, count]) => (
                  <li key={kind} className="crossed__item">
                    <GlyphSwatch glyph={CROSSING_GLYPH[kind].glyph} />
                    <span className="crossed__name">{CROSSING_LONG[kind]}</span>
                    <span className="crossed__bar" aria-hidden="true">
                      <span className="crossed__fill" style={{ width: `${((count / most) * 100).toFixed(2)}%` }} />
                    </span>
                    <span className="crossed__count mono">{groupedInteger(count)}</span>
                    <button
                      type="button"
                      className="crossed__show"
                      aria-pressed={filter.crossings.has(kind) && filter.crossings.size === 1}
                      aria-label={`Show only these rows: ${CROSSING_LONG[kind]}, ${groupedInteger(count)}`}
                      onClick={() => {
                        show(onlyCrossing(filter, kind));
                      }}
                    >
                      Show
                    </button>
                  </li>
                ))}
            </ul>
            {crossed.some(([, count]) => count === 0) ? (
              <p className="counts__none">
                <span className="counts__none-label">None</span>{" "}
                {crossed
                  .filter(([, count]) => count === 0)
                  .map(([kind]) => CROSSING_LONG[kind])
                  .join(", ")}
                .
              </p>
            ) : null}
            <p className="fig-caption">
              The identifiers whose best path holds each kind of step at least once (every best candidate&rsquo;s path,
              a tie&rsquo;s too); a bar is as long as its count, the longest {groupedInteger(most)}. <em>Show</em> shows
              only those rows in the table.
            </p>
          </>
        ) : (
          <p className="batch-readat__all">
            The batch was answered without its paths, so what they crossed is not known here; each row&rsquo;s{" "}
            <em>Path</em> shows its own.
          </p>
        )}
      </section>
    </section>
  );
}

/** What each knot means, in the threads' Key. */
const KNOT_LEGEND: Partial<Record<string, string>> = {
  version: "a new version or another id (Ensembl's history)",
  event: "a split or a merge",
  loop: "a re-mapping of a gene to itself",
  handoff: "a change of assembly",
  bridge: "a bridge (IDTrack's inference)",
  read: "read through an external database",
};

/** A grain, for the threads' Key. */
function GrainSwatch() {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      <circle className="threads__grain" cx={15} cy={8} r={2.5} />
    </svg>
  );
}

/** The columns of the event strip as text (the figure's text alternative and the exact counts). */
function EventData({ events }: { events: BatchSummary["events"] }) {
  const releases = [...events.keys()].sort((a, b) => a - b);
  return (
    <p className="batch-readat__data batch-readat__events">
      <span className="setting__label">steps at</span>{" "}
      {releases.map((release, i) => {
        const at = events.get(release);
        const parts = [...(at?.entries() ?? [])].map(([kind, n]) =>
          eventCount(kind, n).replace(/^\d+/, groupedInteger(n)),
        );
        return (
          <Fragment key={release}>
            {i ? "; " : ""}
            <span className="nowrap">
              <span className="mono">{release}</span> ({parts.join(", ")})
            </span>
          </Fragment>
        );
      })}
    </p>
  );
}

// ---- Panel d ----------------------------------------------------------------------------------------------------

/** The first lines of a file as it will be saved, each cut where the card ends (the file holds them whole): the file's
 *  own bytes, as the api's raw answers are shown (`pre.raw`), JSON's spellings and all. */
function FilePreview({ text, lines, label }: { text: string; lines: number; label: string }) {
  const shown = text.split("\n").slice(0, lines);
  return (
    <pre className="file__preview raw" aria-label={label}>
      {shown.map((line, i) => (
        <span key={i} className={`file__line ${line.startsWith("#") ? "file__line--comment" : ""}`}>
          {line || " "}
        </span>
      ))}
    </pre>
  );
}

/** The table's first rows as a table: its first columns, then how many more (the file holds every one). */
function TablePreview({ text }: { text: string }) {
  const lines = text
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"));
  const [head = [], ...body] = lines;
  const shown = 6;
  return (
    <div
      className="file__preview file__preview--table"
      role="img"
      aria-label={`The table's columns: ${head.join(", ")}`}
    >
      <table>
        <thead>
          <tr>
            {head.slice(0, shown).map((h, i) => (
              <th key={i}>{h}</th>
            ))}
            {head.length > shown ? <th className="file__more">+{head.length - shown} columns</th> : null}
          </tr>
        </thead>
        <tbody>
          {body.map((cells, r) => (
            <tr key={r}>
              {cells.slice(0, shown).map((c, i) => (
                <td key={i}>{c}</td>
              ))}
              {head.length > shown ? <td className="file__more">…</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The rows the table shows under its filter and search (in the order given), how many the batch has, and the filter
 *  in words. */
interface Shown {
  rows: BatchRow[];
  of: number;
  words: string;
}

/** The card of the table of one row per identifier in the drawer: with a filter on, the rows to save (those shown or
 *  all) and the filter in words; its first rows; its size and its lines of notes; how a spreadsheet, pandas and R read
 *  it; its saves (TSV and CSV with their notes; for a spreadsheet, the CSV with its header on line 1 and the notes as
 *  a text file). */
function TableFile({
  shown,
  which,
  setWhich,
  rows,
  preview,
  ownColumns,
  pending,
  saveTable,
  saveSheet,
  saveNotes,
}: {
  shown: Shown | null;
  which: "shown" | "all";
  setWhich: (which: "shown" | "all") => void;
  rows: number;
  preview: { table: string; head: number; columns: number };
  ownColumns: boolean;
  pending: boolean;
  saveTable: (format: TableFormat) => void;
  saveSheet: () => void;
  saveNotes: () => void;
}) {
  return (
    <li className="file">
      <div className="file__head">
        <span className="file__name">Download the table</span>
        <span className="file__kind">one row per identifier</span>
      </div>
      {shown ? (
        <div className="file__which">
          <Segmented
            label="The rows to save"
            value={which}
            onChange={setWhich}
            options={[
              { value: "shown", label: `The ${groupedInteger(shown.rows.length)} rows shown` },
              { value: "all", label: `All ${groupedInteger(shown.of)} rows` },
            ]}
          />
          <p className="file__filter">
            {which === "shown" ? "Shown under the filter: " : "The filter on the table, not applied: "}
            {shown.words}.
          </p>
        </div>
      ) : null}
      <TablePreview text={preview.table} />
      <p className="file__facts">
        <Mono>{groupedInteger(rows)}</Mono> rows × <Mono>{preview.columns}</Mono> columns, in your order
        {ownColumns ? ", your own columns first" : ""}; the TSV and the CSV begin with <Mono>{preview.head}</Mono> lines
        that start with <Mono>#</Mono>: where it came from, what each column holds and every code it writes.
      </p>
      <dl className="file__read">
        <dt>A spreadsheet</dt>
        <dd>
          <em>For a spreadsheet</em>: the CSV with its header on line 1, and its notes as a text file beside it.
        </dd>
        <dt>pandas</dt>
        <dd>
          <code className="code-quiet">{`pd.read_csv(path, sep="\\t", skiprows=${String(preview.head)})`}</code>{" "}
          <span className="muted">(the CSV: </span>
          <code className="code-quiet">{`pd.read_csv(path, skiprows=${String(preview.head)})`}</code>
          <span className="muted">)</span>
        </dd>
        <dt>R</dt>
        <dd>
          <code className="code-quiet">{`read.delim(path, skip = ${String(preview.head)})`}</code>{" "}
          <span className="muted">(the CSV: </span>
          <code className="code-quiet">{`read.csv(path, skip = ${String(preview.head)})`}</code>
          <span className="muted">)</span>
        </dd>
      </dl>
      <div className="file__actions">
        {pending ? (
          <span className="file__wait">Waiting for the names…</span>
        ) : (
          <span className="file__save">Save as</span>
        )}
        <Button
          aria-label="Save the table as TSV"
          onClick={() => {
            saveTable("tsv");
          }}
          disabled={pending}
        >
          TSV
        </Button>
        <Button
          aria-label="Save the table as CSV"
          onClick={() => {
            saveTable("csv");
          }}
          disabled={pending}
        >
          CSV
        </Button>
      </div>
      <div className="file__actions">
        <span className="file__save">For a spreadsheet</span>
        <Button
          aria-label="Save the table for a spreadsheet: CSV, header on line 1"
          onClick={saveSheet}
          disabled={pending}
        >
          CSV
        </Button>
        <Button aria-label="Save the table's notes (.txt)" onClick={saveNotes} disabled={pending}>
          Notes (.txt)
        </Button>
      </div>
    </li>
  );
}

/** The sentence for a methods section, with its copy, and IDTrack's reference (Text first, then BibTeX and RIS). */
function Citing({ sentence, organism, bibtex }: { sentence: string; organism: string; bibtex: string }) {
  const [copied, setCopied] = useState(false);
  const copySentence = () => {
    void navigator.clipboard.writeText(sentence).then(
      () => {
        setCopied(true);
        window.setTimeout(() => {
          setCopied(false);
        }, 2000);
      },
      () => undefined,
    );
  };
  return (
    <>
      <figure className="cite">
        <figcaption className="cite__title setting__label">For a methods section</figcaption>
        <blockquote className="cite__sentence">
          {sentence.split(organism).map((piece, i) => (
            <Fragment key={i}>
              {i ? <i>{organism}</i> : null}
              {piece}
            </Fragment>
          ))}
        </blockquote>
        <p className="cite__actions">
          <Button onClick={copySentence}>{copied ? "Copied" : "Copy the sentence"}</Button>{" "}
          <span className="muted cite__note" role="status">
            {copied ? "The sentence is on the clipboard." : null}
          </span>
        </p>
      </figure>
      <figure className="cite">
        <figcaption className="cite__title setting__label">IDTrack&rsquo;s reference</figcaption>
        <p className="cite__lead">
          As{" "}
          <a href={docs.citation.source} target="_blank" rel="noreferrer">
            its documentation gives it<span className="visually-hidden"> (opens in a new tab)</span>
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
          , with the version that answered here.
        </p>
        <CiteReference bibtex={bibtex} />
      </figure>
    </>
  );
}

/** The other requests whose answers the table holds beside the batch's own: the names beside the genes, and what the
 *  identifiers that convert to nothing were at their release. */
function otherRequests(names: NamesState, lives: Lives | null): OtherRequest[] {
  const list: OtherRequest[] = [];
  if (names.names)
    list.push({
      about: `the ids in ${names.names.database} beside each gene (names_ columns): the ${String(names.asked.genes)} genes, read and answered at release ${String(names.asked.release)}`,
      body: {
        identifiers: names.asked.genes,
        from_release: names.asked.release,
        to_release: names.asked.release,
        final_database: names.names.database,
        from_database: null,
        explain: false,
        allow_bridges: false,
        read_copies: false,
      },
      request_ids: names.names.requestIds,
    });
  if (lives?.requestIds.length)
    list.push({
      about: `what the identifiers that convert to nothing were at their release (last_release, name_at_read_release): ${lives.asked.map(([release, n]) => `${String(n)} at ${String(release)}`).join(", ")}, each read and answered at its release, with the paths${names.authority ? ` and in ${names.authority}` : ""}`,
      body: {
        identifiers: lives.asked.reduce((sum, [, n]) => sum + n, 0),
        from_release: null,
        to_release: null,
        final_database: names.authority,
        from_database: null,
        explain: true,
        allow_bridges: false,
        read_copies: false,
      },
      request_ids: lives.requestIds,
    });
  return list;
}

/** The api's TSV as asked: its request, when, and its size. */
type TsvAsked = BatchProvenance["tsv"] & { bytes: number };

/** The drawer's content: the files, each with a preview of its first lines, and the sentence for a methods section. */
function Downloads({
  description,
  answer,
  rows,
  shown,
  names,
  lives,
  counts,
  tsvAsked,
  setTsvAsked,
}: {
  description: GraphDescription;
  answer: BatchAnswer;
  rows: BatchRow[];
  /** The rows the table shows under its filter, where one is on. */
  shown: Shown | null;
  names: NamesState;
  lives: Lives | null;
  counts: [string, number][];
  tsvAsked: TsvAsked | null;
  setTsvAsked: (asked: TsvAsked) => void;
}) {
  const { request, raw, requestId, serverTiming, answeredAt, count, source, pathsRefused, results } = answer;
  const organism = description.organism;
  const version = useRequest("version", (signal, fresh) => api.version({ signal, fresh }));
  const limits = useLimits();
  // A list asked in parts has its TSV asked in the same parts and made one table (lib/batchParts.ts, `tsvInParts`).
  const tsv = useAction(async (signal, body: BatchRequest) => {
    if (!answer.parts || !limits) return api.batchTsv(organism, body, signal);
    const made = await tsvInParts(body.identifiers, limits.batch_max, (part) =>
      api.batchTsv(organism, { ...body, identifiers: part }, signal),
    );
    return {
      data: made.raw,
      raw: made.raw,
      requestId: made.requestIds.map((id) => id ?? "none").join(", "),
      serverTiming: null,
    };
  });
  // With a filter on, the table saved is the rows shown (the default) or every row, as chosen.
  const [which, setWhich] = useState<"shown" | "all">("shown");
  const part = shown && which === "shown" ? shown : null;
  const saved = part ? part.rows : rows;
  const subset = part ? { of: part.of, words: part.words } : null;
  const resolvedTo = results[0]?.to_release ?? request.to_release ?? description.snapshot_release;
  const provenance = () => {
    const made = batchProvenance({
      description,
      version: version.state === "done" ? version.answer.data : null,
      request,
      requestId,
      serverTiming,
      answeredAt,
      count,
      source,
      resolvedTo,
      pathsRefused,
      parts: answer.parts ?? null,
      tsv: tsvAsked
        ? { request_id: tsvAsked.request_id, server_timing: tsvAsked.server_timing, answered_at: tsvAsked.answered_at }
        : null,
      others: otherRequests(names, lives),
    });
    const stamp = made.exported_at.slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
    return { made, stamp };
  };
  // The table's files are named for what they hold: the whole batch, or the rows shown under the filter.
  const tableName = (stamp: string) => `idtrack_${organism}_batch_${stamp}_${part ? "rows_shown" : "table"}`;
  const saveTable = (format: TableFormat) => {
    const { made, stamp } = provenance();
    saveText(
      rowTable(saved, made, source, names.names, lives?.byRow ?? null, { format, subset }),
      `${tableName(stamp)}.${format}`,
      format === "tsv" ? "text/tab-separated-values" : "text/csv",
    );
  };
  // For a spreadsheet: the CSV with its header on line 1, and its notes as a text file of their own.
  const saveSheet = () => {
    const { made, stamp } = provenance();
    saveText(
      rowTable(saved, made, source, names.names, lives?.byRow ?? null, { format: "csv", notes: false, subset }),
      `${tableName(stamp)}_spreadsheet.csv`,
      "text/csv",
    );
  };
  const saveNotes = () => {
    const { made, stamp } = provenance();
    saveText(
      `${tableNotes(saved, made, source, names.names, subset).join("\n")}\n`,
      `${tableName(stamp)}_notes.txt`,
      "text/plain",
    );
  };
  const saveProvenance = () => {
    const { made, stamp } = provenance();
    saveText(
      `${JSON.stringify(made, null, 2)}\n`,
      `idtrack_${organism}_batch_${stamp}_provenance.json`,
      "application/json",
    );
  };
  const saveJson = () => {
    const { stamp } = provenance();
    saveText(raw, `idtrack_${organism}_batch_${stamp}${request.explain ? "_paths" : ""}.json`, "application/json");
  };
  const saveTsv = () => {
    // The api's table of one row per candidate holds no path: it is asked without one.
    void tsv.start({ ...request, explain: false }).then((reply) => {
      if (!reply) return;
      setTsvAsked({
        request_id: reply.requestId,
        server_timing: reply.serverTiming,
        answered_at: new Date().toISOString(),
        bytes: new TextEncoder().encode(reply.raw).length,
      });
      const { stamp } = provenance();
      saveText(reply.raw, `idtrack_${organism}_batch_${stamp}.tsv`, "text/tab-separated-values");
    });
  };
  const namesPending =
    (names.database !== null && names.state === "loading") || (lives === null && rows.some(isRetired));
  // The previews are the files' own first lines, made from the first rows (the files hold every row).
  const preview = useMemo(() => {
    const { made } = provenance();
    const table = rowTable(saved.slice(0, 3), made, source, names.names, lives?.byRow ?? null, { notes: false });
    // The lines of notes the files begin with: the notes of the whole table (they define every code its rows write,
    // so the first rows alone may hold fewer).
    const head = tableNotes(saved, made, source, names.names, subset).length;
    const columns = (table.split("\n")[0] ?? "").split("\t").length;
    return { table, head, columns, provenance: JSON.stringify(made, null, 2) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the provenance is read again on each save
  }, [saved, subset?.words, source, names.names, lives, version.state]);
  const jsonBytes = useMemo(() => new TextEncoder().encode(raw).length, [raw]);
  const sentence = (() => {
    const { made } = provenance();
    return methodsSentence({
      provenance: made,
      organismName: organismName(organism),
      counts,
      statusWords: (status, n) => `${statusTitle(status).toLowerCase()} ${groupedInteger(n)}`,
      databaseWords:
        request.final_database === null
          ? "as Ensembl genes"
          : `in ${databaseLabel(request.final_database)}, beside the Ensembl genes`,
      subset: part ? { rows: part.rows.length, of: part.of, words: part.words } : null,
    });
  })();
  const bibtex = citationOf(docs.citation.bibtex, version.state === "done" ? version.answer.data : null);
  const timing = parseServerTiming(serverTiming);
  const app = timing.find((t) => t.name === "app" && t.dur !== null);
  return (
    <div className="batch-downloads">
      <ul className="files">
        <TableFile
          shown={shown}
          which={which}
          setWhich={setWhich}
          rows={saved.length}
          preview={preview}
          ownColumns={Boolean(source?.separator)}
          pending={namesPending}
          saveTable={saveTable}
          saveSheet={saveSheet}
          saveNotes={saveNotes}
        />
      </ul>
      <Citing sentence={sentence} organism={organismName(organism)} bibtex={bibtex} />
      <Expandable
        className="batch-downloads__more"
        summary="For programs and provenance"
        meta="the API's JSON and TSV, the provenance"
      >
        <p className="batch-figure-head__meta">
          {app ? (
            <span className="batch-figure-head__time">
              answered in{" "}
              <HoverCard
                label={`answered in ${app.dur ?? ""} ms on the server: its timings`}
                trigger={
                  <span className="nowrap">
                    <Mono>{app.dur}</Mono>&nbsp;ms
                  </span>
                }
              >
                {
                  <span className="toggletip__text">
                    The server&rsquo;s own times of this request (its <Mono>Server-Timing</Mono> header), in
                    milliseconds:{" "}
                    {timing.map((t, i) => (
                      <Fragment key={t.name}>
                        {i ? " · " : ""}
                        {t.name} <Mono>{t.dur ?? ABSENT}</Mono>
                      </Fragment>
                    ))}
                    .
                  </span>
                }
              </HoverCard>{" "}
              on the server
            </span>
          ) : null}
          {requestId ? (
            <span>
              request <Mono>{requestId}</Mono>
            </span>
          ) : null}
        </p>

        <ul className="files">
          <li className="file">
            <div className="file__head">
              <span className="file__name">The API&rsquo;s JSON</span>
              <span className="file__kind">the answer, byte for byte</span>
            </div>
            <FilePreview
              text={raw.slice(0, 600).replace(/,"/g, ',\n "')}
              lines={4}
              label="The first characters of the API's answer"
            />
            <p className="file__facts">
              <Mono>{groupedInteger(jsonBytes)}</Mono> bytes;{" "}
              {answer.parts ? (
                <>
                  the answers of the <Mono>{answer.parts.length}</Mono> requests, each as sent, in one array in the
                  order they were asked
                </>
              ) : source?.places ? (
                <>
                  the answer of the <Mono>{groupedInteger(request.identifiers.length)}</Mono> different identifiers sent
                  (each once)
                </>
              ) : (
                <>
                  <Mono>{groupedInteger(count)}</Mono> results
                </>
              )}
              {request.explain ? ", each with every candidate's path" : ", without the paths"} (the preview breaks its
              first line; the file is as sent).
            </p>
            <div className="file__actions">
              <Button onClick={saveJson} aria-label="Save the API's JSON">
                Save
              </Button>
            </div>
          </li>
          <li className="file">
            <div className="file__head">
              <span className="file__name">The API&rsquo;s TSV</span>
              <span className="file__kind">one row per candidate</span>
            </div>
            <p className="file__about">
              Every field of each result, one row per candidate (<Mono>input_index</Mono> counts from 0), as the API
              writes its table:{" "}
              {answer.parts ? (
                <>
                  asked again in the list&rsquo;s parts without the paths, one table in the order of the list (
                  <Mono>input_index</Mono> counts its different identifiers)
                </>
              ) : (
                "a second request of the same body without the paths"
              )}
              , answered by the same graph. Its cells are as given: a spreadsheet may read a cell that begins with{" "}
              <Mono>=</Mono> as a formula.
            </p>
            <p className="file__facts">
              {tsvAsked ? (
                <>
                  Saved: <Mono>{groupedInteger(tsvAsked.bytes)}</Mono> bytes, request{" "}
                  <Mono>{tsvAsked.request_id ?? ABSENT}</Mono> (in the provenance).
                </>
              ) : (
                "Asked when saved; its request id goes into the provenance."
              )}
            </p>
            <div className="file__actions">
              <Button
                onClick={saveTsv}
                disabled={tsv.state === "loading"}
                aria-label={tsv.state === "loading" ? undefined : "Ask and save the API's TSV"}
              >
                {tsv.state === "loading" ? "Asking for the TSV…" : "Ask and save"}
              </Button>
            </div>
            {tsv.state === "failed" ? <ErrorPanel error={tsv.error} context="The TSV" level={3} /> : null}
          </li>
          <li className="file">
            <div className="file__head">
              <span className="file__name">Provenance</span>
              <span className="file__kind">JSON</span>
            </div>
            <FilePreview text={preview.provenance} lines={4} label="The first lines of the provenance" />
            <p className="file__facts">
              The server, IDTrack&rsquo;s and the API&rsquo;s versions, the graph&rsquo;s content digest, the request as
              sent and as answered (target <Mono>{resolvedTo}</Mono>), and every other request the table holds answers
              of.
            </p>
            <div className="file__actions">
              <Button onClick={saveProvenance} aria-label="Save the provenance">
                Save
              </Button>
            </div>
          </li>
        </ul>
      </Expandable>
    </div>
  );
}
const isRetired = (row: BatchRow) => row.result.status === "no_conversion" && row.result.graph_id !== null;
