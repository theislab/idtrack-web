// The words of an organism's section and of the rings laid flat under it (section.ts, flat.ts): what stands on a layer,
// what a layer and a release say when they are pointed at, the sentence of the largest releases, and all their numbers
// as a table. Every number is the api's, whole; a share is of whole percents, and never says "all" of less than all.
import type { HistoryResponse, LayersResponse } from "../../api/types";
import type { RingsModel, Ring } from "../hero/rings";
import type { Note } from "../note";
import { groupedInteger, inWords, percent, plural } from "../numbers";
import { longMonthYear, type ReleaseDates } from "../releaseDates";
import { shareOf } from "./flat";
import type { Layer, Section } from "./section";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How much of a layer the last release still lists. */
export function stillListed({ created, now }: Pick<Layer, "created" | "now">): string {
  if (now === created) return "all still listed";
  return now === 0 ? "none still listed" : `${percent(now / created)} still listed`;
}

/** "Release 55, July 2009", or the release alone where the api dates none. */
export function releaseTitle(release: number, dates: ReleaseDates): string {
  const date = dates.get(release);
  return `Release ${String(release)}${date ? `, ${longMonthYear(date)}` : ""}`;
}

/** The words on a layer, the longest first, and what is left of them where they have no room: the release, which is what a
 *  layer is (a year may have laid down several), with its year where there is room for it. */
export function layerForms(dates: ReleaseDates) {
  const name = ({ release }: Layer) => `release ${String(release)}`;
  const dated = (layer: Layer) => {
    const year = dates.get(layer.release)?.year;
    return `${year === undefined ? "" : `${String(year)}, `}${name(layer)}`;
  };
  return {
    forms: [dated, name].map((form) => (layer: Layer) => `${form(layer)}: ${stillListed(layer)}`),
    bare: name,
  };
}

/** What the largest releases made of the history: "Three of 69 releases brought 40 % of the new gene IDs and 56 % of the
 *  splits and merges." Null where no release changed anything. */
export function largestSentence(model: RingsModel, largest: readonly Ring[]): string | null {
  const { created, fans } = shareOf(model, largest);
  const part = (share: number | null, of: string) =>
    share ? [`${share === 1 ? "all" : `${percent(share)} of`} the ${of}`] : [];
  const parts = [...part(created, "new gene IDs"), ...part(fans, "splits and merges")];
  if (!largest.length || !parts.length) return null;
  return `${capital(inWords(largest.length))} of ${plural(model.rings.length, "release")} brought ${parts.join(" and ")}.`;
}

/** What a release changed, in two parts, for its words in the drawing: "15 854 new, 9 004 retired", "with GRCh37". */
export function changeOf(model: RingsModel, ring: Ring): { counts: string; assembly: string | null } {
  const begins = model.assemblies.find((a) => model.rings[a.ring]?.release === ring.release);
  return {
    counts: `${groupedInteger(ring.created ?? 0)} new, ${groupedInteger(ring.retired ?? 0)} retired`,
    assembly: begins ? `with ${begins.name}` : null,
  };
}

/** What a layer says; `at`: the place of the release pointed at, whose count it gives beside the last one's. */
export function layerNote(section: Section, i: number, at: number | null, dates: ReleaseDates): Note {
  const layer = section.layers[i];
  if (!layer) return { title: "", lines: [] };
  const last = section.releases.length - 1;
  const between = at !== null && at > i && at < last ? (section.releases[at] ?? null) : null;
  const all = layer.created - layer.now;
  return {
    title: releaseTitle(layer.release, dates),
    lines: [
      layer.created === 0
        ? "No new gene ID."
        : i === 0
          ? `${plural(layer.created, "gene ID")}, where the data begin.`
          : `${plural(layer.created, "new gene ID")}.`,
      ...(between === null
        ? []
        : [`Release ${String(between)} listed ${groupedInteger(layer.listed[at ?? 0] ?? 0)} of them.`]),
      ...(layer.created
        ? [
            all === 0
              ? `Release ${String(section.releases[last])} lists them all.`
              : `Release ${String(section.releases[last])} lists ${groupedInteger(layer.now)}; ${groupedInteger(all)} ${all === 1 ? "is" : "are"} retired.`,
          ]
        : []),
    ],
  };
}

