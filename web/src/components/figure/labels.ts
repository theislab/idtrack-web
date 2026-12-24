// The width of the figures' text, measured before it is placed (DESIGN.md, "The figure grammar"). The assemblies' names,
// the rule, a life and an organism's drawing each place their words by a rule of their own, over the same widths.

/** The faces of the figures' text. */
export type Face = "mono" | "sans" | "serif";

/** The families the page sets the two measured faces in (tokens.css). */
const FAMILY: Record<Exclude<Face, "mono">, string> = {
  sans: '"Inter Variable", Inter, system-ui, sans-serif',
  serif: '"IDTrack Serif", "Iowan Old Style", Georgia, serif',
};

/** The figures' text size in pixels (`--text-2xs`, the floor): every label of a drawing. */
export const FIG_TEXT = 11;

/** JetBrains Mono's advance is 600 units of 1000 for every character; at the figures' sizes the browser rounds it
 *  to whole pixels (7 px at 11 px, measured in Chromium), so a place reckons with 0.64 of the size. */
const MONO_ADVANCE = 0.64;

let context: CanvasRenderingContext2D | null | undefined;
const cache = new Map<string, number>();

/** The width of a text in pixels: for the monospaced face one rounded advance a character, measured for the others
 *  where a canvas is at hand (a browser), estimated where it is not (a test's DOM). */
export function textWidth(text: string, size = FIG_TEXT, face: Face = "mono", weight = 400): number {
  if (face === "mono") return text.length * MONO_ADVANCE * size;
  const key = `${face} ${weight} ${size} ${text}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  if (context === undefined) {
    // A DOM without a canvas of its own (jsdom, in the unit tests) is given the estimate.
    const canvas = typeof navigator !== "undefined" && !navigator.userAgent.includes("jsdom");
    try {
      context = canvas && typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
    } catch {
      context = null;
    }
  }
  let width = text.length * 0.56 * size;
  if (context) {
    const font = `${weight} ${size}px ${FAMILY[face]}`;
    context.font = font;
    width = context.measureText(text).width;
    // A width measured before the face has loaded is the fallback's: it is used, not kept, so the next layout (after
    // the face arrives) measures the face itself.
    const fonts = typeof document === "undefined" ? undefined : (document as { fonts?: FontFaceSet }).fonts;
    if (fonts && !fonts.check(font)) return width;
  }
  cache.set(key, width);
  return width;
}
