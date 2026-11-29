// @vitest-environment jsdom
// An answer as text and as drawn on the API page (components/api/answerLines.ts, DrawnAnswer.tsx): the sketch's
// knots are the steps of the answer shown (one knot each step of the best path, in its order), each knot's lines in
// the JSON are exactly that step's object of `path.steps`, and marking a knot (the keyboard here; the pointer in the
// end-to-end test) marks exactly its lines and says which they are.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { answerText, conversionOf } from "../src/components/api/answerLines";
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
    const sketch = container.querySelector<HTMLElement>(".drawn__sketch");
    if (!sketch || !text) throw new Error("no sketch");
    expect(sketch.tabIndex).toBe(0);
    act(() => {
      sketch.focus();
    });
    const lines = () => [...container.querySelectorAll("[data-marked]")].filter((e) => e.matches(".drawn__line"));
    const knotOf = () => container.querySelector(".pd-knot[data-marked]")?.getAttribute("data-steps")?.split(" ");
    const range = (k: number) => text.knots.find((r) => r.knot === k);
    expect(knotOf()).toContain("0");
    expect(lines().length).toBe((range(0)?.last ?? 0) - (range(0)?.first ?? 0) + 1);
    const before = scrolled.length;
    fireEvent.keyDown(sketch, { key: "ArrowRight" });
    expect(knotOf()).toContain("1");
    // The step's lines are brought into the text's view.
    expect(scrolled.length).toBe(before + 1);
    const r1 = range(1);
    expect(lines().map((l) => Number(l.getAttribute("data-line")))).toEqual(
      Array.from({ length: (r1?.last ?? 0) - (r1?.first ?? 0) + 1 }, (_, i) => (r1?.first ?? 0) + i),
    );
    expect(container.querySelector(".drawn__note")?.textContent).toContain(
      `Step 2 of ${String(journeySteps(a.result).length)}`,
    );
    expect(container.querySelector(".drawn__note")?.textContent).toContain(
      `lines ${String((r1?.first ?? 0) + 1)} to ${String((r1?.last ?? 0) + 1)}`,
    );
    fireEvent.keyDown(sketch, { key: "End" });
    expect(knotOf()).toContain(String(journeySteps(a.result).length - 1));
    fireEvent.keyDown(sketch, { key: "Escape" });
    expect(knotOf()).toBeUndefined();
    expect(lines()).toEqual([]);
  });

  it("lights a step's knot when its lines are pointed at", () => {
    const { container } = drawn();
    const text = answerText(a.raw, a.result);
    const k = text?.knots[1];
    if (!k) throw new Error("no second knot");
    const line = container.querySelector(`.drawn__line[data-line="${String(k.first + 1)}"]`);
    if (!line) throw new Error("no line");
    fireEvent.pointerDown(line);
    const marked = container.querySelector(".pd-knot[data-marked]")?.getAttribute("data-steps") ?? "";
    expect(marked.split(" ")).toContain(String(k.knot));
  });

  it("is set in a plate that signs the request it was drawn from", () => {
    const { container } = drawn();
    expect(container.querySelectorAll("figure")).toHaveLength(1);
    expect(container.querySelector("figcaption")?.textContent).toContain("explain=true");
  });
});
