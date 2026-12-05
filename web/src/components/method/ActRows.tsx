// What stays one press away under an act of Method's play, as three rows: "This act up close" (the act's own figure
// on the answer drawn: the steps of a match as a ladder, the walk's steps with Ensembl's scores, every bridge the
// search considered, the kinds of statement and what each says of the answer, the fan into the database asked), "How
// it works" (the act in a paragraph, linked to its section of IDTrack's documentation) and "Its terms" (its codes with
// their titles and meanings, every word of them IDTrack's: the api's vocabulary, `GET /api/v1/vocabulary`, or
// IDTrack's documentation at the pinned commit, src/generated/idtrack_docs.json).
import type { ReactNode } from "react";
import docs from "../../generated/idtrack_docs.json";
import type { ConversionResult } from "../../api/types";
import { docsPage } from "../../lib/links";
import type { Stage } from "../../lib/method/cases";
import { actsOf, bridgeOf } from "../../lib/method/play";
import { pythonFloat } from "../../lib/numbers";
import { ensemblSteps } from "../../lib/path/steps";
import { titleOf, type Term, type TermTable, type Vocabulary } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { ReleaseDefinition } from "../ReleaseDate";
import { Mono, Prose, StatusBadge, TableFrame } from "../ui";
import { Expandable } from "../v2/Expandable";
import { AnswerFigure } from "./AnswerFigure";
import { BridgeChecks } from "./BridgeChecks";
import { HistoryKinds } from "./HistoryKinds";
import { DecideFigure } from "./DecideFigure";
import { ReadFigure } from "./ReadFigure";

function Meaning({ text }: { text: string | null | undefined }) {
  if (!text) return <span className="muted">The API gives no meaning for this code.</span>;
  return <Prose text={text} />;
}

/** A list of terms, flat: each a code by its title with the code as IDTrack writes it, and its meaning in IDTrack's
 *  full words; the list flows in balanced columns. Nothing opens further inside an act's row. */
