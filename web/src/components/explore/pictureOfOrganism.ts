// The picture of an organism's plate as a reader takes it away (DESIGN.md, "The life line", Picture): the section
// through its gene IDs and what each release changed, laid out at the pictures' one width with their words, as marks
// (lib/life/marks.ts) that are written with the light theme's inks.
import type { GraphDescription } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { largestOf } from "../../lib/explore/flat";
import { flatOn, layersOn, LINE } from "../../lib/explore/plate";
import type { Section, SectionLayout } from "../../lib/explore/section";
import { largestSentence } from "../../lib/explore/sectionWords";
import { RUNS, type RingsModel, type Run } from "../../lib/hero/rings";
import type { LifeMark, Role } from "../../lib/life/marks";
import { ASSEMBLY_LINE } from "../../lib/life/key";
import { pictureOf } from "../../lib/life/picture";
import { groupedInteger, plural } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import type { ReleaseDates } from "../../lib/releaseDates";
import { capitalized } from "../../lib/vocabulary";
import { ruleSpan } from "../figure/gutter";
import { releaseScale } from "../figure/releases";
import { assemblyLines, layoutRule, widthOf } from "../figure/rule";
import type { PictureSource } from "../life/pictureActions";
import { PICTURE_WIDTH } from "../life/pictureOfLife";
import { SECTION_LINES } from "./sectionKey";

/** The room between the two drawings, and the least over the flat rings' line, where their words stand in the gutter
 *  (px). */
const BETWEEN = 48;
const OVER = 92;

const TICKS: Record<Run, Role> = { created: "tick-new", retired: "tick-retired", fans: "tick-event" };

const text = (role: Role, x: number, y: number, words: string, anchor: "start" | "end" = "start"): LifeMark => ({
  type: "text",
  role,
  x,
  y,
  text: words,
  anchor,
});
const level = (role: Role, y: number, x1: number, x2: number): LifeMark => ({
  type: "line",
  role,
  x1,
  x2,
  y1: y,
  y2: y,
});
const path = (role: Role, d: string): LifeMark => ({ type: "path", role, d });

/** The paper under words that a line of the assemblies crosses: it passes behind them. */
function groundOf(mark: LifeMark, lines: readonly number[]): LifeMark[] {
  if (mark.type !== "text") return [];
  const width = widthOf(mark.text, mark.role);
  const x = mark.anchor === "end" ? mark.x - width : mark.x;
  if (!lines.some((line) => line > x - 2 && line < x + width + 2)) return [];
  return [{ type: "rect", role: "ground", x: x - 2, y: mark.y - 11, width: width + 4, height: 14 }];
}

/** The marks of the section (SectionMarks.tsx draws the same on the page). */
function sectionMarks({ x0, x1, ground, areas, between, listed, gone }: SectionLayout): LifeMark[] {
  const first = areas[0];
  return [
    ...[first?.listed, first?.gone].flatMap((d) => (d ? [path("layer-first", d)] : [])),
    ...between.map((edge) => path("layer-edge", edge.d)),
    path("layer-outer", listed),
    path("layer-outer", gone),
    level("axis", ground, x0, x1),
  ];
}

const moved = (mark: LifeMark, down: number): LifeMark => {
  switch (mark.type) {
    case "line":
      return { ...mark, y1: mark.y1 + down, y2: mark.y2 + down };
    case "path":
      return { ...mark, d: mark.d.replace(/,(-?[\d.]+)/g, (_, y: string) => `,${String(Number(y) + down)}`) };
    case "circle":
      return { ...mark, cy: mark.cy + down };
    default:
      return { ...mark, y: mark.y + down };
  }
};

