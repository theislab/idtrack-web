// @vitest-environment jsdom
// An answer as text and as drawn on the API page (components/api/answerLines.ts, DrawnAnswer.tsx): the sketch's
// knots are the steps of the answer shown (one knot each step of the best path, in its order), each knot's lines in
// the JSON are exactly that step's object of `path.steps`, and marking a knot (the keyboard here; the pointer in the
// end-to-end test) marks exactly its lines and says which they are.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { answerText, claimOf, conversionOf } from "../src/components/api/answerLines";
import { DrawnAnswer } from "../src/components/api/DrawnAnswer";
import { journeySteps } from "../src/lib/path/steps";
import { ORGANISMS, recorded, showcaseAnswers } from "./fixtures";

afterEach(cleanup);

// The DOM of the unit tests has no layout and no scrolling: the text's scroll to a step is recorded, not made.
const scrolled: number[] = [];
beforeAll(() => {
  Element.prototype.scrollTo = function scrollTo(options?: ScrollToOptions | number) {
    if (typeof options === "object") scrolled.push(options.top ?? 0);
  };
});

/** Every recorded answer of convert that holds its path, as the API sent it, and each answer of the showcase. */
function answers(): { name: string; raw: string; result: ConversionResult }[] {
  const sent = ORGANISMS.flatMap((organism) =>
    recorded(organism)
      .filter((e) => e.path.endsWith("/convert") && e.status === 200)
      .map((e) => ({ name: `${organism}/${e.name}`, raw: e.raw, result: JSON.parse(e.raw) as ConversionResult })),
  );
  const showcase = showcaseAnswers().map((a) => ({ ...a, raw: JSON.stringify(a.result) }));
  return [...sent, ...showcase].filter((a) => a.result.path !== null && journeySteps(a.result).length > 0);
}

/** The text of lines `first` to `last`, a trailing comma left out: one JSON value. */
function valueOf(lines: { tokens: { text: string }[] }[], first: number, last: number): unknown {
  const text = lines
    .slice(first, last + 1)
    .map((l) => l.tokens.map((t) => t.text).join(""))
    .join("\n")
    .replace(/,\s*$/, "");
  return JSON.parse(text);
}

