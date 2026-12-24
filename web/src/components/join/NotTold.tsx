// What is said of any join: what a fault of the server kept back of it, with the press that asks for it again, while the
// pairs stand without it; and how long its answer is there.
import { Button } from "../ui";

export function NotTold({ said, onAgain }: { said: readonly string[]; onAgain: () => void }) {
  return (
    <div className="join-reading">
      <p role="status">{said.join(" ")}</p>
      <Button onClick={onAgain}>Ask again</Button>
    </div>
  );
}

/** Beside *Download*: no browser keeps a join, as it does a list. */
export const KeptHere = () => <span className="join-do__kept">kept while this page is open</span>;
