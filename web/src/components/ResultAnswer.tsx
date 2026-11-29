// The verdict of a result: what IDTrack answered, how sure it is and why, in the result's own words; its actions (copy
// the answer or its link, cite it in a drawer, and under "More" the answer as a file, its provenance, the api's
// request); and, for the answer's Record tab, the facts and the anatomy (read, walked, ranked, answered).
//
// The verdict keeps its shape whatever the answer's size: the query, the arrow of releases, the answer and the status
// stand together on the first screen. An answer of many targets reads as the genes they are ids of (each gene at
// display size with its symbol, its first targets in small type, "and N more" on request), never as a wall of ids.
// Under the status, the cautions a reader must weigh (`Evidence`; the notes are on the Evidence tab), then what the
// string meant at other releases with a way to read it there.
import { KeyGlyph } from "./figure/KeyGlyph";
import { setKeysOpen, useKeysOpen } from "./figure/keyState";
import { FigureLegend } from "./figure/Legend";
import { pathKeyOf } from "./path/key";
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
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
import {
  cautionCount,
  evidenceHrefs,
  limitationAt,
  LIMITATION_OF,
  type EvidenceAsk,
  type EvidenceMark,
} from "../lib/evidence";
import { docsPage } from "../lib/links";
import { bestWords, noTargetOf, NOT_HELD_WORDS, notHeldScheme, type NoTarget } from "../lib/noTarget";
import { looksLikeSpreadsheetDate } from "../lib/batchList";
import { groupedInteger } from "../lib/numbers";
import { commonName, organismName } from "../lib/organismNames";
import type { PathModel } from "../lib/pathModel";
import { assemblyText, stableId, type AssemblyNames } from "../lib/pathReading";
import { href } from "../lib/router";
import { parseServerTiming } from "../lib/serverTiming";
import { spaced, statusTitle } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { readerText, statusTone } from "../lib/resultWords";
import { askOtherGraphs, type OtherGraphsAnswer } from "../lib/otherGraphs";
import { WayOn } from "./Evidence";
import { ReleaseDate } from "./ReleaseDate";
import { lowerFirst, verdictOrder } from "../lib/evidenceWords";
import {
  answerDatabaseLabel,
  cautionsWords,
  eventCount,
  noConversionHeadline,
  pathEvents,
  statusGlyph,
  threadSentence,
} from "../lib/answerWords";
import { litProps, useLit } from "../lib/lit";
import { lineageOf } from "../lib/path/lineage";
import { PathSketch } from "./figure/PathSketch";
import { useWidth } from "./figure/useWidth";
import { PlainId, SymbolOf, type IdContext } from "./Identifier";
import { idWays } from "./idWays";
import { Reasons, Term } from "./ResultParts";
import { Drawer } from "./v2/Drawer";
import { usePhone } from "../lib/usePhone";
import { answerFileName, kindsText, MATCH_WORDS, pinnedLink, shortDigest } from "../lib/answerLinks";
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

/** The reasons a result gives that its evidence marks do not already say, each in words first. */
const SAID_BY_EVIDENCE = new Set(["read_at_another_release"]);

function ReasonNotes({ result }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  const codes = result.reasons.filter((code) => !SAID_BY_EVIDENCE.has(code));
  if (!codes.length) return null;
  return (
    <ul className="answer__notes">
      {codes.map((code) => {
        const meaning = vocabulary.reasons.get(code);
        return (
          <li key={code}>
            {meaning ? <Prose text={meaning} /> : spaced(code)} <code className="answer__note-code mono">{code}</code>
          </li>
        );
      })}
    </ul>
  );
}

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
 *  answer's gene (its ways on; the identifiers of the page are plain text), Copy (the answer, a link to it), Save (the
 *  API's answer as sent, its provenance, the API's answer opened in a new tab) and Cite (the drawer). On a phone Edit
 *  and the menu are one press, "⋯", one flat list. */
