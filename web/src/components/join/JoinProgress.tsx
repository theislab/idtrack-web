// How far a join is, beside the button that asked for it: its first two lists, then each further one, then the pairing of
// their genes. It is done when all of that is.
import type { ReactNode } from "react";
import { letterOf } from "../../lib/join/many";
import { pendingOf } from "../../lib/join/more";
import { SIDES } from "../../lib/join/pairs";
import { bothOf, type Parts } from "../../lib/join/parts";
import type { JoinRun } from "../../lib/join/run";
import { groupedInteger } from "../../lib/numbers";
import { ListProgress } from "../batch/ListProgress";
import { Button, Mono } from "../ui";
import { NoAnswerYet } from "../Waits";

/** Both lists are answered; what the pairs are drawn with is still asked for. */
const isAnswered = (parts: Parts) => SIDES.every((side) => parts[side].state === "done" && !parts[side].waiting);

/** The bar stands full where it filled, and its line says what is asked for since. */
const PairsOnTheirWay = ({ onStop }: { onStop: () => void }) => (
  <div className="list-progress">
    <progress className="list-progress__bar" value={1} max={1} aria-label="Answered" />
    <p className="list-progress__words" role="status">
      All are answered. Reading the history of the pairs…
      <NoAnswerYet />
    </p>
    <div className="list-progress__do">
      <Button onClick={onStop}>Stop</Button>
    </div>
  </div>
);

export function JoinProgress({ join, onStop, onGoOn }: { join: JoinRun; onStop: () => void; onGoOn: () => void }) {
  const { state, parts, asked, more } = join;
  const pending = pendingOf(more);
  const said = (busy: boolean, words: ReactNode) => (
    <div className="join-state" aria-busy={busy}>
      {words}
    </div>
  );
  if (state !== "done") {
    if (parts && state === "running" && isAnswered(parts)) return said(true, <PairsOnTheirWay onStop={onStop} />);
    if (parts && (state === "running" || state === "stopped"))
      return said(
        state === "running",
        <ListProgress run={{ state, ...bothOf(parts) }} kept="page" onStop={onStop} onGoOn={onGoOn} />,
      );
    if (state !== "running") return null;
    return said(
      true,
      <p role="status">
        Joining <Mono>{groupedInteger(asked.request.a.length)}</Mono> and{" "}
        <Mono>{groupedInteger(asked.request.b.length)}</Mono> identifiers…
        <NoAnswerYet />
      </p>,
    );
  }
  if (pending) {
    const { run, own } = pending.one;
    if (pending.error) return null;
    return said(
      run.state === "running",
      <>
        <p className="join-state__list">
          <strong>List {letterOf(pending.at + SIDES.length)}</strong>{" "}
          <bdi>{own.name ?? run.list.identifiers.slice(0, 3).join(", ")}</bdi>
        </p>
        <ListProgress run={run} kept="page" onStop={onStop} onGoOn={onGoOn} />
      </>,
    );
  }
  if (join.pairing !== "asked") return null;
  return said(
    true,
    <p role="status">
      Pairing the IDs on haplotypes, patches and alternative loci with their gene on the reference sequence…
      <NoAnswerYet />
    </p>,
  );
}
