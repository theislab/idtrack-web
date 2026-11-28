// A stage of the method seen on a real answer of this server. Every stage's case is the answer of the showcase of the
// graph in view chosen by the stage's stated rule (lib/method/cases.ts, `showcaseCase`: the showcase is asked when the
// panel comes into view); where that showcase holds none, the stage's documented case is converted instead (with the
// path, as the Convert page asks it) and a line above the figure names the graph it is from. The head names the query
// and opens it on the Convert page; the answer, its line and the figure the stage gives stand in the body, whose height
// is held while the answer comes (styles/method.css, by stage), so nothing above or beside it moves; the caption says
// its claim and the rest on a press, with the rule and the endpoint. A server that does not hold the graph a
// documented case was checked on shows no case rather than a claim nobody checked, in a place as tall as the case's.
import { useId, type ReactNode } from "react";
import { api } from "../../api/client";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { apiAddress, apiQuery, caseHref, caseQueryOf } from "../../lib/home/links";
import type { CaseQuery } from "../../lib/home/cases";
import { CASE_RULES, holdsStage, showcaseCase, stageCase, type Stage } from "../../lib/method/cases";
import { commonName, organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useShowcase } from "../../lib/showcase";
import { useInView } from "../../lib/useInView";
import { useVocabulary } from "../../lib/vocabularyContext";
import { useRequest } from "../../lib/useRequest";
import { databaseLabel } from "../../lib/databases";
import { Button, Link, Mono } from "../ui";
import { CaptionMore } from "../v2/CaptionMore";

export interface StageFigureProps {
  result: ConversionResult;
  graph: GraphDescription;
}

/** The answer a stage draws: its query, the graph, and the state of its answer. */
interface Asked {
  query: CaseQuery | null;
  result: ConversionResult | null;
  failed: { message: string; retry: () => void } | null;
  /** Where the case comes from: the showcase of the graph in view, or the stage's documented case. */
  from: "showcase" | "documented" | null;
  /** The showcase was read and holds no answer of the stage, and no documented case of it is held either. */
  none?: boolean;
}

/** The stage's case from the showcase of the graph in view (asked once the panel is in view): undefined while it is
 *  read (and, for the stages whose rule reads IDTrack's orders, while the vocabulary is), null where it holds none. */
function useShowcaseCase(stage: Stage, organism: string | null, seen: boolean): Asked | null | undefined {
  const showcase = useShowcase(seen ? organism : null);
  const vocabulary = useVocabulary();
  if (!organism) return null;
  if (showcase.state === "failed")
    return {
      query: null,
      result: null,
      from: "showcase",
      failed: { message: showcase.error.message, retry: showcase.retry },
    };
  if (showcase.state !== "done" || vocabulary.state === "loading") return undefined;
  const found = showcaseCase(stage, showcase.answer.data, vocabulary);
  return found
    ? { query: caseQueryOf(organism, found.query), result: found.result, failed: null, from: "showcase" }
    : null;
}

/** The stage's documented case, converted once the panel is in view and only where the showcase holds none
 *  (`wanted`). */
function useDocumented(stage: Stage, digests: ReadonlyMap<string, string | null>, wanted: boolean): Asked {
  const chosen = wanted ? stageCase(stage, digests) : null;
  const key = chosen ? `method|${JSON.stringify(chosen.query)}` : null;
  const answer = useRequest(key, (signal, fresh) => {
    // The key is null, and nothing is asked, without a case.
    if (!chosen) throw new Error("No case of this stage on this server.");
    return api.convert(chosen.query.organism, apiQuery(chosen.query), { signal, fresh });
  });
  if (!chosen) return { query: null, result: null, failed: null, from: null, none: wanted };
  if (answer.state === "failed")
    return {
      query: chosen.query,
      result: null,
      from: "documented",
      failed: { message: answer.error.message, retry: answer.retry },
    };
  return {
    query: chosen.query,
    result: answer.state === "done" ? answer.answer.data : null,
    failed: null,
    from: "documented",
  };
}

/** The case a stage draws: the showcase's, else the documented one. */
function useStageCase(
  stage: Stage,
  organism: string | null,
  digests: ReadonlyMap<string, string | null>,
): Asked & {
  ref: ReturnType<typeof useInView>["ref"];
} {
  const { ref, seen } = useInView();
  const fromShowcase = useShowcaseCase(stage, organism, seen);
  const documented = useDocumented(stage, digests, seen && fromShowcase === null);
  if (fromShowcase === undefined) return { query: null, result: null, failed: null, from: null, ref };
  return { ...(fromShowcase ?? documented), ref };
}

/** The answer's line: what the query is answered by, at which release (a tie said as one). */
function AnswerLine({ result, readAt }: { result: ConversionResult; readAt: boolean }) {
  const best = result.candidates.find((c) => c.best) ?? null;
  const targets = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
  const genes = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.gene))];
  if (!best) return null;
  return (
    <p className="stage-case__answer">
      {readAt ? (
        <span className="stage-case__at">
          read at release <Mono>{result.from_release ?? "—"}</Mono>{" "}
        </span>
      ) : null}
      <span className="stage-case__arrow" aria-hidden="true">
        →{" "}
      </span>
      {targets.length > 1 ? (
        // A tie is never said as one answer: the count of equal best ids, and of whose gene they are.
        <>
          <span className="visually-hidden"> answered by </span>
          {targets.length} {genes.length === 1 ? "ids of " : `ids of ${genes.length} genes, equal best`}
          {genes.length === 1 ? <Mono strong>{genes[0]}</Mono> : null}
        </>
      ) : (
        <>
          <span className="visually-hidden"> converted to </span>
          <Mono strong>{best.target}</Mono>
        </>
      )}
      <span className="stage-case__at">
        {" "}
        at release <Mono>{result.to_release}</Mono>
        {result.final_database !== null && result.final_database !== "ensembl_gene" ? (
          <> in {databaseLabel(result.final_database)}</>
        ) : null}
        {targets.length > 1 ? " (a tie)" : null}
      </span>
    </p>
  );
}

