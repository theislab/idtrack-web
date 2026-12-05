// One conversion's answer: the verdict first (the query, the answer, its status, the
// warnings, and the actions), then the rest behind tabs kept in the address (`?tab=`): the path (drawn, or in words),
// the decision and every candidate, how the identifier was read, the evidence to weigh, and the record (the facts, how
// the answer was reached, the api's answer as sent). Only the tab shown is drawn, so that the largest answer opens
// with its verdict and its path alone.
import { memo, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { API_BASE, queryString } from "../api/client";
import type { ConversionResult, GraphDescription } from "../api/types";
import { anatomyOf } from "../lib/anatomy";
import { evidenceOf, readAtHrefOf, type EvidenceMark } from "../lib/evidence";
import { createHighlight } from "../lib/highlight";
import { indentJson } from "../lib/jsonView";
import { groupedInteger } from "../lib/numbers";
import { atOneRelease, buildModel, type PathModel } from "../lib/pathModel";
import { CrossingView } from "./CrossingView";
import { useSymbols } from "../lib/symbols";
import { assemblyNames } from "../lib/pathReading";
import { useVocabulary } from "../lib/vocabularyContext";
import { RefusedSteps, SharedIdentifiersConsidered } from "./PathChecks";
import { PathView } from "./PathView";
import { GeneThread } from "./ResultLife";
import { usePhone } from "../lib/usePhone";
import { AnswerPanel, AnswerRecord, CiteBlock } from "./ResultAnswer";
import { databaseLabel } from "../lib/databases";
import { DecisionPanelBody } from "./ResultDecision";
import { FigurePanel } from "./ResultParts";
import { Details, EveryDatabase, GenePlaces, OtherReadings, ReadingPanel } from "./ResultReading";
import type { IdContext } from "./Identifier";
import { CopyButton } from "./ui";
import { Segmented } from "./v2/Segmented";
import { answerFileName, ENSEMBL_GENE } from "../lib/answerLinks";
import { EvidenceCard, EvidenceGlyph, MarkTitle } from "./Evidence";
import { evidenceCount, verdictOrder } from "../lib/evidenceWords";
import { Expandable } from "./v2/Expandable";
import { Tabs, type TabItem } from "./v2/Tabs";
import { EvidenceCheck } from "./EvidenceCheck";
import type { AskedQuery } from "../lib/evidenceCheck";
import { rangeText, readRelease } from "../lib/values";
import { titleOf, type Vocabulary } from "../lib/vocabulary";
import "../styles/result.css";
import "../styles/answer.css";

/** The api's address of a conversion, from its answer (where the page that drew it gives none: a test's): the
 *  identifier, the releases and the database it answered with. */
function convertAddress(result: ConversionResult, organism: string, database: string | null): string {
  return `${API_BASE}/organisms/${encodeURIComponent(organism)}/convert${queryString({
    identifier: result.query_id,
    from_release: result.read_at_given ? rangeText(result.read_at_given).replace("–", "-") : null,
    to_release: result.to_release,
    to_database: database,
  })}`;
}

/** Under an answer read and answered at one release whose answer is an Ensembl gene (the release stands on its
 *  verdict): that no history was walked, and where the conversion of the same gene from the graph's first release
 *  (which walks its history) is offered: the verdict's one menu. */
function SameReleaseLead({ model, description }: { model: PathModel; description: GraphDescription }) {
  const r = model.result;
  const first = description.releases[0];
  const gene = r.candidates.find((c) => c.best)?.gene;
  const read = readRelease(r);
  if (read === null || read !== r.to_release || first === undefined || first >= r.to_release) return null;
  if (!gene || !ENSEMBL_GENE.test(gene)) return null;
  return (
    <p className="result__same-release">
      No history was walked: “Follow it from release <span className="mono">{first}</span>” in the menu This answer,
      above, walks its gene&apos;s.
    </p>
  );
}

/** Every mark of the answer's evidence, one per code of IDTrack's notes, in the verdict's order (the warnings, then the
 *  facts, each in IDTrack's order), each with its title and its tone's title: a warning is written out (it never folds);
 *  a fact is its title on a row that opens what it rests on. */
function EvidenceList({
  marks,
  readAtHref,
}: {
  marks: readonly EvidenceMark[];
  readAtHref: (release: number) => string;
}) {
  const vocabulary = useVocabulary();
  return (
    <ul className="evidence-list" aria-label="Evidence to weigh">
      {verdictOrder(marks).map((mark) => {
        const card = <EvidenceCard mark={mark} readAtHref={readAtHref} />;
        const tone = titleOf(vocabulary, "noteTones", mark.tone);
        const title = (
          <>
            <EvidenceGlyph tone={mark.tone} />{" "}
            <span>
              {mark.tone === "warning" ? (
                <span className="visually-hidden">{tone}: </span>
              ) : (
                <span className="evidence-list__kind">{tone.charAt(0).toUpperCase() + tone.slice(1)} </span>
              )}
              <MarkTitle mark={mark} />
            </span>
          </>
        );
        return (
          <li key={mark.kind} className={`evidence-list__item evidence-list__item--${mark.tone}`}>
            {mark.tone === "warning" ? (
              <>
                <p className="evidence-list__head">{title}</p>
                {card}
              </>
            ) : (
              <Expandable
                className="evidence-list__fact"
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

/** The Evidence tab: the notes to weigh and, where the answer rests on rows of evidence and its query is known, their
 *  check by IDTrack (asked when the tab opens); none where there is neither. */
function evidenceTab({
  marks,
  phone,
  vocabulary,
  id,
  readAtHref,
  organism,
  query,
  rows,
}: {
  marks: readonly EvidenceMark[];
  phone: boolean;
  vocabulary: Vocabulary;
  id: string;
  readAtHref: (release: number) => string;
  organism: string;
  query: AskedQuery | null;
  rows: number;
}): TabItem | null {
  const checked = query !== null && rows > 0;
  if (!marks.length && !checked) return null;
  return {
    id: "evidence",
    label: "Evidence",
    // A count says what it counts: on a phone, where its words would be hidden, the tab shows none (the panel's list
    // names each warning and fact).
    count: phone || !marks.length ? undefined : evidenceCount(marks, vocabulary),
    panel: () => (
      <FigurePanel title="The evidence to weigh" id={id} className="result__evidence">
        {marks.length ? <EvidenceList marks={marks} readAtHref={readAtHref} /> : null}
        {checked ? <EvidenceCheck organism={organism} query={query} rows={rows} /> : null}
      </FigurePanel>
    ),
  };
}

/** The text of the api's answer shown (it is copied and saved whole); a longer answer is cut there, at a line's end,
 *  so that opening it never lays out hundreds of kilobytes in one task. */
const RAW_SHOWN = 40_000;

/** The api's answer, indented for reading with every value's text kept (lib/jsonView.ts): its address (the whole
 *  answer as sent), a copy of it as sent, and its first 40,000 characters, said so where it is cut. Nothing in it opens
 *  again (it stands in a fold). */
function RawAnswer({ raw, apiUrl }: { raw: string; apiUrl: string | null }) {
  const text = useMemo(() => {
    const tokens = indentJson(raw);
    return tokens ? tokens.map((t) => t.text).join("") : raw;
  }, [raw]);
  const cut = text.length <= RAW_SHOWN ? text.length : Math.max(text.lastIndexOf("\n", RAW_SHOWN), 1);
  return (
    <>
      <div className="raw__head">
        {apiUrl ? (
          <a className="raw__link mono" href={apiUrl} target="_blank" rel="noreferrer">
            GET {apiUrl}
          </a>
        ) : null}
        <CopyButton text={raw} what="the API's answer" />
      </div>
      <pre className="raw" role="region" aria-label="The API's answer" tabIndex={0}>
        {cut < text.length ? `${text.slice(0, cut + 1)} …` : text}
      </pre>
      {cut < text.length ? (
        <p className="raw__more muted">
          The first {groupedInteger(cut + 1)} of {groupedInteger(text.length)} characters; the whole answer is its
          address above, and Copy copies it whole.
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
  query = null,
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
  /** The conversion's query as asked: the Evidence tab checks the answer's evidence again with it. */
  query?: AskedQuery | null;
}) {
  // When the page received this answer, for its provenance.
  const [received, setReceived] = useState(() => ({ result, at: new Date().toISOString() }));
  if (received.result !== result) setReceived({ result, at: new Date().toISOString() });
  const receivedAt = received.at;
  const vocabulary = useVocabulary();
  const model = useMemo(() => buildModel(result), [result]);
  const names = useMemo(() => assemblyNames(description.assemblies), [description]);
  const anatomy = useMemo(() => anatomyOf(result, model), [result, model]);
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
  // The evidence to weigh, as IDTrack states it on the result (`notes`).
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
  const phone = usePhone();
  const hasCandidates = result.candidates.length > 0;
  const [view, setView] = useState<"drawing" | "words">("drawing");
  const id = (panel: string) => `${base}-${panel}`;
  const readingId = id("words");
  const readAtHref = readAtHrefOf(description.organism, result, requestedDatabase);
  const inference = new URL(apiUrl ?? "/", "http://page.invalid").searchParams.get("inference") !== "false";
  const shared = result.path?.shared_identifiers ?? [];
  const sharedTitle = titleOf(vocabulary, "stepKinds", "shared_identifier");

  // Two views of one path: the drawing and the path in words (the tabs kind, in its segmented look).
  const viewChoice = (
    <Segmented
      className="result__words-switch"
      label="The path: drawn or in words"
      options={[
        { value: "drawing", label: "Drawn" },
        { value: "words", label: "In words" },
      ]}
      value={view}
      onChange={setView}
    />
  );
  // A reading at one release, drawn as the databases crossed (an answer whose gene's thread cannot be drawn).
  const crossing =
    oneRelease !== null ? (
      <CrossingView
        model={model}
        release={oneRelease}
        context={context}
        request={`GET ${apiUrl ?? convertAddress(result, description.organism, requestedDatabase)}`}
      />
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
              <SameReleaseLead model={model} description={description} />
            </GeneThread>
          ) : oneRelease !== null ? (
            crossing
          ) : (
            <PathView
              model={model}
              description={description}
              highlight={highlight}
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
            highlight={highlight}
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
        <OtherReadings result={result} organism={description.organism} />
        {result.candidates.some((c) => c.best) && !result.no_target ? (
          <Expandable
            summary={`In every database at ${String(result.to_release)}`}
            meta="the answer's ids, a database a line"
          >
            <EveryDatabase result={result} organism={description.organism} inference={inference} />
          </Expandable>
        ) : null}
        {hasPath ? (
          <Expandable summary="Where the genes lie" meta="places on their assemblies">
            <GenePlaces model={model} names={names} />
          </Expandable>
        ) : null}
        {result.path && shared.some((b) => b.taken) ? (
          <Expandable
            summary={`Links through a ${sharedTitle} taken`}
            meta={String(shared.filter((b) => b.taken).length)}
          >
            <SharedIdentifiersConsidered path={result.path} model={model} id={base} verdict="allowed" />
          </Expandable>
        ) : null}
        {result.path && shared.some((b) => !b.taken) ? (
          <Expandable
            summary={`Links through a ${sharedTitle} refused`}
            meta={String(shared.filter((b) => !b.taken).length)}
          >
            <SharedIdentifiersConsidered path={result.path} model={model} id={base} verdict="refused" />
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
  const evidence = evidenceTab({
    marks,
    phone,
    vocabulary,
    id: id("evidence"),
    readAtHref,
    organism: description.organism,
    query,
    rows: result.evidence.length,
  });
  if (evidence) items.push(evidence);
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
          model={model}
        />
        <Expandable summary="The API's answer, as sent" meta={`${groupedInteger(raw.length)} characters`}>
          <RawAnswer raw={raw} apiUrl={apiUrl} />
        </Expandable>
        {/* The citation, a sibling fold of the answer as sent: its text, BibTeX and RIS and the methods sentence flat. */}
        <Expandable summary="Cite this conversion" meta="IDTrack's citation and a sentence for a methods section">
          <CiteBlock
            id={`${answerFileName(result, description.organism)}-cite`}
            result={result}
            description={description}
            database={databaseLabel(requestedDatabase ?? "ensembl_gene")}
            apiUrl={apiUrl}
          />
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
