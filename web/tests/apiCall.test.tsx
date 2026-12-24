// @vitest-environment jsdom
// "As an API call" on a page: a press opens the request behind the answer in the reader's language, which stays the
// language of every other sample; a list too long to be written out comes with its file, and one too long for a request
// with the program that sends it in parts.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiCall } from "../src/components/api/ApiCall";
import { listCall } from "../src/lib/api/calls";
import { codeOf } from "../src/lib/api/code";
import { chooseLanguage } from "../src/lib/codeLanguage";

const answer = listCall("homo_sapiens", { identifiers: ["GNB2L1", "SEPT2"], from_release: 84 });
const list = (length: number) =>
  listCall("homo_sapiens", { identifiers: Array.from({ length }, (_, i) => `GENE${String(i)}`) });

function open(request: typeof answer, most?: number) {
  render(<ApiCall request={request} most={most} />);
  fireEvent.click(screen.getByRole("button", { name: "As an API call" }));
  return within(screen.getByRole("dialog", { hidden: true }));
}
const code = (view: ReturnType<typeof open>) => view.getByRole("group", { name: / in /, hidden: true }).textContent;

afterEach(() => {
  cleanup();
  chooseLanguage("curl");
});

describe("as an API call", () => {
  it("shows the request in the language chosen, which every other sample then takes", () => {
    const written = Object.fromEntries(codeOf(window.location.origin, answer).map((c) => [c.key, c.text]));
    const view = open(answer);
    expect(code(view)).toBe(written["curl"]);
    fireEvent.click(view.getByRole("radio", { name: "R", hidden: true }));
    expect(code(view)).toBe(written["r"]);
    expect(view.getByRole("radio", { name: "R", hidden: true }).getAttribute("aria-checked")).toBe("true");
    cleanup();
    expect(code(open(answer))).toBe(written["r"]);
    expect(screen.queryByRole("button", { name: /Save this list/, hidden: true })).toBeNull();
  });

  it("offers a list's file where the code reads it", () => {
    const view = open(list(30), 1000);
    expect(code(view)).toContain("@genes.txt");
    expect(view.getByRole("button", { name: "Save this list as genes.txt", hidden: true })).toBeTruthy();
  });

  it("moves along the languages with the arrow keys, around the ends", () => {
    const view = open(answer);
    const language = (name: string) => view.getByRole("radio", { name, hidden: true });
    fireEvent.keyDown(language("curl"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(language("JavaScript"));
    expect(language("JavaScript").getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(language("JavaScript"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(language("curl"));
  });

  it("gives the program for a list longer than a request takes", () => {
    const view = open(list(30), 20);
    expect(code(view)).toContain("/clients/idtrack_list.py");
    expect(view.getByText(/One request takes 20 identifiers/)).toBeTruthy();
  });
});
