// The answers at the ends of an answer's lines (AnswerPlate.tsx): which genes are drawn, the room each takes at its
// line, and the same words as text of a saved picture, without what a press does (AnswerEnd.tsx draws them for the
// page). Pure.
import { PALE_WORDS } from "../../lib/life/opened";
import type { ConversionResult } from "../../api/types";
import { givenAtEnd, returnedBy, returnedOf, type Returned } from "../../lib/answer/returned";
import { copiesBeside } from "../../lib/answer/why";
import { databaseIdWords } from "../../lib/databases";
import { joined } from "../../lib/answer/said";
import { isUntold } from "../../lib/answer/untold";
import { reasonOf } from "../../lib/answer/words";
import type { AnswerOptions, LifeLayout } from "../../lib/life/layout";
import { STYLE, type LifeMark, type Role } from "../../lib/life/marks";
import { lifeOfAnswer, type LifeLane, type LifeModel } from "../../lib/life/model";
import { COLUMN_GAP } from "../figure/ReleaseRule";
import { widthOf } from "../figure/rule";
import { columnOfRows, WORDS_WIDTH } from "./column";

/** The genes of a tie drawn at most: the rest are listed under the drawing. */
const GENES_DRAWN = 40;

/** The life of an answer's genes as its page draws it. */
export const lifeOfPage = (result: ConversionResult): LifeModel | null => lifeOfAnswer(result, null, GENES_DRAWN);

/** The height of one line of an only answer under its gene's line. */
const ONLY_FOOT = 14;

/** The same for one of many genes, each on one row. */
const SLIM_FOOT = 12;

/** From an ID's line to the next one's, and from a line of words to the next one's. */
const ID_ROW = 24;
const REASON_ROW = 18;
/** The line of the copies under an only answer, a link. */
const COPIES_ROW = 22;

interface EndRoom {
  /** One gene alone, the largest data of the page. */
  only: boolean;
  words: boolean;
  /** The lines of what the gene rests on. */
  reason: number;
  copies: boolean;
}

/** The height an answer takes at its line, from the line down. */
function roomOfEnd(lane: LifeLane, returned: Returned | undefined, { only, words, reason, copies }: EndRoom): number {
  if (lane.aside) return words ? 14 : SLIM_FOOT;
  if (!lane.ends.length) return 0;
  if (!words) return SLIM_FOOT;
  const rows = Math.max(1, returned ? givenAtEnd(returned, only).length : 0);
  return 14 + (rows - 1) * ID_ROW + (only ? 26 : 22) + reason * REASON_ROW + (copies ? COPIES_ROW : 0);
}

/** A gene's symbols, and what of them the end of a line has room for: two, or the first of more and how many more there
 *  are. They all stand among the other databases. Where they could not be told, that is said in their place (`all` is then
 *  empty), since an end without words is a gene without a symbol. */
export function symbolsAtEnd(
  result: ConversionResult,
  gene: string,
  words: boolean,
): { all: string[]; text: string } | null {
  const all = result.symbols[gene]?.split(",") ?? [];
  const [first] = all;
  if (!first) return words && isUntold(result, "symbols") ? { all, text: "symbol not told" } : null;
  return { all, text: all.length > (words ? 2 : 1) ? `${first} and ${String(all.length - 1)} more` : joined(all) };
}

/** Whose an ID of another database is: the gene's one symbol, where the ID is not that, before its gene ID. */
export function ownerOfIds(result: ConversionResult, { gene, ids }: Returned): string {
  const symbol = result.symbols[gene];
  return symbol && !symbol.includes(",") && !ids.includes(symbol) ? `of ${symbol}, ` : "of ";
}

/** What stands at the end of a gene's line. */
export interface End {
  lane: LifeLane;
  returned: Returned | undefined;
  /** What this gene rests on, in lines, where that is not alike for all. */
  reason: string[];
  /** How many copies the one gene of an answer has, each with an ID of its own that reads can be counted under. */
  copies: string | null;
}

/** Words in lines as wide as the column. */
function linesOf(text: string): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const line = [...lines.slice(-1), word].join(" ");
    if (lines.length && widthOf(line, "words") <= WORDS_WIDTH) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

/** An answer as its words: how far under its line's middle each stands. */
interface EndWords {
  text: string;
  role: Role;
  under: number;
  /** After the word before it, on its row. */
  beside?: boolean;
}

/** From an ID's line to that of the gene it is of. */
const OF_ROW = 23;
const ONLY_OF_ROW = 27;

