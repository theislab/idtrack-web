// @vitest-environment jsdom
// A plate that waits (DESIGN.md, "The rule", Waiting): its rule stands at once with the words of the question, and asks
// for nothing; what comes takes its place from where the rule stood; where nothing comes the rule fades.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerWaiting } from "../src/components/answer/AnswerWaiting";
import { Plate } from "../src/components/figure/Plate";
import { PlateWaiting } from "../src/components/figure/PlateWaiting";
import { ReleaseRule } from "../src/components/figure/ReleaseRule";
import { plainConversion } from "../src/lib/convertParameters";
import { postsAsked } from "../src/lib/life/layout";
import { waitsInHand } from "../src/lib/pending";
import { description } from "./fixtures";

const human = description("homo_sapiens");

/** Where each rule stands in the window: a plate that waits, and one that is drawn. */
let tops = { waiting: 0, drawn: 0 };
const animate = vi.fn<(frames: unknown, options: unknown) => object>(() => ({ finished: Promise.resolve() }));

beforeEach(() => {
  tops = { waiting: 300, drawn: 300 };
  Object.assign(HTMLElement.prototype, { animate });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const top = this.closest(".plate--waiting") ? tops.waiting : tops.drawn;
    return { top, left: 0, width: 1200, height: 400, bottom: top + 400, right: 1200 } as DOMRect;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  animate.mockClear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

const Drawn = () => (
  <Plate claim="What came">
    <ReleaseRule graph={human}>{() => <p>drawn</p>}</ReleaseRule>
  </Plate>
);

/** What a page shows: a plate that waits, the plate drawn, or why there is none. */
const Page = ({ state }: { state: "waiting" | "drawn" | "refused" }) =>
  state === "waiting" ? <PlateWaiting graph={human} /> : state === "drawn" ? <Drawn /> : <p>refused</p>;

/** The commit's microtasks. */
const settled = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("a plate that waits", () => {
  it("draws its rule at once, with the assemblies and the words of the question, and holds no request", () => {
    const before = waitsInHand();
    const { container } = render(<PlateWaiting graph={human} posts={postsAsked(84, 116)} />);
    const { textContent } = container;
    for (const words of ["GRCh38", "48", "116", "read at 84", "asked at 116"]) expect(textContent).toContain(words);
    expect(container.querySelector("figure")?.getAttribute("aria-busy")).toBe("true");
    expect(waitsInHand()).toBe(before);
  });

  it("holds the room of what will stand on the axis", () => {
    const high = (over?: number) => {
      const { container, unmount } = render(<PlateWaiting graph={human} {...(over === undefined ? {} : { over })} />);
      const height = Number(container.querySelector(".rule__svg")?.getAttribute("height"));
      unmount();
      return height;
    };
    expect(high(42)).toBe(high() + 42);
  });

  it("holds its room alone while the organism is not known", () => {
    const { container } = render(<PlateWaiting graph={null} />);
    expect(container.querySelector(".plate__room")).not.toBeNull();
    expect(container.querySelector(".rule")).toBeNull();
  });

  it("says of a conversion what its address says, and nothing of a release the data does not hold", () => {
    const words = (from: number | string | null, to: number) => {
      const parameters = { ...plainConversion("GNB2L1"), fromRelease: from, toRelease: to };
      const { container } = render(<AnswerWaiting asked={null} description={human} parameters={parameters} />);
      return [...container.querySelectorAll("text")].map((t) => t.textContent).filter((t) => /at \d/.test(t));
    };
    expect(words(84, 116)).toEqual(["read at 84", "asked at 116"]);
    expect(words(84, 84)).toEqual(["read and asked at 84"]);
    expect(words(null, 116)).toEqual(["asked at 116"]);
    expect(words("75-90", 116)).toEqual(["asked at 116"]);
    expect(words(12, 116)).toEqual(["asked at 116"]);
    expect(words(84, 999)).toEqual([]);
  });
});

describe("what comes in its place", () => {
  it("stands where the rule stood, still where nothing over it grew", async () => {
    const { rerender } = render(<Page state="waiting" />);
    rerender(<Page state="drawn" />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
  });

  it("comes down to its place from where the rule stood, where the words over it are taller", async () => {
    const { rerender } = render(<Page state="waiting" />);
    tops.drawn = 420;
    rerender(<Page state="drawn" />);
    await settled();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]?.[0]).toEqual([{ transform: "translateY(-120px)" }, { transform: "none" }]);
  });

  it("stands still where the plate that waited had no rule yet and what comes begins where it did", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const top = this.closest(".plate__drawing") ? 350 : 300;
      return { top, left: 0, width: 1200, height: 400, bottom: top + 400, right: 1200 } as DOMRect;
    });
    const { rerender } = render(<PlateWaiting key="organism" graph={null} claim="What came" />);
    rerender(<PlateWaiting key="answer" graph={human} claim="What came" />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
  });

  it("measures a plate's place where it will stand, also while the plate is on its way there", async () => {
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const waiting = element.classList.contains("plate--waiting");
      return { transform: waiting ? "matrix(1, 0, 0, 1, 0, -40)" : "none" } as CSSStyleDeclaration;
    });
    tops.waiting = 260;
    const { rerender } = render(<Page state="waiting" />);
    rerender(<Page state="drawn" />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
  });

  it("lets the rule fade where it stood when nothing comes, and leaves nothing behind", async () => {
    const { rerender } = render(<Page state="waiting" />);
    rerender(<Page state="refused" />);
    await settled();
    expect(animate.mock.calls[0]?.[0]).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    await settled();
    expect(document.querySelector(".plate--waiting")).toBeNull();
  });

  it("moves nothing under reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { rerender } = render(<Page state="waiting" />);
    tops.drawn = 420;
    rerender(<Page state="drawn" />);
    await settled();
    rerender(<Page state="waiting" />);
    rerender(<Page state="refused" />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
    expect(document.querySelector(".plate--waiting")).toBeNull();
  });

  it("does not fade a plate whose own marks came", async () => {
    const plate = (waiting: boolean) => (
      <Plate claim="The databases" waiting={waiting}>
        rows
      </Plate>
    );
    const { container, rerender } = render(plate(true));
    expect(container.querySelector("figure")?.getAttribute("aria-busy")).toBe("true");
    rerender(plate(false));
    await settled();
    expect(container.querySelector("figure")?.hasAttribute("aria-busy")).toBe(false);
    expect(animate).not.toHaveBeenCalled();
  });
});
