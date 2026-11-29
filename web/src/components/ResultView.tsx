// One conversion's answer (DIRECTION.md, "The answer"): the verdict first (the query, the answer, its status, the
// cautions, and the actions), then the rest behind tabs kept in the address (`?tab=`): the path (drawn, or in words),
// the decision and every candidate, how the identifier was read, the evidence to weigh, and the record (the facts, how
// the answer was reached, the api's answer as sent). Only the tab shown is drawn, so that the largest answer opens
// with its verdict and its path alone.
import { memo, useEffect, useId, useMemo, useState, useTransition, type ReactNode } from "react";
import { API_BASE, queryString } from "../api/client";
import type { ConversionResult, GraphDescription } from "../api/types";
import { anatomyOf } from "../lib/anatomy";
import { evidenceHrefs, evidenceOf, type EvidenceAsk, type EvidenceMark } from "../lib/evidence";
import { createHighlight } from "../lib/highlight";
import { indentJson } from "../lib/jsonView";
import { groupedInteger } from "../lib/numbers";
import { atOneRelease, buildModel, type PathModel } from "../lib/pathModel";
import { CrossingView } from "./CrossingView";
import { useSymbols } from "../lib/symbols";
import { assemblyNames } from "../lib/pathReading";
import { useVocabulary } from "../lib/vocabularyContext";
import { BridgesConsidered, RefusedSteps } from "./PathChecks";
import { FigureCaption } from "./figure/Legend";
import { PathView } from "./PathView";
import { GeneThread } from "./ResultLife";
import { AnswerPanel, AnswerRecord } from "./ResultAnswer";
import { DecisionPanelBody } from "./ResultDecision";
import { FigurePanel } from "./ResultParts";
import { Details, GenePlaces, OtherReadings, ReadingPanel } from "./ResultReading";
import type { IdContext } from "./IdMenu";
import { Button, CopyButton, Link, Switch } from "./ui";
import { ENSEMBL_GENE } from "../lib/answerLinks";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { CaptionMore } from "./v2/CaptionMore";
import { EvidenceCard, EvidenceGlyph, MarkTitle } from "./Evidence";
import { verdictOrder } from "../lib/evidenceWords";
import { Expandable } from "./v2/Expandable";
import { Tabs, type TabItem } from "./v2/Tabs";
import "../styles/result.css";
import "../styles/answer.css";

/** The api's address of a conversion, from its answer (where the page that drew it gives none: a test's): the
 *  identifier, the releases and the database it answered with. */
function convertAddress(result: ConversionResult, organism: string, database: string | null): string {
  return `${API_BASE}/organisms/${encodeURIComponent(organism)}/convert${queryString({
    identifier: result.query_id,
    from_release: result.from_release,
    to_release: result.to_release,
    final_database: database,
  })}`;
}

/** Over an answer read and answered at one release whose answer is an Ensembl gene: that no history was walked, and
 *  the conversion of the same gene from the graph's first release to the same target, which walks its history. */
function SameReleaseLead({
  model,
  description,
  requestedDatabase,
}: {
  model: PathModel;
  description: GraphDescription;
  requestedDatabase: string | null;
}) {
  const r = model.result;
  const first = description.releases[0];
  const gene = r.candidates.find((c) => c.best)?.gene;
  if (r.from_release === null || r.from_release !== r.to_release || first === undefined || first >= r.to_release)
    return null;
  if (!gene || !ENSEMBL_GENE.test(gene)) return null;
  const stable = gene.replace(/\.\d+$/, "");
  return (
    <p className="result__same-release">
      Read and answered at release <span className="mono">{r.to_release}</span>: no history was walked.{" "}
      <Link
        to={convertHref(description.organism, {
          ...plainConversion(stable),
          fromRelease: first,
          toRelease: r.to_release,
          finalDatabase: requestedDatabase,
        })}
      >
        Follow it from release <span className="mono">{first}</span> →
      </Link>
    </p>
  );
}

/** Whether the verdict's lines of the cautions are on screen as the Evidence tab is drawn: measured once, as the tab is
 *  first drawn, so that nothing moves while it is read (before the verdict is laid out, as on arriving at the tab by
 *  its address, the verdict stands at the top of the page: in view). */
function verdictInView(): boolean {
  const box = document.querySelector(".answer__cautions")?.getBoundingClientRect();
  return !box || (box.bottom > 0 && box.top < window.innerHeight);
}

/** Every mark of the answer's evidence in the verdict's order and with the verdict's titles (another gene first, then
 *  the other cautions, then the notes), each opening with what it adds to the verdict: a caution's standing claim,
 *  which the verdict's line states, is written out here only where that line is out of view as the tab opens. A
 *  caution is written out (it never folds); a note is its title on a row that opens what it rests on. */