/** What says an answer at the end of its line, over a drawing with words on its lines or without. */
function wordsOfEnd(
  { lane, returned, reason, copies }: End,
  {
    result,
    database,
    only,
    words,
  }: { result: ConversionResult; database: string | null; only: boolean; words: boolean },
): EndWords[] {
  if (lane.aside) {
    const { rank, evidence } = lane.aside;
    return [{ text: `not taken: rank ${String(rank)}, ${evidence}`, role: "words", under: 0 }];
  }
  if (!lane.ends.length || !returned) return [];
  const { gene, ids, none } = returned;
  const of = databaseIdWords(database ?? "ensembl_gene");
  if (none) return [{ text: `no ${of}`, role: "answer-of", under: 0 }];
  const symbol = symbolsAtEnd(result, gene, words)?.text ?? null;
  const given = givenAtEnd(returned, only);
  const counted = !given.length;
  const shown = counted ? [`${String(ids.length)} ${of}s`] : given;
  if (!words) {
    const [id = gene] = shown;
    const beside: EndWords[] =
      !ids.length && symbol !== null ? [{ text: symbol, role: "answer-of", under: 0, beside: true }] : [];
    return [{ text: id, role: "answer-row", under: 0 }, ...beside];
  }
  const role = counted ? (only ? "symbol-middle" : "symbol-small") : only ? "answer-only" : "answer-id";
  const out = shown.map((text, k): EndWords => ({ text, role, under: k * ID_ROW }));
  let under = (shown.length - 1) * ID_ROW + (only ? ONLY_OF_ROW : OF_ROW);
  const whose = ids.length ? `${ownerOfIds(result, returned)}${gene}` : symbol;
  if (whose !== null) out.push({ text: whose, role: only && !ids.length ? "symbol-small" : "answer-of", under });
  else under -= OF_ROW;
  reason.forEach((line, k) => {
    out.push({ text: line, role: "words", under: under + 2 + (k + 1) * REASON_ROW });
  });
  if (copies !== null) out.push({ text: `and ${copies}`, role: "words", under: under + COPIES_ROW });
  return out;
}

/** The press that copies what stands before it. */
const COPY = 24;

/** The width an answer takes, with what copies it. */
function widthOfEnd(words: readonly EndWords[]): number {
  const rows = new Map<number, number>();
  for (const { text, role, under } of words)
    rows.set(under, (rows.get(under) ?? 0) + widthOf(text, role) + (role === "words" ? 0 : COPY));
  return Math.max(0, ...rows.values());
}

/** What stands at the ends of the lines, the room it takes there, and the column of many (`columnOfRows`). */
export function endsOf(
  life: LifeModel,
  result: ConversionResult,
  database: string | null,
): { ends: End[]; room: AnswerOptions["room"]; only: boolean; rows: number } {
  const returned = returnedBy(result);
  const reasons = new Map(returned.map(({ gene }) => [gene, returned.length > 1 ? reasonOf(result, gene) : null]));
  // What is alike for all is said once, over the drawing.
  const alike = new Set(reasons.values()).size < 2;
  const only = returned.length < 2;
  const ends = life.lanes.map((lane) => {
    const own = returnedOf(returned, lane.gene);
    const reason = own && !alike ? reasons.get(own.gene) : null;
    const alone = only && own !== undefined && !own.none && !own.ids.length;
    return { lane, returned: own, reason: reason ? linesOf(reason) : [], copies: alone ? copiesBeside(result) : null };
  });
  const room = (lane: LifeLane, words: boolean) => {
    const none = { height: 0, width: 0 };
    if (!life.returned)
      return lane === life.lanes[0] ? { height: ONLY_FOOT, width: widthOf("No gene", "symbol-middle") } : none;
    const end = ends.find((e) => e.lane === lane);
    if (!end) return none;
    const height = roomOfEnd(lane, end.returned, {
      only,
      words,
      reason: words ? end.reason.length : 0,
      copies: Boolean(end.copies),
    });
    return { height, width: widthOfEnd(wordsOfEnd(end, { result, database, only, words })) };
  };
  const rows = columnOfRows(life.lanes.map((lane) => room(lane, false).width));
  return { ends, room, only, rows };
}

/** The answers as text of a saved picture, each at the end of its line. */
export function endMarks(
  layout: LifeLayout,
  ends: readonly End[],
  given: { result: ConversionResult; database: string | null; only: boolean; column: number },
): LifeMark[] {
  const left = layout.width - given.column + COLUMN_GAP;
  const mark = (text: string, role: Role, x: number, middle: number): LifeMark => ({
    type: "text",
    role,
    text,
    x,
    y: middle + (STYLE[role].size ?? 0) * 0.36,
    anchor: "start",
  });
  const none = ends.every(({ lane }) => !lane.ends.length);
  return [
    ...(none ? [mark("No gene", "symbol-middle", left, layout.ends[0] ?? 0)] : []),
    ...ends.flatMap((end, i) => {
      let x = left;
      return wordsOfEnd(end, { ...given, words: layout.words !== null }).map(({ text, role, under, beside }) => {
        const at = beside ? x : left;
        x = at + widthOf(text, role) + COLUMN_GAP;
        const opacity = layout.pale.has(end.lane.gene) ? { opacity: PALE_WORDS } : {};
        return { ...mark(text, role, at, (layout.ends[i] ?? 0) + under), ...opacity };
      });
    }),
  ];
}
