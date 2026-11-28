// The showcase is found by a recorded search (scripts/make_showcase.py; its rule in the api's `showcase.RULE`): its
// data (api/idtrack_web_api/showcase_data/<organism>.json) gives each query with the measure of its answer as the
// search computed it. Here the page's own measure (lib/path/steps.ts `convolution`) is computed again on the human
// graph's showcase as the api sent it (tests/fixtures/homo_sapiens/showcase.json) and must give the same numbers and
// the same order; every organism's data must be in the order of its measures, one case a kind.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isCaseKind } from "../src/lib/home/caseKinds";
import { byConvolution, convolution } from "../src/lib/path/steps";
import { showcaseResponse } from "./fixtures";

interface Measure {
  id_changes: number;
  splits: number;
  merges: number;
  bridges: number;
  handoffs: number;
  history: number;
  total: number;
}
interface Entry {
  identifier: string;
  from_release: number | null;
  to_release: number | null;
  final_database: string | null;
  measure: Measure;
}
interface Data {
  checked_on: string;
  journeys: Entry[];
  cases: (Entry & { kind: string })[];
  found: { rule: string; script: string; commit: string; graph: { content_digest: string } };
}

const ORGANISMS = ["homo_sapiens", "mus_musculus", "sus_scrofa", "macaca_mulatta", "macaca_fascicularis"];
const dataOf = (organism: string) =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, "..", "..", "api", "idtrack_web_api", "showcase_data", `${organism}.json`),
      "utf8",
    ),
  ) as Data;

/** Whether entries are in the measure's order: the most convoluted first, ties by history steps, then identifier. */
const ordered = (entries: readonly Entry[]) =>
  entries.every((e, i) => {
    const before = entries[i - 1];
    if (!before) return true;
    const [a, b] = [before.measure, e.measure];
    return (
      a.total > b.total ||
      (a.total === b.total && (a.history > b.history || (a.history === b.history && before.identifier <= e.identifier)))
    );
  });

/** The runs of consecutive journeys with the same settings (the sets the figures draw). */
function setsOf(entries: readonly Entry[]): Entry[][] {
  const sets: Entry[][] = [];
  const key = (e: Entry) => `${e.from_release ?? ""}|${e.to_release ?? ""}|${e.final_database ?? ""}`;
  for (const e of entries) {
    const last = sets[sets.length - 1];
    if (last?.[0] && key(last[0]) === key(e)) last.push(e);
    else sets.push([e]);
  }
  return sets;
}

describe("the showcase's data", () => {
  it.each(ORGANISMS)("%s: found by the script on the graph it names, one case a kind, in the measure's order", (o) => {
    const data = dataOf(o);
    expect(data.found.script).toBe("scripts/make_showcase.py");
    expect(data.found.rule.length).toBeGreaterThan(0);
    expect(data.found.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(data.found.graph.content_digest).toBe(data.checked_on);
    const kinds = data.cases.map((c) => c.kind);
    expect(kinds.every(isCaseKind)).toBe(true);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds).toContain("lineage");
    expect(ordered(data.cases)).toBe(true);
    for (const set of setsOf(data.journeys)) expect(ordered(set)).toBe(true);
    for (const e of [...data.cases, ...data.journeys])
      expect(e.measure.total).toBe(
        e.measure.id_changes + e.measure.splits + e.measure.merges + e.measure.bridges + e.measure.handoffs,
      );
  });
});

describe("the human showcase, measured again on the api's answers", () => {
  const data = dataOf("homo_sapiens");
  const body = showcaseResponse();
  const pairs = [
    ...data.journeys.map((e, i) => [e, body.journeys[i]] as const),
    ...data.cases.map((e, i) => [e, body.cases[i]] as const),
  ];

  it("answers the data's queries, in its order", () => {
    expect(body.checked_on).toBe(data.checked_on);
    expect(body.content_digest).toBe(data.checked_on);
    for (const [e, item] of pairs)
      expect(item?.query).toEqual({
        identifier: e.identifier,
        from_release: e.from_release,
        to_release: e.to_release,
        final_database: e.final_database,
        explain: true,
      });
    expect(body.cases.map((c) => c.kind)).toEqual(data.cases.map((c) => c.kind));
  });

  it.each(pairs.map(([e, item]) => [e.identifier, e, item] as const))(
    "%s: the page's measure is the search's",
    (_, e, item) => {
      const c = convolution(item?.result ?? null);
      expect({
        id_changes: c.idChanges,
        splits: c.splits,
        merges: c.merges,
        bridges: c.bridges,
        handoffs: c.handoffs,
        history: c.history,
        total: c.total,
      }).toEqual(e.measure);
    },
  );

  it("orders the cases as the page orders answers, and opens with a case of 13 or more", () => {
    expect(byConvolution(body.cases, (c) => c.result)).toEqual(body.cases);
    expect(convolution(body.cases[0]?.result ?? null).total).toBeGreaterThanOrEqual(13);
  });
});
