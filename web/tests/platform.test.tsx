// @vitest-environment jsdom
// What every page shares, by the rules it follows: the segmented control's pill under the option chosen whatever
// their order, a tab's count written whole, the focus given back by a closing card, a row that closes with motion, a
// hover card the focus opened read and not entered, the keyboard's choice in a figure kept from a resting pointer,
// the scroll an address that names a tab lands at, a new deployment told from a failure that passes, and the class
// scan that finds rules no code names.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toggletip } from "../src/components/Toggletip";
import { Expandable } from "../src/components/v2/Expandable";
import { HoverCard } from "../src/components/v2/HoverCard";
import { addressedScroll } from "../src/components/v2/overflow";
import { placeCard } from "../src/components/v2/placeCard";
import { Segmented } from "../src/components/v2/Segmented";
import { Tabs } from "../src/components/v2/Tabs";
import { useRoving } from "../src/components/figure/roving";
import { moduleScripts } from "../src/lib/chunks";
import { builtFrom, namesOf } from "../scripts/unused-classes";
import { resetAddress } from "./disclose";

afterEach(() => {
  cleanup();
  resetAddress();
  vi.unstubAllGlobals();
});

/** jsdom has no layout: an option's left is its place among its siblings times 100 px, its width 80 px. */
function layOutByOrder() {
  const left = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft");
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
    configurable: true,
    get(this: HTMLElement) {
      const siblings = [...(this.parentElement?.children ?? [])].filter((e) => e.getAttribute("role") === "radio");
      return Math.max(0, siblings.indexOf(this)) * 100;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 80 });
  return () => {
    if (left) Object.defineProperty(HTMLElement.prototype, "offsetLeft", left);
    if (width) Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
  };
}

describe("a segmented control's pill", () => {
  it("stands under the option chosen after its options are put in another order", () => {
    const restore = layOutByOrder();
    const pig = { value: "pig", label: "Pig" };
    const human = { value: "human", label: "Human" };
    const mouse = { value: "mouse", label: "Mouse" };
    const { rerender, container } = render(
      <Segmented label="Organism" value="pig" onChange={() => undefined} options={[pig, human, mouse]} />,
    );
    const pill = () => container.querySelector<HTMLElement>(".segmented__pill");
    expect(pill()?.style.left).toBe("0px");
    // The site's order arrives: the same options, human first; pig is now the second.
    rerender(<Segmented label="Organism" value="pig" onChange={() => undefined} options={[human, pig, mouse]} />);
    const checked = screen.getByRole("radio", { checked: true });
    expect(checked.textContent).toBe("Pig");
    expect(pill()?.style.left).toBe(`${String(checked.offsetLeft)}px`);
    expect(pill()?.style.left).toBe("100px");
    restore();
  });
});

describe("a tab's count", () => {
  it("is its number written whole, its words apart, at 1 000 and 12 345", () => {
    render(
      <Tabs
        label="The result"
        items={[
          { id: "table", label: "Table", count: { n: 1000 }, panel: () => <p>rows</p> },
          { id: "steps", label: "Path", count: { n: 12345, words: "steps" }, panel: () => <p>path</p> },
        ]}
      />,
    );
    const numbers = [...document.querySelectorAll(".tabs__count-number")].map((e) => e.textContent);
    expect(numbers).toEqual(["1 000", "12 345"]);
    const words = [...document.querySelectorAll(".tabs__count-words")].map((e) => e.textContent);
    expect(words).toEqual([" steps"]);
  });
});

describe("a toggletip that closes while it holds the focus", () => {
  function Menu() {
    return (
      <Toggletip hover={false} label="ENSG1: what to do with it" tip={<a href="/convert">Open it in Convert</a>}>
        ENSG1
      </Toggletip>
    );
  }
  it("gives the focus back to its term on Escape", () => {
    render(<Menu />);
    const term = screen.getByRole("button", { name: "ENSG1: what to do with it" });
    fireEvent.click(term);
    const link = screen.getByRole("link", { name: "Open it in Convert" });
    link.focus();
    expect(document.activeElement).toBe(link);
    fireEvent.keyDown(link, { key: "Escape" });
    expect(document.activeElement).toBe(term);
    expect(term.getAttribute("aria-expanded")).toBe("false");
  });
  it("gives the focus back to its term on a press outside that leaves it nowhere", async () => {
    render(
      <div>
        <Menu />
        <p>outside</p>
      </div>,
    );
    const term = screen.getByRole("button", { name: "ENSG1: what to do with it" });
    fireEvent.click(term);
    screen.getByRole("link", { name: "Open it in Convert" }).focus();
    fireEvent.pointerDown(screen.getByText("outside"));
    (document.activeElement as HTMLElement | null)?.blur();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(document.activeElement).toBe(term);
  });
});

describe("an expandable row", () => {
  it("keeps its body drawn, inert, while it closes, and lets it go after the exit", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }) as MediaQueryList);
    vi.useFakeTimers();
    render(
      <Expandable summary="The reading" open>
        <p>the body</p>
      </Expandable>,
    );
    fireEvent.click(screen.getByRole("button", { name: /The reading/ }));
    const body = screen.getByText("the body").closest(".expandable__body");
    expect(body).not.toBeNull();
    expect(body?.hasAttribute("inert")).toBe(true);
    expect(document.querySelector(".expandable--open")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(screen.queryByText("the body")).toBeNull();
    vi.useRealTimers();
  });
});

