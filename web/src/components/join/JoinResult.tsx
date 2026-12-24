// The answer of a join: the genes both lists hold and what an exact join finds of them in one sentence, what is taken
// along, the plate on which each gene goes over from the one list to the other, the ways of joining compared under it, and
// the line that signs it, with the sentence for a methods section. Lists converted in parts have the same but the ways,
// which only IDTrack's report compares.
import { useMemo } from "react";
import type { GraphDescription } from "../../api/types";
import { joinCall } from "../../lib/api/calls";
import { databaseLabel } from "../../lib/databases";
import { withAlso } from "../../lib/join/also";
import { untoldSentences, withAtDate, withTenures } from "../../lib/join/atDate";
import { besideWords, withBeside } from "../../lib/join/beside";
import type { AskedJoin } from "../../lib/join/form";
import type { JoinMade } from "../../lib/join/files";
import { bankOf, listReading, readOf } from "../../lib/join/dates";
import { joinAuthorsPart, joinMethodsText } from "../../lib/join/methods";
import { joinPairs, type Side } from "../../lib/join/pairs";
import { readRequest } from "../../lib/join/report";
import type { JoinAnswer } from "../../lib/join/run";
import {
  copiedWords,
  manyPairsWords,
  resultWords,
  setApartWords,
  tiedWords,
  unpairedIn,
  unpairedWords,
} from "../../lib/join/words";
import { useOrganisms } from "../../lib/organisms";
import type { ReleaseRange } from "../../lib/values";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { ApiCall } from "../api/ApiCall";
import { Signature } from "../Signature";
import { Button, Mono } from "../ui";
import { Expandable } from "../v2/Expandable";
import { Bridge } from "./Bridge";
import { OtherReading } from "./OtherReading";
import { JoinTakeAway } from "./JoinTakeAway";
import { KeptHere, NotTold } from "./NotTold";
import { WaysFigure } from "./WaysFigure";
import "../../styles/join.css";

/** Why the ways of joining are not compared of lists converted in parts. */
const IN_PARTS = {
  long: "These lists are longer than one request joins, so they were converted in parts, and the ways of joining are not compared. The Python package compares them:",
  much: "These lists were too much for one request, so they were converted in parts, and the ways of joining are not compared. Read each list at one release to compare them, or use the Python package:",
  chosen:
    "Genes are chosen in the ties of these lists, so each was converted by itself, and the ways of joining are not compared. The Python package compares them, without what was chosen:",
  numbers:
    "These lists hold numbers of genes, as HGNC gives them, so each was converted by itself, and the ways of joining are not compared. The Python package compares them for lists of symbols or gene IDs:",
};

export function JoinResult({
  description,
  asked,
  answer,
  at,
  arriving,
  link,
  onAdd,
  onReadAt,
  onAgain,
  onEdit,
}: {
  description: GraphDescription;
  asked: AskedJoin;
  answer: JoinAnswer;
  /** When it came (ISO 8601). */
  at: string;
  /** It has just come, and is not one the page was come back to. */
  arriving: boolean;
  /** The join as the part of an address after its `#`. */
  link: () => Promise<string>;
  /** Opens the form with a place for another list. */
  onAdd: () => void;
  /** Joins again, a list read at the releases it fits. */
  onReadAt: (side: Side, range: ReleaseRange) => void;
  /** Joins again as it was asked. */
  onAgain: () => void;
  /** Opens the form again. */
  onEdit: () => void;
}) {
  const { organism } = description;
  const { request, dates: found, own, besides } = asked;
  const whole = answer.made === "whole" ? answer.answer : null;
  const joined = useMemo(
    () =>
      answer.made === "whole"
        ? joinPairs(
            withAlso(withAtDate(withBeside(answer.answer.data.join, besides), answer.atDate), answer.also),
            withTenures(answer.answer.data.each_identifier, answer.tenures),
            answer.references ?? undefined,
          )
        : joinPairs(withBeside(answer.rows, besides), answer.each, answer.references ?? undefined),
    [answer, besides],
  );
  const { summary } = answer.made === "whole" ? answer.answer.data.join : answer.rows;
  const fits = useMemo(() => ({ a: found.a?.range ?? null, b: found.b?.range ?? null }), [found]);
  const { head, wrong } = resultWords(joined);
  const { to_database: database, to_release: to } = summary;
  const target = database === null || database === "ensembl_gene" ? "" : ` as ${databaseLabel(database)}`;
  const { version } = useOrganisms();
  const { dates } = useReleaseDates();
  const digest =
    (answer.made === "whole" ? answer.answer.data.join.provenance.graph_digest : answer.digest) ??
    description.content_digest;
  const unpaired = unpairedIn(joined, answer.references !== null);
  const made = useMemo((): JoinMade => {
    const read = (side: Side) => {
      const { range, dating } = listReading(summary, side);
      return { range: readOf(bankOf(range, fits[side], to)), dated: dating !== null, fits: fits[side] };
    };
    return {
      organism,
      read: { a: read("a"), b: read("b") },
      to,
      database,
      version,
      site: window.location.origin,
      digest,
      unpaired,
      at,
    };
  }, [organism, summary, fits, to, database, version, digest, unpaired, at]);
  const cite = useMemo(
    () => ({ sentence: joinMethodsText(joined, { ...made, dates }), note: joinAuthorsPart(joined) }),
    [joined, made, dates],
  );
  const untold = [
    ...untoldSentences(joined, {
      followed: answer.followed,
      also: answer.made === "parts" || answer.also !== null,
    }),
    unpairedWords(unpaired),
  ].filter((said) => said !== null);
  const quiet = [
    `Both lists are converted to release ${String(to)}${target}.`,
    besideWords(besides),
    copiedWords(joined),
    tiedWords(joined),
    manyPairsWords(joined),
    setApartWords(joined),
  ];
  return (
    <>
      <header className="page-head join-head">
        <h1 id="join-summary" tabIndex={-1}>
          {head}
        </h1>
        {wrong === null ? null : <p className="lede">{wrong}</p>}
        <OtherReading asked={asked} joined={joined} to={to} description={description} onReadAt={onReadAt} />
        {untold.length ? <NotTold said={untold} onAgain={onAgain} /> : null}
        <p className="join-head__quiet">{quiet.filter(Boolean).join(" ")}</p>
      </header>
      <div className="join-do">
        <JoinTakeAway
          made={made}
          joined={joined}
          own={own}
          whole={whole ? { request, answer: whole } : null}
          link={link}
        />
        <KeptHere />
        <span className="join-do__apart" />
        {whole ? <ApiCall request={joinCall(organism, readRequest(request, whole.data.join.summary))} /> : null}
        <Button onClick={onAdd}>Add a list</Button>
        <Button onClick={onEdit}>Edit</Button>
      </div>
      <h2 className="visually-hidden">The genes of the two lists, a line each</h2>
      <Bridge
        joined={joined}
        drawn={answer.made === "whole" ? null : answer.drawn}
        fits={fits}
        summary={summary}
        description={description}
        arriving={arriving}
      />
      {whole ? (
        <Expandable summary="What each way of joining finds" className="join-ways-fold">
          <WaysFigure
            summary={whole.data.join.summary}
            copied={joined.genes.copied > 0}
            beside={besides.a !== null || besides.b !== null}
          />
        </Expandable>
      ) : (
        <p className="join-ways-left">
          {answer.made === "parts" ? IN_PARTS[answer.why] : null}{" "}
          <Mono>
            idtrack join {organism} a.txt b.txt --to-release {to}
          </Mono>
        </p>
      )}
      <Signature description={description} day={new Date(at)} cite={cite} />
    </>
  );
}
