// When an identifier was written, as a reader can say it, and what of it is asked (the field "Written at" of every
// form): a release, a range of releases, a year, a month, or nothing. IDTrack reads an identifier at a release or over a
// range; a year or a month is offered as two ranges, since only the reader knows which holds: the releases current in it
// (those Ensembl published then, and the one that stood when it began: in 2016, 83 of December 2015 to 87), and those a
// list of that time can be at, up to four years older. The range is what is sent, kept in the address and shown, so that
// nobody has to guess what a year was taken for.
import type { GraphDescription } from "../api/types";
import { INFER, rangeOf } from "./convertParameters";
import { commonName, organismName } from "./organismNames";
import { filterGroups, type PickGroup, type PickOption } from "./pick";
import { longMonthYear, monthYear, readPeriod, type Period, type ReleaseDates } from "./releaseDates";

/** The releases of a graph with their months, and the assembly each run of them is on. */
export interface GraphReleases {
  organism: string;
  releases: readonly number[];
  last: number;
  dates: ReleaseDates;
  bands: readonly { name: string; first: number; last: number }[];
}

export function graphReleases(
  description: GraphDescription,
  bands: GraphReleases["bands"],
  dates: ReleaseDates,
): GraphReleases {
  return {
    organism: description.organism,
    releases: description.releases,
    last: description.snapshot_release,
    dates,
    bands,
  };
}

/** What the site holds of the organism, for a release it does not: "This site holds human data from release 48 to 116." */
export function heldWords(graph: Pick<GraphReleases, "organism" | "releases">): string {
  const name = commonName(graph.organism) ?? organismName(graph.organism);
  return `This site has ${name} data from release ${String(graph.releases[0])} to ${String(graph.releases.at(-1))}.`;
}

/** A period in words: "2016", "May 2016". */
export function periodWords(period: Period): string {
  return period.month === null ? String(period.year) : longMonthYear({ year: period.year, month: period.month });
}

interface Range {
  first: number;
  last: number;
}

/** A month as one number, so that months compare. */
const monthNumber = (year: number, month: number) => year * 12 + month;

/** The releases of the graph that were current in a period, as a range; null where the graph has none (it begins later).
 *  The last release stays current until another is published. */
export function currentIn(period: Period, graph: Pick<GraphReleases, "releases" | "dates">): Range | null {
  const begin = monthNumber(period.year, period.month ?? 1);
  const end = monthNumber(period.year, period.month ?? 12);
  let before: number | null = null;
  const within: number[] = [];
  for (const release of [...graph.releases].sort((a, b) => a - b)) {
    const date = graph.dates.get(release);
    if (!date) continue;
    const at = monthNumber(date.year, date.month);
    // A release of the period's first month was not yet out when the month began.
    if (at < begin) before = release;
    else if (at <= end) within.push(release);
  }
  const first = before ?? within[0];
  const last = within.at(-1) ?? before;
  return first === undefined || last === null ? null : { first, last };
}

/** How many years old the release of a list can be when the list is written: IDTrack's stated default
 *  (`idtrack.releases.RELEASE_LAG_YEARS`), so that a year means here what it means in the package. */
const LAG_YEARS = 4;

/** The releases of the graph a list written in a period can be at (`idtrack.releases.in_use`), as a range; null where
 *  the graph has none. */
export function inUse(period: Period, graph: Pick<GraphReleases, "releases" | "dates">): Range | null {
  const begin = monthNumber(period.year - LAG_YEARS, period.month ?? 1);
  const end = monthNumber(period.year, period.month ?? 12);
  const within = graph.releases.filter((release) => {
    const date = graph.dates.get(release);
    if (!date) return false;
    const at = monthNumber(date.year, date.month);
    return at >= begin && at <= end;
  });
  return within.length ? { first: Math.min(...within), last: Math.max(...within) } : null;
}

/** The range as it is asked: a release alone, or its two ends. */
export function rangeValue(range: Range): string {
  return range.first === range.last ? String(range.first) : `${String(range.first)}-${String(range.last)}`;
}

