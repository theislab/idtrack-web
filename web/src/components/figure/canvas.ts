/// <reference types="vite/client" />
// What the pictures drawn on a canvas share (the home's rings, the 404's strip of threads): the theme's inks read from
// the page, the watch on the theme and on reduced motion, the canvas's size in device pixels, and the development clock
// that steps a moving picture. One definition of each, so that a rule
// changes in one place.

export type Rgb = [number, number, number];

/** An ink as a canvas takes it. */
export const css = ([r, g, b]: Rgb) => `rgb(${[r, g, b].map((v) => String(Math.round(v * 255))).join(" ")})`;

/** The inks of a theme, as fractions of 255, and whether the theme is dark. */
export interface Inks {
  ink: Rgb;
  /** The ink of a thread of the context (`--thread-context`): a relative that matters, at 3:1 or more on the paper. */
  context: Rgb;
  /** The accent (`--accent`): what is live, the pen. */
  accent: Rgb;
  paper: Rgb;
  history: Rgb;
  event: Rgb;
  handoff: Rgb;
  external: Rgb;
  dark: boolean;
}

let probe2d: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as fractions of 255 (`fallback` where the browser cannot read it). */
function rgbOf(value: string, fallback: Rgb = [0, 0, 0]): Rgb {
  probe2d ??= document.createElement("canvas").getContext("2d");
  if (!probe2d) return fallback;
  probe2d.fillStyle = "#000";
  probe2d.fillStyle = value.trim() || "#000";
  const hex = probe2d.fillStyle;
  if (hex.startsWith("#") && hex.length === 7)
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
  const parts = /(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/.exec(hex);
  return parts ? [Number(parts[1]) / 255, Number(parts[2]) / 255, Number(parts[3]) / 255] : fallback;
}

/** Whether the theme in force is dark (the theme chosen, or the system's where "system" is chosen). */
function isDark(): boolean {
  const theme = document.documentElement.getAttribute("data-theme");
  return (
    theme === "dark" ||
    (theme === "system" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches)
  );
}

/** A system colour (`CanvasText`, `Canvas`, `GrayText`) as the browser resolves it now. */
function systemColour(name: string, fallback: Rgb): Rgb {
  const span = document.createElement("span");
  span.style.color = name;
  document.body.append(span);
  const value = getComputedStyle(span).color;
  span.remove();
  return rgbOf(value, fallback);
}

/** The inks of forced colours: every mark in the system's text colour (its kinds told apart by shape), a thread of
 *  the context in its grey text, on the system's ground. Whatever the system's scheme, a
 *  picture is drawn by the light theme's grammar (the text colour laid on the ground by density): the dark theme's
 *  own ramp, glow and silver are colours of the site, which forced colours replace. */
function forcedInks(fallback: Inks): Inks {
  const text = systemColour("CanvasText", fallback.ink);
  const ground = systemColour("Canvas", fallback.paper);
  return {
    ink: text,
    context: systemColour("GrayText", fallback.context),
    accent: text,
    paper: ground,
    history: text,
    event: text,
    handoff: text,
    external: text,
    dark: false,
  };
}

/** The theme's inks, read from `element`'s computed style (the site's tokens); under forced colours, the system's. */
export function readInks(element: Element): Inks {
  const inks = themeInks(element);
  const forced = typeof window.matchMedia === "function" && window.matchMedia("(forced-colors: active)").matches;
  return forced ? forcedInks(inks) : inks;
}

function themeInks(element: Element): Inks {
  const style = getComputedStyle(element);
  const token = (name: string) => rgbOf(style.getPropertyValue(name));
  return {
    ink: token("--ink-1"),
    context: token("--thread-context"),
    accent: token("--accent"),
    paper: rgbOf(style.getPropertyValue("--paper"), [1, 1, 1]),
    history: token("--hue-history"),
    event: token("--hue-event"),
    handoff: token("--hue-handoff"),
    external: token("--hue-external"),
    dark: isDark(),
  };
}

/** Whether the visitor asks for reduced motion. */
export function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Call `change` at each change of the theme (the attribute, the system's scheme, or a redraw asked for). */
export function watchTheme(change: () => void): () => void {
  const themes = new MutationObserver(change);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const scheme = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  scheme?.addEventListener("change", change);
  window.addEventListener("idtrack:recolour", change);
  return () => {
    themes.disconnect();
    scheme?.removeEventListener("change", change);
    window.removeEventListener("idtrack:recolour", change);
  };
}

/** Call `change` with the page's inks at each change of them: the theme, forced colours, and the sheet of paper, which
 *  has the light theme's ink whatever the theme on screen (tokens.css). */
export function watchInks(element: Element, change: (inks: Inks) => void): () => void {
  const read = () => {
    change(readInks(element));
  };
  const stopTheme = watchTheme(read);
  const media =
    typeof window.matchMedia === "function"
      ? ["print", "(forced-colors: active)"].map((query) => window.matchMedia(query))
      : [];
  for (const query of media) query.addEventListener("change", read);
  return () => {
    stopTheme();
    for (const query of media) query.removeEventListener("change", read);
  };
}

/** The development switch (`?hero-frames` on the development server, never in a production build): the home's picture
 *  draws only the moments asked for, by `window.__heroTime(seconds)`. */
export const STEPPED =
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("hero-frames");

/** Hand the development clock to a picture (only under `STEPPED`); the returned function takes it back. */
export function exposeClock(draw: (seconds: number) => void): () => void {
  if (!STEPPED) return () => undefined;
  window.__heroTime = draw;
  return () => {
    if (window.__heroTime === draw) delete window.__heroTime;
  };
}

/** The device's pixels to a CSS pixel a canvas is drawn at: the device's own, up to 3 (a phone's), so that a
 *  canvas's backing store is its box times the ratio and its hairlines stand on whole device pixels. */
export function deviceRatio(): number {
  return Math.min(3, window.devicePixelRatio || 1);
}

/** A canvas's size in device pixels for `width` × `height` CSS px (`deviceRatio`). */
export function devicePixels(width: number, height: number): { dpr: number; width: number; height: number } {
  const dpr = deviceRatio();
  return { dpr, width: Math.max(1, Math.round(width * dpr)), height: Math.max(1, Math.round(height * dpr)) };
}
