// @vitest-environment jsdom
// The menus by which a list's result is taken along (components/batch/TakeAway.tsx).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TakeAway } from "../src/components/batch/TakeAway";
import type { ListRun } from "../src/lib/list/run";
import { OrganismsProvider } from "../src/lib/organisms";
import { description } from "./fixtures";
import { listRun, result } from "./listResults";

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST = [result("TP53", [["ENSG00000141510.21", "TP53"]]), result("INS", [["ENSG00000254647.8", "INS"]])];
/** The choices of a menu, by their first words. */
const choices = (run: ListRun, menu: string) => {
  cleanup();
  render(
    <OrganismsProvider>
      <TakeAway run={run} description={description("homo_sapiens")} />
    </OrganismsProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: menu }));
  return [...document.querySelectorAll(".list-choice > span:first-child")].map((choice) => choice.textContent);
};

it("offers a column to paste beside a table only once every line of it is answered", () => {
  const whole = ["Gene names", "IDs", "IDs without versions", "Names and IDs", "Gene set"];
  const others = ["For R", "For Python", "Link to this list"];
  expect(choices(listRun(LIST), "Copy")).toEqual([...whole, ...others]);
  for (const state of ["running", "stopped", "refused"] as const) {
    expect(choices(listRun(LIST, { state, answered: 2, different: 5 }), "Copy"), state).toEqual(others);
    expect(document.querySelector(".list-menu__note")?.textContent, state).toMatch(
      /once all are answered: 2 of 5 so far/,
    );
  }
  expect(choices(listRun(LIST, { state: "stopped", answered: 2, different: 5 }), "Download")).toHaveLength(4);
  expect(document.querySelector(".list-menu__note")?.textContent).toContain("2 of 5");
});