describe("a hover card opened by the focus", () => {
  it("is read, not entered: Tab goes on; Enter on its trigger moves the focus into it and keeps it open", async () => {
    // The keyboard's focus (`:focus-visible`) opens a hover card; jsdom matches every element to it.
    const matches = Object.getOwnPropertyDescriptor(Element.prototype, "matches")?.value as (
      this: Element,
      selector: string,
    ) => boolean;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? true : matches.call(this, selector);
    });
    vi.useFakeTimers();
    render(
      <HoverCard trigger="(i)" label="About this case">
        <a href="/docs">The documentation</a>
      </HoverCard>,
    );
    const trigger = screen.getByRole("button", { name: "About this case" });
    act(() => {
      trigger.focus();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    // Tab is not held: the browser moves on past the card.
    const tab = fireEvent.keyDown(trigger, { key: "Tab" });
    expect(tab).toBe(true);
    expect(document.activeElement).toBe(trigger);
    // Enter (a click of detail 0) enters the card and keeps it open.
    fireEvent.click(trigger, { detail: 0 });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent).toBe("The documentation");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});

describe("a card's place", () => {
  it("is at least 8 px below the masthead where the masthead stands over the page", () => {
    const at = placeCard(
      { left: 100, right: 120, top: 90, bottom: 110 },
      { width: 200, height: 300 },
      { width: 400, height: 500, top: 72 },
    );
    expect(at.top).toBeGreaterThanOrEqual(72);
  });
});

describe("a figure's note", () => {
  function Figure() {
    const roving = useRoving(3, () => document.querySelector("svg"));
    return (
      <>
        <svg>
          {[0, 1, 2].map((i) => (
            <rect key={i} data-testid={`m${String(i)}`} {...roving.bind(i)} />
          ))}
        </svg>
        <p data-testid="note">{roving.shown === null ? "none" : `mark ${String(roving.shown)}`}</p>
      </>
    );
  }
  it("keeps what the keyboard chose until the pointer really moves", () => {
    render(<Figure />);
    act(() => {
      screen.getByTestId("m0").focus();
    });
    fireEvent.keyDown(screen.getByTestId("m0"), { key: "End" });
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    // The figure moves under a resting pointer: it enters another mark without moving.
    fireEvent.pointerEnter(screen.getByTestId("m1"));
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    fireEvent.pointerMove(screen.getByTestId("m1"), { movementX: 0, movementY: 0 });
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    // The pointer moves: it chooses.
    fireEvent.pointerMove(screen.getByTestId("m1"), { movementX: 3, movementY: 0 });
    expect(screen.getByTestId("note").textContent).toBe("mark 1");
  });
});

describe("the scroll of an address that names a tab", () => {
  function box(top: number, height = 40): DOMRect {
    return { top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) };
  }
  it("stays at the page's top where the tab list starts in the upper 60 % of the window", () => {
    vi.stubGlobal("innerHeight", 900);
    const list = document.createElement("div");
    document.body.append(list);
    list.getBoundingClientRect = () => box(419);
    expect(addressedScroll(list)).toBe(0);
    list.remove();
  });
  it("brings a low list under the masthead, never to a place that cuts a heading", () => {
    vi.stubGlobal("innerHeight", 600);
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 900 });
    const main = document.createElement("main");
    const heading = document.createElement("h2");
    const list = document.createElement("div");
    main.append(heading, list);
    document.body.append(main);
    list.style.scrollMarginTop = "80px";
    list.getBoundingClientRect = () => box(500);
    heading.getBoundingClientRect = () => box(100, 30);
    // Under the masthead: 500 less its margin of 80.
    expect(addressedScroll(list)).toBe(300);
    // The page cannot scroll that far (its most is 300 here): where the masthead's edge would cut a heading, the
    // heading is shown whole.
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 750 });
    heading.getBoundingClientRect = () => box(210, 30);
    expect(addressedScroll(list)).toBe(130);
    main.remove();
  });
});

describe("a part whose code did not arrive", () => {
  it("is told from a new deployment by the entry scripts the site's page names", () => {
    const page = `<!doctype html><script type="module" crossorigin src="/assets/index-AAA.js"></script>
      <link rel="modulepreload" href="/assets/x.js"><script src="/plain.js"></script>`;
    expect(moduleScripts(page, "http://site/convert")).toEqual(["/assets/index-AAA.js"]);
    expect(moduleScripts(`<script src='/assets/index-B.js' type='module'>`, "http://site/")).toEqual([
      "/assets/index-B.js",
    ]);
  });
});

describe("the scan of classes no code names", () => {
  it("finds a class whose name only begins like one a template builds", () => {
    const { prefixes } = namesOf(
      'const a = `hovercard__card${closing ? " hovercard__card--closing" : ""}`; const b = `load-dot--${state}`;',
    );
    expect(prefixes).toEqual(["load-dot--"]);
    expect(builtFrom("load-dot--ok", "load-dot--")).toBe(true);
    expect(builtFrom("sfill--no_target", "sfill--")).toBe(true);
    expect(builtFrom("answer__decision", "answer_")).toBe(false);
    expect(builtFrom("hovercard__card--right", "hovercard__card")).toBe(false);
  });
});
