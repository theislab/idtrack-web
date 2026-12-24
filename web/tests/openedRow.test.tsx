// @vitest-environment jsdom
// A row of a list, opened: what one can press in it does not move when its answer arrives.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../src/api/client";
import type { GraphDescription } from "../src/api/types";
import { OpenedRow } from "../src/components/batch/OpenedRow";
import type { RuleFrame } from "../src/components/figure/ReleaseRule";
import { answeredOf } from "../src/lib/list/outcome";
import type { ListRun } from "../src/lib/list/run";
import { result } from "./listResults";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("a copy leads to the whole answer of its original, since alone it is not found", () => {
  vi.spyOn(api, "batch").mockReturnValue(new Promise(() => undefined));
  const row = answeredOf(result("TBCE-1", [["ENSG00000284770.4", "TBCE"]], { graph_id: "TBCE", match: "copy:exact" }));
  const run = {
    id: "r",
    organism: "homo_sapiens",
    ask: { from: null, to: null, database: null, source: null, inference: true },
    chosen: {},
    more: [],
    shown: null,
    list: { name: null, identifiers: ["TBCE", "TBCE-1"], table: null, lines: null },
  } as unknown as ListRun;
  const description = { snapshot_release: 116 } as GraphDescription;
  render(<OpenedRow row={row} found={null} run={run} description={description} frame={{} as RuleFrame} />);
  const way = screen.getByRole("link", { name: "The whole answer of TBCE, with its evidence" });
  expect(new URL(way.getAttribute("href") ?? "", "https://x.org").searchParams.get("id")).toBe("TBCE");
});

it("the genes to choose among come with what is said of them, or once nothing can be", async () => {
  let fail: (error: Error) => void = () => undefined;
  vi.spyOn(api, "batch").mockReturnValue(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );
  const row = answeredOf(
    result("INS", [
      ["ENSG00000254647.7", "INS"],
      ["ENSG00000129965.15", "INS-IGF2"],
    ]),
  );
  const ask = { from: null, to: null, database: null, source: null, inference: true };
  const run = {
    id: "r",
    organism: "homo_sapiens",
    ask,
    chosen: {},
    more: [],
    shown: null,
    list: { name: null, identifiers: ["INS"], table: null, lines: null },
  } as unknown as ListRun;
  const description = { snapshot_release: 116 } as GraphDescription;
  // No life is drawn without an answer: the list's rule is not read.
  render(<OpenedRow row={row} found={null} run={run} description={description} frame={{} as RuleFrame} />);
  expect(screen.getByText("Reading its history…")).not.toBeNull();
  expect(screen.queryByRole("button", { name: /^Use / })).toBeNull();
  await act(async () => {
    fail(new Error("no answer"));
    await Promise.resolve();
  });
  expect(screen.getAllByRole("button", { name: /^Use / })).toHaveLength(2);
});
