// The disc of the home's picture as SVG text, for the card a link to the site shows (scripts/icons.ts): the marks, the
// words and the history followed of src/lib/hero/, as the page draws them on a canvas and in its own SVG
// (src/components/hero/). A card is seen at half its size and less, so its words are set larger and
// its strokes heavier than the page's.
import { courseOf } from "../src/lib/hero/course.ts";
import type { History } from "../src/lib/hero/histories.ts";
import { drawnOf, onDisc } from "../src/lib/hero/pathWords.ts";
import {
  arcOf,
  lineOf,
  pathOf,
  radiusOf,
  RUNS,
  runOf,
  strokesOf,
  type Disc,
  type RingsModel,
  type Run,
} from "../src/lib/hero/rings.ts";

const n = (v: number) => String(Math.round(v * 100) / 100);

/** The size the card's words are set in (px), and the room a letter of it takes. */
const TEXT = 14;
const LETTER = { width: 0.6 * TEXT, height: TEXT + 2 };
/** How much heavier than the page's the card's strokes are. */
const HEAVIER = 1.25;

export type DiscInks = { paper: string; ink: string; year: string; assembly: string; path: string } & Record<
  Run,
  string
>;

/** The disc about the origin: its rings, its runs, its words and the history followed, one that runs straight up. */
export function discSvg(
  model: RingsModel,
  disc: Disc,
  history: History,
  yearOf: (release: number) => number | null,
  inks: DiscInks,
): string {
  const strokes = strokesOf(disc, false);
  const stroke = (ink: string, { width, alpha }: { width: number; alpha: number }) =>
    `fill="none" stroke="${ink}" stroke-opacity="${n(alpha)}" stroke-width="${n(width * HEAVIER)}"`;
  const rings = model.rings.map((_, k) => {
    const line = lineOf(model, k);
    return `<circle r="${n(radiusOf(disc, k))}" ${stroke(line === "assembly" ? inks.assembly : inks.ink, strokes.lines[line])}/>`;
  });
  const runs = RUNS.map(
    (run) =>
      `<path d="${model.rings.map((_, k) => pathOf(runOf(model, disc, k, run))).join("")}" ${stroke(inks[run], strokes.runs[run])}/>`,
  );
  return [...rings, ...runs, wordsOf(model, disc, history, yearOf, inks), pathDrawn(model, disc, history, inks)].join(
    "",
  );
}

/** A text of the disc, parting the lines under it by its own outline in the ground's colour. */
function text(at: string, ink: string, paper: string, words: string, size = TEXT, weight = 400): string {
  return `<text ${at} dominant-baseline="central" font-size="${n(size)}" font-weight="${n(weight)}" fill="${ink}" stroke="${paper}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${words}</text>`;
}

function wordsOf(
  model: RingsModel,
  disc: Disc,
  history: History,
  yearOf: (release: number) => number | null,
  inks: DiscInks,
): string {
  const on = onDisc(model, disc, yearOf, LETTER);
  const { lettering } = on;
  const scale = lettering.scale.map(
    (s) =>
      (s.under && s.year !== null
        ? `<path d="M-4 ${n(s.y)}H4" stroke="${inks.ink}" stroke-opacity="${n(strokesOf(disc, false).lines.end.alpha)}"/>`
        : "") +
      text(`x="-7" y="${n(s.y)}" text-anchor="end"`, inks.ink, inks.paper, String(s.release)) +
      (s.year === null ? "" : text(`x="7" y="${n(s.y)}"`, inks.year, inks.paper, String(s.year))),
  );
  const assemblies = lettering.assemblies.map((a) => {
    const arc = arcOf(a.radius, a.angle, (a.name.length * LETTER.width * 1.1) / 2 + 3);
    const id = `arc-${String(a.ring)}`;
    return (
      `<path d="${arc}" fill="none" stroke="${inks.paper}" stroke-width="${n(TEXT + 2)}"/><path id="${id}" d="${arc}" fill="none"/>` +
      `<text dy="0.35em" font-size="${n(TEXT)}" font-weight="640" fill="${inks.assembly}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${a.name}</textPath></text>`
    );
  });
  const { happened } = drawnOf(history, on).words;
  // The name at the end is set larger here than on the page, and what happened stands further off by as much.
  const wider = happened ? ((history.identifier.length * TEXT) / 8) * Math.sign(happened.angle) : 0;
  const change = happened
    ? `<path id="happened" d="${arcOf(happened.radius, happened.angle + wider / happened.radius, happened.half + 8)}" fill="none"/>` +
      `<text dy="0.35em" font-size="${n(TEXT)}" fill="${inks.path}"><textPath href="#happened" startOffset="50%" text-anchor="middle">${happened.text}</textPath></text>`
    : "";
  return [...scale, ...assemblies, change].join("");
}

/** The gene followed, from the ring it is read at (a hollow circle) to the last (a square), broken where a new version of
 *  it begins and crossed where its name changed; its first and its last name at the ends. */
function pathDrawn(model: RingsModel, disc: Disc, history: History, inks: DiscInks): string {
  const { start, ends, versions, renames } = courseOf(history, model, disc);
  const [from, to] = [start.y, ends[0]?.y ?? 0];
  const line = `M0 ${n(from)}V${n(to)}`;
  const across = (y: number, half: number) => `M${n(-half)} ${n(y)}H${n(half)}`;
  const name = (y: number, words: string) =>
    text(`x="0" y="${n(y)}" text-anchor="middle"`, inks.path, inks.paper, words, 19, 640);
  return [
    `<path d="${line}" stroke="${inks.paper}" stroke-width="8"/><path d="${line}" stroke="${inks.path}" stroke-width="4"/>`,
    `<path d="${versions.map(({ y }) => across(y, 4)).join("")}" stroke="${inks.paper}" stroke-width="1.5"/>`,
    ...renames.map(({ y }) => `<path d="${across(y, disc.lane)}" stroke="${inks.path}" stroke-width="2"/>`),
    `<circle cy="${n(from)}" r="5" fill="${inks.paper}" stroke="${inks.path}" stroke-width="2.5"/>`,
    `<rect x="-5" y="${n(to - 5)}" width="10" height="10" fill="${inks.path}"/>`,
    name(from + 24, history.identifier),
    name(to - 21, ends[0]?.text ?? ""),
  ].join("");
}
