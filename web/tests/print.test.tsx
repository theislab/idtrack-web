// @vitest-environment jsdom
// A page set for paper (DESIGN.md, "Print"): from `beforeprint` to `afterprint` a figure's Key stands open and
// it is drawn no wider than the sheet; the page is as it was once it is printed.
import { act, cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Plate } from "../src/components/figure/Plate";
import { useWidth } from "../src/lib/useWidth";
import { SHEET } from "../src/lib/printing";

const print = () => {
  act(() => {
    window.dispatchEvent(new Event("beforeprint"));
  });
};
const printed = () => {
  act(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
};

afterEach(() => {
  printed();
  cleanup();
  vi.restoreAllMocks();
});

function Measured() {
  const { ref, width } = useWidth<HTMLDivElement>();
  return (
    <div ref={ref}>
      <output>{width}</output>
    </div>
  );
}

describe("a page set for paper", () => {
  it("opens a figure's Key, and closes it once printed", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 688, 20));
    render(
      <Plate claim="A path" legend={[{ key: "gene", swatch: null, text: "A gene id over its releases" }]}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    expect(screen.queryByText("A gene id over its releases")).toBeNull();
    print();
    expect(screen.getByText("A gene id over its releases")).toBeTruthy();
    printed();
    expect(screen.queryByText("A gene id over its releases")).toBeNull();
  });

  it("draws a figure at the sheet's width, never wider, and at its frame's width again after", () => {
    render(<Measured />);
    const width = () => Number(screen.getByRole("status").textContent);
    const frame = width();
    expect(frame).toBeGreaterThan(SHEET.upright);
    print();
    expect(width()).toBe(SHEET.upright);
    printed();
    expect(width()).toBe(frame);
  });

  it("stays set for the sheet while the browser turns the print medium off and on to count the sheets", () => {
    const medium = new EventTarget();
    vi.stubGlobal("matchMedia", (media: string) =>
      Object.assign(media === "print" ? medium : new EventTarget(), { matches: false, media }),
    );
    render(<Measured />);
    const width = () => Number(screen.getByRole("status").textContent);
    const turn = (matches: boolean) => {
      act(() => {
        medium.dispatchEvent(Object.assign(new Event("change"), { matches }));
      });
    };
    print();
    for (const matches of [true, false, true]) {
      turn(matches);
      expect(width()).toBe(SHEET.upright);
    }
    turn(false);
    printed();
    expect(width()).toBeGreaterThan(SHEET.upright);
    vi.unstubAllGlobals();
  });

  it("has the widths of the narrower papers inside the margins its stylesheet sets, and the page has them too", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "src", "styles", "print.css"), "utf8");
    const side = Number(/@page \{\s*margin: \d+mm (\d+)mm;/.exec(css)?.[1]);
    // A4 is 210 by 297 mm, US Letter 215.9 by 279.4; a CSS inch is 96 px and 25.4 mm.
    const inside = (mm: number) => Math.round(((mm - 2 * side) / 25.4) * 96);
    expect(SHEET).toEqual({
      upright: Math.min(inside(210), inside(215.9)),
      across: Math.min(inside(297), inside(279.4)),
    });
    expect([...css.matchAll(/#root \{\s*max-width: (\d+)px;/g)].map((m) => Number(m[1]))).toEqual([
      SHEET.upright,
      SHEET.across,
    ]);
  });
});
