// Choices that one press makes for many rows, as a person's own choice in each, and one gives back: the dates a
// spreadsheet made of gene symbols, where each can have been one gene alone; the ties of a gene ID that still stands; and
// the names that were another gene's at the list's date, which are kept as they are read today.
import { useMemo } from "react";
import { chosenOf, datesOf, ofTodayIn, standingOf, type Answered, type View } from "../../lib/list/outcome";
import { yearsWords } from "../../lib/list/date";
import { choose, type ListRun } from "../../lib/list/run";
import { atDateWords, nounOf, oneGeneDatesWords, standingWords } from "../../lib/list/words";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Button } from "../ui";

export function AtOnce({ run, view }: { run: ListRun; view: View }) {
  const { answers, answered } = run;
  const dates = useMemo(
    () => datesOf(answers.values()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the answers are added in place; `answered` counts them
    [answers, answered],
  );
  const standing = useMemo(
    () => standingOf(answers.values()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [answers, answered],
  );
  const today = useMemo(
    () => ofTodayIn(answers.values()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [answers, answered],
  );
  const { dates: releaseDates } = useReleaseDates();
  const when = run.date?.range ? yearsWords(run.date.range, releaseDates) : "";
  return (
    <>
      <Offer
        run={run}
        rows={today}
        shown={["all", "decide", "chosen"].includes(view)}
        words={(rows, left) => atDateWords(rows, nounOf(run.list.identifiers), when, left)}
      >
        {(count) => (count === 1 ? "Keep today’s gene" : "Keep today’s genes")}
      </Offer>
      <Offer
        run={run}
        rows={dates}
        shown={["decide", "lost", "chosen"].includes(view)}
        words={({ length }, left) => oneGeneDatesWords(length, left)}
      >
        {(count) => (count === 1 ? "Use it" : "Use these")}
      </Offer>
      <Offer
        run={run}
        rows={standing}
        shown={["decide", "tie", "chosen"].includes(view)}
        words={({ length }, left) => standingWords(length, left)}
      >
        {(count) => (count === 1 ? "Keep it" : "Keep these")}
      </Offer>
    </>
  );
}

function Offer({
  run: { organism, answers, chosen, state },
  rows,
  shown,
  words,
  children,
}: {
  run: ListRun;
  /** Each identifier with the choice made for it. */
  rows: readonly (readonly [id: string, key: string])[];
  /** Such rows are among those the page shows. */
  shown: boolean;
  /** What is said of them, before they are chosen (`left`) and after. */
  words: (rows: readonly Answered[], left: boolean) => string;
  children: (count: number) => string;
}) {
  if (!rows.length || state === "running" || !shown) return null;
  const left = rows.filter(([id]) => {
    const row = answers.get(id);
    return row !== undefined && !chosenOf(row, chosen);
  });
  // Only what was chosen here is given back: another gene that the person chose in a row stays.
  const taken = rows.filter(([id, key]) => chosen[id] === key);
  if (!left.length && !taken.length) return null;
  return (
    <div className="list-dates">
      <p role="status">
        {words(
          (left.length ? left : taken).flatMap(([id]) => answers.get(id) ?? []),
          left.length > 0,
        )}
      </p>
      <Button
        onClick={() => {
          choose(organism, left.length ? left.map(([id, key]) => [id, key]) : taken.map(([id]) => [id, null]));
        }}
      >
        {left.length ? children(left.length) : "Undo"}
      </Button>
    </div>
  );
}
