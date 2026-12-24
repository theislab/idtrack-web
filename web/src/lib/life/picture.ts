// A life as a picture of its own (DESIGN.md, "The life line", Picture): the marks of the page's drawing (layout.ts)
// written as an SVG document that needs nothing of the page: the light theme's inks whatever the theme on screen, the
// text as text in faces with their fallbacks, a title, the lines of the Key it uses, a description, the source of the
// picture and its address.
import { textWidth } from "../../components/figure/labels";
import { widthOf } from "../../components/figure/rule";
import { FONTS, INK } from "./inks";
import { STYLE, type LifeMark, type Role } from "./marks";
import { WIDE, type KeyLine } from "./swatches";

export interface PictureWords {
  /** The headline over the drawing ("MEG8, read at release 80, is two genes at 116"). */
  title: string;
  /** The words of the headline set in italics: a species. */
  italic?: string;
  /** What its marks are: the plate's Key, open under the headline. */
  key: readonly KeyLine[];
  /** The drawing in words, for a reader who cannot see it. */
  description: string;
  /** The lines under it: the organism, the releases, IDTrack's version and the graph; the answer's address. */
  source: readonly string[];
}

/** The margins of a picture; the size of its headline, which a long one falls under, its height with the room under it;
 *  a row of its Key, from a swatch to its words and from one entry to the next, and the room under the last row; and the
 *  height of its line of source. */
const MARGIN = 24;
const TITLE = 26;
const HEAD = 40;
const KEY_ROW = 24;
const KEY_WORDS = WIDE + 8;
const KEY_GAP = 28;
const KEY_FOOT = 16;
const FOOT = 18;
const FOOT_LINE = 15;

const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const n = (value: number) => String(Math.round(value * 100) / 100);

