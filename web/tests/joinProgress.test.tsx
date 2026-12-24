// What a join in parts says beside its button (components/join/JoinProgress.tsx): the count while its lists are answered,
// and what is still asked for once they are.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JoinProgress } from "../src/components/join/JoinProgress";
import { NO_BESIDES } from "../src/lib/join/beside";
import type { Parts } from "../src/lib/join/parts";
import type { JoinRun } from "../src/lib/join/run";
import { notBegun, type ListRun } from "../src/lib/list/run";
import type { Waiting } from "../src/lib/recovery";

const list = (over: Partial<ListRun>): ListRun => ({
  id: "x",
  organism: "homo_sapiens",
  list: { name: null, identifiers: ["TP53", "MYC"], table: null, lines: null },
  ask: { from: null, to: null, database: null, source: null, inference: true },
  date: null,
  different: 2,
  chosen: {},
  ...notBegun(),
  asked: null,
  ...over,
});
const own = { name: null, title: null, lines: [], cells: [], columns: [], decimals: "." } as const;
const said = (parts: Parts, over: Partial<JoinRun> = {}) =>
  renderToStaticMarkup(
    <JoinProgress
      join={{
        id: 1,
        organism: "homo_sapiens",
        asked: {
          request: {
            a: [],
            b: [],
            from_release_a: null,
            from_release_b: null,
            each_identifier: true,
            certainty: false,
          },
          dates: { a: null, b: null },
          own: { a: own, b: own },
          besides: NO_BESIDES,
        },
        parts,
        state: "running",
        error: null,
        answer: null,
        at: null,
        more: [],
        moreReferences: null,
        pairing: "known",
        ...over,
      }}
      onStop={() => undefined}
      onGoOn={() => undefined}
    />,
  );
const done = list({ state: "done", answered: 2 });

describe("what a join in parts says", () => {
  it("is how many are answered, until all are; then what the pairs still wait for", () => {
    const ending = "Reading the history of the pairs…";
    expect(said({ a: done, b: list({ state: "running", answered: 1 }) })).toContain("3 of 4 answered");
    expect(said({ a: done, b: list({ state: "running", answered: 1 }) })).not.toContain(ending);
    const all = said({ a: done, b: done });
    expect(all).toContain(`All are answered. ${ending}`);
    expect(all).not.toContain("4 of 4");
    expect(all).toContain(">Stop<");
  });

  it("is why it waits where the server does not answer that, and where it was stopped", () => {
    const waiting = { why: "busy", said: "The server is busy.", until: 0, waits: 1 } as unknown as Waiting;
    expect(said({ a: done, b: { ...done, waiting } })).toContain("The server is busy.");
    expect(said({ a: done, b: done }, { state: "stopped" })).toContain("Stopped at 4 of 4");
  });
});
