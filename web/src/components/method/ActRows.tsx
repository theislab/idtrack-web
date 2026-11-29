// What stays one press away under an act of Method's play, as three rows: "This act up close" (the act's own figure
// on the answer drawn: the steps of a match as a ladder, the walk's steps with Ensembl's scores, every bridge the
// search considered, the criteria between the best answer and the runner-up, the fan into the database asked), "How it
// works" (the act in a paragraph, linked to its section of IDTrack's documentation) and "Its terms" (its codes with
// their meanings, every word of meaning IDTrack's: the api's vocabulary, `GET /api/v1/vocabulary`, or IDTrack's
// documentation at the pinned commit, src/generated/idtrack_docs.json).
import type { ReactNode } from "react";
import docs from "../../generated/idtrack_docs.json";
import type { ConversionResult } from "../../api/types";
import { docsPage } from "../../lib/links";
import type { Stage } from "../../lib/method/cases";
import { actsOf, bridgeOf } from "../../lib/method/play";
import { firstSentence, readerText } from "../../lib/method/readerText";
import { pythonFloat } from "../../lib/numbers";
import { ensemblSteps } from "../../lib/path/steps";
import { firstWords } from "../../lib/values";
import { spaced, type Vocabulary } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { ReleaseDefinition } from "../ReleaseDate";
import { Term } from "../ResultParts";
import { Disclosure, Mono, Prose, StatusBadge, TableFrame } from "../ui";
import { Expandable } from "../v2/Expandable";
import { AnswerFigure } from "./AnswerFigure";
import { BridgeChecks } from "./BridgeChecks";
import { HistoryKinds } from "./HistoryKinds";
import { RankFigure } from "./RankFigure";
import { ReadFigure } from "./ReadFigure";

function Meaning({ text }: { text: string | null | undefined }) {
  if (!text) return <span className="muted">The API gives no meaning for this code.</span>;
  return <Prose text={text} />;
}

/** Every term of a list with its meaning in IDTrack's full words, the code as IDTrack writes it: one press away. */
function FullWords({
  entries,
  summary = "In IDTrack's full words",
}: {
  entries: [string, string | null | undefined][];
  summary?: string;
}) {
  return (
    <Disclosure summary={summary}>
      <dl className="method-terms method-terms--full">
        {entries.map(([code, meaning]) => (
          <div key={code}>
            <dt>
              {spaced(code)} <code className="mono">{code}</code>
            </dt>
            <dd>
              <Meaning text={meaning} />
            </dd>
          </div>
        ))}
      </dl>
    </Disclosure>
  );
}

/** A list of terms, each a code in words (IDTrack's meaning and the code on a press) and the first sentence of its
 *  meaning read for a person (lib/method/readerText.ts); the list flows in balanced columns, and every meaning in
 *  IDTrack's full words is one press away. */
function TermList({
  title,
  entries,
  status = false,
}: {
  title: string;
  entries: [string, string | null | undefined][];
  status?: boolean;
}) {
  return (
    <div className="method-termlist">
      <h4 className="method-sub">{title}</h4>
      <dl className="method-terms">
        {entries.map(([code, meaning]) => (
          <div key={code}>
            <dt>{status ? <StatusBadge status={code} /> : <Term code={code} meaning={meaning} />}</dt>
            <dd>{meaning ? <Prose text={readerText(firstSentence(meaning))} /> : <Meaning text={meaning} />}</dd>
          </div>
        ))}
      </dl>
      <FullWords entries={entries} />
    </div>
  );
}

/** The terms of an act: its lists, and their sources at the end. */
function Glossary({ children }: { children: ReactNode }) {
  return (
    <div className="method-glossary">
      {children}
      <p className="method-source">
        Meanings: <span className="mono">GET /api/v1/vocabulary</span> (IDTrack&apos;s own tables; the statuses in the
        API&apos;s words, marked by it as such), and IDTrack&apos;s documentation,{" "}
        <a href={docsPage("concepts.html")}>How IDTrack Answers</a> and{" "}
        <a href={docsPage("reading.html")}>How an Identifier Is Read</a>.
      </p>
    </div>
  );
}

/** IDTrack's limitation on places across an assembly change (its section's anchor in the documentation). */
const PLACES_LIMITATION = "places-across-an-assembly-change";

/** Where the bridge of the answer joins two genes whose places IDTrack cannot compare (their assemblies have no
 *  published mapping), the answer rests on the shared id and the chromosomes' names alone: said, in IDTrack's words,
 *  with its limitation. */