/** Where the showcase of the graph in view holds no answer of the stage: one line above the figure naming the graph its
 *  documented case is from. */
function FromElsewhere({ inView, organism }: { inView: string; organism: string }) {
  return (
    <p className="stage-case__elsewhere">
      The showcase of the <em>{organismName(inView)}</em> graph holds no answer of this stage: this is IDTrack&apos;s
      documented case
      {inView === organism ? (
        ""
      ) : (
        <>
          , from the <em>{organismName(organism)}</em> graph
        </>
      )}
      .
    </p>
  );
}

export function StageCase({
  stage,
  claim,
  caption,
  children,
}: {
  stage: Stage;
  /** The caption's claim: what the figure draws, in one sentence (always shown). */
  claim: string;
  /** How to read the figure: the rest of its caption, one press away. */
  caption: ReactNode;
  children: (props: StageFigureProps) => ReactNode;
}) {
  const { organisms, current } = useOrganisms();
  const digests = new Map(organisms.map((o) => [o.organism, o.content_digest]));
  const headId = useId();
  const inView = current?.organism ?? null;
  const asked = useStageCase(stage, inView, digests);
  const { ref } = asked;
  // The case's graph once it is known; until then the graph in view, whose showcase is asked first.
  const organism = asked.query?.organism ?? inView;
  const graph = organisms.find((o) => o.organism === organism) ?? null;
  // Before the server's graphs are known (the page's frame, drawn before its code runs), the figure's place is held as
  // tall as it will be while its answer comes, so the page does not move when it arrives.
  if (!organisms.length || !graph)
    return (
      // Its caption's claim stands as it will, so the figure keeps its height when the graph is known.
      <figure className={`stage-case stage-case--${stage}`} ref={ref} aria-hidden="true" inert>
        <div className="stage-case__head">
          <p className="stage-case__query">
            <span className="stage-case__pending">A real answer</span>
          </p>
        </div>
        <div className="stage-case__body stage-case__body--waiting" />
        <figcaption className="stage-case__caption fig-caption">
          <CaptionMore lead={claim}>{caption}</CaptionMore>
        </figcaption>
      </figure>
    );
  // Neither the showcase of the graph in view nor a graph this server holds with the documented case's digest gives a
  // case: no case is drawn rather than a claim nobody checked; the figure's place stays as tall as it was held.
  if (asked.none)
    return (
      <figure className={`stage-case stage-case--${stage}`} ref={ref}>
        <div className="stage-case__body stage-case__body--waiting">
          <p className="stage-case__failed">
            The showcase of the <em>{organismName(inView ?? graph.organism)}</em> graph holds no answer of this stage,
            and this server does not hold the graph its documented case was checked on (by its content digest), so no
            case is drawn here; the stage is described above and its terms below.
          </p>
        </div>
      </figure>
    );
  const result = asked.result;
  // An answer that no longer shows what the stage is drawn for (another graph under the same digest cannot be; a
  // changed engine can) is not drawn as if it did.
  const holds = result ? holdsStage(stage, result) : null;
  const q = asked.query;
  return (
    <figure className={`stage-case stage-case--${stage}`} ref={ref} aria-labelledby={headId}>
      <div className="stage-case__head">
        <p className="stage-case__query" id={headId}>
          {q ? (
            // The query is the way to its answer: one link, named by what it shows first.
            <Link to={caseHref(q)} className="stage-case__open">
              <Mono strong>{q.identifier}</Mono>
              <span className="visually-hidden">: open this answer on the Convert page</span>
            </Link>
          ) : (
            <span className="stage-case__pending">A real answer</span>
          )}
          <span className="stage-case__at">
            {" "}
            · <em>{organismName(graph.organism)}</em>
            {commonName(graph.organism) ? ` (${commonName(graph.organism) ?? ""})` : ""}
          </span>
        </p>
      </div>
      <div className={`stage-case__body${result && holds ? "" : " stage-case__body--waiting"}`}>
        {asked.failed ? (
          <p className="stage-case__failed">
            The server did not answer this case: {asked.failed.message}{" "}
            <Button variant="quiet" onClick={asked.failed.retry}>
              Try again
            </Button>
          </p>
        ) : result && holds === false ? (
          <p className="stage-case__failed">
            This server&apos;s answer no longer shows what this stage is drawn for; it is not drawn here.
          </p>
        ) : result ? (
          <>
            {asked.from === "documented" && inView ? <FromElsewhere inView={inView} organism={graph.organism} /> : null}
            {/* The reading stage draws the release read itself. */}
            <AnswerLine result={result} readAt={stage !== "read"} />
            {children({ result, graph })}
          </>
        ) : (
          <p className="stage-case__loading" aria-hidden="true">
            Asking the server…
          </p>
        )}
      </div>
      <figcaption className="stage-case__caption fig-caption">
        <CaptionMore lead={claim}>
          {caption}{" "}
          {asked.from === "documented"
            ? "The case is IDTrack's documented case of this stage, since the showcase of the graph in view holds none."
            : `The case is, ${CASE_RULES[stage]}.`}{" "}
          The answer this server gave when the panel came into view. Source:{" "}
          <span className="mono stage-case__source">
            GET {asked.from === "documented" && q ? apiAddress(q) : `/api/v1/organisms/${graph.organism}/showcase`}
          </span>
        </CaptionMore>
      </figcaption>
    </figure>
  );
}
