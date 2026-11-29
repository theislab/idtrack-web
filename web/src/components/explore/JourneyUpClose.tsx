// One journey up close: the showcase's case of kind `lineage` (a path over every assembly of the graph), drawn by the
// site's one path drawing at its full scale, with a replay that walks the path step by step, the pen at the step in
// hand, and writes each step's Ensembl score and the product of the scores so far. A plate on the bare paper under its
// heading: the answer's cautions stand under the title, as on the answer's verdict (they never fold); the signature
// line has the Key (the marks the drawing holds), what is drawn, More, and the request of the answer. Every value is
// the case's answer, as the server's showcase gives it.
import { Suspense, useMemo } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { figureModel, reasonCounts } from "../../lib/explore/figureModel";
import { apiAddress, caseHref } from "../../lib/home/links";
import type { CaseQuery } from "../../lib/home/cases";
import { lazyPart } from "../../lib/lazyPart";
import { allStepsText, journeyStepsText } from "../../lib/path/steps";
import { plural, pythonFloat } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { prose } from "../../lib/values";
import { spaced } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { evidenceOf } from "../../lib/evidence";
import { EvidenceGlyph } from "../Evidence";
import { assemblyBands } from "../figure/releases";
import { pathKeyOf } from "../path/key";
import { Plate } from "../figure/Plate";
import { FigureReserve } from "./FigureReserve";
import { Link, Mono, Prose } from "../ui";

const HistoryFigure = lazyPart(() => import("./HistoryFigure").then((m) => ({ default: m.HistoryFigure })));

export function JourneyUpClose({
  query,
  result: answer,
  graph,
  letter = "b",
  level = 2,
  longest = null,
}: {
  query: CaseQuery;
  result: ConversionResult;
  graph: GraphDescription;
  /** The panel's letter in the page it stands on (none: no letter). */
  letter?: string | null;
  level?: 2 | 3;
  /** The most steps of Ensembl's history any answer of the graph's showcase takes (said where it is one). */
  longest?: number | null;
}) {
  const H = level === 2 ? "h2" : "h3";
  const vocabulary = useVocabulary();
  const model = useMemo(() => figureModel(answer), [answer]);
  // A figure that cannot be drawn (the answer has no path) is left out, not shown broken.
  if (!model) return null;
  const result = model.result;
  const order = [...vocabulary.stepReasons.keys()];
  const history = model.steps.filter((st) => st.family !== "cross");
  const reading = model.steps.filter((st) => st.family === "cross");
  const cautions = evidenceOf(result, vocabulary).filter((m) => m.tone === "caution");
  const counts = reasonCounts(history, order);
  const readingCounts = reasonCounts(reading, order);
  const handoffs = model.steps.filter((s) => s.handoff).length;
  const scoreMeaning = vocabulary.candidateFields.get("score") ?? null;
  const assemblies = [...new Set(model.genes.flatMap((g) => g.node.assemblies))]
    .map((a) => graph.assemblies.find((x) => x.assembly === a)?.name ?? String(a))
    .join(", ");
  const request = `GET /api/v1/organisms/${graph.organism}/showcase`;
  return (
    <section className="hero-figure" aria-labelledby={`upclose-${result.query_id}`}>
      <div className={`hero-figure__head${letter ? "" : " hero-figure__head--plain"}`}>
        {letter ? (
          <span className="panel-letter" aria-hidden="true">
            {letter}
          </span>
        ) : null}
        <div className="hero-figure__title">
          <H id={`upclose-${result.query_id}`}>One journey up close</H>
          <p className="hero-figure__query" aria-live="polite">
            <Mono strong>{result.query_id}</Mono>
            <span className="hero-figure__at"> at release {result.from_release}</span>
            <span className="hero-figure__arrow" aria-hidden="true">
              {" "}
              →{" "}
            </span>
            <span className="visually-hidden"> converted to </span>
            <Mono strong>{model.answer.target}</Mono>
            <span className="hero-figure__at"> at release {result.to_release}</span>
          </p>
        </div>
        <Link to={caseHref(query)} className="hero-figure__open">
          Open this answer
        </Link>
      </div>
      {cautions.length ? (
        <div className="hero-figure__cautions">
          <ul className="case__cautions" aria-label={`Cautions of ${result.query_id}'s answer`}>
            {cautions.map((m) => (
              <li key={`${m.kind}|${m.label}`} className="case__caution">
                <EvidenceGlyph tone={m.tone} />
                <span>
                  <Prose text={m.line} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Plate
        claim={
          <>
            The best path&apos;s gene versions over their releases
            {longest !== null && longest <= 1 ? (
              <>
                {" "}
                No answer of this graph&apos;s showcase takes more than {longest === 1 ? "one step" : "a step"} of
                Ensembl&apos;s history.
              </>
            ) : null}
          </>
        }
        request={request}
        legend={pathKeyOf([result], "full", assemblyBands(graph))}
        more={
          <>
            Answered once when the server started; the answer&apos;s explained path, every candidate&apos;s, holds{" "}
            {allStepsText(result)}, of which the best answer&apos;s path takes {journeyStepsText(result)}: its gene
            versions on assemblies {assemblies}, {history.length} steps of Ensembl&apos;s id history (
            {counts.map(([reason, n], i) => (
              <span key={reason}>
                {i ? ", " : ""}
                {n} {spaced(reason)}
              </span>
            ))}
            ), {handoffs === 0 ? "none" : handoffs} of them across an assembly change
            {reading.length ? (
              <>
                , and {plural(reading.length, "step")} of reading (
                {readingCounts.map(([reason, n], i) => (
                  <span key={reason}>
                    {i ? ", " : ""}
                    {n} {spaced(reason)}
                  </span>
                ))}
                ), which are not Ensembl&apos;s history
              </>
            ) : null}
            . Replay walks the path step by step and writes each step&apos;s Ensembl score and the product of the scores
            so far (the page&apos;s own product, cut after six decimals), down to the candidate&apos;s score,{" "}
            <Mono>{pythonFloat(model.answer.score)}</Mono>, which is{" "}
            {scoreMeaning ? lowerFirst(prose(scoreMeaning)) : "its score"}. Focus the figure and use the arrow keys for
            each step&apos;s reading. The same answer as{" "}
            <a href={apiAddress(query)}>
              <Mono>GET {apiAddress(query).replace(/\?.*/, "")}</Mono>
            </a>{" "}
            gives.
          </>
        }
        summary={`The best answer of this server to ${result.query_id} read at release ${String(result.from_release)} of the ${organismName(graph.organism)} graph and converted to release ${String(result.to_release)}: ${model.answer.target}, through ${plural(model.genes.length, "gene version")} and ${plural(model.steps.length, "step")}.`}
      >
        <Suspense fallback={<FigureReserve height={() => 120 + 48 * model.lanes} />}>
          <HistoryFigure model={model} description={graph} />
        </Suspense>
      </Plate>
    </section>
  );
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1).replace(/\.$/, "");
}
