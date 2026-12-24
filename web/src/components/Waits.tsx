// What a page says while a question waits, by its plan (lib/recovery.ts): when it is asked again, and that no answer has
// come yet. One place, so that a list, its date, a join and an answer say the same of the same.
import { useState } from "react";
import { againWords, NO_ANSWER_YET, type Waiting } from "../lib/recovery";
import { useQuiet, useSecondsTo } from "../lib/waits";

/** When a question is asked again, as the end of a sentence. Its seconds are drawn; a screen reader is told once. */
export function AskedAgain({ waiting }: { waiting: Waiting }) {
  // Never more than was planned: the clock is read twice a second, so its last reading is of before the plan.
  const left = Math.min(useSecondsTo(waiting.until), waiting.seconds ?? 0);
  if (waiting.until === null) return <>{againWords(waiting)}</>;
  return (
    <>
      <span aria-hidden="true">{againWords({ ...waiting, seconds: left })}</span>
      <span className="visually-hidden">{againWords(waiting)}</span>
    </>
  );
}

/** Said of the question that is on its way while this stands there. */
export function NoAnswerYet() {
  const [since] = useState(() => Date.now());
  return useQuiet(since) ? <> {NO_ANSWER_YET}</> : null;
}
