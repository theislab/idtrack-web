// Of a list that fits other releases than the one it is read as at: that it is, which of its names were another gene's
// then, and the press that joins it as it was.
import type { GraphDescription } from "../../api/types";
import { atDateSentence, otherRangeOf } from "../../lib/join/atDate";
import type { AskedJoin } from "../../lib/join/form";
import { LIST, SIDES, type JoinPairs, type Side } from "../../lib/join/pairs";
import { yearsWords } from "../../lib/list/date";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import type { ReleaseRange } from "../../lib/values";
import { Button } from "../ui";

export function OtherReading({
  asked,
  joined,
  to,
  description,
  onReadAt,
}: {
  asked: AskedJoin;
  joined: JoinPairs;
  to: number;
  description: GraphDescription;
  onReadAt: (side: Side, range: ReleaseRange) => void;
}) {
  const { dates } = useReleaseDates();
  return SIDES.map((side) => {
    const range = otherRangeOf(asked, side, to);
    if (!range) return null;
    const years = yearsWords(range, dates);
    const as = to === description.snapshot_release ? "today" : `at release ${String(to)}`;
    return (
      <div key={side} className="join-reading">
        <p role="status">
          {atDateSentence(joined, side) ??
            `The names of ${LIST[side]} fit ${years}, and are read as they are used ${as}.`}
        </p>
        <Button
          onClick={() => {
            onReadAt(side, range);
          }}
        >
          Read {LIST[side]} at {years}
        </Button>
      </div>
    );
  });
}
