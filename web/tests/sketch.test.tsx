// @vitest-environment jsdom
// The thread in miniature and the pen (components/figure/PathSketch.tsx, usePen.ts, lib/path/sketch.ts): a sketch
// draws exactly the answer's best path (a lane per stable gene id it passes through, a knot per step every page
// counts, each in its glyph), and the pen times a draw from the path's length, draws a key once a page session and
// draws nothing under reduced motion.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode, useRef } from "react";
import type { ConversionResult } from "../src/api/types";
import { PathSketch } from "../src/components/figure/PathSketch";
import { Pen } from "../src/components/figure/Pen";
import { penRole } from "../src/components/figure/penRole";
import { usePen, type PenControl } from "../src/components/figure/usePen";
import { DRAW_MAX_MS, DRAW_MIN_MS, drawDuration, PEN_PACE, penTiming, RING_MS, CONTEXT_MS } from "../src/lib/motion";
import { lineageOf } from "../src/lib/path/lineage";
import { journeySteps } from "../src/lib/path/steps";
import { fixture, ORGANISMS, recorded, showcaseAnswers } from "./fixtures";

const load = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as ConversionResult;

/** Every answer of the showcase fixtures: the human graph's showcase whole, and each recorded showcase answer. */
function showcaseFixtures(): { name: string; result: ConversionResult }[] {
  const named = ORGANISMS.flatMap((organism) =>
    recorded(organism)
      .filter((e) => e.name.includes("showcase_") && e.status === 200 && e.path.endsWith("/convert"))
      .map((e) => ({ name: `${organism}/${e.name}`, result: JSON.parse(e.raw) as ConversionResult })),
  );
  return [...showcaseAnswers(), ...named];
}

/** The stable ids of the genes the best path's steps pass through (the api's `path.nodes` of kind Ensembl gene). */
function genesOfPath(result: ConversionResult): string[] {
  const kinds = new Map((result.path?.nodes ?? []).map((n) => [n.id, n.kind]));
  const ids = journeySteps(result)
    .flatMap((s) => [s.source, s.target])
    .filter((id): id is string => id !== null && kinds.get(id) === "ensembl_gene")
    .map((id) => id.replace(/\.\d+$/, ""));
  return [...new Set(ids)].sort();
}

afterEach(cleanup);

describe("the sketch of a best path", () => {
  const answers = showcaseFixtures().filter((a) => lineageOf(a.result) !== null);

  it("is drawn for every showcase answer with a path", () => {
    expect(answers.length).toBeGreaterThanOrEqual(30);
  });

  it("has one lane per stable gene id of the best path", () => {
    for (const { name, result } of answers) {
      expect(
        lineageOf(result)
          ?.lanes.map((l) => l.id)
          .sort(),
        name,
      ).toEqual(genesOfPath(result));
    }
  });

  it("draws each link through a shared identifier of the best path, through a protein or a transcript too, dashed", () => {
    for (const name of ["convert_showcase_merge", "convert_showcase_bridge"]) {
      const result = load("homo_sapiens", name);
      // Each link leaves its gene by one step of reason `shared_identifier_out`.
      const links = journeySteps(result).filter((s) => s.reason === "shared_identifier_out").length;
      const { container, unmount } = render(<PathSketch result={result} width={160} height={28} />);
      expect(container.querySelectorAll(".pd-bridge"), name).toHaveLength(links);
      unmount();
    }
  });

  it("renders the lineage: its knots in the order of the walk, the walk for the pen, the pen's layer", () => {
    for (const { name, result } of answers.slice(0, 12)) {
      const lineage = lineageOf(result);
      const { container, unmount } = render(<PathSketch result={result} width={160} height={28} />);
      // Every knot of the lineage, in the order of the walk; a walk too long for its box leaves out its new versions.
      const knots = [...container.querySelectorAll(".pd-knot")].map((k) => k.getAttribute("data-knot"));
      const kept = lineage?.knots.filter((k) => knots.includes(k.key) || k.kind !== "version").map((k) => k.key);
      expect(knots, name).toEqual(kept);
      expect(container.querySelectorAll('[data-pen="path"]').length, name).toBeGreaterThan(0);
      expect(container.querySelector('[data-pen="track"]'), name).not.toBeNull();
      expect(container.querySelector("[data-pen-layer]"), name).not.toBeNull();
      // An image hidden from a screen reader unless it is named; inert (no tab stop, no hint).
      expect(container.querySelector("svg")?.getAttribute("aria-hidden"), name).toBe("true");
      expect(container.querySelector("[tabindex]"), name).toBeNull();
      unmount();
    }
  });

  it("draws the gene's life where the answer has no path, and nothing where it holds no gene", () => {
    const result = load("homo_sapiens", "convert_showcase_merge");
    const empty = { ...result, candidates: result.candidates.map((c) => ({ ...c, best: false })) };
    const { container, unmount } = render(<PathSketch result={empty} width={160} height={28} />);
    expect(container.querySelector(".pd-glyph--no-answer")).not.toBeNull();
    unmount();
    const { container: bare } = render(<PathSketch result={{ ...empty, path: null }} width={160} height={28} />);
    expect(bare.querySelector("svg")).toBeNull();
  });
});

