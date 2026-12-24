// The picture of a gene's plate as a reader takes it away (DESIGN.md, "The life line", Picture): the rule with the gene's
// places, its line and its rows, with the groups open that are open on the page.
import { assemblyBands } from "../../lib/assemblyBands";
import { geneKeyOf } from "../../lib/gene/key";
import { captionOf } from "../../lib/life/key";
import { layoutGene, placesOnRule } from "../../lib/gene/layout";
import type { GeneModel, GroupKey } from "../../lib/gene/model";
import { PLACES_HEIGHT } from "../../lib/gene/places";
import type { LifeMark } from "../../lib/life/marks";
import { marksOf } from "../../lib/life/layout";
import type { LifeGraph } from "../../lib/life/model";
import { openedCaption, openedSentences, type Opened } from "../../lib/life/open";
import { pictureOf } from "../../lib/life/picture";
import { lifeSentences, lifeTitle } from "../../lib/life/words";
import type { ReleaseDates } from "../../lib/releaseDates";
import { layoutRule } from "../figure/rule";
import { PICTURE_WIDTH, sourceOf } from "../life/pictureOfLife";
import type { PictureSource } from "../life/pictureActions";

/** The marks lower by `y`, on the way from their part of the plate to the whole of it. */
const lowered = (marks: readonly LifeMark[], y: number): LifeMark[] =>
  marks.map((mark) => {
    switch (mark.type) {
      case "line":
        return { ...mark, y1: mark.y1 + y, y2: mark.y2 + y };
      case "circle":
        return { ...mark, cy: mark.cy + y };
      case "path":
        // Coordinates in pairs, but for the one of an upright (`V`) and of a level stretch (`H`).
        return {
          ...mark,
          d: mark.d.replace(
            /([MQ ])(-?[\d.]+),(-?[\d.]+)|V(-?[\d.]+)/g,
            (_, at: string, x: string, to: string, v: string) =>
              v ? `V${String(Number(v) + y)}` : `${at}${x},${String(Number(to) + y)}`,
          ),
        };
      default:
        return { ...mark, y: mark.y + y };
    }
  });

/** The picture of a gene's plate; `symbols`: the databases its symbols come from, in words. */
export function pictureOfGene(
  model: GeneModel,
  description: LifeGraph,
  {
    open,
    opened,
    dates,
    address,
    symbols,
    idtrack,
  }: {
    open: ReadonlySet<GroupKey>;
    /** What is opened of its drawing. */
    opened: Opened | null;
    dates: ReleaseDates;
    address: string;
    symbols: string;
    idtrack: () => Promise<string | null>;
  },
): PictureSource {
  const { life } = model;
  const bands = assemblyBands(description);
  const { releases } = description;
  const read = `Ensembl ${String(releases[0])} to ${String(releases[releases.length - 1])}`;
  const laidOut = () => layoutGene(model, { width: PICTURE_WIDTH, releases, bands, open, opened });
  return {
    name: `idtrack_${life.query}`.replace(/[^\w.-]+/g, "-"),
    caption: async () => {
      const version = await idtrack();
      return [
        `${lifeTitle(life)} (Ensembl’s releases, from the graph of IDTrack${version === null ? "" : ` ${version}`}).`,
        captionOf(geneKeyOf(laidOut(), symbols)),
        "Numbers under its line, the versions of its ID.",
        openedCaption(opened),
        "Under them, every other name and ID a database gives it, over the releases at which it does.",
      ]
        .filter(Boolean)
        .join(" ");
    },
    draw: async (faces) => {
      const layout = laidOut();
      const { head, groups, scale, gutter } = layout;
      const rule = layoutRule({ scale, bands, dates, over: PLACES_HEIGHT });
      const marks = marksOf(head);
      let height = head.height;
      for (const group of groups) {
        const say = (role: "words" | "place-label", text: string, y: number) =>
          marks.push({ type: "text", role, x: 0, y: height + y, text, anchor: "start" });
        marks.push(...lowered(group.marks, height));
        say("words", group.words, group.title);
        if (group.count) say("place-label", group.count, group.title + 16);
        height += group.height;
      }
      return pictureOf(
        { width: PICTURE_WIDTH, height, marks },
        { height: rule.height, marks: [...rule.marks, ...lowered(placesOnRule(model, scale, gutter), rule.over.top)] },
        {
          title: lifeTitle(life),
          key: geneKeyOf(layout, symbols),
          description: [...lifeSentences(life), ...(opened ? openedSentences(opened) : [])].join(" "),
          source: [sourceOf(description, read, await idtrack()), address],
        },
        faces,
      );
    },
  };
}