/** What a release says: what it lists, and what changed on the way into it. */
export function releaseNote(
  model: RingsModel,
  k: number,
  { returned }: Pick<LayersResponse, "returned">,
  dates: ReleaseDates,
): Note {
  const ring = model.rings[k];
  if (!ring) return { title: "", lines: [] };
  const begins = model.assemblies.find((a) => a.ring === k);
  const back = returned[k] ?? 0;
  return {
    title: releaseTitle(ring.release, dates),
    lines: [
      `${plural(ring.active, "gene ID")} listed, ${begins ? "now " : ""}on ${ring.assembly}.`,
      ...(ring.created === null
        ? ["The data begin here."]
        : [
            `${groupedInteger(ring.created)} new, ${groupedInteger(ring.retired ?? 0)} retired, ${plural(ring.fans ?? 0, "split or merge", "splits and merges")}.`,
          ]),
      ...(back ? [`${plural(back, "gene ID")} came back.`] : []),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The numbers as a table.

export interface ReleaseLine {
  release: number;
  /** The month Ensembl published it ("2009-07"; null: not dated). */
  published: string | null;
  assembly: string;
  listed: number;
  gone: number;
  /** The gene IDs it lists first, and how many of them the last release lists. */
  first: number;
  still: number;
  retired: number | null;
  returned: number;
  splits: number | null;
  merges: number | null;
}

export function releaseLines(
  section: Section,
  model: RingsModel,
  { returned }: Pick<LayersResponse, "returned">,
  { transitions }: Pick<HistoryResponse, "transitions">,
  dates: ReleaseDates,
): ReleaseLine[] {
  const into = new Map(transitions.map((t) => [t.to_release, t]));
  return section.layers.map(({ release, created, now }, j) => {
    const date = dates.get(release);
    const step = into.get(release);
    return {
      release,
      published: date ? `${String(date.year)}-${String(date.month).padStart(2, "0")}` : null,
      assembly: model.rings[j]?.assembly ?? "",
      listed: section.listed[j] ?? 0,
      gone: section.gone[j] ?? 0,
      first: created,
      still: now,
      retired: step ? step.retired : null,
      returned: returned[j] ?? 0,
      splits: step?.one_to_many ?? null,
      merges: step?.many_to_one ?? null,
    };
  });
}

/** The columns of the table: the name in a file, the head on the page, the value (null: nothing is known). */
export const columnsOf = (last: number) =>
  [
    { key: "release", head: "Release", of: (l: ReleaseLine) => l.release },
    { key: "published", head: "Published", of: (l: ReleaseLine) => l.published },
    { key: "assembly", head: "Assembly", of: (l: ReleaseLine) => l.assembly },
    { key: "listed", head: "Listed", of: (l: ReleaseLine) => l.listed },
    { key: "gone", head: "Retired so far", of: (l: ReleaseLine) => l.gone },
    { key: "first_listed", head: "Listed first here", of: (l: ReleaseLine) => l.first },
    { key: `first_listed_in_${String(last)}`, head: `of these, at ${String(last)}`, of: (l: ReleaseLine) => l.still },
    { key: "retired", head: "Retired", of: (l: ReleaseLine) => l.retired },
    { key: "came_back", head: "Came back", of: (l: ReleaseLine) => l.returned },
    { key: "splits", head: "Splits", of: (l: ReleaseLine) => l.splits },
    { key: "merges", head: "Merges", of: (l: ReleaseLine) => l.merges },
  ] as const;

/** The table as tab-separated text, a line a release. */
export function linesTsv(lines: readonly ReleaseLine[], last: number): string {
  const columns = columnsOf(last);
  const rows = lines.map((line) => columns.map((c) => String(c.of(line) ?? "")).join("\t"));
  return `${[columns.map((c) => c.key).join("\t"), ...rows].join("\n")}\n`;
}
