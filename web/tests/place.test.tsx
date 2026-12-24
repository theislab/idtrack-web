// @vitest-environment jsdom
// The reader's place in the visit's history (lib/place.ts): what a page keeps comes back with Back, and only with its
// own entry; a page the reader is back on is scrolled to their place as soon as it is tall enough, until they move.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusWhenThere } from "../src/lib/focus";
import { givingBack, linkOf, placeOf, useKept } from "../src/lib/place";
import { navigate, useLocation } from "../src/lib/router";

const isText = (value: unknown): value is string => typeof value === "string";

function Page() {
  const { path } = useLocation();
  const [sought, setSought] = useKept("sought", "", isText);
  return (
    <>
      <h1>{path}</h1>
      <input
        aria-label="Find"
        value={sought}
        onChange={(event) => {
          setSought(event.target.value);
        }}
      />
    </>
  );
}

let grow: () => void = () => undefined;
let height = 0;

beforeEach(() => {
  window.history.replaceState(null, "", "/batch");
  height = 5000;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        grow = callback;
      }
      observe() {
        grow();
      }
      disconnect() {
        grow = () => undefined;
      }
    },
  );
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(() => height);
  vi.spyOn(window, "scrollTo").mockImplementation(((to: ScrollToOptions) => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: to.top ?? 0 });
  }) as typeof window.scrollTo);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

const back = () =>
  act(async () => {
    const arrived = new Promise((resolve) => {
      window.addEventListener("popstate", resolve, { once: true });
    });
    window.history.back();
    await arrived;
  });
const go = (to: string) => {
  act(() => {
    navigate(to);
  });
};
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Find" });

describe("the reader's place", () => {
  it("brings back what a page kept with its own entry, and with no other", async () => {
    render(<Page />);
    fireEvent.change(field(), { target: { value: "MLL" } });
    go("/convert?id=MLL2");
    expect(field().value).toBe("");
    await back();
    expect(screen.getByRole("heading").textContent).toBe("/batch");
    expect(field().value).toBe("MLL");
    // An address corrected is the same entry.
    act(() => {
      navigate("/batch?organism=homo_sapiens", { replace: true });
    });
    expect(field().value).toBe("MLL");
  });

  it("is given back once the page is tall enough, and until the reader moves", async () => {
    render(<Page />);
    window.scrollTo({ top: 1300 });
    go("/convert?id=MLL2");
    expect(window.scrollY).toBe(0);
    height = 1600;
    await back();
    expect(window.scrollY).toBe(1600 - window.innerHeight);
    expect(givingBack()).toBe(true);
    // The focus moves, and the page stays.
    const heading = screen.getByRole("heading");
    const view = vi.fn();
    heading.scrollIntoView = view;
    focusWhenThere(() => document.body, "h1")();
    expect(document.activeElement).toBe(heading);
    expect(view).not.toHaveBeenCalled();
    height = 4000;
    act(() => {
      grow();
    });
    expect(window.scrollY).toBe(1300);
    fireEvent.pointerDown(document.body);
    expect(givingBack()).toBe(false);
    window.scrollTo({ top: 200 });
    grow();
    expect(window.scrollY).toBe(200);
  });

  it("is no place where an entry holds none", () => {
    expect(placeOf(null)).toBeNull();
    expect(placeOf({ kept: {} })).toBeNull();
    expect(placeOf({ y: 4, link: { to: "/docs" }, other: 1 })).toEqual({ y: 4 });
    expect(placeOf({ y: 4, link: { to: "/docs", nth: 1 } })).toEqual({ y: 4, link: { to: "/docs", nth: 1 } });
  });

  it("knows which of a page's links to one address was pressed", () => {
    document.body.innerHTML = `<header><a href="/docs">Docs</a></header><main>
      <a href="/docs">one</a><a href="/about">about</a><a href="/docs"><b>two</b></a></main>`;
    const main = document.querySelector("main");
    const pressed = linkOf(document.querySelector("main b"));
    expect(pressed).toEqual({ to: "/docs", nth: 1 });
    expect(linkOf(main)).toBeNull();
    // The masthead is on every page: no place in this one.
    expect(linkOf(document.querySelector("header a"))).toBeNull();
  });
});
