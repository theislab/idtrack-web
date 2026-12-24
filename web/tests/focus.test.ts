// @vitest-environment jsdom
// Focus moved on purpose (lib/focus.ts): what is focused is brought into view where it is not, and the band under the
// masthead that stays is not in view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusWhenThere } from "../src/lib/focus";
import { linksTo } from "../src/lib/place";

/** A heading `top` px under the window's edge, on a page that keeps `kept` px free for its masthead, over it a form of
 *  `folding` px that is just folding away and one of 300 px that stays; to where focusing the heading scrolls the page,
 *  null: it does not. */
function scrolled(top: number, kept: string, folding = 0): number | null {
  document.documentElement.style.scrollPaddingTop = kept;
  document.body.innerHTML =
    '<main><div class="fold__frame is-closing"></div><div class="fold__frame"></div><h1>An answer</h1></main>';
  const [closing, open, heading] = document.querySelectorAll<HTMLElement>("main > *");
  if (!closing || !open || !heading) throw new Error("no page");
  closing.getBoundingClientRect = () => new DOMRect(0, 0, 300, folding);
  open.getBoundingClientRect = () => new DOMRect(0, folding, 300, 300);
  heading.getBoundingClientRect = () => new DOMRect(0, top, 300, 32);
  const scrollTo = vi.fn<(to: ScrollToOptions) => void>();
  vi.stubGlobal("scrollTo", scrollTo);
  focusWhenThere(() => document.body, "h1")();
  expect(document.activeElement).toBe(heading);
  return scrollTo.mock.calls[0]?.[0].top ?? null;
}

describe("the focus moved to an answer", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("style");
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("scrolls to a heading over the window, under it, or under the masthead, and to no other", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(scrolled(-10, "80px")).toBe(-90);
    expect(scrolled(27, "80px")).toBe(-53);
    expect(scrolled(window.innerHeight - 10, "80px")).toBe(window.innerHeight - 90);
    expect(scrolled(200, "80px")).toBeNull();
    // Where no masthead stays, the band is the page's.
    expect(scrolled(27, "0px")).toBeNull();
  });

  it("goes by where the heading will stand once the form over it has folded away", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const under = window.innerHeight + 40;
    expect(scrolled(under, "80px")).toBe(under - 80);
    expect(scrolled(under, "80px", 400)).toBeNull();
    expect(scrolled(300, "80px", 400)).toBe(-180);
  });
});

describe("the focus given back to one of several links to an address", () => {
  const focused = () => document.activeElement?.textContent;
  const seek = () => focusWhenThere(() => document.body, linksTo("/docs"), { nth: 1, timeout: 1000, otherwise: "h1" });
  const link = (text: string) => `<a href="/docs">${text}</a>`;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    HTMLElement.prototype.scrollIntoView = () => undefined;
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is the one that was pressed, also where it is drawn after the first", async () => {
    document.body.innerHTML = `<h1>A page</h1>${link("one")}`;
    seek();
    expect(document.activeElement).toBe(document.body);
    document.body.insertAdjacentHTML("beforeend", link("two") + link("three"));
    await vi.advanceTimersByTimeAsync(0);
    expect(focused()).toBe("two");
  });

  it("is the first where that one is no longer there, and the heading where none is", async () => {
    document.body.innerHTML = `<h1>A page</h1>${link("one")}`;
    seek();
    await vi.advanceTimersByTimeAsync(1000);
    expect(focused()).toBe("one");
    document.body.innerHTML = "<h1>A page</h1>";
    seek();
    await vi.advanceTimersByTimeAsync(1000);
    expect(focused()).toBe("A page");
  });
});
