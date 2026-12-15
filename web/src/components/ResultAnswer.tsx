// The verdict of a result: what IDTrack answered, how sure it is and why, in the result's own words; its actions (copy
// the answer or its link, cite it in a drawer, and under "More" the answer as a file, its provenance, the api's
// request); and, for the answer's Record tab, the facts and the anatomy (read, walked, decided, answered).
//
// The verdict keeps its shape whatever the answer's size: the query, the arrow of releases, the answer and the status
// stand together on the first screen. An answer of many targets reads as the genes they are ids of (each gene at
// display size with its symbol, its first targets in small type, "and N more" on request), never as a wall of ids.
// Under the status, the warnings of IDTrack's notes a reader must weigh, each by its title and IDTrack's sentence (every
// note, warnings and facts, with what it rests on, is on the Evidence tab), then their way on where they have one.
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type RefObject,
} from "react";
import { api } from "../api/client";
import type { Candidate, ConversionResult, GraphDescription } from "../api/types";
import type { Anatomy } from "../lib/anatomy";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { limitationAt, LIMITATION_OF, readAtHrefOf, warningCount, type EvidenceMark } from "../lib/evidence";
import { docsPage } from "../lib/links";
import { bestWords, noTargetOf, NOT_HELD_WORDS, notHeldScheme, type NoTarget } from "../lib/noTarget";
import { looksLikeSpreadsheetDate } from "../lib/batchList";
import { groupedInteger } from "../lib/numbers";
import { commonName, organismName } from "../lib/organismNames";
import type { PathModel } from "../lib/pathModel";
import { assemblyText, stableId, type AssemblyNames } from "../lib/pathReading";
import { href } from "../lib/router";
import { parseServerTiming } from "../lib/serverTiming";
import { capitalized, matchParts, meaningOf, titleOf, type Vocabulary } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { readerText, statusTone } from "../lib/resultWords";
import { askOtherGraphs, type OtherGraphsAnswer } from "../lib/otherGraphs";
import { BoundHere, EvidenceGlyph, MarkTitle, WayOn } from "./Evidence";
import { ReleaseDate } from "./ReleaseDate";
import { verdictOrder } from "../lib/evidenceWords";
import {
  answerDatabaseLabel,
  eventCount,
  eventsPhrase,
  pathEvents,
  statusGlyph,
  threadSentence,
  warningsWords,
} from "../lib/answerWords";
import { litProps, useLit } from "../lib/lit";
import { lineageOf } from "../lib/path/lineage";
import { PathSketch } from "./figure/PathSketch";
import { useWidth } from "./figure/useWidth";
import { GeneId, PlainId, SymbolOf, type IdContext } from "./Identifier";
import { idWays } from "./idWays";
import { Term } from "./ResultParts";
import { usePhone } from "../lib/usePhone";
import { answerFileName, kindsText, pinnedLink, shortDigest } from "../lib/answerLinks";
import { rangeText, readRelease } from "../lib/values";
import { answerProvenance, citationOf, methodsSentence } from "../lib/answerProvenance";
import { saveText } from "../lib/save";
import { useRequest } from "../lib/useRequest";
import { CiteReference } from "./CiteReference";
import { RetiredLife } from "./ResultLife";
import { Button, CopyButton, Link, Mono, Prose } from "./ui";
import { Menu } from "./v2/Menu";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { Fold } from "./v2/fold";

/** The targets of one gene shown at once in the answer, before "and N more" (the rest on request). */
export const TARGETS_SHOWN = 6;
/** The genes of a best answer shown at display size, before "and N more genes". */
const GENES_SHOWN = 3;

/** The record's facts that neither the verdict nor the four stages state: the organism, the symbols' source, the
 *  graph and the server's time on the answer, in one row. */
