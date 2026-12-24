// @vitest-environment jsdom
// The examples in words (components/ExampleNotes.tsx): links or buttons that name what they do, each described by its
// text.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExampleNotes } from "../src/components/ExampleNotes";

afterEach(cleanup);

describe("the examples in words", () => {
  const notes = [
    { key: "one", label: "A label", identifier: "TP53", text: "What it shows.", href: "/convert?id=TP53" },
    { key: "two", label: "HTT", code: true, text: "Another." },
  ];

  it("are a named group: a link to an answer, a button that acts, each described by its text", () => {
    const pick = vi.fn();
    render(<ExampleNotes title="Examples" notes={notes} onPick={pick} />);
    const group = screen.getByRole("group", { name: "Examples" });
    const link = within(group).getByRole("link", { name: "A label", description: "What it shows." });
    expect(link.getAttribute("href")).toBe("/convert?id=TP53");
    const button = within(group).getByRole("button", { name: "HTT", description: "Another." });
    fireEvent.click(button);
    fireEvent.click(link);
    expect(pick.mock.calls).toEqual([["two"], ["one"]]);
    // A link opened elsewhere is the browser's.
    fireEvent.click(link, { ctrlKey: true });
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it("are nothing without examples", () => {
    const { container } = render(<ExampleNotes title="Examples" notes={[]} onPick={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });
});
