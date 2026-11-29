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
import { useRequest, waitsToRetry } from "../lib/useRequest";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { Button, Mono } from "./ui";
import { ReleaseDate } from "./ReleaseDate";
import { Toggletip } from "./Toggletip";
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
  return <InferenceLine description={description} request={request} results={results} actions={actions} />;
}

/** The releases the rows were read at, as a run ("67 to 115"), from the answer. */
function readRange(results: readonly ConversionResult[]): string | null {
  const read = results.flatMap((r) => (r.graph_id !== null && r.from_release !== null ? [r.from_release] : []));
  if (!read.length) return null;
  const low = Math.min(...read);
  const high = Math.max(...read);
  return low === high ? String(low) : `${String(low)} to ${String(high)}`;
}

/** A list converted without a release: what the source inference of the list gives. */
function InferenceLine({
  description,
  request,
  results,
  actions,
}: {
  description: GraphDescription;
  request: Required<BatchRequest>;
  results: readonly ConversionResult[];
  actions: ListLineActions;
}) {
  const organism = description.organism;
  const limits = useLimits();
  const bound = limits?.batch_max ?? request.identifiers.length;
  const sent = useMemo(() => [...new Set(request.identifiers)].slice(0, bound), [request.identifiers, bound]);
  const answer = useRequest(`${organism}|source-inference|${sent.join("\n")}`, (signal) =>
    afterWait(() => api.sourceInference(organism, { identifiers: sent, mode: "release" }, signal), signal),
  );
  if (answer.state === "failed")
    return (
      <p className="list-release list-release--inference">
        IDTrack&rsquo;s source inference of the list could not be asked.{" "}
        <Button variant="quiet" className="list-release__press" onClick={answer.retry}>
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
  const range = readRange(results);
  const explanation = (
    <InferenceCard
      inference={inference}
      range={range}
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
      {reading.tied ? (
        <>
          Your list fits <Mono>{bandWords(maxima)}</Mono> alike.{" "}
        </>
      ) : (
        <>
          Your list looks like release{" "}
          <Mono>
            <ReleaseDate release={reading.release} variant="quiet" />
          </Mono>
          .{" "}
        </>
      )}
      <HoverCard
        trigger={`Read it at ${String(reading.release)}`}
        triggerClassName="list-release__press"
        className="list-release__card"
        onPress={() => {
          actions.onReadAt(inferredOf(inference, reading.release, answer.answer.requestId));
        }}
      >
        {explanation}
      </HoverCard>
    </p>
  );
}

/** Why the list is read where it is, and what reading it at the inferred release changes. */
function InferenceCard({
  inference,
  range,
  reading,
  requestId,
  partial,
}: {
  inference: ReleaseInference;
  range: string | null;
  reading: { release: number; tied: boolean } | null;
  requestId: string | null;
  partial: number | null;
}) {
  const maxima = maximaOf(inference);
  const most = inference.counts.get(maxima[0] ?? -1) ?? 0;
  return (
    <span className="list-release__card-text">
      <span>
        Without a release, each row is read at the latest release where its identifier exists
        {range ? (
          <>
            {" "}
            (here <Mono>{range}</Mono>)
          </>
        ) : null}
        : a string is what it means then (IDTrack&rsquo;s limitation &ldquo;Without a release, a string is what it means
        today&rdquo;).
      </span>{" "}
      <span>
        IDTrack&rsquo;s source inference finds <Mono>{groupedInteger(most)}</Mono> of the list&rsquo;s{" "}
        <Mono>{groupedInteger(inference.identifiers)}</Mono> known identifiers at{" "}
        {maxima.length > 1 ? (
          <>
            each of releases <Mono>{bandWords(maxima)}</Mono>
          </>
        ) : (
          <>
            release <Mono>{maxima[0]}</Mono>
          </>
        )}
        {inference.band.length > 1 ? (
          <>
            ; it cannot tell releases <Mono>{bandWords(inference.band)}</Mono> apart
          </>
        ) : null}
        {inference.margin !== null ? (
          <>
            , and the best release outside them finds <Mono>{groupedInteger(inference.margin)}</Mono> fewer
          </>
        ) : (
          <>, and no release outside them finds any of it</>
        )}
        {inference.notFound ? (
          <>
            {" "}
            (<Mono>{groupedInteger(inference.notFound)}</Mono> not found)
          </>
        ) : null}
        .
      </span>{" "}
      {reading ? (
        <span>
          A press reads the list at <Mono>{reading.release}</Mono>
          {reading.tied ? ", the first of the releases that find the most" : ""}: old symbols are read as they were
          named then. Where you know the release of the list&rsquo;s annotation, give that one in the setting.
        </span>
      ) : (
        <span>
          No release is likelier than another, so none is offered and each row is read at its own release. Where you
          know the release of the list&rsquo;s annotation, give it in the setting.
        </span>
      )}{" "}
      <span className="muted">
        {partial !== null ? (
          <>Read from the first {groupedInteger(partial)} distinct identifiers (the server&rsquo;s bound). </>
        ) : null}
        <Mono>POST …/source-inference</Mono>
        {requestId ? (
          <>
            , request <Mono>{requestId}</Mono>
          </>
        ) : null}
        .
      </span>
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
        ? "as many answers need care as before"
        : `${groupedInteger(Math.abs(change.before - change.after))} ${change.after < change.before ? "fewer" : "more"} answer${Math.abs(change.before - change.after) === 1 ? "" : "s"} ${Math.abs(change.before - change.after) === 1 ? "needs" : "need"} care`;
  return (
    <p className="list-release list-release--trace">
      Read at <Mono>{inferred.release}</Mono>, the release the list looks like
      {changeWords ? <>: {changeWords}</> : null}.{" "}
      <HoverCard
        trigger="Read each at its own release"
        triggerClassName="list-release__press"
        className="list-release__card"
        onPress={actions.onReadEach}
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
            {inferred.request_id ? (
              <>
                {" "}
                (request <Mono>{inferred.request_id}</Mono>)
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
          </span>{" "}
          <span>A press reads each identifier at its own release again, the latest where it exists.</span>
        </span>
      </HoverCard>
    </p>
  );
}

/** Ask, and once more after the wait a refusal names (a server's allowance of searches at once is small, and the
 *  answer's own requests share it). */
async function afterWait<T>(ask: () => Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof ApiError) || !waitsToRetry(error) || (error.retryAfter ?? 0) > 120) throw error;
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(resolve, (error.retryAfter ?? 0) * 1000);
      signal.addEventListener("abort", () => {
        window.clearTimeout(timer);
        reject(new DOMException("Cancelled.", "AbortError"));
      });
    });
    return ask();
  }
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
  const others = organisms.filter((o) => o.organism !== organism);
  const key = others.length
    ? `${organism}|elsewhere|${others.map((o) => o.organism).join(",")}|${missing.join("\n")}`
    : null;
  // One graph after another (a server allows a client few searches at once); a graph that could not be asked leaves the
  // answer unknown, never "not found there".
  const answer = useRequest(key, async (signal) => {
    const found: { organism: string; found: number }[] = [];
    for (const other of others) {
      try {
        const reply = await afterWait(
          () => api.sourceInference(other.organism, { identifiers: missing, mode: "release" }, signal),
          signal,
        );
        found.push({ organism: other.organism, found: reply.data.inference.identifiers });
      } catch (error) {
        // A graph that holds none of them refuses the inference: it finds none.
        if (!(error instanceof ApiError && error.body.code === "unknown_identifier")) throw error;
        found.push({ organism: other.organism, found: 0 });
      }
    }
    return { data: found, raw: "", requestId: null, serverTiming: null };
  });
  if (key === null) return null;
  if (answer.state === "failed")
    return (
      <p className="list-release list-release--elsewhere">
        The server&rsquo;s other graphs could not be asked about the identifiers not found here.{" "}
        <Button variant="quiet" className="list-release__press" onClick={answer.retry}>
          Ask again
        </Button>
      </p>
    );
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
    <Toggletip
      className="batch-figure-head__parts"
      label={`Asked in ${String(parts.length)} requests: how`}
      tip={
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
    >
      in {parts.length} requests
    </Toggletip>
  );
}
