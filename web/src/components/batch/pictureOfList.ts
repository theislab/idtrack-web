// The picture of a converted list, as a reader takes it away (DESIGN.md, "The life line", Picture): the plate laid out at
// one width whatever the window, a row for each name; a long list has its outline in place of rows no page would hold.
import type { GraphDescription, VersionResponse } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { lowered, type LifeMark, type Role } from "../../lib/life/marks";
import { pictureOf } from "../../lib/life/picture";
import type { Noun, Said } from "../../lib/list/date";
import { fileName, methodsText } from "../../lib/list/export";
import { stretchesIn } from "../../lib/list/outcome";
import { anyFound, datedOf, heightsOf, plateClaim, sinceOf, sumOf } from "../../lib/list/plate";
import { shownIds, type ListRun } from "../../lib/list/run";
import { ALL, pathOf, SHARES, silhouetteOf } from "../../lib/list/silhouette";
import { nowOf, type Now } from "../../lib/list/words";
import { groupedInteger } from "../../lib/numbers";
import type { ReleaseDates } from "../../lib/releaseDates";
import { gutterOf, ruleSpan } from "../figure/gutter";
import { releaseScale } from "../figure/releases";
import type { RuleFrame } from "../figure/ReleaseRule";
import { assemblyLines, bandEdges, layoutRule, wrapped } from "../figure/rule";
import type { PictureSource } from "../life/pictureActions";
import { PICTURE_WIDTH, sourceOf } from "../life/pictureOfLife";
import { BRACKET, CURVE, headMarks, OVER, type Heads } from "./headMarks";
import { laneMarks, wayMark } from "./laneMarks";
import { listKeyOf } from "./listKey";
import { ALWAYS, APART, columnsOf, LINE, NAME_PAD, ROW } from "./measures";
import type { PlateRow } from "./ResultTable";
import { isNews, withoutName } from "./rowShape";

export interface ListDrawn {
  run: ListRun;
  /** All of its names, in the order the plate has them. */
  rows: readonly PlateRow[];
  noun: Noun;
  band: Said | null;
  fits: Said | null;
  heads: Heads;
  /** The release asked. */
  to: number;
  /** Its names stand as an outline. */
  long: boolean;
  /** When the ways end that lead on from its names ("today"); null: none does. */
  ways: string | null;
  /** Some of its names were another gene's for a while. */
  others: boolean;
}

/** The first line of a row's words, and the room of the readings beside the outline of a long list. */
const BASE = 16;
const READINGS = 120;
/** The room between a text and what stands after it, and how many letters of an identifier the gutter holds. */
const GAP = 12;
const letters = (gutter: number) => Math.floor((gutter - GAP) / 8.13);

const text = (role: Role, words: string, x: number, y: number): LifeMark => ({
  type: "text",
  role,
  x,
  y,
  text: words,
  anchor: "start",
});

/** What stands after the rule in a row, and how many lines it takes. */
function saidMarks(now: Now, news: boolean, frame: RuleFrame, top: number): { marks: LifeMark[]; lines: number } {
  const { x1 } = frame.scale;
  const columns = columnsOf(frame);
  const room = columns.name + columns.id - NAME_PAD;
  const under = (role: Role, words: string | null, from: number) =>
    (words ? wrapped(words, role, room) : []).map((line, i) =>
      text(role, line, x1 + NAME_PAD, top + BASE + LINE * (from + i)),
    );
  if ("words" in now) {
    const why = under(now.waits ? "tie" : "words", now.words, 0);
    const note = under("tie", now.note, why.length);
    return { marks: [...why, ...note], lines: why.length + note.length };
  }
  const { gene, id, held } = now;
  const role = gene.name === null ? "words" : news ? "symbol-text-now" : "symbol-text";
  const note = under(now.warned ? "tie" : "words", now.note, 1);
  return {
    marks: [
      text(role, gene.name ?? withoutName(gene, columns), x1 + NAME_PAD, top + BASE),
      text(held ? "gene-id" : "words", id, x1 + columns.name, top + BASE),
      ...note,
    ],
    lines: 1 + note.length,
  };
}

function rowMarks({ run, rows, to }: ListDrawn, frame: RuleFrame): { marks: LifeMark[]; height: number } {
  const marks: LifeMark[] = [];
  const most = letters(frame.gutter);
  let y = 0;
  for (const { name, row } of rows) {
    // An identifier longer than the gutter goes on under itself.
    const given = Array.from({ length: Math.ceil(name.id.length / most) }, (_, i) =>
      name.id.slice(i * most, (i + 1) * most),
    );
    const said = row ? saidMarks(nowOf(row, run, shownIds(run)), isNews(row), frame, y) : { marks: [], lines: 1 };
    const stretches = stretchesIn(name.found, row, run.chosen);
    const since = sinceOf(stretches.own, row, to);
    marks.push(
      ...given.map((line, i) => text("gene-id", line, 0, y + BASE + LINE * i)),
      ...laneMarks(stretches, frame.scale, y + ROW / 2),
      ...(since ? [wayMark(since, frame.scale, y + ROW / 2)] : []),
      ...said.marks,
    );
    y += ROW + LINE * (Math.max(given.length, said.lines) - 1);
  }
  return { marks, height: y };
}

