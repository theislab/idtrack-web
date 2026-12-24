// How the list in the form will be read, said before anything is converted: the releases it fits, what is done with
// them, and, where it is read as today, the press that reads it at them.
import { DATED_FROM, dateWords, otherRange, rangeArgument, yearsWords, type Noun } from "../../lib/list/date";
import { sampledWords } from "../../lib/list/words";
import type { Dating } from "../../lib/list/useListDate";
import { inWords } from "../../lib/numbers";
import { NO_ANSWER_YET } from "../../lib/recovery";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useQuiet } from "../../lib/waits";
import { Button } from "../ui";
import { AskedAgain } from "../Waits";

export function DateLine({
  dating,
  noun,
  to,
  last,
  onReadAt,
}: {
  dating: Dating;
  noun: Noun;
  /** The release asked, and the data's last one. */
  to: number;
  last: number;
  /** Read the list at the releases it fits, given as `from_release` takes them. */
  onReadAt: (written: string) => void;
}) {
  const { dates } = useReleaseDates();
  const quiet = useQuiet(dating.state === "finding" ? dating.since : null);
  if (dating.state === "none" || dating.state === "nothing") return null;
  const date = dating.state === "found" ? dating.date : null;
  const words = date ? dateWords(date, dates, noun, { to, last }) : null;
  const other = date ? otherRange(date, to) : null;
  return (
    <div className="list-date">
      <p className="list-date__words" role="status">
        {date && words ? (
          <>{[words.found, words.read, ...sampledWords(date)].join(" ")}</>
        ) : dating.state === "finding" ? (
          dating.waiting ? (
            <>
              {dating.waiting.said} When it was written is <AskedAgain waiting={dating.waiting} />.
            </>
          ) : quiet ? (
            `Finding when it was written. ${NO_ANSWER_YET}`
          ) : (
            "Finding when it was written…"
          )
        ) : dating.state === "found" ? (
          `Fewer than ${inWords(DATED_FROM)} ${noun.many} cannot date a list, so each is read as it means today. If you know the year, choose it.`
        ) : (
          `Its date could not be found, so each ${noun.one} is read as it means today. If you know the year, choose it.`
        )}
      </p>
      {other ? (
        <Button
          onClick={() => {
            onReadAt(String(rangeArgument(other)));
          }}
        >
          Read it at {yearsWords(other, dates)}
        </Button>
      ) : null}
    </div>
  );
}