function Facts({
  description,
  serverTiming,
  context,
}: {
  description: GraphDescription;
  serverTiming: string | null;
  context: IdContext;
}) {
  const common = commonName(description.organism);
  // The server's own timing of this answer: the `Server-Timing` header of its response, each duration as sent.
  const timing = parseServerTiming(serverTiming);
  const app = timing.find((t) => t.name === "app" && t.dur !== null);
  const search = timing.find((t) => t.name === "search" && t.dur !== null);
  // An answer confirmed unchanged (`revalidated`, a 304) or sent again from the server's memory (no `search` timed:
  // the server names no answer from memory) ran no search: its time is that of sending, said so.
  const cache = timing.find((t) => t.name === "cache")?.desc?.replace(/^"|"$/g, "") ?? null;
  return (
    <dl className="answer__facts">
      <div>
        <dt>Organism</dt>
        <dd>
          <em>{organismName(description.organism)}</em>
          {common ? <span className="muted">, {common}</span> : null}
        </dd>
      </div>
      {context.symbols ? (
        <div>
          <dt>Symbols</dt>
          <dd>
            {context.symbols.database} <span className="muted">at {context.symbols.release}, by IDTrack</span>
          </dd>
        </div>
      ) : null}
      {description.content_digest ? (
        <div>
          <dt>Graph</dt>
          <dd>
            <Mono>{shortDigest(description)}</Mono> <span className="muted">digest, its first 12 hex digits</span>
          </dd>
        </div>
      ) : null}
      {app ? (
        <div>
          <dt>Server time</dt>
          <dd>
            <Mono>{app.dur}</Mono> ms
            {search ? (
              <span className="muted">
                , search <Mono>{search.dur}</Mono> ms
              </span>
            ) : cache === "revalidated" ? (
              <span className="muted">, 304, no search</span>
            ) : (
              <span className="muted">, no search: an answer the server kept</span>
            )}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** How long a copy's check stands before its menu closes. */
const COPIED_MS = 600;

/** The check drawn before "Copied": its stroke is drawn in (answer.css). */
function CopiedCheck({ className = "" }: { className?: string }) {
  return (
    <svg className={`copied-check ${className}`} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M2 6.4 L4.9 9.2 L10 3.2" pathLength={1} />
    </svg>
  );
}

/** A press that copies a text, inside a menu: it draws a check and says "Copied" (or why not) in place of its words,
 *  then the menu closes. */
function CopyItem({
  text,
  label,
  note,
  close,
}: {
  text: () => string;
  label: string;
  note: string;
  close: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(close, COPIED_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, close]);
  return (
    <button
      type="button"
      className="answer__more-item"
      onClick={() => {
        // The clipboard is given only to secure pages (https, localhost); elsewhere the copy is said to fail.
        const clipboard = (navigator as { clipboard?: Clipboard }).clipboard;
        if (typeof clipboard?.writeText !== "function") {
          setState("failed");
          return;
        }
        clipboard.writeText(text()).then(
          () => {
            setState("copied");
          },
          () => {
            setState("failed");
          },
        );
      }}
    >
      <span aria-live="polite" className="answer__more-title">
        {state === "copied" ? (
          <>
            <CopiedCheck />
            Copied
          </>
        ) : state === "failed" ? (
          "Copy failed"
        ) : (
          label
        )}
      </span>
      <span className="answer__more-note">{note}</span>
    </button>
  );
}

/** The verdict's actions: Edit (the Convert page's button) and one menu, "This answer ▾": where to go on from the
 *  answer's gene (its ways on; the identifiers of the page are plain text), Copy (the answer, a link to it) and Save
 *  (the API's answer as sent, its provenance), each choice on one line; every choice acts or navigates (the citation
 *  stands on the Record tab). On a phone Edit and the menu are one press, "⋯", one flat list. */
function Actions({
  result,
  apiUrl,
  description,
  raw,
  requestId,
  serverTiming,
  receivedAt,
  edit,
  phone,
  context,
}: {
  result: ConversionResult;
  apiUrl: string | null;
  description: GraphDescription;
  raw: string;
  requestId: string | null;
  serverTiming: string | null;
  receivedAt: string;
  /** Edit (the Convert page's), first of the actions. */
  edit: ReactNode;
  phone: boolean;
  /** The answer's ways on (its genes' links, `idWays`), by gene. */
  context: IdContext;
}) {
  const targets = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
  // The answer's genes (a tie's, at most three; one gene's for an answer of many of its ids; the best answer's genes
  // of a result without an id in the database asked): each one's ways on, once, here.
  const genes = [
    ...new Set(
      (result.no_target ? result.candidates : result.candidates.filter((c) => c.best))
        .filter((c) => c.best)
        .map((c) => c.gene),
    ),
  ].slice(0, phone ? 1 : 3);
  const ways = genes.map((gene) => ({
    gene,
    items: idWays({
      id: gene,
      release: result.to_release,
      context,
      answer: !result.no_target && targets.includes(gene),
    }),
  }));
  const version = useRequest("version", (signal, fresh) => api.version({ signal, fresh }));
  const file = answerFileName(result, description.organism);
  const groupId = useId();
  const saveProvenance = () => {
    const provenance = answerProvenance({
      result,
      description,
      version: version.state === "done" ? version.answer.data : null,
      apiUrl,
      requestId,
      serverTiming,
      receivedAt,
      file,
    });
    saveText(
      `${JSON.stringify(provenance, null, 2)}\n`,
      file.replace(/\.json$/, "_provenance.json"),
      "application/json",
    );
  };
  // On a wide screen the choices stand in groups under their names; on a phone the one menu is one flat list.
  const group = (name: string, items: ReactNode) =>
    phone ? (
      <>{items}</>
    ) : (
      <div role="group" aria-labelledby={`${groupId}-${name}`} className="answer__more-group">
        <p className="answer__more-head" id={`${groupId}-${name}`}>
          {name}
        </p>
        {items}
      </div>
    );
  const menu = (close: () => void) => (
    <div className="answer__more-list">
      {phone && edit ? (
        // Edit, first of the phone's one menu: the form unfolds above the verdict and the menu closes.
        <div className="answer__more-edit" onClickCapture={close}>
          {edit}
        </div>
      ) : null}
      {ways.map((way) => (
        <span key={way.gene} className="answer__more-ways" onClickCapture={close}>
          {group(
            ways.length > 1 ? way.gene : "Go on",
            way.items.map((item) => <span key={item.key}>{item.node}</span>),
          )}
        </span>
      ))}
      {group(
        "Copy",
        <>
          {targets.length && !result.no_target ? (
            <CopyItem
              close={close}
              text={() => targets.join("\n")}
              label={targets.length > 1 ? `The ${groupedInteger(targets.length)} answers` : "The answer"}
              note={targets.length > 1 ? "one a line" : (targets[0] ?? "")}
            />
          ) : null}
          <CopyItem
            close={close}
            text={() => pinnedLink(result, description, window.location.href)}
            label="A link"
            note="to this conversion"
          />
        </>,
      )}
      {group(
        "Save",
        <>
          <button
            type="button"
            className="answer__more-item"
            onClick={() => {
              saveText(raw, file, "application/json");
              close();
            }}
          >
            The API&apos;s answer<span className="answer__more-note">as sent, JSON</span>
          </button>
          <button
            type="button"
            className="answer__more-item"
            onClick={() => {
              saveProvenance();
              close();
            }}
          >
            Its provenance<span className="answer__more-note">server, graph, request; JSON</span>
          </button>
        </>,
      )}
    </div>
  );
  return (
    <div className="answer__actions">
      {phone ? null : edit}
      <Menu
        className="answer__more"
        triggerClassName="button button--secondary answer__action"
        label={
          phone
            ? "This answer: edit, where to go on from it, copy and save it"
            : "This answer: where to go on from it, copy and save it"
        }
        trigger={
          phone ? (
            // "⋯" drawn, not set in type: the text faces hold no glyph for it.
            <svg
              className="answer__more-dots"
              width="16"
              height="4"
              viewBox="0 0 16 4"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="2" cy="2" r="1.6" />
              <circle cx="8" cy="2" r="1.6" />
              <circle cx="14" cy="2" r="1.6" />
            </svg>
          ) : (
            "This answer"
          )
        }
      >
        {menu}
      </Menu>
    </div>
  );
}

interface GeneGroup {
  gene: string;
  targets: string[];
}

/** The best candidates by gene, in the api's order (the targets of one gene together). */
function groupsOf(bests: readonly Candidate[]): GeneGroup[] {
  const groups: GeneGroup[] = [];
  const byGene = new Map<string, GeneGroup>();
  for (const c of bests) {
    let group = byGene.get(c.gene);
    if (!group) {
      group = { gene: c.gene, targets: [] };
      byGene.set(c.gene, group);
      groups.push(group);
    }
    if (!group.targets.includes(c.target)) group.targets.push(c.target);
  }
  return groups;
}

/** The targets of one gene: the first few in small type, the rest on request (and copied whole). */
function TargetList({ group, database }: { group: GeneGroup; database: string }) {
  const [all, setAll] = useState(false);
  // Hundreds of ids are drawn in a transition: the press is answered at once, the list follows.
  const [pending, startShowing] = useTransition();
  const shown = all ? group.targets : group.targets.slice(0, TARGETS_SHOWN);
  const rest = group.targets.length - TARGETS_SHOWN;
  return (
    <div className="answer__list">
      <ul className={`answer__list-ids ${all && group.targets.length > 40 ? "answer__list-ids--scroll" : ""}`}>
        {shown.map((target) => (
          <li key={target}>
            <PlainId id={target} />
          </li>
        ))}
      </ul>
      {rest > 0 ? (
        <p className="answer__list-more">
          {all ? null : (
            <span className="muted">
              and {groupedInteger(rest)} more {database} id{rest === 1 ? "" : "s"}{" "}
            </span>
          )}
          <Button
            aria-expanded={all}
            onClick={() => {
              startShowing(() => {
                setAll((v) => !v);
              });
            }}
          >
            {pending
              ? "Showing…"
              : all
                ? `Show the first ${TARGETS_SHOWN}`
                : `Show all ${groupedInteger(group.targets.length)}`}
          </Button>
        </p>
      ) : null}
    </div>
  );
}

/** The best answer: one target at display size, or the genes of many targets, each with its first targets. */
function AnswerTargets({
  result,
  database,
  context,
}: {
  result: ConversionResult;
  database: string;
  context: IdContext;
}) {
  const bests = result.candidates.filter((c) => c.best);
  const groups = groupsOf(bests);
  const targets = new Set(bests.map((c) => c.target)).size;
  const own = (group: GeneGroup) => group.targets.length === 1 && group.targets[0] === group.gene;
  // One target per gene (a tie of genes, or one answer): each target at display size, its gene under it.
  const oneEach = groups.every((g) => g.targets.length === 1);
  if (oneEach && (groups.length === 1 || !groups.every(own))) {
    const shown = groups.slice(0, GENES_SHOWN);
    return (
      <div className={`answer__targets ${groups.length > 1 ? "answer__targets--many" : ""}`}>
        {groups.length > 1 ? (
          <p className="answer__count">
            {groupedInteger(groups.length)} {database} ids of {groupedInteger(groups.length)} genes
            {result.tie ? "" : ", all part of the best answer"}
          </p>
        ) : null}
        {shown.map((group) => {
          const target = group.targets[0] ?? group.gene;
          return (
            <div key={group.gene} className={groups.length > 1 ? "answer__group" : undefined}>
              <h3 className="answer__target">
                <LitId id={group.gene}>
                  <GeneId organism={context.organism} id={target} strong className="answer__id" />
                </LitId>
              </h3>
              <p className="answer__gene">
                {target !== group.gene ? (
                  <>
                    gene <GeneId organism={context.organism} id={group.gene} />{" "}
                  </>
                ) : null}
                <SymbolOf gene={group.gene} context={context} except={target} />
              </p>
            </div>
          );
        })}
        {groups.length > shown.length ? (
          <p className="answer__list-more muted">
            and {groupedInteger(groups.length - shown.length)} more: every one is listed on the Decision tab.
          </p>
        ) : null}
      </div>
    );
  }
  const shownGroups = groups.slice(0, GENES_SHOWN);
  const moreGenes = groups.length - shownGroups.length;
  const allOwn = groups.every(own);
  return (
    <div className="answer__targets answer__targets--many">
      <p className="answer__count">
        {allOwn
          ? `${groupedInteger(groups.length)} genes`
          : `${groupedInteger(targets)} ${database} ids of ${groups.length === 1 ? "one gene" : `${groupedInteger(groups.length)} genes`}`}
        {result.tie && groups.length > 1 ? "" : ", all part of the best answer"}
      </p>
      {shownGroups.map((group) => (
        <div key={group.gene} className="answer__group">
          <h3 className="answer__target answer__target--gene">
            <LitId id={group.gene}>
              <GeneId organism={context.organism} id={group.gene} strong className="answer__id" />
            </LitId>
            {/* The symbol's line is kept before it comes, so that the answer does not move when it arrives. */}
            <span className="answer__target-symbol">
              <SymbolOf gene={group.gene} context={context} />
            </span>
          </h3>
          {own(group) ? null : <TargetList group={group} database={database} />}
        </div>
      ))}
      {moreGenes > 0 ? (
        <p className="answer__list-more muted">
          and {groupedInteger(moreGenes)} more gene{moreGenes === 1 ? "" : "s"}: every one is listed on the Decision
          tab.
        </p>
      ) : null}
    </div>
  );
}

/** "; its path holds 3 of Ensembl's events: split and merge" (several), "; its path holds Ensembl's split at 60 → 61"
 *  (one), or nothing (`own`: as a sentence of its own). The events by their titles in the vocabulary. */
function EventsClause({ model, own = false }: { model: PathModel; own?: boolean }) {
  const vocabulary = useVocabulary();
  const events = pathEvents(model, vocabulary);
  if (!events.length) return null;
  // Several events are said by their kinds (each one is in the path in words, and the releases they span stand in the
  // drawing under the verdict); one is said with the releases it joins.
  const counted = eventCount(model, vocabulary);
  if (counted && counted.count > 1) {
    return (
      <>
        {own ? " Its" : "; its"} path holds {eventsPhrase(counted)}
        {own ? "." : null}
      </>
    );
  }
  return (
    <>
      {own ? " Its" : "; its"} path holds Ensembl&apos;s{" "}
      {events.map((event, i) => (
        <span key={event.reason}>
          {i === 0 ? "" : i === events.length - 1 ? " and " : ", "}
          {event.words} at{" "}
          {event.releases.map((r, j) => (
            <span key={r}>
              {j === 0 ? "" : j === event.releases.length - 1 ? " and " : ", "}
              <Mono>{r}</Mono>
            </span>
          ))}
        </span>
      ))}
      {own ? "." : null}
    </>
  );
}

/** The status in a sentence that fits the answer: one gene's every id, a tie of genes, the best of several candidates
 *  or the one answer, each with Ensembl's events on its path; or IDTrack's meaning of the status. */
function StatusSentence({
  result,
  model,
  database,
  organism,
}: {
  result: ConversionResult;
  model: PathModel;
  database: string;
  organism: string;
}) {
  const vocabulary = useVocabulary();
  const bests = result.candidates.filter((c) => c.best);
  const genes = [...new Set(bests.map((c) => c.gene))];
  const targets = new Set(bests.map((c) => c.target)).size;
  if (genes.length === 1 && targets > 1 && !result.no_target) {
    const gene = genes[0] ?? "";
    return (
      <span className="answer__status-text">
        Every best target is an id of one gene, <GeneId organism={organism} id={gene} />: IDTrack converts at the level
        of the gene, so the answer in {database} is every id that gene carries at release{" "}
        <Mono>{result.to_release}</Mono>, not the counterpart of{" "}
        <Mono>
          <bdi>{result.query_id}</bdi>
        </Mono>{" "}
        alone
        <EventsClause model={model} />.
      </span>
    );
  }
  // A tie of genes in one sentence about this answer: what decided it and the rows of each kind of statement stand
  // on the Decision tab.
  if (result.tie && genes.length > 1 && !result.no_target) {
    return (
      <span className="answer__status-text">
        No statement chooses among these <Mono>{groupedInteger(genes.length)}</Mono> genes: IDTrack returns{" "}
        {genes.length === 2 ? "both" : "all"} together and chooses none.
      </span>
    );
  }
  if (result.status === "converted" && bests.length === 1) {
    return (
      <span className="answer__status-text">
        {result.candidates.length > 1 ? (
          <>
            Best of <Mono>{groupedInteger(result.candidates.length)}</Mono> candidates
          </>
        ) : (
          "The only candidate"
        )}
        <EventsClause model={model} />.
      </span>
    );
  }
  const meaning = meaningOf(vocabulary, "statuses", result.status);
  return meaning ? (
    <span className="answer__status-text">
      <Prose text={readerText(meaning)} />
      {bests.length ? <EventsClause model={model} own /> : null}
    </span>
  ) : null;
}

/** The warnings of the answer, one line of the verdict per code of IDTrack's notes (a warning changes how far the
 *  answer can be trusted: it never folds): its title, and IDTrack's sentence where the code has one note (where it has
 *  several, as a tie has one for each of its genes, they are counted, each written out on the Evidence tab), then its way
 *  on where it has one. What it rests on (the limitation of IDTrack's documentation it falls under, the code's meaning) is on the
 *  Evidence tab. */
function WarningLines({
  marks,
  readAtHref,
}: {
  marks: readonly EvidenceMark[];
  readAtHref: (release: number) => string;
}) {
  if (!marks.length) return null;
  return (
    <ul className="answer__cautions" aria-label="Warnings to weigh">
      {verdictOrder(marks).map((mark) => (
        <li key={mark.kind} className="answer__caution">
          <EvidenceGlyph tone="warning" />
          <span className="answer__caution-words">
            <strong className="answer__caution-title">
              <MarkTitle mark={mark} />
            </strong>
            {mark.texts.length === 1 ? (
              <>
                : <Prose text={mark.texts[0] ?? ""} />
              </>
            ) : (
              <span className="muted">
                :{" "}
                {mark.genes.length === mark.texts.length
                  ? `one note for each of ${String(mark.texts.length)} genes`
                  : `${String(mark.texts.length)} notes`}
                , written out on the Evidence tab.
              </span>
            )}
            <BoundHere code={mark.kind} />
            <WayOn mark={mark} readAtHref={readAtHref} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What a tie of genes means for a list or a count matrix, in IDTrack's documented terms, one fold under the
 *  verdict's sentence (its text and its two links flat): IDTrack returns a tie rather than a guess; where the release
 *  or the source database is known, giving it decides; else every gene is kept (its harmonizer leaves such a feature
 *  unconverted, as ambiguous). */
function TieGuidance({ result }: { result: ConversionResult }) {
  const genes = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene));
  if (!result.tie || genes.size < 2) return null;
  return (
    <div className="answer__guidance">
      <Fold summary="For a list or a count matrix">
        <span className="answer__guidance-text">
          IDTrack returns the tie rather than a guess: give the release the list was made with, or the database it comes
          from, where you know them; else keep every gene. Harmonizing a matrix leaves such a feature unconverted, as
          ambiguous.{" "}
          <a href={docsPage("concepts.html#concept-ties")} target="_blank" rel="noreferrer">
            The best answer and ties
            <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>{" "}
          <a href={docsPage("harmonization.html#harmonization-ties")} target="_blank" rel="noreferrer">
            Harmonizing<span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </span>
      </Fold>
    </div>
  );
}

/** IDTrack's citation with the version that answered, and a sentence for a methods section that states this run. */
export function CiteBlock({
  id,
  result,
  description,
  database,
  apiUrl,
}: {
  id: string;
  result: ConversionResult;
  description: GraphDescription;
  database: string;
  apiUrl: string | null;
}) {
  const version = useRequest("version", (signal, fresh) => api.version({ signal, fresh }));
  const known = version.state === "done" ? version.answer.data : null;
  const { dates } = useReleaseDates();
  // idtrack's citation is read from its documentation's generated file only when asked for (a chunk of its own).
  const [citation, setCitation] = useState<{ bibtex: string; source: string } | null>(null);
  useEffect(() => {
    let live = true;
    void import("../generated/idtrack_docs.json").then((m) => {
      if (live) setCitation(m.default.citation);
    });
    return () => {
      live = false;
    };
  }, []);
  const bibtex = citation ? citationOf(citation.bibtex, known) : "";
  const vocabulary = useVocabulary();
  const sentence = known
    ? methodsSentence({
        result,
        description,
        version: known,
        database,
        inference: inferenceAllowed(apiUrl),
        date: new Date().toISOString().slice(0, 10),
        vocabulary,
        dates,
      })
    : null;
  return (
    <section className="answer__cite" id={id} aria-label="How to cite this conversion">
      {citation ? (
        <>
          <p className="answer__cite-lead">
            IDTrack&apos;s citation as{" "}
            <a href={citation.source} target="_blank" rel="noreferrer">
              its documentation gives it<span className="visually-hidden"> (opens in a new tab)</span>
              <span aria-hidden="true">&nbsp;↗</span>
            </a>
            , with the version that answered here.
          </p>
          <CiteReference bibtex={bibtex} />
        </>
      ) : (
        <p className="muted">Reading IDTrack&apos;s citation…</p>
      )}
      {sentence ? (
        <div className="answer__cite-block">
          <div className="answer__cite-head">
            <h3 className="answer__cite-title">For a methods section, this conversion</h3>
            <CopyButton text={sentence} what="the sentence for a methods section" />
          </div>
          <p className="answer__cite-sentence">{sentence}</p>
          <p className="muted small">
            Written from this answer, the graph&apos;s description and <span className="mono">GET /api/v1/version</span>
            , with today&apos;s date. The whole digest is in the answer&apos;s provenance (This answer, Its provenance).
            A list is cited from its own <em>Download and cite</em>; IDTrack itself from{" "}
            <Link to="/method#cite">Method</Link>.
          </p>
        </div>
      ) : null}
    </section>
  );
}

/** An identifier of the verdict that lights wherever it is drawn on the page (lib/lit.ts): the query and the answer. */
function LitId({ id, children }: { id: string; children: ReactNode }) {
  const lit = useLit(id);
  return (
    <span className="answer__lit" {...litProps(id, lit)}>
      {children}
    </span>
  );
}

/** The status's glyph: a filled dot (converted), a half dot (a tie of genes), an open dot (nothing, or no id in the
 *  database asked, answers), a cross (an error). Its word stands beside it. */
function StatusMark({ kind }: { kind: "filled" | "half" | "open" | "cross" }) {
  return (
    <svg
      className={`answer__status-glyph answer__status-glyph--${kind}`}
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      {kind === "cross" ? (
        <path d="M2 2 L8 8 M8 2 L2 8" />
      ) : (
        <>
          <circle cx="5" cy="5" r="3.6" />
          {kind === "half" ? <path className="answer__status-half" d="M5 1.4 A3.6 3.6 0 0 1 5 8.6 Z" /> : null}
        </>
      )}
    </svg>
  );
}

/** The width of the thread in miniature beside the query and the answer, and its height; on a phone it takes the
 *  verdict's width and 40 px. */
const THREAD_W = 160;
const THREAD_H = 28;
const THREAD_H_PHONE = 40;

/** In the arrow's place between the query and the answer: the answer's own best path in miniature (the figure
 *  grammar's thread, components/figure/PathSketch.tsx), its two releases under it ("64 → 48", the release read marked
 *  where IDTrack inferred it or read it at another release than the one given). An answer that did not travel (read and
 *  answered at one release) keeps a plain hairline: there is no history to draw. */
/** The verdict's miniature of the answer's best path (no Key of its own: the full figure's Key on the Path tab names
 *  its marks, so one press never opens two legends), or, for an answer without a walk, the two releases in words. */
function VerdictThread({ result, path }: { result: ConversionResult; path: PathModel }) {
  const phone = usePhone();
  const vocabulary = useVocabulary();
  const { ref, width } = useWidth<HTMLDivElement>(THREAD_W);
  const model = lineageOf(result);
  const travels = model !== null && model.first !== model.last;
  // Where the identifier was read (`read_at`, a release or a range), with what was given where the graph does not hold
  // it there (`read_at_fallback`).
  const read = result.read_at ? rangeText(result.read_at) : "—";
  const fromNote = result.read_at_fallback && result.read_at_given ? `${rangeText(result.read_at_given)} given` : null;
  // A mark, not a control: its knots named for a screen reader; the plate's Key below names its glyphs.
  const sentence = travels ? threadSentence(path, vocabulary) : null;
  const start = readRelease(result);
  const back = start !== null && result.to_release < start;
  const readAt = (
    <>
      {read}
      {fromNote ? <span className="answer__arrow-note">, {fromNote}</span> : null}
    </>
  );
  return (
    <div className={`answer__arrow${travels ? " answer__arrow--thread" : ""}`} ref={ref}>
      {sentence ? <span className="visually-hidden">{sentence}</span> : null}
      {travels ? (
        <PathSketch
          result={result}
          width={phone ? Math.max(96, width) : THREAD_W}
          height={phone ? THREAD_H_PHONE : THREAD_H}
          className="answer__thread"
        />
      ) : null}
      {travels ? (
        // Under the miniature each end's release, in the order of time as the thread runs (a walk back in time ends
        // at its left): the release read with its note, and the release answered.
        <span className="answer__arrow-text answer__arrow-text--ends mono">
          <span className="visually-hidden">
            Read at release {read}
            {fromNote ? `, ${fromNote}` : ""}, answered at release {result.to_release}
          </span>
          <span className="answer__arrow-end" aria-hidden="true">
            {back ? result.to_release : readAt}
          </span>
          <span className="answer__arrow-end" aria-hidden="true">
            {back ? readAt : result.to_release}
          </span>
        </span>
      ) : (
        <span className="answer__arrow-text mono">
          <span className="visually-hidden">Read at release </span>
          {read}
          {fromNote ? <span className="answer__arrow-note">, {fromNote}</span> : null}
          <span aria-hidden="true"> → </span>
          <span className="visually-hidden">, answered at release </span>
          {result.to_release}
        </span>
      )}
    </div>
  );
}

/** The verdict's count of warnings after its status, after a quiet dot ("· ▲ 1 warning"), or "no warning" in plain
 *  text (the tone's title in the vocabulary). */
function WarningCount({ warnings }: { warnings: number }) {
  const vocabulary = useVocabulary();
  return (
    <span className="answer__caution-count">
      <span className="answer__dot" aria-hidden="true">
        ·
      </span>{" "}
      {warnings ? (
        <>
          <EvidenceGlyph tone="warning" /> {warningsWords(warnings, vocabulary)}
        </>
      ) : (
        `no ${titleOf(vocabulary, "noteTones", "warning")}`
      )}
    </span>
  );
}

/** The way on from a link of IDTrack's documentation on limitations. */
function LimitationLink({ anchors }: { anchors: readonly string[] }) {
  const limitation = limitationAt(anchors);
  if (!limitation) return null;
  return (
    <>
      {" "}
      <a href={limitation.href} target="_blank" rel="noreferrer">
        {limitation.title}
        <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
        <span aria-hidden="true"> ↗</span>
      </a>
    </>
  );
}

/** What an identifier that is not found may be, judged by its form alone, never by a guess of the gene: a name
 *  authority's own id (`HGNC:11998`: a prefix that is the first word of one of the organism's symbol databases, served
 *  by `/databases`), an id of a scheme idtrack's graphs do not hold (`lib/noTarget.ts`), or a date a spreadsheet made of
 *  a symbol. */
function NotFoundHints({ result, organism }: { result: ConversionResult; organism: string }) {
  const authorityForm = /^([A-Za-z]+):\d+$/.exec(result.query_id);
  const databases = useRequest(authorityForm ? `databases:${organism}` : null, (signal, fresh) =>
    api.databases(organism, { signal, fresh }),
  );
  const prefix = (authorityForm?.[1] ?? "").toUpperCase();
  const authority =
    authorityForm && databases.state === "done"
      ? databases.answer.data.symbol_databases.find((d) => d.split(" ")[0]?.toUpperCase() === prefix)
      : undefined;
  const scheme = notHeldScheme(result.query_id);
  const date = looksLikeSpreadsheetDate(result.query_id);
  return (
    <>
      {authority ? (
        <p className="answer__next answer__hint">
          <Mono>
            <bdi>{result.query_id}</bdi>
          </Mono>{" "}
          has the form of {prefix}&apos;s own id of a gene. IDTrack&apos;s graphs hold the names and ids Ensembl
          attaches to genes, and not the name authorities&apos; own ids: ask by the gene&apos;s {authority} or its
          Ensembl id.
          <LimitationLink anchors={LIMITATION_OF.not_held} />
        </p>
      ) : null}
      {scheme ? (
        <p className="answer__next answer__hint">
          <Mono>
            <bdi>{result.query_id}</bdi>
          </Mono>{" "}
          has the form of {NOT_HELD_WORDS[scheme].what}. {NOT_HELD_WORDS[scheme].instead}
          <LimitationLink anchors={LIMITATION_OF.not_held} />
        </p>
      ) : null}
      {date ? (
        <p className="answer__next answer__hint">
          <Mono>
            <bdi>{result.query_id}</bdi>
          </Mono>{" "}
          has the form of a date a spreadsheet makes of a cell: a symbol such as MARCH1 or SEPT2 opened in a spreadsheet
          becomes one. Export the column as text and convert it again.
        </p>
      ) : null}
      <OtherGraphs result={result} organism={organism} />
    </>
  );
}

/** An identifier not found here, asked of the server's other graphs (one conversion each, the identifier as written, one
 *  graph at a time: lib/otherGraphs.ts): where another graph holds it, the page says so and links the conversion there;
 *  a graph the server refused to be asked is said to be unasked, never taken as one that does not hold it. idtrack
 *  converts within one organism; this is the same string in another organism's graph, never a counterpart. */
function OtherGraphs({ result, organism }: { result: ConversionResult; organism: string }) {
  // The graphs the server holds (the answer the page read at its start, held for the session).
  const held = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  const others =
    held.state === "done" ? held.answer.data.organisms.map((o) => o.organism).filter((o) => o !== organism) : [];
  const [round, setRound] = useState(0);
  const key = `${organism}|${result.query_id}|${others.join(",")}|${String(round)}`;
  const [found, setFound] = useState<{ key: string; answer: OtherGraphsAnswer } | null>(null);
  useEffect(() => {
    if (!others.length) return;
    const controller = new AbortController();
    void askOtherGraphs(
      others,
      (other, signal) =>
        api
          .convert(other, { identifier: result.query_id, explain: false }, { signal })
          .then((a) => a.data.status !== "not_found"),
      controller.signal,
    ).then((answer) => {
      if (!controller.signal.aborted) setFound({ key, answer });
    });
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the organisms, the identifier and the round are named by the key
  }, [key]);
  const answer = found?.key === key ? found.answer : null;
  if (!answer || (!answer.holding.length && !answer.unasked.length)) return null;
  const { holding, unasked } = answer;
  return (
    <>
      {holding.length ? (
        <p className="answer__next answer__hint answer__elsewhere">
          <Mono>
            <bdi>{result.query_id}</bdi>
          </Mono>{" "}
          is an identifier of {holding.length === 1 ? "another graph" : "other graphs"} this server holds:{" "}
          {holding.map((other, i) => (
            <span key={other}>
              {i ? ", " : ""}
              <Link to={convertHref(other, plainConversion(result.query_id))}>
                convert it in <em>{organismName(other)}</em>
                {commonName(other) ? ` (${commonName(other) ?? ""})` : ""} →
              </Link>
            </span>
          ))}
          . IDTrack converts within one organism, never across species: the answer there is that organism&apos;s gene.
        </p>
      ) : null}
      {unasked.length ? (
        <p className="answer__next answer__hint answer__unasked">
          The server did not let the page ask {unasked.length === 1 ? "its graph of" : "its graphs of"}{" "}
          {unasked.map((other, i) => (
            <span key={other}>
              {i ? (i === unasked.length - 1 ? " and " : ", ") : ""}
              <em>{organismName(other)}</em>
            </span>
          ))}{" "}
          whether {unasked.length === 1 ? "it holds" : "they hold"}{" "}
          <Mono>
            <bdi>{result.query_id}</bdi>
          </Mono>
          .{" "}
          <Button
            variant="secondary"
            onClick={() => {
              setRound((n) => n + 1);
            }}
          >
            Ask again
          </Button>
        </p>
      ) : null}
    </>
  );
}

/** The other genes a result without an id in the database asked for reached, listed below: idtrack takes the target
 *  from the best answer only, so their ids were not looked up; each is a link that converts it to that database. */
function OtherGenesReached({
  absent,
  organism,
  result,
  requestedDatabase,
  context,
}: {
  absent: NoTarget;
  organism: string;
  result: ConversionResult;
  requestedDatabase: string | null;
  context: IdContext;
}) {
  if (!absent.others.length) return null;
  const asked = requestedDatabase ?? "ensembl_gene";
  return (
    <div className="answer__others">
      <p>
        {absent.others.length === 1 ? "1 other gene was" : `${String(absent.others.length)} other genes were`} reached,
        listed below; IDTrack takes the target from the best answer only, so{" "}
        {absent.others.length === 1 ? "its id" : "their ids"} in {databaseLabel(asked)}{" "}
        {absent.others.length === 1 ? "was" : "were"} not looked up. Each converts to {databaseLabel(asked)} on a press:
      </p>
      <ul className="answer__other-genes">
        {absent.others.slice(0, 12).map((gene) => (
          <li key={gene}>
            <Link
              to={convertHref(organism, {
                ...plainConversion(gene),
                toRelease: result.to_release,
                finalDatabase: requestedDatabase,
              })}
            >
              <Mono>{gene}</Mono>
              <span className="visually-hidden"> converted to {databaseLabel(asked)}</span>
            </Link>{" "}
            <SymbolOf gene={gene} context={context} />
          </li>
        ))}
      </ul>
      {absent.others.length > 12 ? (
        <p className="muted">and {absent.others.length - 12} more, listed on the Decision tab.</p>
      ) : null}
      {absent.limitation ? (
        <p className="answer__limitation">
          A known limitation of IDTrack:{" "}
          <a href={absent.limitation.href} target="_blank" rel="noreferrer">
            {absent.limitation.title}
            <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </p>
      ) : null}
    </div>
  );
}

/** The versions of an id the graph holds listed as links at first (the rest named after them). */
const VERSIONS_SHOWN = 12;

/** The ways on from a result without an answer: the id without its version, the versions the graph holds, what a
 *  string not found may be, the life of a retired id, the names of the graph, and the api's error. */
function NoAnswerWaysOn({
  result,
  organism,
  description,
  requestedDatabase,
}: {
  result: ConversionResult;
  organism: string;
  description: GraphDescription;
  requestedDatabase: string | null;
}) {
  const base = result.status === "unknown_version" ? stableId(result.query_id) : null;
  // The release given, else the one read: the version of that release is the one asked for.
  const range = result.read_at_given ?? result.read_at;
  const given = range ? (range.first === range.last ? range.first : rangeText(range)) : null;
  return (
    <>
      {base && base !== result.query_id ? (
        <p className="answer__next">
          <Link
            to={convertHref(organism, {
              ...plainConversion(base),
              fromRelease: typeof given === "string" ? given.replace("–", "-") : given,
              toRelease: result.to_release,
              finalDatabase: requestedDatabase,
            })}
          >
            Convert <Mono>{base}</Mono> without its version
            {given !== null ? ` (read at release ${given}: the version of that release)` : ""}
          </Link>
        </p>
      ) : null}
      {result.known_versions.length ? (
        <div className="answer__versions">
          <p>
            The {result.known_versions.length} versions the graph holds, each converted on a press
            {given !== null ? ` (from the release each is read at, to ${result.to_release})` : ""}:
          </p>
          <ul className="answer__other-genes">
            {result.known_versions.slice(0, VERSIONS_SHOWN).map((v) => (
              <li key={v}>
                <Link
                  to={convertHref(organism, {
                    ...plainConversion(v),
                    toRelease: result.to_release,
                    finalDatabase: requestedDatabase,
                  })}
                >
                  <Mono>{v}</Mono>
                </Link>
              </li>
            ))}
          </ul>
          {result.known_versions.length > VERSIONS_SHOWN ? (
            <p className="muted">
              and {result.known_versions.length - VERSIONS_SHOWN} more:{" "}
              {result.known_versions.slice(VERSIONS_SHOWN).join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {result.status === "not_found" ? <NotFoundHints result={result} organism={organism} /> : null}
      {result.status === "unresolved" ? <RetiredLife result={result} description={description} /> : null}
      {result.status === "not_found" && !looksLikeSpreadsheetDate(result.query_id) ? (
        <p className="answer__next">
          <Link to={href("/names", { organism, name: result.query_id, fold_case: true })}>
            Look{" "}
            <Mono>
              <bdi>{result.query_id}</bdi>
            </Mono>{" "}
            up among the names of the graph
          </Link>{" "}
          <span className="muted">(without letter case)</span>
        </p>
      ) : null}
      {result.error ? (
        <p className="answer__error">
          <Term code={result.error.type} meaning={null} />: {result.error.message}
        </p>
      ) : null}
    </>
  );
}

/** Whether the conversion allowed IDTrack's inferences, read from the API's address it was asked with (`inference`). */
function inferenceAllowed(apiUrl: string | null): boolean {
  return new URL(apiUrl ?? "/", "http://page.invalid").searchParams.get("inference") !== "false";
}

/** Without an id of the database asked for the best answer, IDTrack's sentences where the graph holds one at other
 *  releases (the note `target_at_other_releases`), with its way on. */
function OtherReleasesLine({
  marks,
  readAtHref,
}: {
  marks: readonly EvidenceMark[];
  readAtHref: (release: number) => string;
}) {
  const mark = marks.find((m) => m.kind === "target_at_other_releases");
  if (!mark) return null;
  return (
    <p className="answer__sentence">
      <span className="answer__status-text">
        {mark.texts.map((text, i) => (
          <span key={i}>
            {i ? " " : ""}
            <Prose text={text} />
          </span>
        ))}
        <WayOn mark={mark} readAtHref={readAtHref} />
      </span>
    </p>
  );
}

/** The first note of a result that says why it has the status it has (`explains_status` of the vocabulary's notes). */
function explainingNote(result: ConversionResult, vocabulary: Vocabulary) {
  return result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus) ?? null;
}

/** IDTrack's sentence of why a result has no answer: the text of its first note that says why (`explains_status` of
 *  the vocabulary's notes), else the status's meaning, else its title. */
function NoAnswerWords({ result }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  const note = explainingNote(result, vocabulary);
  if (note) return <Prose text={note.text} />;
  const meaning = meaningOf(vocabulary, "statuses", result.status);
  return meaning ? <Prose text={readerText(meaning)} /> : <>{titleOf(vocabulary, "statuses", result.status)}.</>;
}

/** Whether the query, unbroken, is wider than its room beside the thread (the grid's first four columns less the
 *  thread's width and gap; the whole line where the verdict stacks, below 900 px): it then wraps inside itself on a
 *  line of its own, and the thread and the answer follow under it. Measured on its unseen unbroken copy, again whenever
 *  the verdict's width changes; decided before the verdict is painted. */
function useLongQuery(flow: RefObject<HTMLDivElement | null>, probe: RefObject<HTMLSpanElement | null>): boolean {
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const box = flow.current;
    const text = probe.current;
    if (!box || !text) return;
    const measure = () => {
      const media = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
      const beside = typeof media === "function" && media.call(window, "(min-width: 900px)").matches;
      const line = (box.closest(".answer") ?? box).clientWidth;
      const arrow = box.querySelector(".answer__arrow")?.getBoundingClientRect().width ?? 0;
      const room = beside ? (line + GRID_GAP) / 3 - GRID_GAP - LEAD_GAP - arrow : line;
      setLong(room > 0 && text.getBoundingClientRect().width > room + 0.5);
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [flow, probe]);
  return long;
}

/** The grid's gap and the gap between the query and its thread, px (tokens.css `--grid-gap`, `--space-5`). */
const GRID_GAP = 24;
const LEAD_GAP = 24;

export const AnswerPanel = memo(function AnswerPanel({
  result,
  model,
  description,
  requestedDatabase,
  apiUrl,
  serverTiming,
  raw,
  marks,
  context,
  id,
  requestId,
  receivedAt,
  asked: askedLine = null,
  tour = null,
  stale = false,
  edit = null,
}: {
  result: ConversionResult;
  model: PathModel;
  description: GraphDescription;
  requestedDatabase: string | null;
  apiUrl: string | null;
  /** The answer's `Server-Timing` header as sent. */
  serverTiming: string | null;
  raw: string;
  marks: EvidenceMark[];
  context: IdContext;
  id: string;
  /** The answer's request id (`X-Request-ID`), for its provenance. */
  requestId: string | null;
  /** When the page received the answer (ISO 8601), for its provenance. */
  receivedAt: string;
  /** The settings the conversion was asked with that the verdict does not show otherwise, and the way to edit them
   *  (the Convert page's folded form), under the query. */
  asked?: ReactNode;
  /** The verdict's top line: the case of the showcase this answer is, with the previous and the next. */
  tour?: ReactNode;
  /** The answer of the last case, dimmed while the next is on its way: all but its top line is inert. */
  stale?: boolean;
  /** Edit: the way to the Convert page's folded form, first of the verdict's quiet actions. */
  edit?: ReactNode;
}) {
  const vocabulary = useVocabulary();
  const organism = description.organism;
  const bests = result.candidates.filter((c) => c.best);
  const asked = requestedDatabase ?? "ensembl_gene";
  const warnings = warningCount(marks);
  // A tie of the ids of one gene is no doubt about the gene (idtrack calls it a tie: one gene, several targets): it
  // is not drawn in the colour of a tie between genes.
  const oneGene = result.tie && new Set(bests.map((c) => c.gene)).size === 1;
  const tone = oneGene ? "ok" : statusTone(result.status);
  const shownTone = tone === "ok" && warnings ? "caution" : tone;
  // On a phone Edit and the menu are one press ("⋯") at the head's right end.
  const phone = usePhone();
  const absent = noTargetOf(result);
  const readAtHref = readAtHrefOf(organism, result, requestedDatabase);
  const statusTitle = capitalized(titleOf(vocabulary, "statuses", result.status));
  const flowRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const longQuery = useLongQuery(flowRef, probeRef);

  const query = (
    <div className="answer__from">
      <p className="answer__label">Query</p>
      <p className={`answer__query-id ${longQuery ? "answer__query-id--long" : ""}`}>
        <LitId id={result.graph_id ?? result.query_id}>
          <Mono strong>
            <bdi>{result.query_id}</bdi>
          </Mono>
        </LitId>
      </p>
      {/* The query unbroken, unseen: its width decides whether the query keeps its line or wraps. */}
      <span className="answer__query-probe" aria-hidden="true">
        <span className="answer__query-probe-text" ref={probeRef}>
          <Mono strong>
            <bdi>{result.query_id}</bdi>
          </Mono>
        </span>
      </span>
      {askedLine}
    </div>
  );
  // In the arrow's place, the thread in miniature: the answer's own best path, its releases under it.
  const arrow = <VerdictThread result={result} path={model} />;
  const label = (word: string) => (
    <p className="answer__label">
      {word} · {answerDatabaseLabel(asked, databaseLabel)}
    </p>
  );
  // The status as a glyph and its word, then the warnings counted: "● Converted · 1 warning". A converted answer is
  // ink; the warning ink is for a tie of genes or a missing target, the danger ink for an error.
  const status = (
    <div className={`answer__codes answer__codes--${shownTone} ${oneGene ? "answer__codes--one-gene" : ""}`}>
      <span className={`answer__status answer__status--${statusGlyph(result.status, oneGene)}`}>
        <StatusMark kind={statusGlyph(result.status, oneGene)} />
        {statusTitle}
      </span>
      {tone === "ok" || (warnings > 0 && bests.length > 0 && !result.no_target) ? (
        <WarningCount warnings={warnings} />
      ) : null}
    </div>
  );
  // Without an answer, the headline says the reason in IDTrack's words: the status's meaning would say it again.
  const sentence = bests.length ? (
    <p className="answer__sentence">
      <StatusSentence result={result} model={model} database={databaseLabel(asked)} organism={organism} />
    </p>
  ) : null;
  // Only the warnings stand with the verdict, each on its line (a warning changes how far the answer can be trusted);
  // the facts are on the answer's Evidence tab.
  const warningLines = <WarningLines marks={marks.filter((m) => m.tone === "warning")} readAtHref={readAtHref} />;
  const actions = (
    <Actions
      result={result}
      apiUrl={apiUrl}
      description={description}
      raw={raw}
      requestId={requestId}
      serverTiming={serverTiming}
      receivedAt={receivedAt}
      edit={edit}
      phone={phone}
      context={context}
    />
  );
  // The query, the arrow and the answer on one line, the actions at its right end (on a phone they follow the answer).
  const head = (to: ReactNode) => (
    <div className="answer__head">
      <div className={`answer__flow${longQuery ? " answer__flow--long" : ""}`} ref={flowRef}>
        <div className="answer__lead">
          {query}
          {arrow}
        </div>
        {/* The line the answer's tabs are about: an address that names a lower tab keeps it in view with them. */}
        <div className="answer__to" data-tabs-context="">
          {to}
        </div>
      </div>
      {actions}
    </div>
  );

  let body;
  if (absent) {
    // The absence is the best answer's only: IDTrack takes the target from the genes of the best answer, and does not
    // look the other genes reached up in the database (they may have an id there).
    body = (
      <>
        {head(
          <>
            {label("Reached")}
            <p className="answer__headline">
              No {databaseLabel(asked)}
              {absent.best.length > 1 ? ` for ${bestWords(absent.best)}` : ""} at release {result.to_release}
            </p>
            <p className="answer__reached">
              <span className="answer__reached-label">Best answer</span>{" "}
              {absent.best.map((gene, i) => (
                <span key={gene}>
                  <GeneId organism={context.organism} id={gene} strong />
                  {i < absent.best.length - 1 ? ", " : ""}
                </span>
              ))}
              <span className="muted">, {absent.best.length > 1 ? "Ensembl genes" : "an Ensembl gene"}</span>
            </p>
          </>,
        )}
        {status}
        <OtherReleasesLine marks={marks} readAtHref={readAtHref} />
        {warningLines}
        <OtherGenesReached
          absent={absent}
          organism={organism}
          result={result}
          requestedDatabase={requestedDatabase}
          context={context}
        />
      </>
    );
  } else if (!bests.length) {
    body = (
      <>
        {head(
          <>
            {label("Asked for")}
            <p className="answer__headline answer__headline--none">
              No answer: <NoAnswerWords result={result} />
            </p>
          </>,
        )}
        {status}
        {sentence}
        {/* The note the headline says is not said again. */}
        <WarningLines
          marks={marks.filter((m) => m.tone === "warning" && m.kind !== explainingNote(result, vocabulary)?.code)}
          readAtHref={readAtHref}
        />
        <NoAnswerWaysOn
          result={result}
          organism={organism}
          description={description}
          requestedDatabase={requestedDatabase}
        />
      </>
    );
  } else {
    body = (
      <>
        {head(
          <>
            {label("Answer")}
            <AnswerTargets result={result} database={databaseLabel(asked)} context={context} />
          </>,
        )}
        {status}
        {sentence}
        <TieGuidance result={result} />
        {warningLines}
      </>
    );
  }

  return (
    <section className={`answer-panel answer-panel--${shownTone}`} id={id} aria-labelledby={`${id}-title`}>
      {/* The verdict's heading is for the document's outline and a screen reader: the answer itself is its title. Its
          name carries the status and the warnings counted, as the status line says them. */}
      <h2 id={`${id}-title`} className="visually-hidden">
        The answer: {statusTitle}
        {warnings ? `, ${warningsWords(warnings, vocabulary)}` : ""}
      </h2>
      <div className="answer">
        {tour}
        <div className="answer__body" inert={stale}>
          {body}
        </div>
      </div>
    </section>
  );
});

function Stage({ name, to, children }: { name: string; to: string | null; children: React.ReactNode }) {
  const content = (
    <>
      <span className="anatomy__name">{name}</span>
      {children}
      {to ? (
        <span className="anatomy__go" aria-hidden="true">
          ↓
        </span>
      ) : null}
    </>
  );
  return (
    <li className="anatomy__stage">
      {to ? (
        <a className="anatomy__link" href={`#${to}`}>
          {content}
        </a>
      ) : (
        <div className="anatomy__link anatomy__link--static">{content}</div>
      )}
    </li>
  );
}

/** The Walked card: the best path's steps and its events, its kinds of step, handoffs and the links through a shared
 *  identifier considered, each a line (nothing in it opens), whether it walked backward and its assemblies. */
function WalkedStage({
  walked,
  names,
  result,
  model,
}: {
  walked: Anatomy["walked"];
  names: AssemblyNames;
  result: ConversionResult;
  model: PathModel;
}) {
  const vocabulary = useVocabulary();
  const events = eventCount(model, vocabulary);
  const history = walked.byReason.filter((r) => ["history", "event"].includes(r.hue)).length > 0;
  const shared = titleOf(vocabulary, "stepKinds", "shared_identifier");
  const span = walked.releases ? [...walked.releases].sort((a, b) => a - b) : null;
  const noAnswer = !result.candidates.some((c) => c.best);
  return (
    <>
      {walked.explained && walked.steps ? (
        <>
          <span className="anatomy__main">
            <Mono>{walked.steps}</Mono> step{walked.steps === 1 ? "" : "s"}
            {events ? (
              <span className="anatomy__aside">
                , <Mono>{events.count}</Mono> of them Ensembl&apos;s {events.count === 1 ? "event" : "events"}:{" "}
                {events.kinds}
              </span>
            ) : null}
          </span>
          <span className="anatomy__line">
            {history
              ? kindsText(walked.byReason, vocabulary)
              : `no history step: read through databases at release ${span?.[0] ?? result.to_release}`}
          </span>
          {walked.handoffs ? (
            <span className="anatomy__line">
              {walked.handoffs} handoff{walked.handoffs === 1 ? "" : "s"} between assemblies
            </span>
          ) : null}
          <span className="anatomy__line">
            {walked.sharedTaken + walked.sharedRefused
              ? noAnswer && walked.sharedTaken
                ? `links through a ${shared} considered: ${walked.sharedTaken} taken, none leading to a gene at release ${result.to_release}; ${walked.sharedRefused} refused`
                : `links through a ${shared} considered: ${walked.sharedTaken} taken, ${walked.sharedRefused} refused`
              : `no link through a ${shared} considered`}
            {walked.refused ? ` · ${walked.refused} step${walked.refused === 1 ? "" : "s"} refused` : ""}
          </span>
          {walked.backward ? (
            <span className="anatomy__line">
              <span aria-hidden="true">← </span>walked backward, to an earlier release
            </span>
          ) : null}
          {walked.assemblies.length > 1 ? (
            <span className="anatomy__line">
              {walked.assemblies.map((a) => assemblyText(a, names)).join(walked.backward ? " ← " : " → ")}
            </span>
          ) : null}
        </>
      ) : (
        <span className="anatomy__main">{walked.explained ? "no path" : "path not asked for"}</span>
      )}
    </>
  );
}

function AnatomyStrip({
  anatomy,
  names,
  links,
  database,
  result,
  model,
}: {
  anatomy: Anatomy;
  names: AssemblyNames;
  links: Record<keyof Anatomy, string | null>;
  database: string;
  result: ConversionResult;
  model: PathModel;
}) {
  const vocabulary = useVocabulary();
  const { read, walked, decided, answered } = anatomy;
  const shownDatabases = read.databases.slice(0, 2).map(databaseLabel);
  const more = read.databases.length - shownDatabases.length;
  return (
    <nav className="anatomy" aria-label="How the answer was reached">
      <ol className="anatomy__stages">
        <Stage name="Read" to={links.read}>
          {read.found && read.match ? (
            <>
              <span className="anatomy__main">
                <ReadMatch match={read.match} />
              </span>
              <span className="anatomy__line">
                as <Mono>{read.graphId}</Mono>
              </span>
              {read.databases.length ? (
                <span className="anatomy__line">
                  through {shownDatabases.join(", ")}
                  {more > 0 ? ` and ${more} more` : ""}
                </span>
              ) : null}
              <span className="anatomy__line">
                at {read.readAt && read.readAt.first !== read.readAt.last ? "releases" : "release"}{" "}
                <Mono>
                  {read.readAt === null ? (
                    "—"
                  ) : read.readAt.first === read.readAt.last ? (
                    <ReleaseDate release={read.readAt.first} variant="aside" />
                  ) : (
                    rangeText(read.readAt)
                  )}
                </Mono>
                {read.given === null
                  ? ", no release given"
                  : read.fallback
                    ? `, ${rangeText(read.given)} given`
                    : read.given.first !== read.readAt?.first || read.given.last !== read.readAt.last
                      ? `, of ${rangeText(read.given)} given`
                      : ", as given"}
              </span>
            </>
          ) : (
            <>
              <span className="anatomy__main">
                {read.knownVersions.length ? "version unknown" : "not in the graph"}
              </span>
              {read.knownVersions.length ? (
                <span className="anatomy__line">
                  {read.knownVersions.length} other version{read.knownVersions.length === 1 ? "" : "s"} held
                </span>
              ) : null}
            </>
          )}
        </Stage>
        <Stage name="Walked" to={links.walked}>
          <WalkedStage walked={walked} names={names} result={result} model={model} />
        </Stage>
        <Stage name="Decided" to={links.decided}>
          <span className="anatomy__main">
            <Mono>{groupedInteger(decided.candidates)}</Mono> candidate{decided.candidates === 1 ? "" : "s"}
          </span>
          {decided.decidedBy && decided.decidedBy !== "tie" ? (
            <span className="anatomy__line">
              decided by <strong>{titleOf(vocabulary, "decidedBy", decided.decidedBy)}</strong>
            </span>
          ) : null}
          {decided.agreement ? (
            <span className="anatomy__line">{capitalized(titleOf(vocabulary, "agreements", decided.agreement))}</span>
          ) : null}
          {decided.tie ? (
            <span className="anatomy__line">
              {decided.bestGenes > 1
                ? `a ${titleOf(vocabulary, "decidedBy", "tie")} of ${groupedInteger(decided.bestGenes)} genes`
                : `${groupedInteger(decided.best)} ids of one gene`}
            </span>
          ) : null}
        </Stage>
        <Stage name="Answered" to={links.answered}>
          {/* The answer and its status stand on the verdict: the stage says where it was answered. */}
          <span className="anatomy__main">
            {answered.targets.length && !answered.noTarget
              ? `in ${databaseLabel(database)}`
              : answered.noTarget
                ? `no ${databaseLabel(database)} id`
                : "no answer"}
          </span>
          <span className="anatomy__line">
            at release{" "}
            <Mono>
              <ReleaseDate release={result.to_release} variant="aside" />
            </Mono>
          </span>
        </Stage>
      </ol>
    </nav>
  );
}

/** The match in the Read card by its parts' titles (the card is a link: no control inside it). */
function ReadMatch({ match }: { match: string }) {
  const vocabulary = useVocabulary();
  return (
    <>
      {matchParts(vocabulary, match)
        .map((p) => titleOf(vocabulary, p.role === "prefix" ? "matchPrefixes" : "matchSteps", p.code))
        .join(", ")}
    </>
  );
}

/** The answer's record (its Record tab): the facts it was asked and answered with, the server's time on it, and how
 *  it was reached, stage by stage. */
export function AnswerRecord({
  result,
  description,
  requestedDatabase,
  serverTiming,
  context,
  anatomy,
  names,
  model,
}: {
  result: ConversionResult;
  description: GraphDescription;
  requestedDatabase: string | null;
  serverTiming: string | null;
  context: IdContext;
  anatomy: Anatomy;
  names: AssemblyNames;
  model: PathModel;
}) {
  const asked = requestedDatabase ?? "ensembl_gene";
  const links = { read: null, walked: null, decided: null, answered: null };
  return (
    <>
      <Facts description={description} serverTiming={serverTiming} context={context} />
      <AnatomyStrip anatomy={anatomy} names={names} links={links} database={asked} result={result} model={model} />
    </>
  );
}
