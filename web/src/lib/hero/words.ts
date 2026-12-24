// The words of the home's picture: what a ring says when it is pointed at, touched or reached by the arrow keys, the
// caption's claim, and the picture in sentences for a reader who does not see it. Every number is the model's, whole.
import { groupedInteger, plural } from "../numbers";
import { dateOf, monthYear, type ReleaseDates } from "../releaseDates";
import { standingAt } from "./course";
import type { History } from "./histories";
import type { RingsModel } from "./rings";

/** What one ring says. */
export interface Reading {
  release: number;
  /** The month Ensembl published it (null: not dated). */
  date: string | null;
  assembly: string;
  /** The gene IDs new at it, retired into it and the splits and merges, grouped (null: the first ring counts none). */
  counts: { created: string; retired: string; fans: string } | null;
  /** The gene IDs it lists, grouped. */
  active: string;
  /** The genes the identifier followed stands for there, each with its name and its ID with the version (empty: it is
   *  not on its way at that release). */
  genes: { name: string | null; id: string }[];
}

/** The genes of a reading on one line: one by its name and ID, several by their names. */
export function genesLine(genes: Reading["genes"]): string | null {
  const [only] = genes;
  if (!only) return null;
  if (genes.length === 1) return `${only.name ? `${only.name}, ` : ""}${only.id}`;
  return `${String(genes.length)} genes: ${genes.map((g) => g.name ?? g.id).join(", ")}`;
}

export function readingOf(model: RingsModel, k: number, dates: ReleaseDates, history: History | null): Reading | null {
  const ring = model.rings[k];
  if (!ring) return null;
  const date = dateOf(dates, ring.release);
  return {
    release: ring.release,
    date: date ? monthYear(date) : null,
    assembly: ring.assembly,
    counts:
      ring.created === null || ring.retired === null || ring.fans === null
        ? null
        : {
            created: groupedInteger(ring.created),
            retired: groupedInteger(ring.retired),
            fans: fansCounted(ring.fans),
          },
    active: groupedInteger(ring.active),
    genes: history ? standingAt(history, ring.release) : [],
  };
}

/** So many splits and merges. */
export const fansCounted = (n: number): string => plural(n, "split or merge", "splits and merges");

/** A ring's reading as one sentence: the value a screen reader says of the release chosen. */
export function readingSentence(reading: Reading): string {
  const at = [reading.date, reading.assembly].filter(Boolean).join(", ");
  const counts = reading.counts
    ? `${reading.counts.created} gene IDs new, ${reading.counts.retired} retired, ${reading.counts.fans}`
    : `${reading.active} gene IDs, where the data begin`;
  const [only] = reading.genes;
  const genes =
    reading.genes.length === 1 && only?.name
      ? `; ${only.name} is ${only.id}`
      : only
        ? `; ${String(genesLine(reading.genes))}`
        : "";
  return `Ensembl ${String(reading.release)}${at ? ` (${at})` : ""}: ${counts}${genes}`;
}

/** The picture in sentences, for a reader who does not see it: `first` the history it is drawn with, `others` whether
 *  more follow it. They stay the same while the histories go by. */
export function pictureSentences(
  model: RingsModel,
  dates: ReleaseDates,
  first: History | null,
  others: boolean,
): string {
  const begins = model.rings[0]?.release ?? 0;
  const last = model.rings.at(-1)?.release ?? 0;
  const when = (release: number) => {
    const date = dateOf(dates, release);
    return date ? `${String(release)} (${monthYear(date)})` : String(release);
  };
  const release = (k: number) => model.rings[k]?.release ?? 0;
  const most = model.rings.reduce((a, b) => ((b.created ?? 0) > (a.created ?? 0) ? b : a));
  const sentences = [
    `Each Ensembl release from ${when(begins)} to ${when(last)} is one ring, the first innermost.`,
    `From the line straight up, each ring counts to the right the gene IDs new at that release and to the left those retired, one mark for ${groupedInteger(model.unit)}, and to the right in orange the splits and merges, one mark for ${groupedInteger(model.fanUnit)}.`,
    `Most were new at release ${when(most.release)}: ${groupedInteger(most.created ?? 0)}.`,
  ];
  if (model.assemblies.length)
    sentences.push(
      `The assembly changes to ${model.assemblies.map((a) => `${a.name} at ${String(release(a.ring))}`).join(" and to ")}.`,
    );
  const [lane] = first?.lanes ?? [];
  if (lane) {
    const names = lane.names.map(([at, name]) => `${name} from release ${when(at)}`).join(", then ");
    sentences.push(
      `Along that line runs one gene ID, ${lane.gene}, in ${groupedInteger(lane.versions.length)} versions: Ensembl calls it ${names}.`,
    );
  }
  if (others)
    sentences.push(
      "After it other identifiers are followed, one at a time, each from the ring it is read at to what it is at the last; where an ID is replaced, merged or split, its path turns along that release’s ring.",
    );
  return sentences.join(" ");
}
