// A list on its way, or the two of a join that are converted in parts: how much is answered, and, where it waits, why and
// when it goes on by itself (lib/recovery.ts). Nothing that passes ends it. What is answered already stands, and is said to
// be kept only where it is.
import { useState } from "react";
import { endOf, onItsStep, timeWords, type Counted } from "../../lib/list/allowance";
import { askNow, type ListRun } from "../../lib/list/run";
import { groupedInteger } from "../../lib/numbers";
import { NO_ANSWER_YET } from "../../lib/recovery";
import { useLimits } from "../../lib/vocabularyContext";
import { useQuiet, useSecondsTo } from "../../lib/waits";
import { Button } from "../ui";
import { AskedAgain } from "../Waits";

/** What is said of a list, or of two at once. */
export type Progress = Counted & Partial<Pick<ListRun, "renewed">>;

const KEPT = { browser: " and kept", page: ", and kept while this page is open" };

export function ListProgress({
  run,
  kept,
  onStop,
  onGoOn,
}: {
  run: Progress;
  /** What holds the answers that have come: this browser, or the page for as long as it is open (null: not yet). */
  kept: keyof typeof KEPT | null;
  onStop: () => void;
  onGoOn: () => void;
}) {
  const quiet = useQuiet(run.asked);
  const left = useTimeLeft(run);
  const { answered, different, waiting } = run;
  const counted = `${groupedInteger(answered)} of ${groupedInteger(different)}`;
  return (
    <div className="list-progress">
      <progress className="list-progress__bar" value={answered} max={Math.max(1, different)} aria-label="Answered" />
      <p className="list-progress__words">
        {run.renewed ? (
          <span role="status">The site’s data were renewed on the way, so the list begins again. </span>
        ) : null}
        {run.state === "stopped" ? (
          <>Stopped at {counted}. </>
        ) : waiting ? (
          <span role="status">
            {waiting.said} {answered ? `${counted} are answered${kept ? KEPT[kept] : ""}; the rest` : "The list"}{" "}
            {waiting.why === "share" ? (
              <GoesOn until={waiting.until} left={left} />
            ) : (
              <>
                is <AskedAgain waiting={waiting} />
              </>
            )}
            .
          </span>
        ) : (
          <>
            {counted} answered{left ? `, ${left} left` : ""}
            {quiet ? <span role="status">. {NO_ANSWER_YET}</span> : null}
          </>
        )}
      </p>
      <div className="list-progress__do">
        {waiting?.why === "busy" || waiting?.why === "gone" ? <Button onClick={askNow}>Ask now</Button> : null}
        {run.state === "running" ? <Button onClick={onStop}>Stop</Button> : <Button onClick={onGoOn}>Go on</Button>}
      </div>
    </div>
  );
}

/** How long the rest of a list takes, in words, counted down; null where it cannot be told. */
function useTimeLeft(run: Progress): string | null {
  const end = endOf(run, useLimits());
  const seconds = useSecondsTo(end);
  const [said, setSaid] = useState<number | null>(null);
  const now = end === null ? null : onItsStep(seconds, said);
  if (now !== said) setSaid(now);
  return now === null ? null : timeWords(now);
}

/** When a list goes on whose visitor has used their share of the server up, and how long the rest of it takes. */
function GoesOn({ until, left }: { until: number | null; left: string | null }) {
  const seconds = useSecondsTo(until);
  return (
    <>
      goes on <span aria-hidden="true">{seconds ? `in ${String(seconds)} s` : "now"}</span>
      <span className="visually-hidden">by itself</span>
      {left ? `, ${left} left` : null}
    </>
  );
}
