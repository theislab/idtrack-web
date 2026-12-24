// One identifier, answered (web/DESIGN.md, "The answer"): the page is one plate. Its first sentence says in plain words
// what became of the gene (lib/answer/words.ts), a line under it how sure that is and why; then the drawing, with the
// answer itself at the end of the line that leads to it. What can change which gene is meant stands over the drawing, and
// what else to weigh under it, as the figure's notes. Under the plate stand
// the gene in the other databases, the evidence for a reader who doubts it, and the line that signs the page.
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../api/client";
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { Taken } from "../../lib/answer/take";
import { coveredBy } from "../../lib/answer/record";
import { textOf } from "../../lib/answer/said";
import { isUnchecked, isUntold, untoldWords } from "../../lib/answer/untold";
import {
  adviceOf,
  becameOf,
  decidedRoute,
  howOf,
  linkOf,
  statusOf,
  sureOf,
  weighedOf,
  type AnswerSetting,
} from "../../lib/answer/words";
import { stableId } from "../../lib/path/steps";
import { inDrawnOrder, returnedBy } from "../../lib/answer/returned";
import type { ConvertParameters } from "../../lib/convertParameters";
import type { AskedQuery } from "../../lib/evidenceCheck";
import { lifeTitle } from "../../lib/life/words";
import { toldStatus, withoutId } from "../../lib/noTarget";
import { commonName, organismName } from "../../lib/organismNames";
import type { ReleaseDates } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { termsOf } from "../../lib/terms";
import { setTitleDetail } from "../../lib/title";
import { useRequest } from "../../lib/useRequest";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Button } from "../ui";
import { InfoPanel } from "../v2/InfoPanel";
import { AnswerPlate } from "./AnswerPlate";
import { AnswerSets } from "./AnswerSet";
import { Colophon } from "./Colophon";
import { lifeOfPage } from "./ends";
import { OtherDatabases } from "./OtherDatabases";
import { Said } from "./Said";
import { StatusMark } from "./StatusMark";
import { TakeMenu, type Sent } from "./TakeMenu";
import { UndrawnPlate } from "./UndrawnPlate";
import { WaysOn } from "./WaysOn";
import { Weighed } from "./Weighed";
import { Why } from "./Why";
import "../../styles/answer.css";
import "../../styles/answer-plate.css";

/** The setting of an answer that its sentences need (lib/answer/words.ts). */
function settingOf(description: GraphDescription, parameters: ConvertParameters, dates: ReleaseDates): AnswerSetting {
  return {
    organism: commonName(description.organism) ?? organismName(description.organism),
    database: parameters.finalDatabase,
    fromDatabase: parameters.fromDatabase,
    inference: parameters.inference,
    latest: Math.max(...description.releases),
    dates,
  };
}

/** What the verdict's (i) can be about, by the words that head it. */
const ABOUT = { tie: "Tie", status: "Status", "inferred-links": "Inferred links", route: "How it was reached" };

/** The status in a few words, in the plate's gutter; beside it how the gene was reached and how sure that is. */
function Verdict({
  result,
  setting,
  linked,
  take,
}: {
  result: ConversionResult;
  setting: AnswerSetting;
  linked: string | null;
  /** What copies the answer, where there is one. */
  take: ReactNode;
}) {
  const vocabulary = useVocabulary();
  const link = linkOf(result);
  const how = howOf(result, setting);
  const sure = sureOf(result, setting);
  const route = decidedRoute(result);
  // The word a reader presses beside is explained first: a tie, a doubt about the gene, then how it was reached.
  const tied = toldStatus(result) === "tie" && result.answer_genes.length > 1;
  const byStatus = result.certainty?.code === "to_decide" || !link || !route;
  const about = tied ? "tie" : byStatus ? "status" : route === "inferred" ? "inferred-links" : "route";
  return (
    <div className="answer__verdict">
      <div className="answer__status">
        <StatusMark result={result} />
        <div className="answer__standing">
          <strong>{statusOf(result, setting)}</strong>
          {link ? <span className="answer__link">{link}</span> : null}
          <InfoPanel
            about={about}
            name={ABOUT[about]}
            terms={termsOf(vocabulary, [
              ["statuses", toldStatus(result)],
              ["routes", route],
              ["agreements", result.agreement],
            ])}
          />
        </div>
        {take ? <div className="answer__take">{take}</div> : null}
      </div>
      {how || sure ? (
        <p className="answer__rests">
          {how ? <Said said={how} organism={linked} /> : null}
          {how && sure ? " " : null}
          {sure ? <Said said={sure} /> : null}
        </p>
      ) : null}
    </div>
  );
}

/** The genes of an answer that stand in its plate where nothing can be drawn; the others are listed under it. */
const UNDRAWN_MOST = 8;

export interface AnswerProps {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
  /** The conversion's query, as it was asked of the API. */
  query: AskedQuery;
  raw: Sent["raw"];
  apiUrl: Sent["apiUrl"];
  requestId: Sent["requestId"];
  /** How it was asked, over the sentence (AskedLine.tsx); none while the form stands open. */
  asked: ReactNode;
  /** Asks the same again. */
  onAgain: () => void;
}

