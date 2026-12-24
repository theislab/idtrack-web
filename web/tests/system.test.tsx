// @vitest-environment jsdom
// The system every page draws with (DESIGN.md, "The figure grammar" and "How the page behaves"): a plate is one figure
// with one caption that has no frame; a wait shows after 150 ms and ends with its answer; a view
// transition's name is held by one element.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Plate } from "../src/components/figure/Plate";
import { InfoPanel } from "../src/components/v2/InfoPanel";
import { setKeysOpen } from "../src/components/figure/keyState";
import { beginWait, useWaiting, WAIT_SHOWN_MS, waitsInHand } from "../src/lib/pending";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const STYLES = join(import.meta.dirname, "..", "src", "styles");

describe("a plate", () => {
  afterEach(() => {
    setKeysOpen(false);
  });

  it("is one figure with one caption: the Key first, and at its end the claim with its (i)", () => {
    const { container } = render(
      <Plate
        claim="The path of ENSG00000258574 from release 64 to 48"
        legend={[{ key: "gene", swatch: null, text: "A gene over the releases the path holds it" }]}
        info={<InfoPanel about="path" name="The path" />}
        summary="A path of 6 genes."
      >
        <svg aria-hidden="true" />
      </Plate>,
    );
    expect(container.querySelectorAll("figure")).toHaveLength(1);
    const captions = container.querySelectorAll("figcaption");
    expect(captions).toHaveLength(1);
    const caption = captions[0];
    expect(caption?.textContent).toContain("The path of ENSG00000258574 from release 64 to 48");
    // The Key: its own button, first on the line, with the key's sign; a button that expands.
    const key = screen.getByRole("button", { name: "Key" });
    expect(caption?.firstElementChild).toBe(key);
    expect(key.querySelector("svg.key-glyph")).not.toBeNull();
    expect(key.getAttribute("aria-expanded")).toBe("false");
    expect(caption?.lastElementChild?.className).toBe("plate__say");
    // The (i) stands with the claim, and nothing of the line folds.
    const info = screen.getByRole("button", { name: "About: The path" });
    expect(info.closest(".plate__say")?.querySelector(".plate__claim")).not.toBeNull();
    expect(caption?.querySelector(".fold__toggle")).toBeNull();
  });

  /** The plate's box in a 1200 px window (the tests' window): its right edge at `right`. */
  const plateAt = (right: number) =>
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const box = this.classList.contains("plate")
        ? { left: 16, right, top: 100, bottom: 400 }
        : { left: 0, right: 0, top: 0, bottom: 0 };
      return { ...box, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top } as DOMRect;
    });

  it("opens its legend beside the drawing where the window has 360 px free at its right, in the flow", () => {
    const spy = plateAt(600);
    try {
      render(
        <Plate claim="A path" legend={[{ key: "event", swatch: null, lights: "event", text: "A split or a merge" }]}>
          <svg aria-hidden="true" />
        </Plate>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Key" }));
      const legend = screen.getByRole("region", { name: /^Key of the figure:/ });
      expect(legend.classList.contains("plate__legend--beside")).toBe(true);
      expect(legend.closest(".surface")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("opens its legend under the line where there is no room beside, on a press only; pointing at an entry lights its marks", () => {
    const spy = plateAt(1184);
    onTestFinished(() => {
      spy.mockRestore();
    });
    const { container } = render(
      <Plate
        claim="The path of ENSG00000258574"
        legend={[
          { key: "event", swatch: null, lights: "event", text: "A split or a merge" },
          { key: "gene", swatch: null, text: "A gene" },
        ]}
      >
        <svg aria-hidden="true">
          <circle data-glyph="event" />
        </svg>
      </Plate>,
    );
    const key = screen.getByRole("button", { name: "Key" });
    // Pointing never opens it.
    fireEvent.pointerEnter(key, { pointerType: "mouse" });
    expect(key.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(key);
    expect(key.getAttribute("aria-expanded")).toBe("true");
    const legend = screen.getByRole("region", { name: /^Key of the figure:/ });
    expect(legend.classList.contains("plate__legend--beside")).toBe(false);
    // In the page's flow, after the signature line: never over the drawing.
    expect(legend.closest(".plate__key-room")?.previousElementSibling?.tagName).toBe("FIGCAPTION");
    const figure = container.querySelector("figure");
    if (!figure) throw new Error("no figure");
    fireEvent.pointerOver(screen.getByText("A split or a merge"));
    expect(figure.getAttribute("data-lit-glyph")).toBe("event");
    fireEvent.pointerOver(screen.getByText("A gene"));
    expect(figure.hasAttribute("data-lit-glyph")).toBe(false);
    // A press closes it.
    fireEvent.click(key);
    expect(key.getAttribute("aria-expanded")).toBe("false");
  });

  it("stays as the visitor left it: once a Key is opened, the next figures' Keys arrive open, until one is closed", () => {
    const one = render(
      <Plate claim="One" legend={[{ key: "event", swatch: null, lights: "event", text: "A split or a merge" }]}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Key" }));
    one.unmount();
    render(
      <Plate claim="Two" legend={[{ key: "event", swatch: null, lights: "event", text: "A split or a merge" }]}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    const key = screen.getByRole("button", { name: "Key" });
    expect(key.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(key);
    expect(key.getAttribute("aria-expanded")).toBe("false");
  });

  it("sets a control of its figure above the drawing", () => {
    const { container } = render(
      <Plate claim="A walk" controls={<button type="button">Replay the path</button>}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    const parts = [...(container.querySelector("figure")?.children ?? [])].map((c) => c.className);
    expect(parts.indexOf("plate__controls")).toBe(parts.indexOf("plate__drawing") - 1);
  });

  it("sets its signature line under the drawing, and at the head only of a plate of as many rows as the data", () => {
    const order = (container: HTMLElement) =>
      [...(container.querySelector("figure")?.children ?? [])]
        .map((c) => c.className)
        .filter((c) => c.startsWith("plate__"));
    const legend = [{ key: "event", swatch: null, lights: "event" as const, text: "A split or a merge" }];
    const at = (headed: boolean) => {
      const { container, unmount } = render(
        <Plate claim="What is drawn" legend={legend} headed={headed}>
          <svg aria-hidden="true" />
        </Plate>,
      );
      const parts = order(container);
      unmount();
      return parts;
    };
    expect(at(false)).toEqual(["plate__drawing", "plate__sign"]);
    expect(at(true)).toEqual(["plate__sign", "plate__drawing"]);
  });

  it("sets the Key's baseline by its word, and on a phone the claim whole beside it", () => {
    const css = readFileSync(join(STYLES, "figure.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string, from = css) =>
      [...from.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => (m[1] ?? "").trim() === selector)?.[2] ?? "";
    expect(rule(".plate__sign")).toMatch(/align-items:\s*baseline/);
    expect(rule(".plate__key")).toMatch(/align-items:\s*baseline/);
    expect(rule(".plate__key")).not.toMatch(/align-self/);
    expect(rule(".plate__key > .key-glyph")).toMatch(/align-self:\s*center/);
    const phone = css.slice(css.indexOf("@media (--phone)", css.indexOf(".plate[data-lit-glyph]")));
    // The claim takes the room beside the Key, whole however many lines it takes.
    expect(rule(".plate__say", phone)).toMatch(/flex:\s*1/);
    expect(rule(".plate__claim")).not.toMatch(/height|overflow|clamp/);
  });

  it("has no frame: no rule of the plate's parts gives a border, a background or a shadow", () => {
    const css = readFileSync(join(STYLES, "figure.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) =>
      /\.plate(?!-key|__key|__legend)(__|\b)/.test(m[1] ?? ""),
    );
    expect(rules.length).toBeGreaterThanOrEqual(5);
    // (a reset of a button's own border or background is none: `border: 0`, `background: none`)
    const drawn = /(^|\s)(border|background|box-shadow|outline)[\w-]*\s*:(?!\s*(0|none|transparent);)/;
    for (const m of rules) expect(m[2], m[1]).not.toMatch(drawn);
  });
});

function Waiting() {
  return <p>{useWaiting() ? "waiting" : "still"}</p>;
}

describe("a wait", () => {
  it("shows once it is 150 ms old and ends with its answer; a quicker answer shows none", () => {
    vi.useFakeTimers();
    render(<Waiting />);
    const quick = beginWait();
    act(() => {
      vi.advanceTimersByTime(WAIT_SHOWN_MS - 10);
    });
    quick();
    expect(screen.getByText("still")).toBeTruthy();
    const slow = beginWait();
    act(() => {
      vi.advanceTimersByTime(WAIT_SHOWN_MS + 1);
    });
    expect(screen.getByText("waiting")).toBeTruthy();
    act(() => {
      slow();
    });
    expect(screen.getByText("still")).toBeTruthy();
    expect(waitsInHand()).toBe(0);
  });
});