/** A range as an option says it. */
const rangeWords = (range: Range) =>
  range.first === range.last
    ? `Release ${String(range.first)}`
    : `Releases ${String(range.first)} to ${String(range.last)}`;

/** What a value of the field is. */
export type Written =
  | { kind: "unknown" }
  | { kind: "release"; release: number }
  | { kind: "range"; first: number; last: number }
  | { kind: "found" }
  | { kind: "none"; text: string };

/** A value of the field or of the address: nothing, a release of the graph, a range of them, `infer`, or none of these. */
export function readWritten(value: string, graph: Pick<GraphReleases, "releases">): Written {
  const text = value.trim();
  if (!text) return { kind: "unknown" };
  if (text === INFER) return { kind: "found" };
  if (/^\d+$/.test(text) && graph.releases.includes(Number(text))) return { kind: "release", release: Number(text) };
  // A range may reach past the graph's ends: IDTrack reads it at the releases the graph holds.
  const range = rangeOf(text.replace(/\s*(?:-|–|to)\s*/, "-"));
  if (range && range.first <= range.last && graph.releases.some((r) => r >= range.first && r <= range.last))
    return range.first === range.last ? { kind: "release", release: range.first } : { kind: "range", ...range };
  return { kind: "none", text };
}

/** The value of a year or a month in an address, turned into the releases current then; any other value as it is. */
export function askedFrom(value: string, graph: GraphReleases): string {
  if (readWritten(value, graph).kind !== "none") return value;
  const period = readPeriod(value);
  const range = period ? currentIn(period, graph) : null;
  return range ? rangeValue(range) : value;
}

/** The months of a range: "Dec 2015 to Dec 2016"; undefined where the api dates neither end. */
function monthsOf(range: Range, dates: ReleaseDates): string | undefined {
  const [a, b] = [dates.get(range.first), dates.get(range.last)];
  if (!a || !b) return undefined;
  const [first, last] = [monthYear(a), monthYear(b)];
  return first === last ? first : `${first} to ${last}`;
}

/** What the button says of a value: its words, and its month or months in the quiet ink. */
export function writtenWords(value: string, graph: GraphReleases): { words: string; date?: string | undefined } {
  const written = readWritten(value, graph);
  switch (written.kind) {
    case "unknown":
      return { words: "not known" };
    case "found":
      return { words: "found from the list" };
    case "release":
      return {
        words: `release ${String(written.release)}`,
        date: monthsOf({ first: written.release, last: written.release }, graph.dates),
      };
    case "range":
      return {
        words: `releases ${String(written.first)} to ${String(written.last)}`,
        date: monthsOf(written, graph.dates),
      };
    case "none":
      return { words: written.text };
  }
}

function releaseOption(release: number, graph: GraphReleases): PickOption {
  const date = graph.dates.get(release);
  return {
    value: String(release),
    label: String(release),
    mono: true,
    ...(date ? { detail: longMonthYear(date), also: monthYear(date) } : {}),
  };
}

/** Every release of the graph, the newest first, by assembly (`but`: one that stands in the list already). */
function releaseGroups(graph: GraphReleases, but?: number): PickGroup[] {
  const newest = [...graph.releases].sort((a, b) => b - a).filter((r) => r !== but);
  return [...graph.bands]
    .sort((a, b) => b.last - a.last)
    .map((band) => ({
      title: `${band.name}, releases ${String(band.first)} to ${String(band.last)}`,
      options: newest.filter((r) => r >= band.first && r <= band.last).map((r) => releaseOption(r, graph)),
    }))
    .filter((g) => g.options.length);
}

/** The options of "Written at" for what is typed: first what the text is taken for (a range, the releases current in a
 *  year or a month), then the releases that hold it. `read`: what an unknown date means here; `find`: the choice that
 *  dates the list, where there is a list. */
