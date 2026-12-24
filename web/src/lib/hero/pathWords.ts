// The words of a history on the disc: the identifier at the centre, where it is read; what it is now at the rim, where
// the path ends; and beside that, on the same ring, the one thing that happened to it. An eye that has followed the path
// is there already, and none of the three ever stands on a mark.
import { courseOf, PATH, type Course } from "./course.ts";
import { happenedTo, happenedWords, type History } from "./histories.ts";
import { letterOf, letteringOf, sizeOf, type Disc, type Lettering, type RingsModel } from "./rings.ts";

/** A word along a ring of its own: its middle line's radius, the angle of its middle, half its length on the ring. */
export interface Along {
  text: string;
  radius: number;
  angle: number;
  half: number;
}

export interface PathWords {
  asked: Asked;
  /** The answers, each over its end: level where that is straight up, else along the rim. */
  answers: (Along & { at: number })[];
  /** What happened: along the rim beside the answers, or where one would stand if there were any. */
  happened: (Along & { at: number }) | null;
}

/** The identifier: level under the start of the path, or, where it is too long for that, along the inside of the first
 *  ring; `fine` in the size of the disc's labels. */
export type Asked = { text: string; y: number; fine: boolean } | (Along & { fine: boolean });

/** The distance of the identifier's middle line from the start of the path inwards. */
const INWARD = { small: 13, page: 24, large: 28 };

/** Where an identifier stands in the middle of a disc; null where the disc is too small for it. */
export function askedOf(text: string, disc: Disc): Asked | null {
  const size = sizeOf(disc);
  const { letter, line } = PATH[size];
  const small = letterOf(disc);
  const y = -disc.hub + INWARD[size];
  /** Whether a level word of a width stands inside the first ring, up to a height over its middle line. */
  const fits = (wide: number, over: number) =>
    wide / 2 <= Math.sqrt(Math.max(0, disc.hub ** 2 - (Math.abs(y) + over) ** 2));
  if (size === "small" ? fits(text.length * letter, 0) : fits(text.length * letter + 4, line / 2))
    return { text, y, fine: false };
  if (size !== "small" && fits(text.length * small.width + 4, small.height / 2)) return { text, y, fine: true };
  const radius = disc.hub - small.height;
  const half = (text.length * small.width * 1.03) / 2;
  return half <= (radius * Math.PI) / 2 ? { text, radius, angle: 0, half, fine: true } : null;
}

type Room = ReturnType<typeof letterOf>;

/** A disc as a path is drawn on it. */
export interface OnDisc {
  model: RingsModel;
  disc: Disc;
  /** The disc's own words, and the size they are set in. */
  lettering: Lettering;
  letter: Room;
  /** The year of a release (null: not dated). */
  yearOf: (release: number) => number | null;
}

export function onDisc(
  model: RingsModel,
  disc: Disc,
  yearOf: (release: number) => number | null,
  letter = letterOf(disc),
): OnDisc {
  return { model, disc, lettering: letteringOf(model, disc, yearOf, letter), letter, yearOf };
}

/** What happened, on the ring of the answers: after the last of them, or before the first where that is nearer to the
 *  top; without an answer over the way the path went. */
function saidOf(
  history: History,
  { ends, length }: Course,
  answers: readonly Along[],
  { disc, letter, yearOf }: OnDisc,
): PathWords["happened"] {
  const happened = happenedTo(history);
  if (!happened) return null;
  const text = happenedWords(happened, yearOf);
  const radius = disc.outer + PATH[sizeOf(disc)].outward;
  const half = (text.length * letter.width) / 2;
  const [first, last] = [answers[0], answers.at(-1)].map((a) => a ?? null);
  if (!first || !last) return { text, radius, half, angle: ends[0]?.angle ?? 0, at: length };
  const off = (answer: Along) => (answer.half + 1.5 * letter.width + half) / radius;
  const [before, after] = [first.angle - off(first), last.angle + off(last)];
  return { text, radius, half, angle: Math.abs(before) < Math.abs(after) - 1e-6 ? before : after, at: length };
}

/** A history as it is drawn on a disc: its way, and its words. */
export interface Drawn {
  course: Course;
  words: PathWords;
}

export function drawnOf(history: History, on: OnDisc): Drawn {
  const { model, disc } = on;
  const course = courseOf(history, model, disc);
  const size = sizeOf(disc);
  const { letter, outward } = PATH[size];
  const answers = course.ends.flatMap(({ text, angle, at }) =>
    text === null ? [] : [{ text, angle, radius: disc.outer + outward, half: (text.length * letter) / 2, at }],
  );
  answers.sort((a, b) => a.angle - b.angle);
  return {
    course,
    words: {
      asked: askedOf(history.identifier, disc) ?? {
        text: history.identifier,
        y: -disc.hub + INWARD[size],
        fine: true,
      },
      answers,
      happened: saidOf(history, course, answers, on),
    },
  };
}

/** The histories as they are drawn on a disc, each placed once however often it is asked for. */
export function placing(on: OnDisc): (history: History) => Drawn {
  const placed = new WeakMap<History, Drawn>();
  return (history) => {
    const drawn = placed.get(history) ?? drawnOf(history, on);
    placed.set(history, drawn);
    return drawn;
  };
}