/** The outline of a long list, with its counts in the gutter. */
function outlineMarks(
  { rows, noun }: ListDrawn,
  { gutter, scale }: RuleFrame,
  releases: readonly number[],
): { marks: LifeMark[]; height: number } {
  const { rects, height, drawn, always } = silhouetteOf(
    rows.map(({ name }) => name),
    releases,
  );
  const counted = (n: number, words: string, y: number) =>
    wrapped(`${groupedInteger(n)} ${n === 1 ? noun.one : noun.many} ${words}`, "words", gutter - GAP).map((line, i) =>
      text("words", line, 0, y + BASE - 2 + LINE * i),
    );
  const foot = height + (height ? APART : 0);
  return {
    height: Math.max(foot + ALWAYS, (drawn ? 2 * LINE : 0) + (always ? 2 * LINE : 0)) + (always ? LINE : 0),
    marks: [
      ...rects.flatMap((of, i): LifeMark[] =>
        of.length ? [{ type: "path", role: "outline", d: pathOf(of, scale), opacity: SHARES[i] ?? ALL }] : [],
      ),
      ...(drawn ? counted(drawn, "appeared or ended", 0) : []),
      ...(always
        ? [
            {
              type: "rect",
              role: "outline",
              x: scale.x0,
              y: foot,
              width: scale.x1 - scale.x0,
              height: ALWAYS,
              opacity: ALL,
            } satisfies LifeMark,
            ...counted(always, always === 1 ? "is in every release" : "are in every release", Math.max(foot - BASE, 0)),
          ]
        : []),
    ],
  };
}

export function pictureOfList(
  drawn: ListDrawn,
  {
    description,
    dates,
    title,
    version,
    site,
  }: {
    description: GraphDescription;
    dates: ReleaseDates;
    /** The page's title. */
    title: string;
    version: VersionResponse | null;
    /** The site's address, which the picture and its caption carry. */
    site: string;
  },
): PictureSource {
  const { run, rows, noun, band, fits, heads, to, long, ways, others } = drawn;
  const { releases } = description;
  // The outline has no ways.
  const told = plateClaim(noun, long ? null : ways, !long && others);
  return {
    name: fileName(run, "").replace(/\.$/, ""),
    caption: () => Promise.resolve(`${title} ${told}. ${methodsText({ run, description, version, dates, site })}`),
    draw: (faces) => {
      const { name, id } = columnsOf({ width: PICTURE_WIDTH, gutter: gutterOf(PICTURE_WIDTH) });
      const { gutter, x0, x1 } = ruleSpan(PICTURE_WIDTH, releases.length, { beside: long ? READINGS : name + id });
      const scale = releaseScale(releases, x0, x1);
      const frame: RuleFrame = { width: PICTURE_WIDTH, gutter, scale };
      const names = rows.map((row) => row.name);
      const of = datedOf(names);
      const sum = sumOf(names, releases);
      const height = (fits && !band ? BRACKET : 0) + (!long && of > 1 ? OVER + CURVE : OVER);
      const bands = assemblyBands(description);
      const rule = layoutRule({ scale, bands, dates, band: band ?? undefined, over: height });
      const onAxis = headMarks(frame, {
        height,
        fits,
        curve: !long && of > 1 ? { sum, of } : null,
        heights: long ? heightsOf(sum, releases, of) : [],
        heads: long ? { given: null, name: null, id: null } : heads,
        releases,
      });
      const subject = long ? outlineMarks(drawn, frame, releases) : rowMarks(drawn, frame);
      const upright = (role: Role, x: number): LifeMark => ({
        type: "line",
        role,
        x1: x,
        x2: x,
        y1: 0,
        y2: subject.height,
      });
      const edges = band ? bandEdges(scale, band) : null;
      const behind: LifeMark[] = [
        ...(edges
          ? [
              {
                type: "rect",
                role: "range",
                x: edges[0],
                y: 0,
                width: edges[1] - edges[0],
                height: subject.height,
              } satisfies LifeMark,
            ]
          : []),
        ...assemblyLines(scale, bands).map((x) => upright("assembly", x)),
        ...(edges ?? []).map((x) => upright("post", x)),
      ];
      const read = band
        ? `read at ${band.first === band.last ? "release" : "releases"} ${rangeWords(band)}`
        : "read as it means today";
      return Promise.resolve(
        pictureOf(
          { width: PICTURE_WIDTH, height: subject.height, marks: [...behind, ...subject.marks] },
          { height: rule.height, marks: [...rule.marks, ...onAxis.map((mark) => lowered(mark, rule.over.top))] },
          {
            title: title.replace(/\.$/, ""),
            key: listKeyOf(
              {
                noun,
                lanes: !long && anyFound(names),
                others: !long && others,
                ways: long ? null : ways,
                band: band !== null,
                fits: fits !== null,
                outline: long && anyFound(names),
                sum: !long && of > 1,
              },
              description,
            ),
            description: `${groupedInteger(names.length)} ${names.length === 1 ? noun.one : noun.many}. ${told}.`,
            source: [
              sourceOf(description, `${read} · converted to release ${String(to)}`, version?.idtrack_version ?? null),
              new URL("/batch", site).href,
            ],
          },
          faces,
        ),
      );
    },
  };
}

const rangeWords = ({ first, last }: Said) => (first === last ? String(first) : `${String(first)} to ${String(last)}`);
