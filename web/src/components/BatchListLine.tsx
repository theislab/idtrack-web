// One quiet line under the head of a list's answer, in a place held from the answer's first frame (so nothing moves
// when what it says arrives). It says the one thing about the list as a whole that a reader most needs next:
//
// - read at the release IDTrack's source inference gave the list: that it was, what changed, and the press back to
//   each identifier at its own release;
// - at least half of it not found here: whether another graph this server holds finds most of what was not found
//   (one source inference a graph, as a single answer asks the other graphs), with a link that converts the list
//   there; IDTrack converts within one organism, never across species;
// - ten or more different identifiers converted without a release: what the source inference of the list gives, in
//   plain words, its press (where the list dates itself) explained in its hover card.
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { BatchRequest, ConversionResult, GraphDescription } from "../api/types";
import {
  bandWords,
  inferredOf,
  listLineMode,
  readInference,
  readingOf,
  maximaOf,
  type ListLineActions,
  type ReleaseInference,
} from "../lib/batchInference";
import type { BatchSource, InferredRelease } from "../lib/batchExport";
import { BATCH_CONVERT_DRAFT } from "../lib/batchList";
import type { PartAnswer } from "../lib/batchRun";
import { batchRows, summaryOf } from "../lib/batchTable";
import { writeDraft } from "../lib/drafts";
import { groupedInteger } from "../lib/numbers";
import { commonName, organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { href, navigate } from "../lib/router";
import { heldSummary, refusalWords, useHeldReads } from "../lib/heldReads";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { Button, Mono } from "./ui";
import { ReleaseDate } from "./ReleaseDate";
import { HoverCard } from "./v2/HoverCard";

export function ListLine({
  description,
  request,
  results,
  source,
  actions,
}: {
  description: GraphDescription;
  request: Required<BatchRequest>;
  results: readonly ConversionResult[];
  source: BatchSource | null;
  actions: ListLineActions | undefined;
}) {
  const mode = actions ? listLineMode(request, results, source) : null;
  if (!actions || mode === null) return null;
  if (mode === "trace" && source?.inferred)
    return <TraceLine inferred={source.inferred} results={results} actions={actions} />;
  if (mode === "elsewhere") return <ElsewhereLine description={description} request={request} results={results} />;
  return <InferenceLine description={description} request={request} actions={actions} />;
}

/** A list converted without a release: what the source inference of the list gives. */
function InferenceLine({
  description,
  request,
  actions,
}: {
  description: GraphDescription;
  request: Required<BatchRequest>;
  actions: ListLineActions;
}) {
  const organism = description.organism;
  const limits = useLimits();
  const bound = limits?.batch_max ?? request.identifiers.length;
  const sent = useMemo(() => [...new Set(request.identifiers)].slice(0, bound), [request.identifiers, bound]);
  // A held read (lib/heldReads.ts), in turn with the list's other reads: a refusal is waited out once, then stated.
  const reads = useMemo(
    () => [
      {
        key: `${organism}|source-inference|${sent.join("\n")}`,
        ask: (signal: AbortSignal) => api.sourceInference(organism, { identifiers: sent, mode: "release" }, signal),
      },
    ],
    [organism, sent],
  );
  const held = useHeldReads(reads);
  const answer = held.states[0] ?? { state: "queued" };
  if (answer.state === "refused" || answer.state === "stopped")
    return (
      <p className="list-release list-release--inference">
        IDTrack&rsquo;s source inference of the list was not asked
        {answer.state === "refused" ? `: ${refusalWords(answer.error)}` : ""}.{" "}
        <Button className="list-release__button" onClick={held.retry}>
          Ask again
        </Button>
      </p>
    );
  if (answer.state !== "done")
    return (
      <p className="list-release list-release--inference list-release--waiting" aria-busy="true">
        Asking IDTrack where the list comes from…
      </p>
    );
  const inference = readInference(answer.answer.data);
  if (!inference?.band.length) return <p className="list-release list-release--inference" />;
  const reading = readingOf(inference);
  const explanation = (
    <InferenceCard
      inference={inference}
      reading={reading}
      requestId={answer.answer.requestId}
      partial={sent.length < new Set(request.identifiers).size ? sent.length : null}
    />
  );
  if (!reading)
    return (
      <p className="list-release list-release--inference">
        Your list{" "}
        <HoverCard trigger="does not date itself" triggerClassName="list-release__term" className="list-release__card">
          {explanation}
        </HoverCard>
        .
      </p>
    );
  const maxima = maximaOf(inference);
  return (
    <p className="list-release list-release--inference">
      {/* The words that say what the inference found are its hint (pointing and focus); the press is a button of
          its own beside them: nothing both explains on pointing and acts on a press. How each row was read is the
          lead over the table, by IDTrack's rule, once. */}
      Your list{" "}
      <HoverCard
        trigger={reading.tied ? "fits" : "looks like"}
        triggerClassName="list-release__term"
        className="list-release__card"
      >
        {explanation}
      </HoverCard>{" "}
      {reading.tied ? (
        <>
          <Mono>{bandWords(maxima)}</Mono> alike.{" "}
        </>
      ) : (
        <>
          release{" "}
          <Mono>
            <ReleaseDate release={reading.release} variant="quiet" />
          </Mono>
          .{" "}
        </>
      )}
      <Button
        className="list-release__button"
        onClick={() => {
          actions.onReadAt(inferredOf(inference, reading.release, answer.answer.requestId));
        }}
      >
        Read all at {reading.release}
      </Button>
    </p>
  );
}

/** What IDTrack's source inference found (the releases that find the most, the band, the margin) and what the press
 *  changes, in at most 30 words: the rule each row was read by stands over the table, and its limitation in the
 *  hint of From release. */
function InferenceCard({
  inference,
  reading,
  requestId,
  partial,
}: {
  inference: ReleaseInference;
  reading: { release: number; tied: boolean } | null;
  requestId: string | null;
  partial: number | null;
}) {
  const maxima = maximaOf(inference);
  const most = inference.counts.get(maxima[0] ?? -1) ?? 0;
  return (
    <span className="list-release__card-text">
      <span>
        IDTrack&rsquo;s source inference finds <Mono>{groupedInteger(most)}</Mono> of{" "}
        {partial !== null ? (
          <>
            the first <Mono>{groupedInteger(partial)}</Mono> ids at{" "}
          </>
        ) : (
          <>
            <Mono>{groupedInteger(inference.identifiers)}</Mono> known ids at{" "}
          </>
        )}
        <Mono>{maxima.length > 1 ? bandWords(maxima) : maxima[0]}</Mono>; band <Mono>{bandWords(inference.band)}</Mono>,
        margin <Mono>{inference.margin === null ? "none" : groupedInteger(inference.margin)}</Mono>.
      </span>{" "}
      {reading ? (
        <span>
          Read all at{" "}
          <Mono>
            <ReleaseDate release={reading.release} variant="quiet" />
          </Mono>{" "}
          reads old symbols as named then.
        </span>
      ) : (
        <span>No release is likelier than another, so none is offered.</span>
      )}{" "}
      {requestId ? (
        <span className="muted">
          Request <Mono>{requestId}</Mono>
        </span>
      ) : null}
    </span>
  );
}

/** A list read at the release its source inference gave it: that it was, what changed, and the way back. */
function TraceLine({
  inferred,
  results,
  actions,
}: {
  inferred: InferredRelease;
  results: readonly ConversionResult[];
  actions: ListLineActions;
}) {
  const vocabulary = useVocabulary();
  const [change, setChange] = useState<{ before: number; after: number } | null>(null);
  const before = actions.before;
  // Counted after the answer's first frame (it reads every row's evidence), in the place the line holds.
  useEffect(() => {
    if (!before) return;
    const timer = window.setTimeout(() => {
      setChange({
        before: summaryOf(batchRows(before, vocabulary)).care,
        after: summaryOf(batchRows(results, vocabulary)).care,
      });
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [before, results, vocabulary]);
  const elsewhere = results.filter((r) => r.from_release_fallback).map((r) => r.query_id);
  const changeWords =
    change === null
      ? null
      : change.after === change.before
        ? "as many answers with a caution as before"
        : `${groupedInteger(Math.abs(change.before - change.after))} ${change.after < change.before ? "fewer" : "more"} answer${Math.abs(change.before - change.after) === 1 ? "" : "s"} with a caution`;
  return (
    <p className="list-release list-release--trace">
      Read at{" "}
      <HoverCard
        trigger={String(inferred.release)}
        triggerClassName="list-release__term"
        className="list-release__card"
      >
        <span className="list-release__card-text">
          <span>
            Every row is read at <Mono>{inferred.release}</Mono>, the release IDTrack&rsquo;s source inference gave the
            list
            {inferred.band.length > 1 ? (
              <>
                {" "}
                (it cannot tell <Mono>{bandWords(inferred.band)}</Mono> apart)
              </>
            ) : null}
            {elsewhere.length ? (
              <>
                , but for {groupedInteger(elsewhere.length)} identifier{elsewhere.length === 1 ? "" : "s"} the graph
                does not hold there, each read at its own release ({elsewhere.slice(0, 5).join(", ")}
                {elsewhere.length > 5 ? ", …" : ""})
              </>
            ) : null}
            .
          </span>
          {inferred.request_id ? (
            <span className="muted">
              Request <Mono>{inferred.request_id}</Mono>
            </span>
          ) : null}
        </span>
      </HoverCard>
      , the release the list looks like
      {changeWords ? <>: {changeWords}</> : null}.{" "}
      <Button className="list-release__button" onClick={actions.onReadEach}>
        Read each at its own release
      </Button>
    </p>
  );
}

/** A list mostly not found here: whether another graph this server holds finds most of what was not found. */
function ElsewhereLine({
  description,
  request,
  results,
}: {
  description: GraphDescription;
  request: Required<BatchRequest>;
  results: readonly ConversionResult[];
}) {
  const organism = description.organism;
  const { organisms } = useOrganisms();
  const limits = useLimits();
  const bound = limits?.batch_max ?? 1000;
  const missing = useMemo(
    () => [...new Set(results.filter((r) => r.status === "not_found").map((r) => r.query_id))].slice(0, bound),
    [results, bound],
  );
  const others = useMemo(() => organisms.filter((o) => o.organism !== organism), [organisms, organism]);
  const key = others.length
    ? `${organism}|elsewhere|${others.map((o) => o.organism).join(",")}|${missing.join("\n")}`
    : null;
  // One graph after another, each a held read (lib/heldReads.ts, in turn with the list's other reads); a graph that
  // could not be asked leaves the answer unknown, never "not found there".
  const reads = useMemo(
    () =>
      key === null
        ? []
        : others.map((other) => ({
            key: `${other.organism}|source-inference|${missing.join("\n")}`,
            ask: async (signal: AbortSignal) => {
              try {
                const reply = await api.sourceInference(
                  other.organism,
                  { identifiers: missing, mode: "release" },
                  signal,
                );
                return { ...reply, data: reply.data.inference.identifiers };
              } catch (error) {
                // A graph that holds none of them refuses the inference: it finds none.
                if (!(error instanceof ApiError && error.body.code === "unknown_identifier")) throw error;
                return { data: 0, raw: "", requestId: null, serverTiming: null };
              }
            },
          })),
    [key, others, missing],
  );
  const held = useHeldReads(reads);
  if (key === null) return null;
  const summary = heldSummary(held.states);
  if (summary.state === "refused")
    return (
      <p className="list-release list-release--elsewhere">
        The server&rsquo;s other graphs were not asked about the identifiers not found here
        {summary.error ? `: ${refusalWords(summary.error)}` : ""}.{" "}
        <Button className="list-release__button" onClick={held.retry}>
          Ask again
        </Button>
      </p>
    );
  const answer =
    summary.state === "done"
      ? {
          state: "done" as const,
          answer: {
            data: others.map((other, k) => {
              const state = held.states[k];
              return { organism: other.organism, found: state?.state === "done" ? state.answer.data : 0 };
            }),
          },
        }
      : { state: "pending" as const };
  if (answer.state !== "done")
    return (
      <p className="list-release list-release--elsewhere list-release--waiting" aria-busy="true">
        Asking the server&rsquo;s other graphs about the identifiers not found here…
      </p>
    );
  const best = [...answer.answer.data].sort((a, b) => b.found - a.found)[0];
  const m = missing.length;
  if (!best || best.found * 2 <= m)
    return (
      <p className="list-release list-release--elsewhere">
        No other graph this server holds finds most of the <Mono>{groupedInteger(m)}</Mono> identifiers not found here.
      </p>
    );
  const other = organisms.find((o) => o.organism === best.organism);
  const keeps = (database: string | null, list: readonly string[] | undefined) =>
    database && list?.includes(database) ? database : null;
  const to = href("/batch", {
    organism: best.organism,
    from: request.from_release,
    to: request.to_release,
    db: keeps(request.final_database, other?.final_databases),
    from_db: keeps(request.from_database, other?.external_databases),
    bridges: request.allow_bridges ? null : "false",
  });
  return (
    <p className="list-release list-release--elsewhere">
      <Mono>{groupedInteger(best.found)}</Mono> of the <Mono>{groupedInteger(m)}</Mono> not found here are identifiers
      of the <em>{organismName(best.organism)}</em>
      {commonName(best.organism) ? ` (${commonName(best.organism) ?? ""})` : ""} graph:{" "}
      <a
        href={to}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          // The list is the session's; the page of the other graph converts it on arrival, with the setting.
          writeDraft(BATCH_CONVERT_DRAFT, "now");
          navigate(to);
        }}
      >
        convert the list there →
      </a>{" "}
      IDTrack converts within one organism, never across species.
    </p>
  );
}

/** Beside the setting of a list asked in parts: in how many requests, and each request's id. */
export function PartsNote({ parts }: { parts: readonly PartAnswer[] }) {
  const sum = parts.reduce((n, p) => n + p.identifiers, 0);
  return (
    <HoverCard
      triggerClassName="batch-figure-head__parts"
      label={`Asked in ${String(parts.length)} requests: how`}
      trigger={<>in {parts.length} requests</>}
    >
      {
        <span className="toggletip__text">
          The list&rsquo;s <Mono>{groupedInteger(sum)}</Mono> different identifiers are more than one request takes:
          they were asked in <Mono>{parts.length}</Mono> requests, one after another, each name with its copies in one
          (an item with <Mono>-1</Mono>, <Mono>.2</Mono> or <Mono>_3</Mono> appended is read as another item&rsquo;s
          copy only within a request), by one graph, without the paths; a row&rsquo;s path is asked when the row is
          opened. Requests:{" "}
          {parts.map((p, i) => (
            <span key={`${String(i)}-${p.requestId ?? ""}`}>
              {i ? "; " : ""}
              <Mono>{groupedInteger(p.identifiers)}</Mono> identifiers, <Mono>{p.requestId ?? "no id"}</Mono>
            </span>
          ))}
          .
        </span>
      }
    </HoverCard>
  );
}
