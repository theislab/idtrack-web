// @vitest-environment jsdom
// What every page shares, by the rules it follows: the segmented control's ground under the option chosen whatever
// their order, a row that closes with motion, the keyboard's choice in a figure kept from a resting pointer, a new
// deployment told from a failure that passes, and the class scan that finds rules no code names.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRef } from "react";
import { gutterOf } from "../src/components/figure/gutter";
import { Expandable } from "../src/components/v2/Expandable";
import { placeCard } from "../src/components/v2/placeCard";
import { Segmented } from "../src/components/v2/Segmented";
import { useRoving } from "../src/components/figure/roving";
import { useDrawAlong } from "../src/lib/drawAlong";
import { entryOf, reloadForKeptFailure, reloadSaid, reloadToSay } from "../src/lib/chunks";
import { builtFrom, namesOf } from "../scripts/unused-classes";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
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

describe("a segmented control's ground", () => {
  it("stands under the option chosen after its options are put in another order", () => {
    const restore = layOutByOrder();
    const pig = { value: "pig", label: "Pig" };
    const human = { value: "human", label: "Human" };
    const mouse = { value: "mouse", label: "Mouse" };
    const { rerender, container } = render(
      <Segmented label="Organism" value="pig" onChange={() => undefined} options={[pig, human, mouse]} />,
    );
    const ground = () => container.querySelector<HTMLElement>(".segmented__chosen");
    expect(ground()?.style.left).toBe("0px");
    // The site's order arrives: the same options, human first; pig is now the second.
    rerender(<Segmented label="Organism" value="pig" onChange={() => undefined} options={[human, pig, mouse]} />);
    const checked = screen.getByRole("radio", { checked: true });
    expect(checked.textContent).toBe("Pig");
    expect(ground()?.style.left).toBe(`${String(checked.offsetLeft)}px`);
    expect(ground()?.style.left).toBe("100px");
    restore();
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
    expect(body?.closest("[inert]")).not.toBeNull();
    expect(document.querySelector(".expandable--open")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(screen.queryByText("the body")).toBeNull();
    vi.useRealTimers();
  });
});

describe("what is drawn along time", () => {
  it("is uncovered from the axis on: the words of the gutter stand from the first frame", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }) as MediaQueryList);
    const from: unknown[] = [];
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get");
    Reflect.set(Element.prototype, "animate", (frames: Keyframe[]) => {
      from.push(frames[0]?.["clipPath"]);
      return { playState: "finished" };
    });
    function Drawing({ name }: { name: string }) {
      const box = useRef<HTMLDivElement>(null);
      useDrawAlong(box, name, 600);
      return <div ref={box} />;
    }
    try {
      width.mockReturnValue(1232);
      render(<Drawing name="wide" />);
      width.mockReturnValue(358);
      render(<Drawing name="narrow" />);
      expect(from[0]).toBe(`inset(0 calc(100% - ${String(gutterOf(1232))}px) 0 0)`);
      expect(from[1]).toBe("inset(0 calc(100% - 0px) 0 0)");
    } finally {
      Reflect.deleteProperty(Element.prototype, "animate");
      width.mockRestore();
    }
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
  it("waits for the pointer to move, where the figure is drawn under one at rest", () => {
    fireEvent.pointerMove(document.body, { clientX: 20, clientY: 20 });
    render(<Figure />);
    const note = () => screen.getByTestId("note").textContent;
    fireEvent.pointerEnter(screen.getByTestId("m1"), { pointerType: "mouse" });
    fireEvent.pointerMove(screen.getByTestId("m1"), { clientX: 20, clientY: 20 });
    expect(note()).toBe("none");
    fireEvent.pointerMove(screen.getByTestId("m1"), { clientX: 21, clientY: 20 });
    expect(note()).toBe("mark 1");
    // A finger points by touching.
    fireEvent.pointerEnter(screen.getByTestId("m2"), { pointerType: "touch" });
    expect(note()).toBe("mark 2");
  });
  it("keeps what the keyboard chose until the pointer really moves", () => {
    render(<Figure />);
    fireEvent.pointerMove(document.body, { clientX: 40, clientY: 40 });
    act(() => {
      screen.getByTestId("m0").focus();
    });
    fireEvent.keyDown(screen.getByTestId("m0"), { key: "End" });
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    // The figure moves under a resting pointer: it enters another mark without moving, and is told a
    // move at the place it had.
    fireEvent.pointerEnter(screen.getByTestId("m1"));
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    fireEvent.pointerMove(screen.getByTestId("m1"), { clientX: 40, clientY: 40 });
    expect(screen.getByTestId("note").textContent).toBe("mark 2");
    // The pointer moves: it chooses.
    fireEvent.pointerMove(screen.getByTestId("m1"), { clientX: 43, clientY: 40 });
    expect(screen.getByTestId("note").textContent).toBe("mark 1");
  });
});

describe("a part whose code did not arrive", () => {
  it("is told from a new deployment by the entry script the site's page names", () => {
    const page = `<!doctype html><link rel="modulepreload" fetchpriority="low" crossorigin href="/assets/x.js">
      <link rel="modulepreload" crossorigin data-entry href="/assets/index-AAA.js"><script src="/plain.js"></script>`;
    expect(entryOf(page, "http://site/convert")).toBe("/assets/index-AAA.js");
    expect(entryOf(`<script type="module" src="/src/main.tsx"></script>`, "http://site/")).toBeNull();
  });
});

describe("the scan of classes no code names", () => {
  it("finds a class whose name only begins like one a template builds", () => {
    const { prefixes } = namesOf(
      'const a = `palette__sheet${closing ? " palette__sheet--closing" : ""}`; const b = `load-state--${state}`;',
    );
    expect(prefixes).toEqual(["load-state--"]);
    expect(builtFrom("load-state--ok", "load-state--")).toBe(true);
    expect(builtFrom("sfill--no_target", "sfill--")).toBe(true);
    expect(builtFrom("answer__decision", "answer_")).toBe(false);
    expect(builtFrom("palette__sheet--right", "palette__sheet")).toBe(false);
  });
});

describe("the notice of a reload for code", () => {
  const reloaded = (minutes: number) => {
    const at = Date.now() - minutes * 60_000;
    window.sessionStorage.setItem("idtrack:reloaded-for-code", JSON.stringify({ at, path: "/", said: false }));
  };

  it("is said once, however often a page is drawn before it stands, and the guard against a second reload stays", () => {
    reloaded(1);
    expect([reloadToSay(), reloadToSay()]).toEqual([true, true]);
    reloadSaid();
    expect(reloadToSay()).toBe(false);
    expect(window.sessionStorage.getItem("idtrack:reloaded-for-code")).toContain('"said":true');
  });

  it("is not said of a reload long ago, or where there was none", () => {
    reloaded(6);
    expect(reloadToSay()).toBe(false);
    window.sessionStorage.removeItem("idtrack:reloaded-for-code");
    expect(reloadToSay()).toBe(false);
  });

  it("is not said of a reload for a failure the browser kept, whose guard holds all the same", () => {
    window.sessionStorage.removeItem("idtrack:reloaded-for-code");
    expect(reloadForKeptFailure()).toBe(true);
    expect(reloadToSay()).toBe(false);
    expect(reloadForKeptFailure()).toBe(false);
  });
});
