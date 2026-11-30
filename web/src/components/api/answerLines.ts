// A conversion's answer as text and as drawn (components/api/DrawnAnswer.tsx): the answer's JSON indented for reading
// (lib/jsonView.ts: every value's text as sent), cut into its lines, each line knowing which step of the best path it
// belongs to. A step of the best path (`journeySteps`, the steps every page counts and the sketch draws as knots) is
// one object of the answer's `path.steps`, named by its index in the best candidate's `path` and `final_path`: its
// lines are the lines of that object, from its opening brace to its closing one. Nothing is read from the text but its
// structure; the answer itself is read once, checked against the shape the API's document gives it.
import { RESPONSES } from "../../api/shapes";
import { shapeProblem } from "../../api/shape";
import type { ConversionResult } from "../../api/types";
import { indentJson, type Token } from "../../lib/jsonView";
import { plural } from "../../lib/numbers";
import { lineageOf } from "../../lib/path/lineage";
import { journeySteps } from "../../lib/path/steps";

/** One line of the indented answer: its tokens, and the knot (the index in `journeySteps`) it belongs to, or null. */
export interface AnswerLine {
  tokens: Token[];
  knot: number | null;
}

/** The lines of one knot's step: the first and the last (0-based, inclusive). */
interface KnotLines {
  knot: number;
  first: number;
  last: number;
}

export interface AnswerText {
  lines: AnswerLine[];
  /** For each knot of the sketch (each step of the best path, in order), its lines. */
  knots: KnotLines[];
}

const CONVERT = RESPONSES["GET /organisms/{organism}/convert"];

/** The answer of `GET …/convert` read from its text, where it is one (null: not JSON, or not of the answer's shape). */
export function conversionOf(raw: string): ConversionResult | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!CONVERT || shapeProblem(value, CONVERT) !== null) return null;
  return value as ConversionResult;
}

/** For each step of `path.steps` on the best path, the knot it is (its place in the best candidate's `path`, then
 *  `final_path`: the order of `journeySteps`). */
function knotOfStep(result: ConversionResult): Map<number, number> {
  const best = result.candidates.find((c) => c.best);
  const out = new Map<number, number>();
  if (!best) return out;
  [...best.path, ...best.final_path].forEach((step, knot) => {
    if (!out.has(step)) out.set(step, knot);
  });
  return out;
}

interface Frame {
  kind: "object" | "array";
  key: string | null;
  index: number;
  /** The knot whose step this container is, where it is one. */
  knot: number | null;
}

/** The indented answer's lines, each with its knot, and each knot's lines; null where the text cannot be indented. */
export function answerText(raw: string, result: ConversionResult): AnswerText | null {
  const tokens = indentJson(raw);
  if (!tokens) return null;
  const wanted = knotOfStep(result);
  const lines: AnswerLine[] = [{ tokens: [], knot: null }];
  const ranges = new Map<number, { first: number; last: number }>();
  const frames: Frame[] = [];
  /** The knot of the line being written: that of the innermost step object open (a step's lines are its object's). */
  const current = () => {
    for (let i = frames.length - 1; i >= 0; i--) {
      const k = frames[i]?.knot;
      if (k !== null && k !== undefined) return k;
    }
    return null;
  };
  const line = (): AnswerLine => {
    const last = lines[lines.length - 1];
    if (!last) throw new Error("no line");
    return last;
  };
  const put = (token: Token) => {
    const l = line();
    l.tokens.push(token);
    l.knot ??= current();
  };
  /** The step's place in `path.steps` where the value about to open is one of its items. */
  const stepIndex = (): number | null => {
    const [root, path, steps] = frames;
    if (frames.length !== 3 || root?.key !== "path" || path?.key !== "steps" || steps?.kind !== "array") return null;
    return steps.index;
  };
  for (const token of tokens) {
    if (token.kind === "space") {
      const [, ...rest] = token.text.split("\n");
      // The space is a newline and the next line's indent (indentJson writes no other space).
      for (const indent of rest) {
        lines.push({ tokens: [], knot: null });
        if (indent) line().tokens.push({ kind: "space", text: indent });
      }
      continue;
    }
    if (token.kind === "key") {
      const top = frames[frames.length - 1];
      if (top) top.key = JSON.parse(token.text) as string;
      put(token);
      continue;
    }
    if (token.kind === "punctuation" && (token.text === "{" || token.text === "[")) {
      const at = stepIndex();
      const knot = at === null ? null : (wanted.get(at) ?? null);
      frames.push({ kind: token.text === "{" ? "object" : "array", key: null, index: 0, knot });
      if (knot !== null) ranges.set(knot, { first: lines.length - 1, last: lines.length - 1 });
      put(token);
      continue;
    }
    if (token.kind === "punctuation" && (token.text === "}" || token.text === "]")) {
      put(token);
      const closed = frames.pop();
      const knot = closed?.knot ?? null;
      const range = knot === null ? undefined : ranges.get(knot);
      if (range) range.last = lines.length - 1;
      continue;
    }
    if (token.kind === "punctuation" && token.text === ",") {
      put(token);
      const top = frames[frames.length - 1];
      if (top?.kind === "array") top.index++;
      continue;
    }
    put(token);
  }
  const knots = [...ranges.entries()].map(([knot, r]) => ({ knot, ...r })).sort((a, b) => a.knot - b.knot);
  return { lines, knots };
}

/** What the drawing's claim says, in few words (the first screen of a phone): its best path and its steps, or, on a
 *  tie, which of the tied paths it draws (the tied answers' own paths are drawn on an answer's full figure; a row draws
 *  the best path alone); once the request is sent, that it is the answer sent. */
export function claimOf(result: ConversionResult, sent: boolean): string {
  const steps = plural(journeySteps(result).length, "step");
  const tied = result.tie ? result.candidates.filter((c) => c.best).length : 0;
  const what = tied > 1 ? `the first of ${String(tied)} tied best paths, ${steps}` : `its best path, ${steps}`;
  return sent ? `The answer sent: ${what}` : `${what.charAt(0).toUpperCase()}${what.slice(1)}`;
}

/** Whether an answer holds a history worth drawing: two releases or two genes (else it is its text alone). */
export function drawable(result: ConversionResult): boolean {
  const lineage = lineageOf(result);
  return lineage !== null && (lineage.first !== lineage.last || lineage.lanes.length > 1);
}