function BridgePlaces({ result }: { result: ConversionResult }) {
  const bridge = bridgeOf(result, actsOf(result));
  const limitation = docs.limitations.items.find((l) => l.anchor === PLACES_LIMITATION);
  if (!bridge?.places || bridge.places === "same_place" || !limitation) return null;
  return (
    <p className="method-caveat" role="note">
      <strong>Places not compared.</strong> This bridge joins genes on two assemblies ({spaced(bridge.places)}), so
      their places are not compared; in IDTrack&apos;s words:{" "}
      <Prose text={limitation.paragraphs[0] ?? limitation.lead} />{" "}
      <a href={`${docs.limitations.source.replace(/#.*$/, "")}#${limitation.anchor}`}>{limitation.title}</a>
    </p>
  );
}

/** The walk's steps of Ensembl's history on the answer drawn, each in Ensembl's direction, with its score as the api
 *  sent it, and the best answer's score (their product). */
function WalkSteps({ result }: { result: ConversionResult }) {
  const acts = actsOf(result);
  const indexOf = (s: unknown) => result.path?.steps.indexOf(s as never) ?? -1;
  const steps = ensemblSteps(result).filter((e) => e.step.kind === "history" || e.step.kind === "self_loop");
  const best = result.candidates.find((c) => c.best);
  if (!steps.length) return <p className="muted">The best path takes no step of Ensembl&apos;s history.</p>;
  return (
    <>
      <TableFrame label="The steps of Ensembl's history on the best path">
        <table className="table walk-steps">
          <thead>
            <tr>
              <th scope="col">Releases</th>
              <th scope="col">Earlier id</th>
              <th scope="col">Later id</th>
              <th scope="col">Kind</th>
              <th scope="col" className="num">
                Ensembl&apos;s score
              </th>
            </tr>
          </thead>
          <tbody>
            {steps.map((e, i) => (
              <tr key={i}>
                <td className="mono">
                  {e.old ?? "—"}→{e.new ?? "—"}
                </td>
                <td>
                  <Mono>{e.earlier ?? "—"}</Mono>
                </td>
                <td>
                  <Mono>{e.later}</Mono>
                </td>
                <td>
                  {spaced(e.step.reason)}
                  {e.backward ? ", walked backward" : ""}
                  {acts.bridge.includes(indexOf(e.step)) ? ", after the bridge" : ""}
                </td>
                <td className="num mono">{e.step.weight === null ? "none" : pythonFloat(e.step.weight)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      {best ? (
        <p className="small">
          The best answer&apos;s score, the product of the scores on its path: <Mono>{pythonFloat(best.score)}</Mono>.
        </p>
      ) : null}
    </>
  );
}

/** The act's own figure on the answer drawn. */
function UpClose({ act, result }: { act: Stage; result: ConversionResult }) {
  switch (act) {
    case "read":
      return <ReadFigure result={result} />;
    case "walk":
      return <WalkSteps result={result} />;
    case "bridge":
      return (
        <>
          <BridgePlaces result={result} />
          <BridgeChecks result={result} />
        </>
      );
    case "rank":
      return <RankFigure result={result} />;
    case "answer":
      return <AnswerFigure result={result} />;
  }
}

/** Each act in a paragraph, and its section of IDTrack's documentation. */
const HOW: Record<Stage, { docs: string; text: ReactNode }> = {
  read: {
    docs: docsPage("reading.html#reading-matching"),
    text: (
      <>
        Before anything is looked up, the typed string is read as a person who pasted it meant it: where it is read (the
        starting release), what is cleaned from it, how it is matched against the identifiers of the graph. The steps of
        a match are tried in IDTrack&apos;s order, each on names, then on synonyms, before the next; the match a result
        names is the step that matched, after the prefixes that applied. <ReleaseDefinition />
      </>
    ),
  },
  walk: {
    docs: docsPage("concepts.html#concept-history"),
    text: (
      <>
        From the gene an identifier names at the starting release (its entry gene), the search follows Ensembl&apos;s
        history forward or backward to the target release. Each history step is a version event of Ensembl. In
        IDTrack&apos;s words: <Prose text={docs.mappingScore.text} />
      </>
    ),
  },
  bridge: {
    docs: docsPage("concepts.html#concept-bridges"),
    text: (
      <>
        No record of Ensembl states a bridge: it is IDTrack&apos;s inference that one gene became the other, so it is
        taken only where the identifier is evidence of that. With the path, a result lists every bridge the search
        considered, allowed or refused, with its rule.
      </>
    ),
  },
  rank: {
    docs: docsPage("concepts.html#concept-ranking"),
    text: (
      <>
        The search returns every candidate it reached: a gene at the target release and its target. The candidates are
        ranked by the criteria in this order; the first criterion in which two candidates differ decides between them,
        and a result names the one that put the best answer before the runner-up. Nothing is chosen by position or by
        hash order.
      </>
    ),
  },
  answer: {
    docs: docsPage("concepts.html#concept-statuses"),
    text: (
      <>
        With a target database the answer is first a gene: the genes are ranked as Ensembl genes, and a target is an id
        that the database attaches at the target release to a gene of that best answer, through the gene itself or its
        transcripts and translations. Where no gene of the best answer has one, the result is the genes themselves,
        never an id of a lower-ranked gene.
      </>
    ),
  },
};

/** The criteria in the order they decide, each in IDTrack's full words with the fields it compares. */
function Criteria({ v }: { v: Vocabulary }) {
  return (
    <div className="method-termlist">
      <h4 className="method-sub">The criteria, in the order they decide</h4>
      <ol
        className="method-terms method-terms--full method-criteria"
        aria-label="The criteria, in the order they decide"
      >
        {v.criteria.map((c) => (
          <li key={c.code}>
            <code className="mono method-criteria__code">{c.code}</code>
            <span className="method-criteria__meaning">
              <Meaning text={c.meaning} />
            </span>
            {c.fields.length ? (
              <span className="method-criteria__fields">
                Compares {c.fields.map((f) => firstWords(f)).join("; then ")}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Each act's terms. */
function Terms({ act, v }: { act: Stage; v: Vocabulary }) {
  const rules = [...v.bridgeRules.entries()];
  switch (act) {
    case "read":
      return (
        <Glossary>
          <FullWords entries={[...v.matchSteps.entries()]} summary="The steps of a match, in IDTrack's full words" />
          <div className="method-columns">
            <TermList title="Prefixes of a match" entries={[...v.matchPrefixes.entries()]} />
            <TermList title="Other readings, reported beside the answer" entries={[...v.readingReasons.entries()]} />
          </div>
        </Glossary>
      );
    case "walk":
      return (
        <Glossary>
          <HistoryKinds v={v} />
          <FullWords
            entries={[
              "new_version",
              "replaced",
              "split",
              "merge",
              "split_and_merge",
              "self_loop",
              "mitochondrial_genome",
            ].map((code) => [code, v.stepReasons.get(code)])}
            summary="Each kind of step in IDTrack's full words"
          />
          <TermList
            title="Where the later gene lies, for a step between two genes"
            entries={[...v.placeRelations.entries()]}
          />
        </Glossary>
      );
    case "bridge":
      return (
        <Glossary>
          <div className="method-columns">
            <TermList
              title="The two steps of a bridge"
              entries={["bridge_near", "bridge_far"].map((code) => [code, v.stepReasons.get(code)])}
            />
            <TermList
              title="Allowed when"
              entries={rules.filter(([, r]) => r.taken).map(([code, r]) => [code, r.meaning])}
            />
            <TermList
              title="Refused when"
              entries={rules.filter(([, r]) => !r.taken).map(([code, r]) => [code, r.meaning])}
            />
          </div>
        </Glossary>
      );
    case "rank":
      return (
        <Glossary>
          <Criteria v={v} />
        </Glossary>
      );
    case "answer":
      return (
        <Glossary>
          <div className="method-columns">
            <TermList
              title="The last step of a path"
              entries={["identity", "final", "final_other_release"].map((code) => [code, v.stepReasons.get(code)])}
            />
            <TermList title="Every result has one status" entries={[...v.statuses.entries()]} status />
          </div>
        </Glossary>
      );
  }
}

/** The three rows under an act. */
export function ActRows({ act, result }: { act: Stage; result: ConversionResult | null }) {
  const v = useVocabulary();
  const how = HOW[act];
  return (
    <div className="act__rows">
      <Expandable summary="This act up close" className="act__row">
        {result ? <UpClose act={act} result={result} /> : <p className="muted">The answer is being read.</p>}
      </Expandable>
      <Expandable summary="How it works" className="act__row">
        <p className="act__how">{how.text}</p>
        <a className="method-panel__docs" href={how.docs}>
          This stage in IDTrack&apos;s documentation
        </a>
      </Expandable>
      <Expandable summary="Its terms" className="act__row">
        <Terms act={act} v={v} />
      </Expandable>
    </div>
  );
}