export function writtenGroups(
  typed: string,
  graph: GraphReleases,
  options: { read: string; find: boolean },
): PickGroup[] {
  const text = typed.trim();
  const unknown: PickOption = { value: "", label: "Not known", detail: options.read };
  const find: PickOption = {
    value: INFER,
    label: "Find it from the list",
    detail: "read as today, or as it was then where Ensembl’s annotation wrote it",
    also: INFER,
  };
  const own = { options: options.find ? [unknown, find] : [unknown] };
  if (!text) return [own, ...releaseGroups(graph)];
  const written = readWritten(text, graph);
  if (written.kind === "range") {
    const months = monthsOf(written, graph.dates);
    return [
      {
        options: [
          {
            value: rangeValue(written),
            label: rangeWords(written),
            ...(months ? { detail: months } : {}),
          },
        ],
      },
    ];
  }
  const period = written.kind === "none" ? readPeriod(text) : null;
  if (period) {
    const current = currentIn(period, graph);
    if (!current) return [];
    const older = inUse(period, graph);
    const alone = current.first === current.last;
    return [
      {
        options: [
          { value: rangeValue(current), label: rangeWords(current), detail: `current in ${periodWords(period)}` },
          ...(older && older.first < current.first
            ? [
                {
                  value: rangeValue(older),
                  label: rangeWords(older),
                  detail: "or up to four years older",
                },
              ]
            : []),
        ],
      },
      ...(alone
        ? []
        : [
            {
              title: `Current in ${periodWords(period)}`,
              options: graph.releases
                .filter((r) => r >= current.first && r <= current.last)
                .sort((a, b) => b - a)
                .map((r) => releaseOption(r, graph)),
            },
          ]),
    ];
  }
  return filterGroups([own, ...releaseGroups(graph)], text);
}

/** What is said where nothing holds what is typed in "Written at". */
export function writtenNone(typed: string, graph: GraphReleases): string {
  const period = readPeriod(typed);
  if (period) return `${heldWords(graph)} The first is of ${firstMonth(graph)}.`;
  return `Give a release, a range, a year or a month. ${heldWords(graph)}`;
}

function firstMonth(graph: GraphReleases): string {
  const first = graph.releases[0];
  const date = first === undefined ? undefined : graph.dates.get(first);
  return date ? longMonthYear(date) : `release ${String(first)}`;
}

/** The options of a single release: `empty`, the choice of none (the graph's last for a target, every release for a
 *  name), then every release by assembly. */
export function oneReleaseGroups(typed: string, graph: GraphReleases, empty: PickOption, but?: number): PickGroup[] {
  return filterGroups([{ options: [empty] }, ...releaseGroups(graph, but)], typed);
}

/** The target's choice of none: the graph's last release. */
export function lastRelease(graph: GraphReleases): PickOption {
  const date = graph.dates.get(graph.last);
  return {
    value: "",
    label: `${String(graph.last)}, the last`,
    ...(date ? { detail: longMonthYear(date), also: monthYear(date) } : {}),
  };
}

/** What the button of a single release says: the release and its month, or a text that is no release of the graph. */
export function releaseWords(value: string, graph: GraphReleases): { words: string; date?: string | undefined } {
  const written = readWritten(value, graph);
  if (written.kind !== "release") return { words: value.trim() };
  return {
    words: `release ${String(written.release)}`,
    date: monthsOf({ first: written.release, last: written.release }, graph.dates),
  };
}

/** How the identifiers are read, in the line under the row: what an unknown date means, and what a range does to a
 *  name that changed its gene within it; null where the row says it already. */
export function readingWords(value: string, to: string, graph: GraphReleases, many: boolean): string | null {
  const written = readWritten(value, graph);
  const target = readWritten(to, graph);
  if (written.kind === "unknown") {
    const then =
      target.kind === "release" && target.release !== graph.last
        ? `with its meaning at release ${String(target.release)} or, if it is not there, at its last release.`
        : "as it means today or, if it is gone, at its last release.";
    return many ? `Each name is read ${then}` : `Read ${then}`;
  }
  if (written.kind === "range")
    return many
      ? "A name that changed its gene within these releases gives a tie."
      : "If the name changed its gene within these releases, the answer is a tie.";
  return null;
}
