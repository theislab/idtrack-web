// @vitest-environment jsdom
// The system every page draws with (DESIGN.md, "The figure grammar" and "How the page behaves"): a plate is one figure
// with one caption that signs its request and has no frame; a wait shows after 150 ms and ends with its answer; an
// identifier lit in one place is lit wherever it is drawn; a view transition's name is held by one element.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cutRequest } from "../src/components/figure/labels";
import { Plate } from "../src/components/figure/Plate";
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

  it("is one figure with one caption: the claim, Key, More and the request at its end", () => {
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
    expect(screen.getByRole("button", { name: "Key of the figure" })).toBeTruthy();
    // The request, whole for a screen reader, cut in its middle on the line; the last of the line's parts.
    expect(caption?.textContent).toContain(request);
    const parts = [...(caption?.children ?? [])].map((c) => c.className);
    expect(parts.indexOf("plate__request mono")).toBe(parts.length - 1);
    // More unfolds the rest under the line.
    fireEvent.click(screen.getByRole("button", { name: "More about this figure" }));
    expect(caption?.textContent).toContain("Each lane is one stable id.");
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
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.plate(__|\b)(?!-key)/.test(m[1] ?? ""));
    expect(rules.length).toBeGreaterThanOrEqual(5);
    // (a reset of a button's own border or background is none: `border: 0`, `background: none`)
    const drawn = /(^|\s)(border|background|box-shadow|outline)[\w-]*\s*:(?!\s*(0|none|transparent);)/;
    for (const m of rules) expect(m[2], m[1]).not.toMatch(drawn);
  });

  it("cuts a long request in its middle and keeps its start and its end", () => {
    const cut = cutRequest(request, 40);
    expect(cut).toHaveLength(40);
    expect(cut.startsWith("GET /api/v1/organ")).toBe(true);
    expect(cut.endsWith("Ensembl%20gene")).toBe(true);
    expect(cut).toContain("…");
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
  it("is lit wherever it is drawn, by its stable id, and unlit within 120 ms of the pointer leaving", () => {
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
  it("reads More, as a plate's signature line does, and is named for a screen reader as the figure's more", () => {
    render(
      <p>
        <CaptionMore lead="The claim.">How to read it.</CaptionMore>
      </p>,
    );
    const toggle = screen.getByRole("button", { name: "More about this figure" });
    expect(toggle.textContent).toBe("More");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Less about this figure" }).textContent).toBe("Less");
  });
});