function painted(role: Role): string {
  const s = STYLE[role];
  const parts = [
    `fill="${s.fill ? INK[s.fill].color : "none"}"`,
    s.fill && INK[s.fill].opacity !== undefined ? `fill-opacity="${String(INK[s.fill].opacity)}"` : "",
    s.stroke ? `stroke="${INK[s.stroke].color}"` : "",
    s.alpha ? `stroke-opacity="${String(s.alpha)}"` : "",
    s.width ? `stroke-width="${String(s.width)}"` : "",
    s.dash ? `stroke-dasharray="${s.dash}"` : "",
    s.round ? `stroke-linecap="round"` : "",
    s.size ? `font-size="${String(s.size)}"` : "",
    s.size ? `font-family="${s.mono ? FONTS.mono : s.serif ? FONTS.serif : FONTS.sans}"` : "",
    s.weight ? `font-weight="${String(s.weight)}"` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

/** One mark as SVG. */
function written(mark: LifeMark): string {
  const style = painted(mark.role) + (mark.opacity === undefined ? "" : ` opacity="${String(mark.opacity)}"`);
  switch (mark.type) {
    case "line":
      return `<line x1="${n(mark.x1)}" y1="${n(mark.y1)}" x2="${n(mark.x2)}" y2="${n(mark.y2)}" ${style}/>`;
    case "path":
      return `<path d="${mark.d}" ${style}/>`;
    case "rect":
      return `<rect x="${n(mark.x)}" y="${n(mark.y)}" width="${n(mark.width)}" height="${n(mark.height)}" ${style}/>`;
    case "circle":
      return `<circle cx="${n(mark.cx)}" cy="${n(mark.cy)}" r="${n(mark.r)}" ${style}/>`;
    case "text":
      if (mark.along !== undefined) {
        const id = `along-${mark.text.replace(/[^\w-]+/g, "-")}`;
        // The older name of the link, which every drawing program reads.
        return `<path id="${id}" d="${mark.along}" fill="none"/><text dy="0.35em" text-anchor="middle" ${style}><textPath xlink:href="#${id}" startOffset="50%">${escaped(mark.text)}</textPath></text>`;
      }
      return `<text x="${n(mark.x)}" y="${n(mark.y)}" text-anchor="${mark.anchor}" ${style}>${escaped(mark.text)}</text>`;
  }
}

/** The Key in rows no wider than `room`, each entry its swatch and its words; its height. */
function keyRows(key: readonly KeyLine[], room: number): { svg: string[]; height: number } {
  const svg: string[] = [];
  let [x, row] = [0, 0];
  for (const { marks, text } of key) {
    const width = KEY_WORDS + widthOf(text, "words");
    if (x && x + width > room) [x, row] = [0, row + 1];
    const y = row * KEY_ROW;
    svg.push(`<g transform="translate(${n(x)} ${n(y)})">${marks.map(written).join("")}`);
    svg.push(written({ type: "text", role: "words", x: KEY_WORDS, y: 12.5, text, anchor: "start" }), "</g>");
    x += width + KEY_GAP;
  }
  return { svg, height: key.length ? (row + 1) * KEY_ROW + KEY_FOOT : 0 };
}

/** The headline, the species in it in italics, at a size at which it stands within `room`. */
function headline({ title, italic }: PictureWords, room: number): string {
  const size = Math.min(TITLE, (TITLE * room) / Math.max(1, textWidth(title, TITLE, "serif")));
  const [before = "", ...after] = italic === undefined ? [title] : title.split(italic);
  const set = `font-family="${FONTS.serif}" font-size="${n(size)}" fill="${INK.ink.color}"`;
  const words = after.length
    ? `${escaped(before)}<tspan font-style="italic">${escaped(italic ?? "")}</tspan>${escaped(after.join(italic))}`
    : escaped(before);
  return `<text x="${String(MARGIN)}" y="${String(MARGIN + 20)}" ${set}>${words}</text>`;
}

/** A drawing laid out; `left`, `top`: where its origin is in it (none: its corner). */
interface Drawing {
  width: number;
  height: number;
  left?: number;
  top?: number;
  marks: readonly LifeMark[];
}

/** The drawing under its rule, its headline and its Key over them and its source at the foot, as one SVG document. `faces`: a
 *  style sheet of the page's faces, for a picture that is painted where the page's own faces are not at hand. */
export function pictureOf(
  { left = 0, top: above = 0, ...drawing }: Drawing,
  rule: { height: number; marks: readonly LifeMark[] } | null,
  words: PictureWords,
  faces = "",
): { svg: string; width: number; height: number } {
  const width = drawing.width + 2 * MARGIN;
  const key = keyRows(words.key, drawing.width);
  const top = MARGIN + HEAD + key.height;
  const under = top + (rule?.height ?? 0);
  const foot = under + drawing.height + FOOT;
  const height = foot + words.source.length * FOOT_LINE + MARGIN / 2;
  // Each part by its name, as an editor lists them.
  const at = (id: string, y: number, marks: readonly string[], x = 0) =>
    `<g id="${id}" transform="translate(${n(MARGIN + x)} ${n(y)})">\n${marks.join("\n")}\n</g>`;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}" role="img" aria-labelledby="title description">`,
    `<title id="title">${escaped(words.title)}</title>`,
    `<desc id="description">${escaped(words.description)}</desc>`,
    faces ? `<style>${faces}</style>` : "",
    `<rect width="100%" height="100%" fill="${INK.paper.color}"/>`,
    headline(words, drawing.width),
    at("key", MARGIN + HEAD, key.svg),
    rule ? at("rule", top, rule.marks.map(written)) : "",
    at("drawing", under + above, drawing.marks.map(written), left),
    ...words.source.map(
      (line, i) =>
        `<text x="${String(MARGIN)}" y="${n(foot + (i + 1) * FOOT_LINE - 4)}" font-family="${FONTS.sans}" font-size="11" fill="${INK.quiet.color}">${escaped(line)}</text>`,
    ),
    `</svg>`,
  ];
  return { svg: svg.filter(Boolean).join("\n"), width, height };
}
