// How a row of a list is set, told before it is drawn, because only the rows near the window are drawn and the page's
// height is that of all: how many lines its words take, and on a phone whether the gene's ID has a line of its own.
// list.css sets the same.
import { isGeneId, type Answered, type Gene } from "../../lib/list/outcome";
import type { Now } from "../../lib/list/words";
import { textWidth } from "../figure/labels";
import { columnsOf, LANE_ROW, LINE, LINE_PAD, NAME_PAD, ROW } from "./measures";

/** The size of a row's text, px, and the advance of its monospaced face at that size. */
const SIZE = 13.5;
const ADVANCE = 6.88;
/** The fold's sign before an identifier with its gap, and the gap between two parts of a line on a phone. */
const SIGN = 24;
export const PART_GAP = 12;
/** The most of a phone's line that an identifier takes before it is broken. */
export const GIVEN_MOST = 0.62;

export interface RowShape {
  height: number;
  /** On a phone: the ID under the name, where the line has no room for both. */
  apart: boolean;
}

/** The lines a text takes where it breaks between words, as a browser sets it. */
export function linesIn(text: string, width: number, weight = 400): number {
  const space = textWidth(" ", SIZE, "sans", weight);
  let lines = 1;
  let at = 0;
  for (const word of text.split(" ")) {
    const wide = textWidth(word, SIZE, "sans", weight);
    if (at > 0 && at + space + wide > width) {
      lines++;
      at = wide;
    } else at += (at ? space : 0) + wide;
  }
  return lines;
}

/** What stands in the place of a gene's name where it has none, or where it could not be told: shorter where its room
 *  is. */
export function withoutName({ official }: Pick<Gene, "official">, { name }: { name: number }): string {
  if (official === null) return "name not known";
  return name < 144 ? "no symbol" : "no official symbol";
}

const BOLD = 640;
const MEDIUM = 520;

/** The shape of a row: `given`, its identifier, with how often it stands in the list. */
export function shapeOf(
  given: string,
  now: Now | null,
  { width, gutter }: { width: number; gutter: number },
): RowShape {
  const note = (room: number) => (now?.note ? linesIn(now.note, room) : 0);
  if (gutter) {
    const columns = columnsOf({ width, gutter });
    const room = columns.name + columns.id - NAME_PAD;
    const said = now && "words" in now ? linesIn(now.words, room, MEDIUM) : 1;
    return { height: ROW + LINE * (said - 1 + note(room)), apart: false };
  }
  const most = Math.floor(width * GIVEN_MOST);
  const wide = SIGN + given.length * ADVANCE;
  const broken = wide > most ? Math.ceil((given.length * ADVANCE) / (most - SIGN)) : 1;
  const room = width - Math.min(wide, most) - PART_GAP;
  let said = 1;
  let apart = false;
  if (now && "words" in now) said = linesIn(now.words, room, MEDIUM);
  else if (now) {
    const name = textWidth(now.gene.name ?? withoutName(now.gene, { name: 0 }), SIZE, "sans", BOLD);
    apart = name + PART_GAP + now.id.length * ADVANCE > room;
  }
  const lines = Math.max(broken, said) + (apart ? 1 : 0) + note(width);
  return { height: 2 * LINE_PAD + LINE * lines + LANE_ROW, apart };
}

/** Whether the gene of a row goes by another name than the one given. */
export const isNews = (row: Answered | null) =>
  row !== null && (["renamed", "other", "unnamed"].includes(row.kind) || (row.kind === "moved" && !isGeneId(row.id)));
