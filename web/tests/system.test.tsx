// @vitest-environment jsdom
// The system every page draws with (DESIGN.md, "The figure grammar" and "How the page behaves"): a plate is one figure
// with one caption that signs its request and has no frame; a wait shows after 150 ms and ends with its answer; an
// identifier lit in one place is lit wherever it is drawn; a view transition's name is held by one element.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { cutRequest } from "../src/components/figure/labels";
import { Plate } from "../src/components/figure/Plate";
import { setKeysOpen } from "../src/components/figure/keyState";
import { glyphEntries } from "../src/components/figure/legendEntries";
import { CaptionMore } from "../src/components/v2/CaptionMore";
import { Skeleton } from "../src/components/ui";
import { light, litKey, litProps, unlight, useLit, UNLIT_MS } from "../src/lib/lit";
import { beginWait, useWaiting, WAIT_SHOWN_MS, waitsInHand } from "../src/lib/pending";
import { nameView, useViewName } from "../src/lib/router";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const STYLES = join(import.meta.dirname, "..", "src", "styles");

describe("a plate", () => {
  const request = "GET /api/v1/organisms/homo_sapiens/convert?id=ENSG00000258574&from=64&to=48&db=Ensembl%20gene";

  afterEach(() => {
    setKeysOpen(false);
  });

  it("is one figure with one caption: the Key first, the claim, More and the request at its end", () => {
    const { container } = render(
      <Plate
        claim="The path of ENSG00000258574 from release 64 to 48"
        request={request}
        legend={[{ key: "gene", glyph: "gene", text: "A gene over the releases the path holds it" }]}
        more="Each lane is one stable id."
        rule={<svg aria-hidden="true" />}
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
    // The request, whole for a screen reader, cut on the line; the last of the line's parts.
    expect(caption?.textContent).toContain(request);
    const parts = [...(caption?.children ?? [])].map((c) => c.className);
    expect(parts.indexOf("plate__request mono")).toBe(parts.length - 1);
    // More is a fold: it begins with its chevron and unfolds the rest under the line.
    const more = screen.getByRole("button", { name: "More about this figure" });
    expect(more.firstElementChild?.classList.contains("fold__chevron")).toBe(true);
    fireEvent.click(more);
    expect(caption?.textContent).toContain("Each lane is one stable id.");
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
        <Plate claim="A path" request="GET /a" legend={[{ key: "event", glyph: "event", text: "A split or a merge" }]}>
          <svg aria-hidden="true" />
        </Plate>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Key" }));
      const legend = screen.getByRole("region", { name: "Key of the figure" });
      expect(legend.classList.contains("plate__legend--beside")).toBe(true);
      expect(legend.closest(".hovercard__card")).toBeNull();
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
        request={request}
        legend={[
          { key: "event", glyph: "event", text: "A split or a merge" },
          { key: "gene", glyph: "gene", text: "A gene" },
        ]}
      >
        <svg aria-hidden="true">
          <circle className="fig-glyph fig-glyph--event" data-glyph="event" />
        </svg>
      </Plate>,
    );
    const key = screen.getByRole("button", { name: "Key" });
    // Pointing never opens it.
    fireEvent.pointerEnter(key, { pointerType: "mouse" });
    expect(key.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(key);
    expect(key.getAttribute("aria-expanded")).toBe("true");
    const legend = screen.getByRole("region", { name: "Key of the figure" });
    expect(legend.classList.contains("plate__legend--beside")).toBe(false);
    // In the page's flow, after the signature line: never over the drawing.
    expect(legend.previousElementSibling?.tagName).toBe("FIGCAPTION");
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
      <Plate claim="One" request="GET /a" legend={[{ key: "event", glyph: "event", text: "A split or a merge" }]}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Key" }));
    one.unmount();
    render(
      <Plate claim="Two" request="GET /b" legend={[{ key: "event", glyph: "event", text: "A split or a merge" }]}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    const key = screen.getByRole("button", { name: "Key" });
    expect(key.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(key);
    expect(key.getAttribute("aria-expanded")).toBe("false");
  });

  it("names, from the marks a figure draws, one entry for each kind, in the order a path is read", () => {
    const entries = glyphEntries(["final", "event", "form", "event", "version"]);
    expect(entries.map((e) => e.glyph)).toEqual(["form", "version", "event", "final"]);
  });

  it("sets a control of its figure above the drawing", () => {
    const { container } = render(
      <Plate claim="A walk" request="GET /a" controls={<button type="button">Replay the path</button>}>
        <svg aria-hidden="true" />
      </Plate>,
    );
    const parts = [...(container.querySelector("figure")?.children ?? [])].map((c) => c.className);
    expect(parts.indexOf("plate__controls")).toBe(parts.indexOf("plate__drawing") - 1);
  });

  it("holds the page's release rule for the view transition while it is the first plate", () => {
    const { container } = render(
      <>
        <Plate claim="One" request="GET /a" rule={<span />}>
          <span />
        </Plate>
        <Plate claim="Two" request="GET /b" rule={<span />}>
          <span />
        </Plate>
      </>,
    );
    const rules = [...container.querySelectorAll<HTMLElement>(".plate__rule")];
    expect(rules.map((r) => r.style.getPropertyValue("view-transition-name"))).toEqual(["release-rule", ""]);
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

  it("cuts a long request by its switches first, then its path's middle, and keeps what names the source", () => {
    const answer =
      "GET /api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000258574&from_release=64&to_release=48&explain=true&allow_bridges=true";
    const cut = cutRequest(answer);
    // The identifier and both releases stay whole; the switches go first, marked by "&…".
    for (const kept of ["identifier=ENSG00000258574", "from_release=64", "to_release=48", "homo_sapiens/convert"])
      expect(cut).toContain(kept);
    expect(cut).not.toContain("explain");
    expect(cut).toBe("GET …/homo_sapiens/convert?identifier=ENSG00000258574&from_release=64&to_release=48&…");
    // A database asked is a value, never a switch: it stays.
    expect(cutRequest(request, 40)).toContain("db=Ensembl%20gene");
    expect(cutRequest(request, 40)).toContain("id=ENSG00000258574");
    // Where the switches alone make the room, the path stays whole.
    expect(cutRequest("GET /api/v1/organisms/sus_scrofa/convert?identifier=afp&explain=true")).toBe(
      "GET /api/v1/organisms/sus_scrofa/convert?identifier=afp&explain=true",
    );
    expect(cutRequest("GET /api/v1/organisms/sus_scrofa/convert?identifier=afp&explain=true", 60)).toBe(
      "GET /api/v1/organisms/sus_scrofa/convert?identifier=afp&…",
    );
    // A request without a query is cut in its middle, its start and end kept.
    const plain = `idtrack-reproducibility ${"0".repeat(40)}: results/index.tsv`;
    const short = cutRequest(plain, 40);
    expect(short).toHaveLength(40);
    expect(short.endsWith("index.tsv")).toBe(true);
    expect(cutRequest("GET /api/v1/organisms")).toBe("GET /api/v1/organisms");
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

  it("lasts while a place is held for what is on its way (a skeleton)", () => {
    const { unmount } = render(<Skeleton />);
    expect(waitsInHand()).toBe(1);
    unmount();
    expect(waitsInHand()).toBe(0);
  });

  it("is still: no stylesheet animates a skeleton", () => {
    const app = readFileSync(join(STYLES, "app.css"), "utf8");
    expect(app).not.toMatch(/@keyframes shimmer/);
    const skeleton = /\.skeleton \{([^}]*)\}/.exec(app)?.[1] ?? "";
    expect(skeleton).not.toMatch(/animation|background/);
  });
});

function Word({ id, text }: { id: string; text: string }) {
  const lit = useLit(id);
  return <span {...litProps(id, lit)}>{text}</span>;
}

describe("a lit identifier", () => {
  it("is lit wherever it is drawn, by its stable id, and unlit 80 ms after the pointer leaves", () => {
    vi.useFakeTimers();
    render(
      <>
        <Word id="ENSG00000258574" text="lane" />
        <Word id="ENSG00000258574.1" text="verdict" />
        <Word id="ENSG00000183483.1" text="answer" />
      </>,
    );
    fireEvent.pointerEnter(screen.getByText("lane"));
    expect(screen.getByText("lane").hasAttribute("data-lit")).toBe(true);
    expect(screen.getByText("verdict").hasAttribute("data-lit")).toBe(true);
    expect(screen.getByText("answer").hasAttribute("data-lit")).toBe(false);
    fireEvent.pointerLeave(screen.getByText("lane"));
    act(() => {
      vi.advanceTimersByTime(UNLIT_MS);
    });
    expect(UNLIT_MS).toBeLessThanOrEqual(120);
    expect(screen.getByText("verdict").hasAttribute("data-lit")).toBe(false);
    expect(litKey("TP53")).toBe("TP53");
    act(() => {
      light("TP53");
      unlight("TP53");
      light(null);
    });
  });
});

function Named({ name }: { name: "path" | "field" }) {
  return <span data-testid={name} ref={useViewName(name)} />;
}

describe("a view transition's names", () => {
  it("are held by one element each: a press that names a sketch takes the name from whoever held it", () => {
    render(<Named name="path" />);
    const held = screen.getByTestId("path");
    expect(held.style.getPropertyValue("view-transition-name")).toBe("path");
    const pressed = document.createElement("span");
    document.body.append(pressed);
    nameView(pressed, "path");
    expect(pressed.style.getPropertyValue("view-transition-name")).toBe("path");
    expect(held.style.getPropertyValue("view-transition-name")).toBe("");
    pressed.remove();
  });
});

describe("a fold of a caption", () => {
  it("is a fold that reads More, as a plate's signature line does, named for a screen reader as the figure's more", () => {
    render(
      <p>
        <CaptionMore lead="The claim.">How to read it.</CaptionMore>
      </p>,
    );
    const toggle = screen.getByRole("button", { name: "More about this figure" });
    expect(toggle.textContent).toBe("More");
    expect(toggle.firstElementChild?.classList.contains("fold__chevron")).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});