/** Both drawings and their words, on one scale. */
export function drawingOfOrganism(
  section: Section,
  model: RingsModel,
  graph: GraphDescription,
  dates: ReleaseDates,
): { width: number; height: number; marks: LifeMark[]; frame: { gutter: number; scale: SectionLayout["scale"] } } {
  const { gutter, x0, x1 } = ruleSpan(PICTURE_WIDTH, graph.releases.length);
  const scale = releaseScale(graph.releases, x0, x1);
  const lines = assemblyLines(scale, assemblyBands(graph));
  const { layout, words } = layersOn(section, { gutter, scale }, { dates, lines });
  const last = section.releases.length - 1;
  const sum = (count: readonly number[]) => groupedInteger(count[last] ?? 0);
  const onLayers = words.map((w) => text("layer-words", w.x, w.y + 4.5, w.text, "end"));
  const flat = flatOn(model, { gutter, scale }, { dates, lines });
  const { ground } = flat.layout;
  const labels = flat.placed.flatMap((label) =>
    (flat.texts.get(label.release) ?? []).map((line, i) =>
      text(i ? "words" : "name-now", label.x, label.y + 12 + i * LINE, line, label.anchor),
    ),
  );
  const top = layout.height + BETWEEN + Math.max(0, OVER - ground);
  const unit = (role: Role, y: number, wide: number, what: string) => [
    level(role, y - 4.5, 0, wide),
    text("words", 20, y, what),
  ];
  const below = [
    ...labels.flatMap((mark) => groundOf(mark, lines)),
    ...flat.layout.columns.flatMap((c) => RUNS.flatMap((run) => (c.runs[run] ? [path(TICKS[run], c.runs[run])] : []))),
    level("axis", ground, scale.x0, scale.x1),
    ...labels,
    text("words", 0, ground - 8, "New"),
    text("words", 0, ground + 20, "Retired"),
  ].map((mark) => moved(mark, top));
  const head = layout.height + BETWEEN + 12;
  const height = Math.max(top + flat.layout.height, top + ground + 24);
  return {
    width: PICTURE_WIDTH,
    height,
    frame: { gutter, scale },
    marks: [
      ...lines.map((x): LifeMark => ({ type: "line", role: "assembly", x1: x, x2: x, y1: 0, y2: height })),
      ...onLayers.flatMap((mark) => groundOf(mark, lines)),
      ...sectionMarks(layout),
      ...onLayers,
      text("count", 0, layout.ground - 32, sum(section.listed)),
      text("words", 0, layout.ground - 12, "gene IDs listed today"),
      text("count", 0, layout.ground + 32, sum(section.gone)),
      text("words", 0, layout.ground + 52, "listed once, now retired"),
      text("name-now", 0, head, "What each release changed"),
      ...unit("tick-new", head + 24, 8, plural(model.unit, "gene ID")),
      ...(model.rings.some((r) => r.fans)
        ? unit("tick-event", head + 24 + LINE, 5, plural(model.fanUnit, "split or merge", "splits and merges"))
        : []),
      ...below,
    ],
  };
}

/** The picture of an organism's plate; `address`: its page's. */
export function pictureOfOrganism(
  section: Section,
  model: RingsModel,
  graph: GraphDescription,
  { dates, address, idtrack }: { dates: ReleaseDates; address: string; idtrack: string | null },
): PictureSource {
  const name = organismName(graph.organism);
  const [first = 0, last = 0] = [graph.releases[0], graph.releases.at(-1)];
  const at = graph.releases.length - 1;
  const by = `IDTrack${idtrack === null ? "" : ` ${idtrack}`}`;
  const release = (r: number) => {
    const year = dates.get(r)?.year;
    return `${String(r)}${year === undefined ? "" : ` (${String(year)})`}`;
  };
  const counts = `${groupedInteger(section.listed[at] ?? 0)} gene IDs are listed at release ${String(last)}, ${groupedInteger(section.gone[at] ?? 0)} are retired.`;
  const largest = largestSentence(model, largestOf(model));
  return {
    name: `idtrack_${graph.organism}_ensembl${String(last)}_gene_ids`,
    caption: () =>
      Promise.resolve(
        [
          `The gene IDs of ${name} in Ensembl’s releases ${release(first)} to ${release(last)}, all ${groupedInteger(section.genes)}, from ${by}.`,
          "Above, each layer is the gene IDs that one release listed first, the oldest at the line: over the line those a release lists, under it those retired since.",
          counts,
          `Below, what each release changed: a tick for every ${plural(model.unit, "gene ID")}, new over the line and retired under it${model.rings.some((r) => r.fans) ? `, and beside them one for every ${plural(model.fanUnit, "split or merge", "splits and merges")}` : ""}.`,
          ...(largest ? [largest] : []),
        ].join(" "),
      ),
    draw: (faces) => {
      const { frame, ...drawing } = drawingOfOrganism(section, model, graph, dates);
      const rule = layoutRule({ scale: frame.scale, bands: assemblyBands(graph), dates });
      const source = [
        capitalized(commonName(graph.organism) ?? name),
        `Ensembl ${release(first)} to ${release(last)}`,
        by,
        ...(graph.content_digest ? [`graph ${graph.content_digest.slice(0, 8)}`] : []),
      ].join(" · ");
      return Promise.resolve(
        pictureOf(
          drawing,
          rule,
          {
            title: `Every gene ID of ${name} by the release that listed it first`,
            italic: name,
            key: [...SECTION_LINES, ...(model.assemblies.length ? [ASSEMBLY_LINE] : [])],
            description: [counts, ...(largest ? [largest] : [])].join(" "),
            source: [source, address],
          },
          faces,
        ),
      );
    },
  };
}
