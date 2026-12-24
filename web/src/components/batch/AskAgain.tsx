// The rows of a converted list of which a fault of the server kept back how sure they are: one press asks again for them
// alone, while the list stands. Neither the server nor the browser keeps such an answer, so it is made anew.
import { useEffect, useRef } from "react";
import { announce } from "../../lib/announce";
import type { View } from "../../lib/list/outcome";
import { askAgain, type ListBounds, type ListRun } from "../../lib/list/run";
import { againWords } from "../../lib/list/words";
import { waitsForWords } from "../../lib/recovery";
import { Button } from "../ui";
import { NotRead } from "./NotRead";

export function AskAgain({
  run: { organism, state, again, adding },
  left,
  view,
  bounds,
}: {
  run: ListRun;
  /** How many such rows there are. */
  left: number;
  view: View;
  bounds: ListBounds;
}) {
  const asking = again?.asking ?? false;
  // The notice goes with the last such row: what came of the press is then said.
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !asking && !left) announce("It is known now how sure every answer is.");
    was.current = asking;
  }, [asking, left]);
  if (!left || state !== "done" || !["all", "untold"].includes(view)) return null;
  const ask = () => {
    void askAgain(organism, bounds);
  };
  if (again?.error)
    return (
      <div className="list-dates">
        <NotRead what="How sure these answers are" error={again.error} onRetry={ask} />
      </div>
    );
  return (
    <div className="list-dates">
      <p role="status">{again?.waiting ? waitsForWords(again.waiting) : againWords(again, left)}</p>
      <Button aria-disabled={asking || adding !== null} onClick={ask}>
        Ask again
      </Button>
    </div>
  );
}
