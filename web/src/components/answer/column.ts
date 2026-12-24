// The column of an answer's plate: at the right of the rule, where each answer stands at the end of its gene's line. A
// frame that would leave the rule too little has none, and the answers stand under their lines.
import { COLUMN_GAP } from "../figure/ReleaseRule";

/** The width of the column with the gap before it, the longest gene ID with its copy at the size of an only answer. */
const COLUMN = 314;
/** The width of a line of words in it, which is no wider under a gene's line in the narrowest frame. */
export const WORDS_WIDTH = 280;
/** The narrowest frame that has one. */
const FROM = 960;

/** The genes of an answer that have a row each and no words on their lines, whatever the width of the column. */
const ROWS = 9;
/** The narrowest frame that has a column beside many genes, wider than any phone's: a row under every row would part the
 *  drawing from its rule and take two windows, or two sheets of paper. */
const ROWS_FROM = 560;

/** The column of many genes in a narrow frame, as wide as the widest of their answers; 0: they are few. */
export const columnOfRows = (widths: readonly number[]): number =>
  widths.length >= ROWS ? Math.min(COLUMN, Math.ceil(Math.max(...widths)) + COLUMN_GAP) : 0;

/** The column at a frame's width; `rows`: that of many genes (`columnOfRows`). */
export const answerColumn = (width: number, rows = 0): number =>
  width >= FROM ? COLUMN : width >= ROWS_FROM ? rows : 0;