function Actions({
  result,
  apiUrl,
  description,
  raw,
  requestId,
  serverTiming,
  receivedAt,
  onCite,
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
  onCite: () => void;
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
            note="to this conversion, with its target release and graph"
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
            Its provenance<span className="answer__more-note">the server, the graph and the request, JSON</span>
          </button>
          {apiUrl && !phone ? (
            <a className="answer__more-item" href={apiUrl} target="_blank" rel="noreferrer">
              The API&apos;s answer, opened ↗<span className="answer__more-note">its request, in a new tab</span>
            </a>
          ) : null}
        </>,
      )}
      {group(
        "Cite",
        <button
          type="button"
          className="answer__more-item"
          aria-haspopup="dialog"
          onClick={() => {
            close();
            onCite();
          }}
        >
          Cite this conversion
          <span className="answer__more-note">IDTrack&apos;s citation and a sentence for a methods section</span>
        </button>,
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
            ? "This answer: edit, where to go on from it, copy, save and cite it"
            : "This answer: where to go on from it, copy, save and cite it"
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
                  <PlainId id={target} strong className="answer__id" />
                </LitId>
              </h3>
              <p className="answer__gene">
                {target !== group.gene ? (
                  <>
                    gene <PlainId id={group.gene} />{" "}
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
              <PlainId id={group.gene} strong className="answer__id" />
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

/** "; its path holds 3 of Ensembl's splits and merges" (several), "; its path holds Ensembl's split at 60 → 61" (one),
 *  or nothing (`own`: as a sentence of its own). */
function EventsClause({ model, own = false }: { model: PathModel; own?: boolean }) {
  const events = pathEvents(model);
  if (!events.length) return null;
  // Several events are said by their kinds and the releases they span (each one is in the path in words); one is
  // said with the releases it joins.
  const counted = eventCount(model);
  if (counted && counted.count > 1) {
    // The releases they span stand in the drawing under the verdict (and each in the path in words).
    return (
      <>
        {own ? " Its" : "; its"} path holds <Mono>{counted.count}</Mono> of {counted.kinds}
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

/** The status in a sentence that fits the answer: one gene's every id, the best of several candidates or the one
 *  answer, each with Ensembl's events on its path; or idtrack's meaning of the status. */
function StatusSentence({ result, model, database }: { result: ConversionResult; model: PathModel; database: string }) {
  const vocabulary = useVocabulary();
  const bests = result.candidates.filter((c) => c.best);
  const genes = [...new Set(bests.map((c) => c.gene))];
  const targets = new Set(bests.map((c) => c.target)).size;
  if (genes.length === 1 && targets > 1 && !result.no_target) {
    const gene = genes[0] ?? "";
    return (
      <span className="answer__status-text">
        Every best target is an id of one gene, <PlainId id={gene} />: IDTrack converts at the level of the gene, so the
        answer in {database} is every id that gene carries at release <Mono>{result.to_release}</Mono>, not the
        counterpart of{" "}
        <Mono>
          <bdi>{result.query_id}</bdi>
        </Mono>{" "}
        alone
        <EventsClause model={model} />.
      </span>
    );
  }
  // A tie of genes in one sentence about this answer: the criteria and the vocabulary's meaning of a tie stand on
  // the Decision tab.
  if (result.tie && genes.length > 1 && !result.no_target) {
    return (
      <span className="answer__status-text">
        These <Mono>{groupedInteger(genes.length)}</Mono> genes are equal on every criterion IDTrack applies;{" "}
        {genes.length === 2 ? "both" : "all"} are the best answer.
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
  const meaning = vocabulary.statuses.get(result.status);
  return meaning ? (
    <span className="answer__status-text">
      <Prose text={readerText(meaning)} />
      {bests.length ? <EventsClause model={model} own /> : null}
    </span>
  ) : null;
}

/** The cautions of the answer, each on one line of the verdict as its one sentence that says what is doubtful and why
 *  (the api's `line`; a caution changes how the answer may be used: it never folds), then its way on where it has one.
 *  What it rests on (the answer's own text, this site's reading of the class, the limitation of IDTrack's documentation
 *  it falls under) is written out on the Evidence tab. Where another gene than the best answer may be the gene meant,
 *  its line says so first, with the conversion that answers the doubt. */
function CautionLines({
  marks,
  askHref,
  readAtHref,
}: {
  marks: readonly EvidenceMark[];
  askHref: (ask: EvidenceAsk) => string;
  readAtHref: (release: number) => string;
}) {
  if (!marks.length) return null;
  return (
    <ul className="answer__cautions" aria-label="Cautions to weigh">
      {verdictOrder(marks).map((mark) => (
        <li
          key={`${mark.kind}|${mark.label}`}
          className={`answer__caution${mark.alert ? " answer__caution--alert" : ""}`}
        >
          <CautionGlyph />
          <span className="answer__caution-words">
            {mark.alert ? (
              <>
                <strong>Another gene may be the one meant:</strong> <Prose text={lowerFirst(mark.line)} />
              </>
            ) : (
              <Prose text={mark.line} />
            )}
            <WayOn mark={mark} askHref={askHref} readAtHref={readAtHref} />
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
          <a href={docsPage("harmonization.html")} target="_blank" rel="noreferrer">
            Harmonizing<span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </span>
      </Fold>
    </div>
  );
}

/** idtrack's citation with the version that answered, and a sentence for a methods section that states this run. */
function CiteBlock({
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
  const bridges = bridgesAllowed(apiUrl);
  const sentence = known
    ? methodsSentence({
        result,
        description,
        version: known,
        database,
        bridges,
        date: new Date().toISOString().slice(0, 10),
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
/** The miniature's legend, while the Keys stand open: exactly the marks the miniature draws, at its scale. */
function ThreadLegend({ result, id }: { result: ConversionResult; id: string }) {
  const open = useKeysOpen();
  const entries = useMemo(() => (open ? pathKeyOf([result], "mini") : []), [open, result]);
  if (!open || !entries.length) return null;
  return (
    <div
      id={id}
      role="region"
      aria-label="Key of the path in miniature"
      className="plate__legend answer__thread-legend"
    >
      <FigureLegend entries={entries} label="Key of the path in miniature" />
    </div>
  );
}

function VerdictThread({
  result,
  path,
  legendId,
}: {
  result: ConversionResult;
  path: PathModel;
  /** The id of the miniature's legend (under the verdict's head, `ThreadLegend`). */
  legendId: string;
}) {
  const keyOpen = useKeysOpen();
  const phone = usePhone();
  const { ref, width } = useWidth<HTMLDivElement>(THREAD_W);
  const model = lineageOf(result);
  const travels = model !== null && model.first !== model.last;
  const fromNote =
    result.from_release === null
      ? null
      : result.from_release_fallback
        ? `${result.from_release_given ?? ""} given`
        : result.from_release_inferred
          ? "inferred"
          : null;
  // A mark, not a control: its knots named for a screen reader; the plate's Key below names its glyphs.
  const sentence = travels ? threadSentence(path) : null;
  const back = result.from_release !== null && result.to_release < result.from_release;
  const readAt = (
    <>
      {result.from_release ?? "—"}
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
      ) : (
        <span className="answer__arrow-line" aria-hidden="true" />
      )}
      {travels ? (
        // Under the miniature each end's release, in the order of time as the thread runs (a walk back in time ends
        // at its left): the release read with its note, and the release answered.
        <span className="answer__arrow-text answer__arrow-text--ends mono">
          <span className="visually-hidden">
            Read at release {result.from_release ?? "—"}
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
          {result.from_release ?? "—"}
          {fromNote ? <span className="answer__arrow-note">, {fromNote}</span> : null}
          <span aria-hidden="true"> → </span>
          <span className="visually-hidden">, answered at release </span>
          {result.to_release}
        </span>
      )}
      {travels ? (
        // The miniature's Key, first on its own line under it: its legend opens under the verdict's head, in the flow.
        <button
          type="button"
          className="plate__key answer__thread-key"
          aria-expanded={keyOpen}
          aria-controls={keyOpen ? legendId : undefined}
          aria-label="Key of the path in miniature"
          onClick={() => {
            setKeysOpen(!keyOpen);
          }}
        >
          <KeyGlyph />
          Key
        </button>
      ) : null}
    </div>
  );
}

/** The verdict's count of cautions after its status, after a quiet dot ("· ▲ 1 caution"), or "no caution" in plain
 *  text. */
function CautionCount({ cautions }: { cautions: number }) {
  return (
    <span className="answer__caution-count">
      <span className="answer__dot" aria-hidden="true">
        ·
      </span>{" "}
      {cautions ? (
        <>
          <CautionGlyph /> {cautionsWords(cautions)}
        </>
      ) : (
        "no caution"
      )}
    </span>
  );
}

/** The caution's glyph, as the evidence marks draw it (a small triangle: a shape, never colour alone). */
function CautionGlyph() {
  return (
    <svg
      className="evidence__glyph evidence__glyph--caution"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <path d="M5 0.8 L9.4 9 L0.6 9 Z" />
    </svg>
  );
}

/** The way on from a link of idtrack's documentation on limitations. */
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

/** The other genes a result without an id in the database asked for reached, ranked below: idtrack takes the target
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
        ranked below; IDTrack takes the target from the best answer only, so{" "}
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
  const given = result.from_release_given ?? result.from_release;
  return (
    <>
      {base && base !== result.query_id ? (
        <p className="answer__next">
          <Link
            to={convertHref(organism, {
              ...plainConversion(base),
              fromRelease: given,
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
      {result.status === "no_conversion" ? <RetiredLife result={result} description={description} /> : null}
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

/** Whether the conversion allowed bridges, read from the API's address it was asked with (`allow_bridges`). */
function bridgesAllowed(apiUrl: string | null): boolean {
  return new URL(apiUrl ?? "/", "http://page.invalid").searchParams.get("allow_bridges") !== "false";
}

/** Without an id of the database asked for the best answer, its one line where the graph holds one at other releases
 *  (the API's note `target_at_other_releases`, its `line`), with its way on. */
function OtherReleasesLine({
  marks,
  askHref,
  readAtHref,
}: {
  marks: readonly EvidenceMark[];
  askHref: (ask: EvidenceAsk) => string;
  readAtHref: (release: number) => string;
}) {
  const mark = marks.find((m) => m.kind === "target_at_other_releases");
  if (!mark) return null;
  return (
    <p className="answer__sentence">
      <span className="answer__status-text">
        <Prose text={mark.line} />
        <WayOn mark={mark} askHref={askHref} readAtHref={readAtHref} />
      </span>
    </p>
  );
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
  const reason = result.reason;
  const reasonMeaning = reason ? vocabulary.reasons.get(reason) : null;
  const asked = requestedDatabase ?? "ensembl_gene";
  const cautions = cautionCount(marks);
  // A tie of the ids of one gene is no doubt about the gene (idtrack calls it a tie: one gene, several targets): it
  // is not drawn in the colour of a tie between genes.
  const oneGene = result.tie && new Set(bests.map((c) => c.gene)).size === 1;
  const tone = oneGene ? "ok" : statusTone(result.status);
  const shownTone = tone === "ok" && cautions ? "caution" : tone;
  const [citing, setCiting] = useState(false);
  // On a phone Edit and the menu are one press ("⋯") at the head's right end.
  const phone = usePhone();
  const citeId = `${answerFileName(result, organism)}-cite`;
  const absent = noTargetOf(result);
  const codes = result.reasons.length ? result.reasons : reason ? [reason] : [];
  const { askHref, readAtHref } = evidenceHrefs(organism, result, requestedDatabase);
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
  const threadLegendId = `${useId().replace(/:/g, "")}-thread-key`;
  const arrow = <VerdictThread result={result} path={model} legendId={threadLegendId} />;
  const label = (word: string) => (
    <p className="answer__label">
      {word} · {answerDatabaseLabel(asked, databaseLabel)}
    </p>
  );
  // The status as a glyph and its word, then the cautions counted: "● Converted · 1 caution". A converted answer is
  // ink; the warning ink is for a tie of genes or a missing target, the danger ink for an error.
  const status = (
    <div className={`answer__codes answer__codes--${shownTone} ${oneGene ? "answer__codes--one-gene" : ""}`}>
      <span className={`answer__status answer__status--${statusGlyph(result.status, oneGene)}`}>
        <StatusMark kind={statusGlyph(result.status, oneGene)} />
        {statusTitle(result.status)}
      </span>
      {tone === "ok" || (cautions > 0 && bests.length > 0 && !result.no_target) ? (
        <CautionCount cautions={cautions} />
      ) : null}
      {codes.length && !bests.length ? <Reasons codes={codes} /> : null}
    </div>
  );
  // Without an answer, the headline says the reason in IDTrack's words: the status's meaning would say it again.
  const sentence = bests.length ? (
    <p className="answer__sentence">
      <StatusSentence result={result} model={model} database={databaseLabel(asked)} />
    </p>
  ) : null;
  // Only the cautions stand with the verdict, each on its line (a caution changes how the answer may be used); the
  // notes are on the answer's Evidence tab.
  const cautionLines = (
    <CautionLines marks={marks.filter((m) => m.tone === "caution")} askHref={askHref} readAtHref={readAtHref} />
  );
  const actions = (
    <Actions
      result={result}
      apiUrl={apiUrl}
      description={description}
      raw={raw}
      requestId={requestId}
      serverTiming={serverTiming}
      receivedAt={receivedAt}
      onCite={() => {
        setCiting((v) => !v);
      }}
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
      <ThreadLegend result={result} id={threadLegendId} />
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
                  <PlainId id={gene} strong />
                  {i < absent.best.length - 1 ? ", " : ""}
                </span>
              ))}
              <span className="muted">, {absent.best.length > 1 ? "Ensembl genes" : "an Ensembl gene"}</span>
            </p>
          </>,
        )}
        {status}
        <OtherReleasesLine marks={marks} askHref={askHref} readAtHref={readAtHref} />
        {cautionLines}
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
              {result.status === "no_conversion" ? (
                noConversionHeadline(result.to_release, bridgesAllowed(apiUrl))
              ) : (
                <>
                  No answer:{" "}
                  {reasonMeaning ? (
                    <Prose text={readerText(reasonMeaning).replace(/^The identifier/, "the identifier")} />
                  ) : (
                    `${statusTitle(result.status).toLowerCase()}.`
                  )}
                </>
              )}
            </p>
          </>,
        )}
        {status}
        {sentence}
        {cautionLines}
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
        {cautionLines}
        <ReasonNotes result={result} />
      </>
    );
  }

  return (
    <section className={`answer-panel answer-panel--${shownTone}`} id={id} aria-labelledby={`${id}-title`}>
      {/* The verdict's heading is for the document's outline and a screen reader: the answer itself is its title. Its
          name carries the status and the cautions counted, as the status line says them. */}
      <h2 id={`${id}-title`} className="visually-hidden">
        The answer: {statusTitle(result.status)}
        {cautions ? `, ${cautionsWords(cautions)}` : ""}
      </h2>
      <div className="answer">
        {tour}
        <div className="answer__body" inert={stale}>
          {body}
        </div>
      </div>
      <Drawer
        open={citing}
        onClose={() => {
          setCiting(false);
        }}
        title="Cite this conversion"
        subtitle="IDTrack's citation, and a sentence for a methods section"
      >
        <CiteBlock
          id={citeId}
          result={result}
          description={description}
          database={databaseLabel(asked)}
          apiUrl={apiUrl}
        />
      </Drawer>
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

/** The Walked card: the best path's steps and its events, its kinds of step, handoffs and the bridges considered, each
 *  a line (nothing in it opens), whether it walked backward and its assemblies. */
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
  const events = eventCount(model);
  const history = walked.byReason.filter((r) => ["history", "event"].includes(r.hue)).length > 0;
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
                , <Mono>{events.count}</Mono> of them {events.kinds}
              </span>
            ) : null}
          </span>
          <span className="anatomy__line">
            {history
              ? kindsText(walked.byReason)
              : `no history step: read through databases at release ${span?.[0] ?? result.to_release}`}
          </span>
          {walked.handoffs ? (
            <span className="anatomy__line">
              {walked.handoffs} handoff{walked.handoffs === 1 ? "" : "s"} between assemblies
            </span>
          ) : null}
          <span className="anatomy__line">
            {walked.bridgesTaken + walked.bridgesRefused
              ? noAnswer && walked.bridgesTaken
                ? `bridges considered: ${walked.bridgesTaken} allowed, none leading to a gene at release ${result.to_release}; ${walked.bridgesRefused} refused`
                : `bridges considered: ${walked.bridgesTaken} allowed, ${walked.bridgesRefused} refused`
              : "no bridge considered"}
            {walked.refused ? ` · ${walked.refused} history step${walked.refused === 1 ? "" : "s"} refused` : ""}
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
  const { read, walked, ranked, answered } = anatomy;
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
                at release{" "}
                <Mono>{read.release === null ? "—" : <ReleaseDate release={read.release} variant="aside" />}</Mono>
                {read.fallback ? `, ${read.given ?? ""} given` : read.inferred ? ", inferred" : ", as given"}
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
        <Stage name="Ranked" to={links.ranked}>
          <span className="anatomy__main">
            <Mono>{groupedInteger(ranked.candidates)}</Mono> candidate{ranked.candidates === 1 ? "" : "s"}
          </span>
          {ranked.decidedBy ? (
            <span className="anatomy__line">
              decided by <strong>{spaced(ranked.decidedBy)}</strong>
              {ranked.position ? `, criterion ${ranked.position} of ${ranked.criteria}` : ""}
            </span>
          ) : ranked.candidates === 1 ? (
            <span className="anatomy__line">nothing to decide</span>
          ) : null}
          {ranked.tie ? (
            <span className="anatomy__line">
              {ranked.bestGenes > 1
                ? `${groupedInteger(ranked.best)} equal best: a tie of ${groupedInteger(ranked.bestGenes)} genes`
                : `${groupedInteger(ranked.best)} equal best, all ids of one gene`}
            </span>
          ) : null}
          {ranked.position && ranked.position > 1 ? (
            <span className="anatomy__line anatomy__line--quiet">
              {ranked.position - 1} criteri{ranked.position - 1 === 1 ? "on" : "a"} compared equal before it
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

/** The match in the Read card in words (the card is a link: no control inside it). */
function ReadMatch({ match }: { match: string }) {
  return (
    <>
      {match
        .split(":")
        .map((p) => MATCH_WORDS[p] ?? spaced(p))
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
  const links = { read: null, walked: null, ranked: null, answered: null };
  return (
    <>
      <Facts description={description} serverTiming={serverTiming} context={context} />
      <AnatomyStrip anatomy={anatomy} names={names} links={links} database={asked} result={result} model={model} />
    </>
  );
}