function TermList({
  title,
  v,
  table,
  codes,
  status = false,
}: {
  title: string;
  v: Vocabulary;
  table: TermTable;
  /** The codes listed, in order (all of the table's, in IDTrack's order, where not given). */
  codes?: readonly string[];
  status?: boolean;
}) {
  const entries: [string, Term | undefined][] = (codes ?? [...v[table].keys()]).map((code) => [
    code,
    v[table].get(code),
  ]);
  return (
    <div className="method-termlist">
      <h4 className="method-sub">{title}</h4>
      <dl className="method-terms">
        {entries.map(([code, term]) => (
          <div key={code}>
            <dt>
              {status ? <StatusBadge status={code} /> : titleOf(v, table, code)} <code className="mono">{code}</code>
            </dt>
            <dd>
              <Meaning text={term?.meaning} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The terms of an act: its lists, and their sources at the end. */
function Glossary({ children }: { children: ReactNode }) {
  return (
    <div className="method-glossary">
      {children}
      <p className="method-source">
        Titles and meanings: <span className="mono">GET /api/v1/vocabulary</span> (IDTrack&apos;s own tables), and
        IDTrack&apos;s documentation,{" "}
        <a href={docsPage("concepts.html")}>
          How IDTrack Answers<span aria-hidden="true">&nbsp;↗</span>
        </a>{" "}
        and{" "}
        <a href={docsPage("reading.html")}>
          How an Identifier Is Read<span aria-hidden="true">&nbsp;↗</span>
        </a>
        .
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
  const v = useVocabulary();
  if (bridge?.places !== "other_assemblies" || !limitation) return null;
  return (
    <p className="method-caveat" role="note">
      <strong>Places not compared.</strong> This link joins genes on two assemblies (
      {titleOf(v, "placeRelations", bridge.places)}), so their places are not compared; in IDTrack&apos;s words:{" "}
      <Prose text={limitation.paragraphs[0] ?? limitation.lead} />{" "}
      <a href={`${docs.limitations.source.replace(/#.*$/, "")}#${limitation.anchor}`}>
        {limitation.title}
        <span aria-hidden="true">&nbsp;↗</span>
      </a>
    </p>
  );
}

/** The walk's steps of Ensembl's history on the answer drawn, each in Ensembl's direction, with its score as the api
 *  sent it (a score orders the genes of a tie and chooses nothing). */
function WalkSteps({ result }: { result: ConversionResult }) {
  const v = useVocabulary();
  const acts = actsOf(result);
  const indexOf = (s: unknown) => result.path?.steps.indexOf(s as never) ?? -1;
  const steps = ensemblSteps(result).filter((e) => e.step.kind === "history" || e.step.kind === "self_loop");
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
                  {titleOf(v, "stepReasons", e.step.reason)}
                  {e.backward ? ", walked backward" : ""}
                  {acts.link.includes(indexOf(e.step)) ? ", after the link" : ""}
                </td>
                <td className="num mono">{e.step.weight === null ? "none" : pythonFloat(e.step.weight)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </>
  );
}

/** The act's own figure on the answer drawn. */
function UpClose({ act, result, href }: { act: Stage; result: ConversionResult; href: string | null }) {
  switch (act) {
    case "read":
      return <ReadFigure result={result} />;
    case "walk":
      return <WalkSteps result={result} />;
    case "link":
      return (
        <>
          <BridgePlaces result={result} />
          <BridgeChecks result={result} href={href} />
        </>
      );
    case "decide":
      return <DecideFigure result={result} />;
    case "answer":
      return <AnswerFigure result={result} href={href} />;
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
  link: {
    docs: docsPage("concepts.html#concept-bridges"),
    text: (
      <>
        Where no kind of statement names a gene at the target release, the search may pass from that gene to another
        through an identifier the two genes carried one after the other: a link through a shared identifier, which
        IDTrack&apos;s pages call a bridge. No record of Ensembl states it: it is IDTrack&apos;s inference that one gene
        became the other, so it is taken only where the identifier is evidence of that. With the path, a result lists
        every link the search considered, allowed or refused, with its rule.
      </>
    ),
  },
  decide: {
    docs: docsPage("concepts.html#concept-ranking"),
    text: (
      <>
        At the target release, kinds of statement are read as rows of evidence: Ensembl&apos;s record of the gene, the
        content (the genes that hold the most of its transcripts), the place (the gene at the identical place), and the
        records of other databases, which travel with the answer and decide nothing. The answer comes from the first
        kind that names a gene, in that order; where it names several, the answer is a tie of them, and Ensembl&apos;s
        scores only order the listing. A kind below it that names only other genes changes nothing and marks the answer
        contested. Where every kind is silent, a link through a shared identifier is the last kind. A result names what
        decided it, what Ensembl&apos;s record alone gives, and how many independent origins agree.
      </>
    ),
  },
  answer: {
    docs: docsPage("concepts.html#concept-statuses"),
    text: (
      <>
        With a target database the answer is first a gene, decided as an Ensembl gene, and a target is an id that the
        database attaches at the target release to a gene of that answer, through the gene itself or its transcripts and
        translations. The database asked for does not change the decision. Where no gene of the answer has one, the
        result is the genes themselves, never an id of another gene.
      </>
    ),
  },
};

/** Each act's terms. */
function Terms({ act, v }: { act: Stage; v: Vocabulary }) {
  const rules = [...v.sharedIdentifierRules.keys()];
  switch (act) {
    case "read":
      return (
        <Glossary>
          <TermList title="The steps of a match, in the order IDTrack tries them" v={v} table="matchSteps" />
          <div className="method-columns">
            <TermList title="Prefixes of a match" v={v} table="matchPrefixes" />
            <TermList title="Other readings, reported beside the answer" v={v} table="readingReasons" />
          </div>
        </Glossary>
      );
    case "walk":
      return (
        <Glossary>
          <HistoryKinds v={v} />
          <TermList
            title="Each kind of step, in IDTrack's words"
            v={v}
            table="stepReasons"
            codes={[
              "new_version",
              "replaced",
              "split",
              "merge",
              "split_and_merge",
              "self_loop",
              "mitochondrial_genome",
            ]}
          />
          <TermList title="Where the later gene lies, for a step between two genes" v={v} table="placeRelations" />
        </Glossary>
      );
    case "link":
      return (
        <Glossary>
          <div className="method-columns">
            <TermList
              title="The two steps of a link through a shared identifier"
              v={v}
              table="stepReasons"
              codes={["shared_identifier_out", "shared_identifier_in"]}
            />
            <TermList
              title="Allowed when"
              v={v}
              table="sharedIdentifierRules"
              codes={rules.filter((code) => v.takenRules.has(code))}
            />
            <TermList
              title="Refused when"
              v={v}
              table="sharedIdentifierRules"
              codes={rules.filter((code) => !v.takenRules.has(code))}
            />
          </div>
        </Glossary>
      );
    case "decide":
      return (
        <Glossary>
          <TermList title="The kinds of statement, in the order they speak" v={v} table="statements" />
          <div className="method-columns">
            <TermList title="What decided an answer" v={v} table="decidedBy" />
            <TermList title="How many independent origins agree" v={v} table="agreements" />
          </div>
        </Glossary>
      );
    case "answer":
      return (
        <Glossary>
          <div className="method-columns">
            <TermList
              title="The last step of a path"
              v={v}
              table="stepReasons"
              codes={["identity", "final", "final_other_release"]}
            />
            <TermList title="Every result has one status" v={v} table="statuses" status />
          </div>
        </Glossary>
      );
  }
}

/** The three rows under an act. */
export function ActRows({
  act,
  result,
  href,
}: {
  act: Stage;
  result: ConversionResult | null;
  /** The answer drawn on the Convert page. */
  href: string | null;
}) {
  const v = useVocabulary();
  const how = HOW[act];
  return (
    <div className="act__rows">
      <Expandable summary="This act up close" className="act__row">
        {result ? (
          <UpClose act={act} result={result} href={href} />
        ) : (
          <p className="muted">The answer is being read.</p>
        )}
      </Expandable>
      <Expandable summary="How it works" className="act__row">
        <p className="act__how">{how.text}</p>
        <a className="method-panel__docs" href={how.docs}>
          This stage in IDTrack&apos;s documentation
          <span aria-hidden="true">&nbsp;↗</span>
        </a>
      </Expandable>
      <Expandable summary="Its terms" className="act__row">
        <Terms act={act} v={v} />
      </Expandable>
    </div>
  );
}
