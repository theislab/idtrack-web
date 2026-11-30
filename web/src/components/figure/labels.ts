// The one label placer of the figures (DESIGN.md, "The figure grammar"). Every label is measured, placed by one
// deterministic rule and never overlaps another label or leaves its figure; a label with no room in any of its forms
// and rows is left out (its full text is on focus, in the figure's note and in its text alternative). Labels are drawn
// over the marks with a halo of the figure's ground (`.fig-text`), so a line that must pass behind a label is cut by
// it rather than crossing it.

/** The faces of the figures' text. */
export type Face = "mono" | "sans";

/** The figures' text size in pixels (`--text-2xs`, the floor): every label of a drawing. */
export const FIG_TEXT = 11;

/** JetBrains Mono's advance is 600 units of 1000 for every character; at the figures' sizes the browser rounds it
 *  to whole pixels (7 px at 11 px, measured in Chromium), so the placer reckons with 0.64 of the size. */
const MONO_ADVANCE = 0.64;

let context: CanvasRenderingContext2D | null | undefined;
const cache = new Map<string, number>();

/** The width of a text in pixels: for the monospaced face one rounded advance a character, measured for the sans
 *  where a canvas is at hand (a browser), estimated where it is not (a test's DOM). */
export function textWidth(text: string, size = FIG_TEXT, face: Face = "mono", weight = 400): number {
  if (face === "mono") return text.length * MONO_ADVANCE * size;
  const key = `${weight} ${size} ${text}`;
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
    const font = `${weight} ${size}px "Inter Variable", Inter, system-ui, sans-serif`;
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

export interface LabelRequest {
  key: string;
  /** Where the label belongs, along the figure's axis of placement (x on a wide drawing). */
  anchor: number;
  /** Its forms in the order tried (the full text first). */
  forms: string[];
  /** `start`: the text begins at the anchor (or, with `flip`, ends there when it has no room after it); `center`:
   *  centred on it, shifted inside the bounds near an end; `end`: the text ends at the anchor. */
  align: "start" | "center" | "end";
  /** The rows it may take, in the order tried (rows are shared by every label of one placement). */
  rows: string[];
  /** Allow a `start` label to end at the anchor instead. */
  flip?: boolean;
  /** Bounds of its own (a band's extent), inside the placement's bounds. */
  bounds?: [number, number];
  size?: number;
  face?: Face;
  weight?: number;
}

export interface PlacedLabel {
  key: string;
  row: string;
  text: string;
  /** The extent of the text along the axis of placement. */
  t0: number;
  t1: number;
  /** Where to draw it and how: the SVG text's x and text-anchor. */
  x: number;
  anchor: "start" | "middle" | "end";
}

export interface Placement {
  /** The extent every label stays within. */
  bounds: [number, number];
  /** The least distance between two labels of a row. */
  gap?: number;
  /** Extents already taken in a row (marks a label must not cover), by row. */
  taken?: Map<string, [number, number][]>;
}

/** Place labels in the order given (the first has the highest priority): each takes the first of its forms and rows
 *  (and, for `start` with `flip`, the side after the anchor before the side before it) where it overlaps nothing
 *  already placed in the row and stays within its bounds. The same requests always give the same labels. */
export function placeLabels(requests: readonly LabelRequest[], placement: Placement): Map<string, PlacedLabel> {
  const gap = placement.gap ?? 6;
  const taken = new Map<string, [number, number][]>();
  for (const [row, spans] of placement.taken ?? []) taken.set(row, [...spans]);
  const placed = new Map<string, PlacedLabel>();
  for (const request of requests) {
    const lo = Math.max(placement.bounds[0], request.bounds?.[0] ?? -Infinity);
    const hi = Math.min(placement.bounds[1], request.bounds?.[1] ?? Infinity);
    let done = false;
    for (const text of request.forms) {
      if (done) break;
      const w = textWidth(text, request.size, request.face, request.weight);
      const spans: [number, number, PlacedLabel["anchor"]][] = [];
      if (request.align === "center") {
        const left = Math.min(Math.max(request.anchor - w / 2, lo), hi - w);
        spans.push([left, left + w, "middle"]);
      } else if (request.align === "end") {
        spans.push([request.anchor - w, request.anchor, "end"]);
      } else {
        spans.push([request.anchor, request.anchor + w, "start"]);
        if (request.flip) spans.push([request.anchor - w, request.anchor, "end"]);
      }
      for (const row of request.rows) {
        if (done) break;
        for (const [t0, t1, anchor] of spans) {
          if (t0 < lo - 0.5 || t1 > hi + 0.5) continue;
          const spansOfRow = taken.get(row) ?? [];
          if (spansOfRow.some(([a, b]) => t0 < b + gap && a < t1 + gap)) continue;
          spansOfRow.push([t0, t1]);
          taken.set(row, spansOfRow);
          const x = anchor === "middle" ? (t0 + t1) / 2 : anchor === "end" ? t1 : t0;
          placed.set(request.key, { key: request.key, row, text, t0, t1, x, anchor });
          done = true;
          break;
        }
      }
    }
  }
  return placed;
}

/** The least distance between two years of a row of years. */
const YEAR_GAP = 12;

/** The row of years under a release rule, placed by one rule for every figure: each year begins at the first release
 *  published in it (`x` of that release); one that would run past the rule's end (`bounds`) ends there instead, still
 *  over its release. The first and the last year are placed first, so both always stand (a visitor who thinks in
 *  years reads where the axis begins and where today is); then the others in order, each left out where it would
 *  touch one placed before it. */
export function placeYears(
  row: readonly { release: number; year: number }[],
  x: (release: number) => number,
  bounds: [number, number],
): Map<string, PlacedLabel> {
  const requests: LabelRequest[] = row.map((m) => {
    const text = String(m.year);
    return {
      key: text,
      anchor: Math.min(x(m.release), bounds[1] - textWidth(text)),
      forms: [text],
      align: "start",
      rows: ["years"],
    };
  });
  const ends = requests.length > 1 ? [requests[0], requests[requests.length - 1]] : requests;
  const ordered = [...ends, ...requests.slice(1, -1)].filter((r): r is LabelRequest => r !== undefined);
  return placeLabels(ordered, { bounds, gap: YEAR_GAP });
}

/** A parameter that is a switch of how the answer was read (`explain=true`, `allow_bridges=false`), never what names
 *  the picture's source. */
const SWITCH = /=(true|false)$/;

/** The parameters that name a picture's source: the identifier or name asked, the releases, the database asked. */
const NAMING = /^(id|identifier|name|gene|from|to|release|from_release|to_release|db|final_database|from_database)=/;

/** Drop the parameters a query does not keep (`keep`), marking the drop with "…". */
function keepParams(request: string, keep: (p: string) => boolean): string {
  const at = request.indexOf("?");
  if (at < 0) return request;
  const params = request.slice(at + 1).split("&");
  const kept = params.filter((p) => p === "…" || keep(p));
  if (kept.length === params.length) return request;
  const marked = kept.filter((p) => p !== "…");
  return `${request.slice(0, at)}?${[...marked, "…"].join("&")}`;
}

/** A request cut to the room it has on its line (`room`, px, measured in the figures' monospaced face at 11 px), so
 *  that it never wraps. What goes, in this order, until it fits: the switches (`explain=true`), the method word
 *  ("GET"), the API's base (`/api/v1` as "…"), the path's middle (`…/organisms/` as "…/"), the parameters that name
 *  no source (`limit=1500`), then the endpoint's name; the organism, the identifier, the releases and a database
 *  asked stay. Where even they do not fit (a conversion's request on a phone) the query is cut at its own separators,
 *  never inside a parameter: the identifier whole, then the parameters that fit, the rest as "…" (`cutQuery`). "…"
 *  marks every cut; the whole request is for a screen
 *  reader, and in Copy. */
export function cutRequest(request: string, room: number): string {
  const fits = (text: string) => textWidth(text) <= room;
  if (fits(request)) return request;
  const steps: ((text: string) => string)[] = [
    (t) => keepParams(t, (p) => !SWITCH.test(p)),
    (t) => t.replace(/\b(GET|POST|PUT|PATCH|DELETE) /g, ""),
    (t) => t.replace(/\/api\/v1(?=\/|$|\s)/g, "…"),
    (t) => t.replace(/…\/organisms\//g, "…/"),
    (t) => keepParams(t, (p) => NAMING.test(p)),
    (t) => t.replace(/(…\/[^/?\s]+)\/[^?\s]+(?=\?)/g, "$1/…"),
  ];
  let text = request;
  for (const step of steps) {
    text = step(text);
    if (fits(text)) return text;
  }
  // Still too long (a conversion's request on a phone): the query keeps whole parameters only, from its start (the
  // identifier first), its middle given as "…"; where the path leaves no room for the identifier, the organism goes.
  const query = cutQuery(text, fits);
  if (query !== null) return query;
  const chars = Math.max(8, Math.floor(room / (MONO_ADVANCE * FIG_TEXT)));
  const head = Math.ceil((chars - 1) * 0.5);
  return `${text.slice(0, head)}…${text.slice(text.length - (chars - 1 - head))}`;
}

/** A request whose query is cut at its own separators only (`&`): each parameter kept is whole, name and value, the
 *  identifier (the first) always, then as many of the next as fit, the last kept too where it fits; what is dropped
 *  stands as "…". The path is tried as it stands, then as "…" alone. Where not even the first parameter fits whole,
 *  its name stays whole and its value is cut in its middle. Null for a request without a query. */
function cutQuery(text: string, fits: (text: string) => boolean): string | null {
  const at = text.indexOf("?");
  if (at < 0) return null;
  const params = text
    .slice(at + 1)
    .split("&")
    .filter((p) => p !== "…");
  const first = params[0];
  if (first === undefined) return null;
  const last = params[params.length - 1] ?? first;
  const kept: string[][] = [params];
  for (let k = params.length - 1; k >= 1; k--) {
    if (k < params.length - 1) kept.push([...params.slice(0, k), "…", last]);
    kept.push([...params.slice(0, k), "…"]);
  }
  for (const path of [...new Set([text.slice(0, at), "…"])])
    for (const query of kept) {
      const candidate = `${path}?${query.join("&")}`;
      if (fits(candidate)) return candidate;
    }
  const name = first.includes("=") ? first.slice(0, first.indexOf("=") + 1) : "";
  const value = first.slice(name.length);
  for (let n = value.length - 1; n >= 4; n--) {
    const head = Math.ceil((n - 1) * 0.5);
    const candidate = `…?${name}${value.slice(0, head)}…${value.slice(value.length - (n - 1 - head))}&…`;
    if (fits(candidate)) return candidate;
  }
  return null;
}