describe("the pen's timing", () => {
  it("draws at 900 px a second, never under 700 ms and never over 1.6 s", () => {
    expect(PEN_PACE).toBe(900);
    // A path of 3 steps across a 240 px sketch, and one of 18 steps across an answer's drawing.
    expect(drawDuration(260)).toBe(DRAW_MIN_MS);
    expect(drawDuration(900)).toBe(1000);
    expect(drawDuration(2400)).toBe(DRAW_MAX_MS);
    expect(drawDuration(0)).toBe(DRAW_MIN_MS);
  });

  it("sets off after the context, arrives, and ends with the ring", () => {
    const t = penTiming(1350);
    expect(t.setOff).toBe(CONTEXT_MS);
    expect(t.draw).toBe(1500);
    expect(t.arrive).toBe(CONTEXT_MS + 1500);
    expect(t.end).toBe(CONTEXT_MS + 1500 + RING_MS);
    expect(t.at(675)).toBe(CONTEXT_MS + 750);
  });
});

/** A DOM with what a browser gives a draw: lengths, points and boxes of lines, matrices, and Web Animations that
 *  record their timing. */
interface Made {
  target: Element;
  delay: number;
  duration: number;
  /** The properties its keyframes move. */
  moves: string[];
  cancelled: boolean;
}

function browserLike(made: Made[], reduced: boolean) {
  const identity = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse() {
      return identity;
    },
    multiply() {
      return identity;
    },
  };
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  const lineOf = (e: Element) => ["x1", "y1", "x2", "y2"].map((n) => Number(e.getAttribute(n) ?? 0));
  proto["getTotalLength"] = function (this: Element) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = lineOf(this);
    return Math.hypot(x2 - x1, y2 - y1);
  };
  proto["getPointAtLength"] = function (this: Element, at: number) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = lineOf(this);
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    return { x: x1 + ((x2 - x1) * at) / length, y: y1 + ((y2 - y1) * at) / length };
  };
  proto["getCTM"] = () => identity;
  proto["getScreenCTM"] = () => identity;
  proto["getBBox"] = function (this: Element) {
    const x = Number(this.getAttribute("cx") ?? this.getAttribute("x1") ?? 0);
    const y = Number(this.getAttribute("cy") ?? this.getAttribute("y1") ?? 0);
    return { x, y, width: 0, height: 0 };
  };
  (Element.prototype as unknown as Record<string, unknown>)["animate"] = function (
    this: Element,
    frames: Keyframe[],
    timing: KeyframeAnimationOptions,
  ) {
    const moves = [...new Set(frames.flatMap((f) => Object.keys(f)))].filter(
      (k) => !["offset", "easing", "composite"].includes(k),
    );
    const record: Made = {
      target: this,
      delay: timing.delay ?? 0,
      duration: Number(timing.duration ?? 0),
      moves,
      cancelled: false,
    };
    made.push(record);
    const still = () => {
      // An animation of the test's DOM is recorded, never run.
    };
    return {
      currentTime: 0,
      play: still,
      pause: still,
      cancel: () => {
        record.cancelled = true;
      },
    } as unknown as Animation;
  };
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduced-motion") }));
}

