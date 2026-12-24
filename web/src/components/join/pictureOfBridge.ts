// The picture of two lists joined, as a reader takes it away (DESIGN.md, "The life line", Picture): the plate laid out at
// one width whatever the window, the lists with their dates over its ends, and under it the source and the address.
import type { GraphDescription } from "../../api/types";
import { api } from "../../api/client";
import { assemblyBands } from "../../lib/assemblyBands";
import { edgesOf, type Banks, type Bridge } from "../../lib/join/bridge";
import { joinCaption, joinSentences } from "../../lib/join/caption";
import { headDate } from "../../lib/join/dates";
import { EDGE, layoutFold, layoutKnot, type Kinds } from "../../lib/join/layout";
import type { JoinPairs, JoinRead, Side } from "../../lib/join/pairs";
import { equalWords, readingWords, resultWords, sizeWords } from "../../lib/join/words";
import { ASSEMBLY_LINE } from "../../lib/life/key";
import { lowered, type LifeMark } from "../../lib/life/marks";
import { pictureOf } from "../../lib/life/picture";
import type { KeyLine } from "../../lib/life/swatches";
import { groupedInteger } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import type { ReleaseDates } from "../../lib/releaseDates";
import { capitalized } from "../../lib/vocabulary";
import { gutterOf, ruleSpan } from "../figure/gutter";
import { releaseScale } from "../figure/releases";
import type { RuleFrame } from "../figure/ReleaseRule";
import { bandEdges, layoutRule } from "../figure/rule";
import type { PictureSource } from "../life/pictureActions";
import { PICTURE_WIDTH } from "../life/pictureOfLife";
import { bridgeKeyOf } from "./bridgeKey";

export interface Drawn {
  joined: JoinPairs;
  banks: Banks;
  bridge: Bridge;
  kinds: Kinds;
}

/** The most lines a picture holds: more would be read on no slide and no page. */
const MOST = 60;
/** The room of the lists' names and dates over the rule. */
const HEADS = 52;

function frameOf({ releases }: Banks): RuleFrame {
  const { gutter, x0, x1 } = ruleSpan(PICTURE_WIDTH, releases?.length ?? 0, { beside: gutterOf(PICTURE_WIDTH) });
  return { width: PICTURE_WIDTH, gutter, scale: releaseScale(releases ?? [], x0, x1) };
}

/** The marks of the whole plate at the picture's width, and their height. */
function drawingOf({ joined, banks, bridge, kinds }: Drawn, most: number) {
  const frame = frameOf(banks);
  const marks: LifeMark[] = [];
  let [height, lines, left] = [0, 0, bridge.more];
  let full = false;
  for (const knot of bridge.knots) {
    full ||= lines + knot.rows.length > most;
    if (full) {
      left += knot.rows.length;
      continue;
    }
    lines += knot.rows.length;
    const layout = layoutKnot(knot, banks, kinds, frame);
    const dy = height;
    marks.push(...[...layout.marks, ...layout.texts].map((mark) => lowered(mark, dy)));
    height += layout.height;
  }
  if (left) {
    height += 24;
    marks.push({
      type: "text",
      role: "words",
      x: (frame.scale.x0 + frame.scale.x1) / 2,
      y: height - 8,
      text: `and ${groupedInteger(left)} lines more`,
      anchor: "middle",
    });
  }
  if (bridge.folded.length) {
    const layout = layoutFold(equalWords(bridge.folded.length, joined.exact), frame);
    const dy = height;
    marks.push(...[...layout.marks, ...layout.texts].map((mark) => lowered(mark, dy)));
    height += layout.height;
  }
  return { width: PICTURE_WIDTH, height, marks, frame };
}

/** The Key of the plate: what its drawing holds, whatever its width. */
export function keyOfBridge(drawn: Drawn, description: GraphDescription): KeyLine[] {
  const { releases } = drawn.banks;
  const changes = releases !== null && assemblyBands({ ...description, releases: [...releases] }).length > 1;
  const edges: LifeMark[] = drawn.banks.releases
    ? edgesOf(drawn.banks).map(() => ({
        type: "rect",
        role: "range",
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        entry: ["fits"],
      }))
    : [];
  const marks = [...drawingOf(drawn, Infinity).marks, ...edges];
  return [...bridgeKeyOf(marks, drawn.joined.exact), ...(changes ? [ASSEMBLY_LINE] : [])];
}

const idtrackVersion = () =>
  api.version().then(
    (answer) => answer.data.idtrack_version,
    () => null,
  );

export function pictureOfBridge(
  drawn: Drawn,
  { description, summary, dates }: { description: GraphDescription; summary: JoinRead; dates: ReleaseDates },
): PictureSource {
  const { joined, banks } = drawn;
  const { organism } = description;
  const to = summary.to_release;
  const name = commonName(organism) ?? organismName(organism);
  const readings = readingWords(summary, dates);
  const { head } = resultWords(joined);
  return {
    name: `idtrack_${organism}_two-lists_${String(to)}`,
    caption: async () =>
      joinCaption(joined, { organism: name.toLowerCase(), readings, to, idtrack: await idtrackVersion() }),
    draw: async (faces) => {
      const version = await idtrackVersion();
      const { frame, ...drawing } = drawingOf(drawn, MOST);
      const { scale } = frame;
      const over = (side: Side, x: number, anchor: "start" | "end"): LifeMark[] => [
        {
          type: "text",
          role: "post-words",
          x,
          y: 12,
          text: `List ${side.toUpperCase()}, ${sizeWords(joined.features[side])}`,
          anchor,
        },
        {
          type: "text",
          role: "band-words",
          x,
          y: 38,
          text: headDate(banks.at[side], dates, { to: summary.to_release, last: description.snapshot_release }).words,
          anchor,
        },
      ];
      const heads = [...over(banks.left, 0, "start"), ...over(banks.right, PICTURE_WIDTH, "end")];
      const { releases } = banks;
      const rule = releases
        ? layoutRule({
            scale,
            bands: assemblyBands({ ...description, releases: [...releases] }),
            dates,
            over: EDGE,
          })
        : { height: 0, marks: [], over: { top: 0, bottom: 0 } };
      const washes = (releases ? edgesOf(banks) : []).map((edge): LifeMark => {
        const [from, until] = bandEdges(scale, edge);
        const top = HEADS + rule.over.top;
        return {
          type: "rect",
          role: "range",
          x: from,
          y: top,
          width: until - from,
          height: HEADS + rule.height + drawing.height - top,
        };
      });
      const source = [
        capitalized(name),
        readings,
        `converted to release ${String(to)}`,
        `IDTrack${version === null ? "" : ` ${version}`}`,
        ...(description.content_digest ? [`graph ${description.content_digest.slice(0, 8)}`] : []),
      ].join(" · ");
      return pictureOf(
        drawing,
        {
          height: HEADS + rule.height,
          marks: [...washes, ...heads, ...rule.marks.map((mark) => lowered(mark, HEADS))],
        },
        {
          title: head.replace(/\.$/, ""),
          key: keyOfBridge(drawn, description),
          description: joinSentences(joined).join(" "),
          source: [source, new URL("/join", window.location.origin).href],
        },
        faces,
      );
    },
  };
}
