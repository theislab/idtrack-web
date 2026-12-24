// The picture of a life as a reader takes it away (DESIGN.md, "The life line", Picture): laid out at one width whatever
// the window, with what a slide or a paper needs beside it.
import { captionOf, lifeKeyOf } from "../../lib/life/key";
import { layoutLife, marksOf, postsOf, type LifeLayout, type LifeOptions } from "../../lib/life/layout";
import type { LifeMark } from "../../lib/life/marks";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { openedCaption, openedSentences, type Opened } from "../../lib/life/open";
import { withOpened } from "../../lib/life/opened";
import { pictureOf } from "../../lib/life/picture";
import { lifeCaption, lifeSentences, lifeTitle } from "../../lib/life/words";
import { commonName, organismName } from "../../lib/organismNames";
import { capitalized } from "../../lib/vocabulary";
import type { ReleaseDates } from "../../lib/releaseDates";
import { assemblyBands } from "../../lib/assemblyBands";
import { layoutRule } from "../figure/rule";
import type { PictureSource } from "./pictureActions";

/** The width a picture is laid out at (its margins make it 1,232 px, the page's widest column). */
export const PICTURE_WIDTH = 1184;

const release = (dates: ReleaseDates, r: number) => {
  const date = dates.get(r);
  return date ? `${String(r)} (${String(date.year)})` : String(r);
};

/** What of Ensembl was read: the first release and the last, each with its year. */
export const spanOf = (dates: ReleaseDates, [first, last]: readonly [number, number]): string =>
  `Ensembl ${release(dates, first)} to ${release(dates, last)}`;

/** The line of source under a picture: the organism, what of Ensembl was read, IDTrack's version and the graph. */
export const sourceOf = (description: LifeGraph, read: string, idtrack: string | null): string =>
  [
    capitalized(commonName(description.organism) ?? organismName(description.organism)),
    read,
    `IDTrack${idtrack === null ? "" : ` ${idtrack}`}`,
    ...(description.content_digest ? [`graph ${description.content_digest.slice(0, 8)}`] : []),
  ].join(" · ");

/** The plate of an answer: how its drawing is laid out, and what stands at the ends of its lines and over them. */
export interface PlateOfAnswer {
  answer: NonNullable<LifeOptions["answer"]>;
  ends: (layout: LifeLayout) => LifeMark[];
  head: LifeMark;
}

/** The picture of a life, with its headline, its source and the address it is asked again at. */
export function pictureOfLife(
  life: LifeModel,
  description: LifeGraph,
  {
    dates,
    address,
    idtrack,
    plate,
    opened = null,
  }: {
    dates: ReleaseDates;
    address: string;
    idtrack: () => Promise<string | null>;
    plate?: PlateOfAnswer;
    /** What is opened of it. */
    opened?: Opened | null;
  },
): PictureSource {
  const organism = commonName(description.organism) ?? organismName(description.organism);
  // What was read of Ensembl: the question's two releases, else every release drawn.
  const { releases } = description;
  const span: [number, number] =
    life.read && life.asked !== null ? [life.read.release, life.asked] : [Math.min(...releases), Math.max(...releases)];
  const bands = assemblyBands(description);
  const drawn = () => {
    const closed = layoutLife(life, { width: PICTURE_WIDTH, releases, bands, answer: plate?.answer });
    const drawing = withOpened(closed, opened, { releases, bands });
    return { drawing, marks: [...marksOf(drawing), ...(plate?.ends(drawing) ?? [])] };
  };
  return {
    name: ["idtrack", life.query, life.read?.label, life.asked]
      .filter((part) => part !== undefined && part !== null)
      .join("_")
      .replace(/[^\w.-]+/g, "-"),
    caption: async () =>
      [
        lifeCaption(life, {
          organism: organism.toLowerCase(),
          idtrack: await idtrack(),
          marks: captionOf(lifeKeyOf(drawn().marks)),
        }),
        openedCaption(opened),
      ]
        .filter(Boolean)
        .join(" "),
    draw: async (faces) => {
      const version = await idtrack();
      const { drawing, marks } = drawn();
      const rule = layoutRule({ scale: drawing.scale, bands, dates, posts: postsOf(life) });
      const source = sourceOf(description, spanOf(dates, span), version);
      return pictureOf(
        { ...drawing, marks },
        plate ? { ...rule, marks: [...rule.marks, plate.head] } : rule,
        {
          title: lifeTitle(life),
          key: lifeKeyOf(marks),
          description: [...lifeSentences(life), ...(opened ? openedSentences(opened) : [])].join(" "),
          source: [source, address],
        },
        faces,
      );
    },
  };
}