function EvidenceList({
  marks,
  readAtHref,
  askHref,
}: {
  marks: readonly EvidenceMark[];
  readAtHref: (release: number) => string;
  askHref: (ask: EvidenceAsk) => string;
}) {
  const [claimSaid] = useState(verdictInView);
  return (
    <ul className="evidence-list" aria-label="Evidence to weigh">
      {verdictOrder(marks).map((mark) => {
        const card = (
          <EvidenceCard mark={mark} links={{ readAtHref, askHref }} claimSaid={claimSaid && mark.tone === "caution"} />
        );
        const title = (
          <>
            <EvidenceGlyph tone={mark.tone} />{" "}
            <span>
              <span className="visually-hidden">{mark.tone === "caution" ? "Caution: " : "Note: "}</span>
              <MarkTitle mark={mark} />
            </span>
          </>
        );
        return (
          <li key={`${mark.kind}|${mark.label}`} className={`evidence-list__item evidence-list__item--${mark.tone}`}>
            {mark.tone === "caution" ? (
              <>
                <p className="evidence-list__head">{title}</p>
                {card}
              </>
            ) : (
              <Expandable
                className="evidence-list__note"
                summary={<span className="evidence-list__head">{title}</span>}
              >
                {card}
              </Expandable>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The text of the api's answer shown at first; a longer answer is shown whole on a press (it is copied and saved
 *  whole), so that opening it never lays out hundreds of kilobytes in one task. */
const RAW_SHOWN = 40_000;

/** The api's answer as sent, or indented for reading with every value's text kept (lib/jsonView.ts). */
function RawAnswer({ raw, apiUrl }: { raw: string; apiUrl: string | null }) {
  const [indented, setIndented] = useState(false);
  const [whole, setWhole] = useState(false);
  // A long answer is indented or shown whole in a transition: the press is answered at once, the text follows.
  const [pending, startShowing] = useTransition();
  const text = useMemo(() => {
    if (!indented) return raw;
    const tokens = indentJson(raw);
    return tokens ? tokens.map((t) => t.text).join("") : raw;
  }, [indented, raw]);
  // Cut at a line's end (indented) or a value's end (as sent), never inside a value.
  const cut =
    whole || text.length <= RAW_SHOWN ? text.length : Math.max(text.lastIndexOf(indented ? "\n" : ",", RAW_SHOWN), 1);
  return (
    <>
      <div className="raw__head">
        {apiUrl ? (
          <a className="raw__link mono" href={apiUrl} target="_blank" rel="noreferrer">
            GET {apiUrl}
          </a>
        ) : null}
        <Button
          variant="quiet"
          aria-pressed={indented}
          onClick={() => {
            startShowing(() => {
              setIndented((v) => !v);
            });
          }}
        >
          {indented ? "As sent" : "Indented"}
        </Button>
        <CopyButton text={raw} what="the API's answer" />
      </div>
      <pre className="raw" role="region" aria-label="The API's answer" tabIndex={0}>
        {cut < text.length ? `${text.slice(0, cut + 1)} …` : text}
      </pre>
      {cut < text.length ? (
        <p className="raw__more">
          <span className="muted">
            The first {groupedInteger(cut + 1)} of {groupedInteger(text.length)} characters.{" "}
          </span>
          <Button
            variant="quiet"
            onClick={() => {
              startShowing(() => {
                setWhole(true);
              });
            }}
          >
            {pending ? "Showing…" : "Show the whole answer"}
          </Button>
        </p>
      ) : null}
    </>
  );
}

export const ResultView = memo(function ResultView({
  result,
  raw,
  description,
  requestedDatabase,
  apiUrl = null,
  serverTiming = null,
  requestId = null,
  asked = null,
  tour = null,
  stale = false,
  edit = null,
}: {
  result: ConversionResult;
  raw: string;
  description: GraphDescription;
  /** The database the conversion asked for (`null`: Ensembl genes), named when the best answer has no id in it. */
  requestedDatabase: string | null;
  /** The api's address of this conversion, for the link to its answer as sent. */
  apiUrl?: string | null;
  /** The answer's `Server-Timing` header as sent (the server's own time on it). */
  serverTiming?: string | null;
  /** The answer's request id (`X-Request-ID`), for its provenance. */
  requestId?: string | null;
  /** Under the query: the settings it was asked with and the way to edit them (the Convert page's folded form). */
  asked?: ReactNode;
  /** The verdict's top line: the case of the showcase this answer is. */
  tour?: ReactNode;
  /** The answer of the last case, kept dimmed while the next is on its way: only its top line (the tour) is live. */
  stale?: boolean;
  /** Edit (the Convert page's folded form), first of the verdict's actions. */
  edit?: ReactNode;
}) {
  // When the page received this answer, for its provenance.
  const [received, setReceived] = useState(() => ({ result, at: new Date().toISOString() }));
  if (received.result !== result) setReceived({ result, at: new Date().toISOString() });
  const receivedAt = received.at;
  const vocabulary = useVocabulary();
  const model = useMemo(() => buildModel(result), [result]);
  const names = useMemo(() => assemblyNames(description.assemblies), [description]);
  const anatomy = useMemo(
    () =>
      anatomyOf(
        result,
        model,
        vocabulary.criteria.map((c) => c.code),
      ),
    [result, model, vocabulary],
  );
  // What the reader points at (a candidate, a step), shared by the views without re-rendering the others.
  const [highlight] = useState(createHighlight);
  useEffect(() => {
    // A new answer: nothing of it is pointed at yet.
    highlight.setCandidate(null);
    highlight.setStep(null);
  }, [result, highlight]);
  // The symbol of each gene the answer names, at its target release: one batch request (lib/symbols.ts); none where
  // the targets are a name authority's symbols already (they are the symbols).
  const genes = useMemo(
    () => [
      ...new Set([
        ...result.candidates.map((c) => c.gene),
        ...result.other_readings.flatMap((r) => r.genes),
        ...result.no_target_genes,
      ]),
    ],
    [result],
  );
  const fetched = useSymbols(description.organism, result.to_release, genes, requestedDatabase ?? null);
  const symbols = useMemo(() => {
    if (!fetched?.fromTargets || !requestedDatabase) return fetched;
    // The targets are the authority's symbols at the target release: each gene's are its targets (a gene without one is
    // its own target, `no_target`: it has no symbol, and none is shown).
    const of = new Map<string, string[]>();
    for (const c of result.candidates)
      of.set(c.gene, [...new Set([...(of.get(c.gene) ?? []), ...(c.target === c.gene ? [] : [c.target])])]);
    return { database: requestedDatabase, release: result.to_release, of };
  }, [fetched, requestedDatabase, result]);
  // The evidence to weigh, as the api states it on the result (`cautions`).
  const marks = useMemo(() => evidenceOf(result, vocabulary), [result, vocabulary]);
  const context: IdContext = useMemo(
    () => ({
      organism: description.organism,
      toRelease: result.to_release,
      finalDatabase: requestedDatabase,
      symbols,
      firstRelease: description.releases[0] ?? null,
    }),
    [description.organism, description.releases, result.to_release, requestedDatabase, symbols],
  );
  const base = useId().replace(/:/g, "");
  const hasPath = model.steps.length > 0;
  const oneRelease = atOneRelease(model);
  const hasCandidates = result.candidates.length > 0;
  const [view, setView] = useState<"drawing" | "words">("drawing");
  const id = (panel: string) => `${base}-${panel}`;
  const readingId = id("words");
  const { askHref, readAtHref } = evidenceHrefs(description.organism, result, requestedDatabase);

  // One switch between the drawing (off) and the path in words (on).
  const viewChoice = (
    <div className="result__words-switch">
      <Switch
        label="In words"
        checked={view === "words"}
        onChange={(words) => {
          setView(words ? "words" : "drawing");
        }}
      />
    </div>
  );
  // A reading at one release, drawn as the databases crossed (an answer whose gene's thread cannot be drawn).
  const crossing =
    oneRelease !== null ? (
      <figure className="pv-figure">
        <CrossingView model={model} release={oneRelease} context={context} />
        <FigureCaption wide>
          <CaptionMore
            lead={
              <strong className="fig-caption__lead">
                The reading of{" "}
                <span className="mono">
                  <bdi>{result.query_id}</bdi>
                </span>{" "}
                at release <span className="mono">{oneRelease}</span>.
              </strong>
            }
          >
            Every step holds at this release, so the drawing shows the databases crossed rather than a time axis: an
            open square is an id of another database, an open circle a form of the identifier (a transcript, a protein),
            a bar the Ensembl gene it is read as, a filled square the answer.
            <span className="fig-caption__how">
              Every id opens a menu of where to go from it; “In words” says every step.
            </span>
          </CaptionMore>
        </FigureCaption>
      </figure>
    ) : null;
  // An answer read and answered at one release whose answer is one Ensembl gene: that gene's own thread is drawn.
  const bestGenes = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.gene))];
  const threadGene =
    oneRelease !== null && bestGenes.length === 1 && ENSEMBL_GENE.test(bestGenes[0] ?? "")
      ? (bestGenes[0] ?? null)
      : null;
  const items: TabItem[] = [];
  if (hasPath)
    items.push({
      id: "path",
      label: "Path",
      panel: () => (
        <FigurePanel
          title={oneRelease !== null ? `The reading at release ${oneRelease}` : "The path through the releases"}
          id={id("path")}
          className="result__path"
        >
          {/* The switch to the words stands first on the drawing's toolbar, and alone on its row over the words or a
              reading at one release (the same place). */}
          {view === "words" || oneRelease !== null ? <div className="result__view-bar">{viewChoice}</div> : null}
          {view === "words" ? (
            <ReadingPanel model={model} names={names} id={readingId} highlight={highlight} context={context} />
          ) : oneRelease !== null && threadGene ? (
            <GeneThread
              result={result}
              description={description}
              gene={threadGene}
              read={result.from_databases.filter((d) => !d.startsWith("ensembl"))}
              fallback={crossing}
            >
              <SameReleaseLead model={model} description={description} requestedDatabase={requestedDatabase} />
            </GeneThread>
          ) : oneRelease !== null ? (
            crossing
          ) : (
            <PathView
              model={model}
              description={description}
              names={names}
              highlight={highlight}
              requestedDatabase={requestedDatabase}
              symbols={symbols}
              lead={viewChoice}
              request={`GET ${apiUrl ?? convertAddress(result, description.organism, requestedDatabase)}`}
            />
          )}
        </FigurePanel>
      ),
    });
  if (hasCandidates)
    items.push({
      id: "decision",
      label: "Decision",
      panel: () => (
        <FigurePanel title="The decision" id={id("decision")} className="result__candidates">
          <DecisionPanelBody
            result={result}
            decision={model.decision}
            highlight={highlight}
            requestedDatabase={requestedDatabase}
            listId={`${id("decision")}-list`}
            context={context}
          />
        </FigurePanel>
      ),
    });
  items.push({
    id: "reading",
    label: "Reading",
    panel: () => (
      <FigurePanel title="How the identifier was read" id={id("read")} className="result__details">
        <Details result={result} />
        <OtherReadings result={result} context={context} />
        {hasPath ? (
          <Expandable summary="Where the genes lie" meta="places on their assemblies">
            <GenePlaces model={model} names={names} />
          </Expandable>
        ) : null}
        {result.path ? (
          <Expandable summary="The bridges the search considered" meta={`${result.path.bridges.length}`}>
            <BridgesConsidered path={result.path} model={model} id={base} />
          </Expandable>
        ) : null}
        {result.path?.refused.length ? (
          <Expandable summary="Steps not followed" meta={`${result.path.refused.length}`}>
            <RefusedSteps path={result.path} model={model} names={names} id={base} />
          </Expandable>
        ) : null}
      </FigurePanel>
    ),
  });
  if (marks.length)
    items.push({
      id: "evidence",
      label: "Evidence",
      count: { n: marks.length },
      panel: () => (
        <FigurePanel title="The evidence to weigh" id={id("evidence")} className="result__evidence">
          <EvidenceList marks={marks} readAtHref={readAtHref} askHref={askHref} />
        </FigurePanel>
      ),
    });
  items.push({
    id: "record",
    label: "Record",
    panel: () => (
      <FigurePanel title="The record of this answer" id={id("record")} className="result__record">
        <AnswerRecord
          result={result}
          description={description}
          requestedDatabase={requestedDatabase}
          serverTiming={serverTiming}
          context={context}
          anatomy={anatomy}
          names={names}
        />
        <Expandable summary="The API's answer, as sent" meta={`${groupedInteger(raw.length)} characters`}>
          <RawAnswer raw={raw} apiUrl={apiUrl} />
        </Expandable>
      </FigurePanel>
    ),
  });

  return (
    <article className="result result--v2" aria-label={`The conversion of ${result.query_id}`}>
      <AnswerPanel
        result={result}
        model={model}
        description={description}
        requestedDatabase={requestedDatabase}
        apiUrl={apiUrl}
        serverTiming={serverTiming}
        raw={raw}
        marks={marks}
        context={context}
        id={id("answer")}
        requestId={requestId}
        receivedAt={receivedAt}
        asked={asked}
        tour={tour}
        stale={stale}
        edit={edit}
      />
      <div className="result__rest" inert={stale}>
        {model.problems.length ? (
          <div className="notice notice--danger" role="alert">
            <p className="notice__title">The path the API sent is not consistent</p>
            <ul>
              {model.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {hasCandidates && !hasPath ? (
          <p className="result__no-path muted">The path was not asked for (Show the path is off): no path is drawn.</p>
        ) : null}
        <Tabs items={items} label="The answer in detail" param="tab" className="result__tabs" />
      </div>
    </article>
  );
});
