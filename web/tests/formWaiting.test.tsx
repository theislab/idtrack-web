// @vitest-environment jsdom
// The forms of a list and of two lists before the organisms are known (ListFormWaiting.tsx, JoinFormWaiting.tsx): what
// the build draws into the page the server sends. What is written into them is kept, under the names of the forms' own
// fields, and their style has the measures the plate sets once its code is there.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vitest";
import { ListFormWaiting } from "../src/components/batch/ListFormWaiting";
import { BRACKET, CURVE, OVER } from "../src/components/batch/headMarks";
import { LEAST, PAD, ROW } from "../src/components/batch/measures";
import { ruleHeight } from "../src/components/figure/rule";
import { RULE, UNDER_RULE } from "../src/components/join/formParts";
import { JoinFormWaiting } from "../src/components/join/JoinFormWaiting";
import { FIELD } from "../src/components/join/useJoinLists";
import { checkedGraphs, examplesOf } from "../src/lib/examples";
import { heldList, holdList, NO_LIST } from "../src/lib/list/source";

afterEach(() => {
  cleanup();
  for (const list of [undefined, FIELD.a, FIELD.b]) holdList(NO_LIST, list);
});

it("keeps what is written into a waiting field for the form that takes its place", () => {
  render(<ListFormWaiting />);
  fireEvent.change(screen.getByLabelText("Paste your list"), { target: { value: "ACT1\nSEPT4" } });
  expect(heldList().text).toBe("ACT1\nSEPT4");
  cleanup();
  render(<JoinFormWaiting />);
  fireEvent.change(screen.getByLabelText("List B"), { target: { value: "ACT1" } });
  expect(heldList(FIELD.b).text).toBe("ACT1");
  expect(heldList(FIELD.a).text).toBe("");
});

it("promises no press before its code is there, and holds no style that the content policy refuses", () => {
  for (const form of [<ListFormWaiting key="list" />, <JoinFormWaiting key="join" />]) {
    const html = renderToStaticMarkup(form);
    expect(html).not.toMatch(/style=|<script/);
    for (const button of html.match(/<button[^>]*>/g) ?? []) expect(button).toContain("disabled");
    // Without the code a press of Enter sends nothing: no button of the form submits it.
    expect(html).not.toContain('type="submit"');
  }
});

it("has the measures of the plate that takes its place", () => {
  const css = readFileSync("src/styles/list-form.css", "utf8");
  const [, list = "", join = ""] =
    /\.list-form--waiting \{([^}]*)\}\s*\.list-form--waiting\.join-form \{([^}]*)\}/.exec(css) ?? [];
  const px = (rule: string, name: string) => Number(new RegExp(`${name}: (\\d+)px`).exec(rule)?.[1]);
  const rows = (lines: number) => lines * ROW + 2 * PAD;
  expect(px(list, "--list-head")).toBe(ruleHeight({ over: BRACKET + OVER + CURVE }));
  expect(px(list, "--field-top")).toBe(RULE + UNDER_RULE);
  expect(px(list, "--list-field")).toBe(rows(LEAST));
  // Two lists: as tall as the example's, which stands in them first.
  const longest = Math.max(...checkedGraphs().map((graph) => examplesOf(graph).pair?.a.length ?? 0));
  expect(px(join, "--list-field")).toBe(rows(longest + 1));
});