export const AnswerView = memo(function AnswerView({
  result: given,
  description,
  parameters,
  query,
  raw,
  apiUrl,
  requestId,
  asked,
  onAgain,
}: AnswerProps) {
  const sent: Sent = { raw, apiUrl, requestId };
  const organism = description.organism;
  const { dates } = useReleaseDates();
  const [received] = useState(() => new Date());
  const version = useRequest("version", (signal, fresh) => api.version({ signal, fresh }));
  const setting = useMemo(() => settingOf(description, parameters, dates), [description, parameters, dates]);
  const life = useMemo(() => lifeOfPage(given), [given]);
  // One order of the genes on the whole page, the drawing's where nothing ranks them; `raw` keeps the server's.
  const result = useMemo(() => inDrawnOrder(given, life?.lanes.map((lane) => lane.gene) ?? []), [given, life]);
  const weighed = useMemo(() => weighedOf(result, dates, coveredBy(description)), [result, dates, description]);
  const became = useMemo(() => becameOf(result, setting), [result, setting]);
  // The window's title is plain text: an identifier's format characters (a mark of direction, a zero-width space) are
  // left out of it, so that they reorder nothing of it.
  const title = textOf(became)
    .replace(/\p{Cf}/gu, "")
    .replace(/\.$/, "");
  useEffect(() => {
    setTitleDetail(title);
    return () => {
      setTitleDetail(null);
    };
  }, [title]);
  const known = version.state === "done" ? version.answer.data : null;
  const taken: Taken = {
    result,
    description,
    parameters,
    version: known,
    dates,
    received,
    origin: window.location.origin,
  };
  const genes = result.answer_genes.length;
  // Beside an answer its genes are links already; where there is none, the genes to look at are.
  const linked = genes ? null : organism;
  const advice = adviceOf(result, setting);
  const told = advice ? (
    <p>
      <Said said={advice} organism={linked} />
    </p>
  ) : null;
  // What can change which gene is meant stands over the drawing, with the ways on from it. The other warnings are the
  // figure's notes, and the facts that change nothing about the answer wait under "Why"; without a gene all of it is first.
  const first = genes ? weighed.filter((line) => line.first) : weighed;
  const rest = weighed.filter((line) => !first.includes(line));
  const notes = rest.filter((line) => line.tone === "warning");
  const facts = rest.filter((line) => line.tone !== "warning");
  const open = genes !== 1 || isUnchecked(result) || result.certainty?.code === "to_decide";
  const untold = untoldWords(result);
  const returned = useMemo(() => returnedBy(result), [result]);
  // Without the genes' lives nothing is drawn, and the first of the answer's genes stand in the plate by themselves.
  const undrawn = life ? [] : returned.slice(0, UNDRAWN_MOST);
  const drawn = new Set(life?.lanes.map((lane) => lane.gene) ?? undrawn.map(({ gene }) => stableId(gene)));
  const database = withoutId(result) ? null : parameters.finalDatabase;
  /** The answer stands in a plate: drawn, or without the lives that could not be told. */
  const plated = life !== null || genes > 0 || (result.read_at !== null && isUntold(result, "path.lives"));
  return (
    <article className="answer" data-result="" aria-label={`The conversion of ${result.query_id}`}>
      <header className="answer__head">
        {asked}
        <h1 className="answer__said">
          <Said said={became} plain />
        </h1>
        <Verdict
          result={result}
          setting={setting}
          linked={linked}
          take={plated ? <TakeMenu taken={taken} sent={sent} /> : null}
        />
      </header>
      <div className="answer__first">
        {untold ? (
          <p>
            {untold} <Button onClick={onAgain}>Ask again</Button>
          </p>
        ) : null}
        <Weighed lines={first} organism={organism} label="What could be meant" />
        {open ? told : null}
        <WaysOn result={result} description={description} parameters={parameters} />
      </div>
      {life ? (
        <AnswerPlate
          {...{ life, result, description, parameters, taken }}
          drawAlong={`answer|${organism}|${lifeTitle(life)}|${parameters.finalDatabase ?? ""}`}
        />
      ) : plated ? (
        <UndrawnPlate {...{ result, description, parameters }} returned={undrawn} />
      ) : null}
      <div className="answer__notes">
        {open ? null : told}
        <Weighed lines={notes} organism={organism} label="What to weigh" />
      </div>
      {genes ? (
        <AnswerSets {...{ returned, result, organism, database }} drawn={(gene) => drawn.has(stableId(gene))} />
      ) : null}
      {genes ? <OtherDatabases result={result} description={description} parameters={parameters} /> : null}
      {result.match ? (
        <Why
          result={result}
          description={description}
          parameters={parameters}
          life={life}
          notes={facts}
          query={query}
        />
      ) : null}
      <Colophon taken={taken} />
    </article>
  );
});