/** A figure of one path: three lines in a row, 900 px in all, with a knot at the end of the second. */
function Figure({ drawKey, control }: { drawKey: string; control?: (pen: PenControl) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const pen = usePen(ref, { key: drawKey });
  control?.(pen);
  return (
    <svg ref={ref}>
      <line x1={0} y1={0} x2={300} y2={0} {...penRole("path", 0)} />
      <line x1={300} y1={0} x2={600} y2={0} {...penRole("path", 1)} />
      <line x1={600} y1={0} x2={900} y2={0} {...penRole("path", 2)} />
      <circle cx={600} cy={0} r={3} {...penRole("knot")} />
      <rect x={0} y={0} width={900} height={10} {...penRole("context")} />
      <Pen />
    </svg>
  );
}

describe("the pen", () => {
  let made: Made[];
  beforeEach(() => {
    made = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("holds a figure that waits for the view, undrawn, until 30 % of it is in the window", () => {
    browserLike(made, false);
    let tell: ((entries: { intersectionRatio: number }[]) => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { intersectionRatio: number }[]) => void) {
          tell = callback;
        }
        observe() {
          // The test tells the ratios itself.
        }
        disconnect() {
          // Nothing held.
        }
      },
    );
    // Frames run when the test says (one turn of what is asked so far).
    let frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const frame = () => {
      const now = frames;
      frames = [];
      for (const f of now) f(0);
    };
    const share = { shown: 0.2 };
    const box = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(() => ({ top: 0, bottom: 100 * share.shown, height: 100 }) as DOMRect);
    vi.stubGlobal("innerHeight", 100 * 0.2);
    const held: { pen: PenControl | null } = { pen: null };
    function Waiting() {
      const ref = useRef<SVGSVGElement>(null);
      held.pen = usePen(ref, { key: "pen-test-view", start: "view" });
      return (
        <svg ref={ref}>
          <line x1={0} y1={0} x2={300} y2={0} {...penRole("path", 0)} />
          <Pen />
        </svg>
      );
    }
    try {
      render(<Waiting />);
      act(frame);
      expect(tell).not.toBeNull();
      // A fifth in view: still held at its start.
      act(() => {
        tell?.([{ intersectionRatio: 0.2 }]);
        frame();
      });
      expect(held.pen?.state).not.toBe("drawing");
      // A third in view: it draws.
      share.shown = 0.35;
      vi.stubGlobal("innerHeight", 35);
      act(() => {
        tell?.([{ intersectionRatio: 0.35 }]);
        frame();
      });
      expect(held.pen?.state).toBe("drawing");
    } finally {
      box.mockRestore();
    }
  });

  it("draws each element of the path in its stretch of the draw, and ties the knot as it passes", () => {
    browserLike(made, false);
    render(<Figure drawKey="pen-test-a" />);
    const lines = made.filter((m) => m.target.tagName === "line" && m.target.hasAttribute("data-pen"));
    // 900 px at 900 px a second: 1 s, after the context's 200 ms; each third of the path a third of it.
    expect(lines.map((m) => [Math.round(m.delay), Math.round(m.duration)])).toEqual([
      [200, 333],
      [533, 333],
      [867, 333],
    ]);
    const knot = made.find((m) => m.target.tagName === "circle" && m.target.getAttribute("data-pen") === "knot");
    expect(Math.round(knot?.delay ?? 0)).toBe(867);
    const context = made.find((m) => m.target.getAttribute("data-pen") === "context");
    expect([context?.delay, context?.duration]).toEqual([0, 200]);
  });

  it("draws a key once a page session: a figure seen drawn to its end stands finished when drawn again", () => {
    browserLike(made, false);
    const held: { pen: PenControl | null } = { pen: null };
    const first = render(
      <Figure
        drawKey="pen-test-b"
        control={(p) => {
          held.pen = p;
        }}
      />,
    );
    const once = made.length;
    expect(once).toBeGreaterThan(0);
    // The draw reaches its end (finished, as at its last frame).
    act(() => {
      held.pen?.finish();
    });
    first.unmount();
    render(<Figure drawKey="pen-test-b" />);
    expect(made.length).toBe(once);
  });

  it("draws again a figure whose draw was taken away before its end", () => {
    browserLike(made, false);
    const first = render(<Figure drawKey="pen-test-d" />);
    const once = made.length;
    expect(once).toBeGreaterThan(0);
    // Unmounted mid-draw: its animations are cancelled and its key is not drawn.
    first.unmount();
    expect(made.every((m) => m.cancelled)).toBe(true);
    render(<Figure drawKey="pen-test-d" />);
    expect(made.length).toBe(2 * once);
  });

  it("draws under StrictMode: the effect run twice leaves one draw in hand, not cancelled", () => {
    browserLike(made, false);
    render(
      <StrictMode>
        <Figure drawKey="pen-test-e" />
      </StrictMode>,
    );
    const live = made.filter((m) => !m.cancelled);
    expect(live.length).toBeGreaterThan(0);
    expect(live.filter((m) => m.target.tagName === "line" && m.target.hasAttribute("data-pen"))).toHaveLength(3);
  });

  it("moves nothing but opacity, transform and a stroke's dash: no mark travels through a value it never had", () => {
    browserLike(made, false);
    render(<Figure drawKey="pen-test-f" />);
    const moved = new Set(made.flatMap((m) => m.moves));
    expect(moved.size).toBeGreaterThan(0);
    for (const property of moved)
      expect(["opacity", "transform", "strokeDashoffset", "strokeDasharray"], property).toContain(property);
  });

  it("draws nothing under reduced motion: the figure stands finished at once", () => {
    browserLike(made, true);
    render(<Figure drawKey="pen-test-c" />);
    expect(made).toEqual([]);
  });
});
