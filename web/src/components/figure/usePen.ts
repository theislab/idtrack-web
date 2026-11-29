// The pen (DESIGN.md, "The figure grammar", the pen): one point of light that travels the path IDTrack followed,
// once, and leaves the thread drawn behind it. A figure marks its elements and the pen does the rest:
//
//   data-pen="context"  appears first, over 200 ms (the bands, the rule, the relatives, the alternatives)
//   data-pen="path"     drawn along as the pen passes it, in the order walked (`data-pen-order`, else the page's)
//   data-pen="track"    optional: the route the pen follows, not drawn (else the "path" elements are the route)
//   data-pen="knot"     tied as the pen passes it: from 0.6 of its size, over 160 ms
//   data-pen="label"    appears 120 ms after the pen passes it
//
// and draws `<Pen />` (the light, its wet ink and its ring) as the figure's last child. The draw is timed from the
// path's length on the screen (lib/motion.ts): 900 px a second, never under 700 ms, never over 1.6 s; at the end one
// ring widens and fades. Everything is a Web Animation of opacity, transform or a stroke's dash on the elements the
// figure drew (the page's policy allows no style attribute; an animation is not one), so the page's animations can be
// paused and set to any moment (`document.getAnimations()`), and nothing is left behind: when the draw ends every
// animation is cancelled and the figure is what React drew. Under reduced motion, in forced colours, without the
// Web Animations API, or for a key already drawn in this page session, the figure stands finished at once.
import { useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";
import {
  forcedColors,
  KNOT_MS,
  LABEL_DELAY_MS,
  penTiming,
  reducedMotion,
  RING_MS,
  WET_PX,
  type PenTiming,
} from "../../lib/motion";

/** When a draw starts: "now" (on arrival, once per key in a page session), "view" (when 30 % of the figure is in
 *  view, once per key; undrawn until then), "call" (finished at rest; `play()` draws it, each time it is called). */
export type PenStart = "now" | "view" | "call";

export interface PenControl {
  /** "idle" (finished, or waiting for its start), "drawing", "paused". */
  readonly state: "idle" | "drawing" | "paused";
  /** The moments of the draw in hand (null while none is). */
  readonly timing: PenTiming | null;
  /** The share of the path drawn now, 0 to 1 (1 when no draw is in hand). */
  progress: () => number;
  /** The shares at which the pen reaches the end of each "path" element, in order (a step's end: Method's acts). */
  stops: () => number[];
  /** Draw from where the pen stands (the start, when none is in hand) to `to` of the path (1: the end), then hold
   *  there (`to` < 1) or end (`to` = 1). */
  play: (to?: number) => void;
  /** Hold the draw where it stands. */
  pause: () => void;
  /** Stand at `share` of the path, still (a draw is begun where none is in hand). */
  seek: (share: number) => void;
  /** End the draw at once: the figure stands finished. */
  finish: () => void;
  /** Be told each time `state` changes (a page that plays a drawing in parts: Method's acts). */
  subscribe: (listener: () => void) => () => void;
}

/** The keys drawn to their end in this page session (a figure seen drawn stands finished when it is drawn again; one
 *  whose draw was taken away before its end, by a page that moved on or by React's StrictMode, is drawn again). */
const drawn = new Set<string>();

interface Point {
  x: number;
  y: number;
}

/** A point of the route, in the pen layer's coordinates, and how far along the route it is on the screen (px). */
interface Sample extends Point {
  along: number;
}

/** One draw: its animations, all begun at one moment, so one `currentTime` is the draw's time. */
interface Run {
  animations: Animation[];
  timing: PenTiming;
  stops: number[];
  /** The time to hold at (a play to less than the end). */
  holdAt: number | null;
  /** The animation that ends last: the draw's clock. */
  clock: Animation | null;
  frame: number;
}

type Geometry = SVGGeometryElement;

function isGeometry(e: Element): e is Geometry {
  return typeof (e as Partial<Geometry>).getTotalLength === "function";
}

/** The drawable parts of an element: itself where it is a line or a path, else the lines and paths it holds. */
function partsOf(e: Element): Geometry[] {
  if (isGeometry(e) && ["line", "path", "polyline", "polygon"].includes(e.tagName.toLowerCase())) return [e];
  return [...e.querySelectorAll<Geometry>("line, path, polyline, polygon")].filter(isGeometry);
}

/** The matrix from an element's coordinates to the layer's. */
function toLayer(e: SVGGraphicsElement, layer: SVGGraphicsElement): DOMMatrix | null {
  const a = e.getCTM();
  const b = layer.getCTM();
  if (!a || !b) return null;
  return b.inverse().multiply(a);
}

function apply(m: DOMMatrix, p: Point): Point {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

/** Points along a geometry element, every few px, in the layer's coordinates. */
function pointsOf(e: Geometry, layer: SVGGraphicsElement): Point[] {
  const m = toLayer(e, layer);
  if (!m) return [];
  let length = 0;
  try {
    length = e.getTotalLength();
  } catch {
    return [];
  }
  const n = Math.max(2, Math.min(160, Math.ceil(length / 4)));
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p = e.getPointAtLength((i / (n - 1)) * length);
    out.push(apply(m, p));
  }
  return out;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The route's samples with their distance along it on the screen (`scale`: screen px per layer unit). */
function along(points: Point[], scale: number): Sample[] {
  const out: Sample[] = [];
  let total = 0;
  points.forEach((p, i) => {
    const previous = points[i - 1];
    if (previous) total += distance(previous, p) * scale;
    out.push({ ...p, along: total });
  });
  return out;
}

/** How far along the route the point nearest to `p` is. */
function project(route: Sample[], p: Point): number {
  let best = 0;
  let nearest = Number.POSITIVE_INFINITY;
  for (const s of route) {
    const d = distance(s, p);
    if (d < nearest) {
      nearest = d;
      best = s.along;
    }
  }
  return best;
}

function centreOf(e: SVGGraphicsElement, layer: SVGGraphicsElement): Point | null {
  const m = toLayer(e, layer);
  if (!m) return null;
  let box: DOMRect;
  try {
    box = e.getBBox();
  } catch {
    return null;
  }
  return apply(m, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

function byOrder(elements: Element[]): Element[] {
  return elements
    .map((e, i) => ({ e, i, o: Number(e.getAttribute("data-pen-order") ?? Number.NaN) }))
    .sort((a, b) => (Number.isNaN(a.o) || Number.isNaN(b.o) ? a.i - b.i : a.o - b.o || a.i - b.i))
    .map((x) => x.e);
}

/** The route the pen follows: the track where the figure gives one, else its path's elements in order, each entered
 *  at the end nearest to where the pen stands. */
function routeOf(root: Element, layer: SVGGraphicsElement, scale: number): Sample[] {
  const track = root.querySelector('[data-pen="track"]');
  if (track && isGeometry(track)) return along(pointsOf(track, layer), scale);
  const points: Point[] = [];
  for (const element of byOrder([...root.querySelectorAll('[data-pen="path"]')])) {
    const part = partsOf(element)[0];
    if (!part) continue;
    let pts = pointsOf(part, layer);
    const last = points[points.length - 1];
    const head = pts[0];
    const tail = pts[pts.length - 1];
    if (last && head && tail && distance(last, tail) < distance(last, head)) pts = [...pts].reverse();
    points.push(...pts);
  }
  return along(points, scale);
}

function animate(
  e: Element,
  keyframes: Keyframe[],
  delay: number,
  duration: number,
  out: Animation[],
  fill: FillMode = "backwards",
): void {
  out.push(e.animate(keyframes, { delay, duration: Math.max(1, duration), fill, easing: "linear" }));
}

/** The draw of a figure, its animations made and started (paused at its start where `held`). */
function begin(root: SVGSVGElement | SVGGElement): Run | null {
  const layer = root.querySelector<SVGGElement>("[data-pen-layer]");
  if (!layer || typeof layer.animate !== "function" || typeof layer.getCTM !== "function") return null;
  const screen = layer.getScreenCTM();
  const scale = screen ? Math.hypot(screen.a, screen.b) || 1 : 1;
  const route = routeOf(root, layer, scale);
  const length = route[route.length - 1]?.along ?? 0;
  if (route.length < 2 || !(length > 0)) return null;
  const timing = penTiming(length);
  const animations: Animation[] = [];
  const at = (px: number) => timing.at(px);

  for (const e of root.querySelectorAll('[data-pen="context"]'))
    animate(e, [{ opacity: 0 }, { opacity: 1 }], 0, timing.setOff, animations);

  // Each element of the path is drawn as the pen passes it, in the direction the pen runs (a dashed one, whose dash
  // is its meaning, appears by opacity instead).
  const stops: number[] = [];
  for (const element of byOrder([...root.querySelectorAll('[data-pen="path"]')])) {
    for (const part of partsOf(element)) {
      const pts = pointsOf(part, layer);
      const a = pts[0];
      const b = pts[pts.length - 1];
      if (!a || !b) continue;
      const [sa, sb] = [project(route, a), project(route, b)];
      const t0 = at(Math.min(sa, sb));
      const t1 = at(Math.max(sa, sb));
      stops.push(Math.max(sa, sb) / length);
      let own = 0;
      try {
        own = part.getTotalLength();
      } catch {
        own = 0;
      }
      const dashed = getComputedStyle(part).strokeDasharray;
      if (!(own > 0) || (dashed && dashed !== "none")) {
        animate(part, [{ opacity: 0 }, { opacity: 1 }], t0, Math.max(KNOT_MS, t1 - t0), animations);
        continue;
      }
      const from = sa <= sb ? own : -own;
      animate(
        part,
        [
          { strokeDasharray: `${String(own)} ${String(own)}`, strokeDashoffset: String(from) },
          { strokeDasharray: `${String(own)} ${String(own)}`, strokeDashoffset: "0" },
        ],
        t0,
        t1 - t0,
        animations,
      );
    }
  }

  const tie = (role: "knot" | "label", frames: Keyframe[], after: number, duration: number) => {
    for (const e of root.querySelectorAll<SVGGraphicsElement>(`[data-pen="${role}"]`)) {
      const c = centreOf(e, layer);
      if (!c) continue;
      animate(e, frames, at(project(route, c)) + after, duration, animations);
    }
  };
  tie(
    "knot",
    [
      { opacity: 0, transform: "scale(0.6)" },
      { opacity: 1, transform: "scale(1)" },
    ],
    0,
    KNOT_MS,
  );
  tie("label", [{ opacity: 0 }, { opacity: 1 }], LABEL_DELAY_MS, LABEL_DELAY_MS);

  // The light: a disc carried along the route at the pen's pace, its wet ink behind it, one ring at the end.
  const disc = layer.querySelector(".pen__light");
  const wet = layer.querySelector<SVGPathElement>(".pen__wet");
  const ring = layer.querySelector(".pen__ring");
  const end = route[route.length - 1] ?? { x: 0, y: 0 };
  const size = `scale(${String(1 / scale)})`;
  if (disc) {
    animate(
      disc,
      route.map((s) => ({
        transform: `translate(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px) ${size}`,
        offset: s.along / length,
      })),
      timing.setOff,
      timing.draw,
      animations,
      "both",
    );
    const fade = Math.min(0.08, 60 / timing.draw);
    animate(
      disc,
      [
        { opacity: 0, offset: 0 },
        { opacity: 1, offset: fade },
        { opacity: 1, offset: 1 - RING_MS / (timing.draw + RING_MS) },
        { opacity: 0, offset: 1 },
      ],
      timing.setOff,
      timing.draw + RING_MS,
      animations,
      "both",
    );
  }
  if (wet) {
    const local = length / scale;
    const wetLength = WET_PX / scale;
    wet.setAttribute("d", `M${route.map((s) => `${s.x.toFixed(2)},${s.y.toFixed(2)}`).join("L")}`);
    // The wet ink is the thread's own weight, 1.5 px heavier (the last part of an element is its thread, over its halo).
    const first = root.querySelector('[data-pen="path"]');
    const thread = first ? partsOf(first).at(-1) : undefined;
    const width = thread ? Number.parseFloat(getComputedStyle(thread).strokeWidth) : Number.NaN;
    wet.setAttribute("stroke-width", String((Number.isFinite(width) ? width : 3) + 1.5));
    animate(
      wet,
      [
        {
          strokeDasharray: `${String(wetLength)} ${String(local + wetLength)}`,
          strokeDashoffset: String(wetLength),
          opacity: 1,
        },
        {
          strokeDasharray: `${String(wetLength)} ${String(local + wetLength)}`,
          strokeDashoffset: String(wetLength - local),
          opacity: 1,
        },
      ],
      timing.setOff,
      timing.draw,
      animations,
    );
  }
  if (ring) {
    animate(
      ring,
      [
        { opacity: 0.9, transform: `translate(${end.x.toFixed(2)}px, ${end.y.toFixed(2)}px) ${size} scale(1)` },
        { opacity: 0, transform: `translate(${end.x.toFixed(2)}px, ${end.y.toFixed(2)}px) ${size} scale(2.6)` },
      ],
      timing.arrive,
      RING_MS,
      animations,
      // Before the pen arrives the ring is not there (its own style, unseen), so its animation fills neither way.
      "none",
    );
  }
  const endOf = (a: Animation) => {
    const t = a.effect?.getTiming();
    return (t?.delay ?? 0) + Number(t?.duration ?? 0);
  };
  const clock = animations.reduce<Animation | null>((c, a) => (c === null || endOf(a) > endOf(c) ? a : c), null);
  return { animations, timing, stops: [...new Set(stops)].sort((p, q) => p - q), holdAt: null, frame: 0, clock };
}

/** The draw's time: the current time of its longest animation (a finished animation holds its end, so the clock is
 *  the one that ends last, with the draw). */
function timeOf(run: Run): number {
  const t = run.clock?.currentTime;
  return typeof t === "number" ? t : 0;
}

/** The draws of one figure: the one in hand, its state, and the controls over it. */
class PenDriver implements PenControl {
  private run: Run | null = null;
  private listeners = new Set<() => void>();
  state: PenControl["state"] = "idle";
  /** What a draw that reaches its end does (the hook marks its key drawn); a draw taken away does not. */
  private onEnd: (() => void) | null = null;

  /** Do `end` when a draw reaches its end (null: nothing). */
  whenEnded(end: (() => void) | null): void {
    this.onEnd = end;
  }

  constructor(private readonly root: RefObject<SVGSVGElement | SVGGElement | null>) {}

  get timing(): PenTiming | null {
    return this.run?.timing ?? null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): PenControl["state"] => this.state;

  private set(state: PenControl["state"]): void {
    const element = this.root.current;
    if (state === "idle") element?.removeAttribute("data-pen-state");
    else element?.setAttribute("data-pen-state", state);
    if (state === this.state) return;
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  /** Make a draw (held at its start where `paused`): none under reduced motion, in forced colours, or where the
   *  figure has no path to draw. */
  begin(paused: boolean): Run | null {
    this.stop();
    const element = this.root.current;
    if (!element || reducedMotion() || forcedColors()) return null;
    const run = begin(element);
    if (!run) return null;
    this.run = run;
    if (paused) for (const a of run.animations) a.pause();
    this.set(paused ? "paused" : "drawing");
    if (!paused) run.frame = requestAnimationFrame(this.watch);
    return run;
  }

  private readonly watch = (): void => {
    const run = this.run;
    if (!run) return;
    const t = timeOf(run);
    if (run.holdAt !== null && t >= run.holdAt) {
      for (const a of run.animations) {
        a.pause();
        a.currentTime = run.holdAt;
      }
      run.holdAt = null;
      this.set("paused");
      return;
    }
    if (t >= run.timing.end || run.clock?.playState === "finished") {
      this.finish();
      return;
    }
    run.frame = requestAnimationFrame(this.watch);
  };

  readonly progress = (): number => {
    const run = this.run;
    if (!run) return 1;
    return Math.min(1, Math.max(0, (timeOf(run) - run.timing.setOff) / run.timing.draw));
  };

  readonly stops = (): number[] => this.run?.stops ?? [];

  readonly play = (to = 1): void => {
    const run = this.run ?? this.begin(true);
    if (!run) return;
    run.holdAt = to >= 1 ? null : run.timing.setOff + Math.max(0, to) * run.timing.draw;
    for (const a of run.animations) a.play();
    this.set("drawing");
    cancelAnimationFrame(run.frame);
    run.frame = requestAnimationFrame(this.watch);
  };

  readonly pause = (): void => {
    const run = this.run;
    if (!run) return;
    for (const a of run.animations) a.pause();
    this.set("paused");
  };

  readonly seek = (share: number): void => {
    const run = this.run ?? this.begin(true);
    if (!run) return;
    const t = run.timing.setOff + Math.min(1, Math.max(0, share)) * run.timing.draw;
    for (const a of run.animations) {
      a.pause();
      a.currentTime = t;
    }
    this.set("paused");
  };

  /** End the draw at once, as seen: the figure stands finished (its key is drawn). */
  readonly finish = (): void => {
    const had = this.run !== null;
    this.stop();
    if (had) this.onEnd?.();
  };

  /** Take the draw away, unseen (the figure goes, or draws anew): its key is not drawn. */
  readonly stop = (): void => {
    const run = this.run;
    if (!run) return;
    cancelAnimationFrame(run.frame);
    for (const a of run.animations) a.cancel();
    this.run = null;
    this.set("idle");
  };
}

/** Whether `element` is laid out and at least `share` of its height stands inside the window now. */
function inView(element: Element, share: number): boolean {
  const box = element.getBoundingClientRect();
  if (box.height <= 0) return false;
  const shown = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
  return shown / box.height >= share;
}

/** The share of a figure in view at which a draw started "view" begins (DESIGN.md, the pen). */
const VIEW_SHARE = 0.3;

/** Draw a figure's path once (see the head of this file). `root`: the figure's svg (or the group that holds its
 *  marks and its `<Pen />`). `key`: what is drawn (an answer, a sketch); null draws nothing. The control returned is
 *  the same object from one render to the next. */
export function usePen(
  root: RefObject<SVGSVGElement | SVGGElement | null>,
  { key, start = "now" }: { key: string | null; start?: PenStart },
): PenControl {
  const [driver] = useState(() => new PenDriver(root));
  useSyncExternalStore(driver.subscribe, driver.getState, driver.getState);

  // A figure not yet seen drawn in this page session draws itself; one that waits to be in view stands undrawn (held
  // at the draw's start) until 30 % of it is. Its key is drawn when the draw reaches its end (or is finished at
  // once): a draw taken away before (the figure gone, React's StrictMode) leaves it undrawn, to be drawn again.
  useLayoutEffect(() => {
    if (start === "call" || key === null || drawn.has(key)) return;
    driver.whenEnded(() => drawn.add(key));
    // A figure that stands finished at once (reduced motion, forced colours, nothing to draw) is seen as it is.
    if (!driver.begin(start === "view") && start === "now") drawn.add(key);
    return () => {
      driver.whenEnded(null);
      driver.stop();
    };
  }, [driver, key, start]);

  // "view": the observer is attached once the page has laid the figure out (after its first frame), and a draw begins
  // only when the figure is truly 30 % in the window at that moment, so that a figure the page has not yet placed
  // (still at the top while the figures above take their height) never spends its one telling below the fold.
  useLayoutEffect(() => {
    const element = root.current;
    if (start !== "view" || key === null || drawn.has(key) || !element) return;
    const go = () => {
      driver.play(1);
    };
    if (typeof IntersectionObserver !== "function") {
      go();
      return;
    }
    let check = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.intersectionRatio >= VIEW_SHARE)) return;
        cancelAnimationFrame(check);
        check = requestAnimationFrame(() => {
          if (!inView(element, VIEW_SHARE)) return;
          observer.disconnect();
          go();
        });
      },
      { threshold: [0, 0.1, 0.2, VIEW_SHARE, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
    );
    const attach = requestAnimationFrame(() => {
      observer.observe(element);
    });
    return () => {
      cancelAnimationFrame(attach);
      cancelAnimationFrame(check);
      observer.disconnect();
    };
  }, [driver, root, start, key]);

  return driver;
}
