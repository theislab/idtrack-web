// The form of three lists or more (DESIGN.md, "Several lists"): the lists side by side, as the columns of the table that
// comes of them, as many to a line as there is room for.
import type { GraphReleases } from "../../lib/writtenAt";
import { ListOfForm, type ListTold } from "./ListOfForm";
import type { Given } from "./useJoinLists";

/** The height of a field, px: eight lines or so. */
const FIELD = 200;

export function FormGrid({
  organism,
  graph,
  given,
  problems,
  told,
  onLeave,
}: {
  organism: string;
  graph: GraphReleases;
  given: readonly Given[];
  problems: readonly (string | null)[];
  told: ListTold;
  onLeave: (at: number) => void;
}) {
  return (
    <div className="list-plate join-grid">
      {given.map((one, at) => (
        <ListOfForm
          // By its place: a list left out moves the texts after it up, and their fields hold what they are given.
          key={at}
          at={at}
          given={one}
          organism={organism}
          graph={graph}
          placeholder=""
          problem={problems[at] ?? null}
          height={FIELD}
          told={told}
          onLeave={() => {
            onLeave(at);
          }}
        />
      ))}
    </div>
  );
}