describe("the answer's lines", () => {
  const all = answers();
  it("is read from many answers that hold a path", () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it("reads each answer as the convert endpoint's shape", () => {
    for (const a of all) expect(conversionOf(a.raw), a.name).not.toBeNull();
    expect(conversionOf("{}")).toBeNull();
    expect(conversionOf("not json")).toBeNull();
  });

  it("gives each step of the best path its lines, and those lines are exactly that step's object", () => {
    for (const a of all) {
      const text = answerText(a.raw, a.result);
      expect(text, a.name).not.toBeNull();
      if (!text) continue;
      const steps = journeySteps(a.result);
      const best = a.result.candidates.find((c) => c.best);
      const order = best ? [...best.path, ...best.final_path] : [];
      // A step the best path takes twice is one object of the JSON: its lines belong to its first knot.
      const firsts = order.filter((s, i) => order.indexOf(s) === i).length;
      expect(text.knots.length, a.name).toBe(firsts);
      for (const k of text.knots) {
        expect(valueOf(text.lines, k.first, k.last), `${a.name} knot ${String(k.knot)}`).toEqual(steps[k.knot]);
        for (let i = k.first; i <= k.last; i++) expect(text.lines[i]?.knot, a.name).toBe(k.knot);
      }
      // No other line belongs to a knot.
      const marked = text.lines.filter((l) => l.knot !== null).length;
      expect(marked, a.name).toBe(text.knots.reduce((n, k) => n + k.last - k.first + 1, 0));
    }
  });

  it("keeps every value's text as sent: the lines are the answer, re-laid", () => {
    for (const a of all.slice(0, 10)) {
      const text = answerText(a.raw, a.result);
      const joined = text?.lines.map((l) => l.tokens.map((t) => t.text).join("")).join("\n") ?? "";
      expect(joined.replace(/\s+/g, ""), a.name).toBe(a.raw.replace(/\s+/g, ""));
    }
  });
});

describe("the drawn answer", () => {
  const a = answers().find((x) => journeySteps(x.result).length >= 4) ?? answers()[0];
  if (!a) throw new Error("no answer with a path");
  const drawn = () =>
    render(
      <DrawnAnswer
        raw={a.raw}
        result={a.result}
        request="GET /api/v1/organisms/homo_sapiens/convert?identifier=X&explain=true"
        penKey="test"
        what="The answer's JSON"
      />,
    );

  it("draws one knot for each step of the answer shown, in the steps' order", () => {
    const { container } = drawn();
    const knots = [...container.querySelectorAll(".pd-knot[data-steps]")].flatMap((k) =>
      (k.getAttribute("data-steps") ?? "").split(" ").filter(Boolean),
    );
    expect(knots).toEqual(journeySteps(a.result).map((_, i) => String(i)));
  });

  it("marks exactly a knot's lines from the keyboard, says which, and clears with Escape", () => {
    const { container } = drawn();
    const text = answerText(a.raw, a.result);
    // The drawing is one tab stop; its arrow keys go along the walk.
    const drawing = container.querySelector<SVGSVGElement>(".drawn__figure svg.pd");
    if (!drawing || !text) throw new Error("no drawing");
    expect(drawing.getAttribute("tabindex")).toBe("0");
    const lines = () => [...container.querySelectorAll("[data-marked]")].filter((e) => e.matches(".drawn__line"));
    const range = (k: number) => text.knots.find((r) => r.knot === k);
    act(() => {
      drawing.focus();
    });
    // Along the walk to the first knot that holds a step of the path (the mark of the release read holds none where
    // the walk has no entry step): its lines are marked and brought into the text's view.
    const knots = [...container.querySelectorAll(".pd-knot")];
    const at = knots.findIndex((k) => (k.getAttribute("data-step") ?? "") !== "");
    expect(at).toBeGreaterThanOrEqual(0);
    fireEvent.keyDown(drawing, { key: "Home" });
    const before = scrolled.length;
    for (let i = 0; i < at; i++) fireEvent.keyDown(drawing, { key: "ArrowRight" });
    const step = Number(knots[at]?.getAttribute("data-step"));
    const r = range(step);
    if (at > 0) expect(scrolled.length).toBeGreaterThan(before);
    expect(lines().map((l) => Number(l.getAttribute("data-line")))).toEqual(
      Array.from({ length: (r?.last ?? 0) - (r?.first ?? 0) + 1 }, (_, i) => (r?.first ?? 0) + i),
    );
    expect(container.querySelector(".drawn__note")?.textContent).toContain(
      `Step ${String(step + 1)} of ${String(journeySteps(a.result).length)}`,
    );
    expect(container.querySelector(".drawn__note")?.textContent).toContain(
      `lines ${String((r?.first ?? 0) + 1)} to ${String((r?.last ?? 0) + 1)}`,
    );
    fireEvent.keyDown(drawing, { key: "Escape" });
    expect(lines()).toEqual([]);
  });

  it("rings a step's knot when its lines are pointed at, and only then", () => {
    const { container } = drawn();
    const text = answerText(a.raw, a.result);
    const k = text?.knots[1];
    if (!k) throw new Error("no second knot");
    expect(container.querySelectorAll(".pd-ring")).toHaveLength(0);
    const line = container.querySelector(`.drawn__line[data-line="${String(k.first + 1)}"]`);
    if (!line) throw new Error("no line");
    fireEvent.pointerDown(line);
    expect(container.querySelectorAll(".pd-ring")).toHaveLength(1);
  });

  it("before the request is sent, draws the recorded answer alone, still, in the context's ink", () => {
    const { container } = render(
      <DrawnAnswer raw={null} result={a.result} request="GET /x?explain=true" penKey="still" what="JSON" />,
    );
    expect(container.querySelector(".drawn__json")).toBeNull();
    expect(container.querySelector("svg.pd")?.classList.contains("pd--context")).toBe(true);
    expect(container.querySelector("svg.pd")?.getAttribute("tabindex")).toBeNull();
    expect(container.querySelector("figcaption")?.textContent).toContain(claimOf(a.result, false));
    expect(claimOf(a.result, false)).not.toContain("sent");
  });

  it("says, on a tie, which of the tied best paths it draws", () => {
    const tie = answers().find((x) => x.result.tie && x.result.candidates.filter((c) => c.best).length > 1);
    if (!tie) throw new Error("no tie among the answers");
    const n = tie.result.candidates.filter((c) => c.best).length;
    expect(claimOf(tie.result, true)).toContain(`the first of ${String(n)} tied best paths`);
    const single = answers().find((x) => !x.result.tie);
    if (single) expect(claimOf(single.result, true)).toContain("its best path");
  });

  it("is set in a plate that signs the request it was drawn from", () => {
    const { container } = drawn();
    expect(container.querySelectorAll("figure")).toHaveLength(1);
    expect(container.querySelector("figcaption")?.textContent).toContain("explain=true");
  });
});
