// What a point of the path says when it is taken in hand: which gene the identifier stands for there, by its name and
// its ID, at which release; at a mark of the path, what happened. The words are those of an answer's notes
// (lib/life/words.ts): the picture on the home is an answer's drawing bent round the disc.
import type { Note } from "../note";
import { inWords } from "../numbers";
import { dateOf, monthYear, type ReleaseDates } from "../releaseDates";
import type { Place } from "./course";
import { heldAt, type Form, type History, type Lane, type Turn } from "./histories";

/** What an identifier of each kind is of the gene it is read on. */
const IS: Record<Form, string> = {
  symbol: "the symbol of",
  synonym: "a synonym of",
  gene: "the ID of",
  transcript: "a transcript of",
  protein: "a protein of",
  uniprot: "a UniProt accession of",
  refseq: "a RefSeq accession of",
  ncbi: "the NCBI gene ID of",
};

const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`;

/** A gene ID with the version it has at a release. */
function idAt(lane: Lane, release: number): string {
  const version = heldAt(lane.versions, release);
  return version === null ? lane.gene : `${lane.gene}.${String(version)}`;
}

/** A gene by its name at a release and its ID, or by its ID alone. */
function geneAt(lane: Lane | undefined, release: number): string {
  if (!lane) return "";
  const name = heldAt(lane.names, release);
  return name === null ? lane.gene : `${name} (${lane.gene})`;
}

function turnNote({ lanes, turns }: History, turn: Turn, at: (release: number) => string): Note {
  const from = geneAt(lanes[turn.from], turn.left);
  const together = turns.filter((t) => t.from === turn.from && t.entered === turn.entered && t.by === turn.by);
  const parts = together.map((t) => geneAt(lanes[t.to], t.entered));
  const note = (title: string, line: string): Note => ({ title, lines: [line, at(turn.entered)] });
  if (turn.by === "transcripts")
    return note("Followed by its transcripts", `The transcripts of ${from} went on in ${listed(parts)}.`);
  if (turn.by === "inferred") return note("Inferred link", `From ${from} to ${listed(parts)}.`);
  const split = together.some((t) => t.split);
  const to = listed(split && parts.length === 1 ? [...parts, "other IDs"] : parts);
  if (together.some((t) => t.merged))
    return split
      ? note("Split and merged", `Ensembl’s record passes ${from} and other IDs to ${to}.`)
      : note("Merged", `Ensembl’s record joins ${from} and other IDs in ${to}.`);
  return split
    ? note("Split", `Ensembl’s record splits ${from} into ${to}.`)
    : note("New gene ID", `Ensembl’s record passes ${from} to ${to}.`);
}

/** The note of a point of a history's path. */
export function pathNote(history: History, { on }: Place, dates: ReleaseDates): Note {
  const at = (release: number) => {
    const date = dateOf(dates, release);
    return `Release ${String(release)}${date ? `, ${monthYear(date)}` : ""}`;
  };
  const { lanes, turns, identifier } = history;
  if ("turn" in on) {
    const turn = turns[on.turn];
    return turn ? turnNote(history, turn, at) : { title: "", lines: [] };
  }
  const { release } = on;
  const lane = lanes[on.lane];
  if (!lane) return { title: "", lines: [] };
  const [name, id] = [heldAt(lane.names, release), idAt(lane, release)];
  const entered = new Set(turns.map((t) => t.to));
  if (release === history.release && !entered.has(on.lane)) {
    const read = lanes.filter((_, i) => !entered.has(i));
    const [only] = read;
    const of =
      read.length > 1
        ? `Read here: a name of ${inWords(read.length)} genes, ${listed(read.map((l) => geneAt(l, release)))}.`
        : history.form === "gene" || !only
          ? `Read here${name === null ? "" : `, named ${name}`}.`
          : `Read here: ${IS[history.form]} ${name === identifier ? only.gene : geneAt(only, release)}.`;
    return { title: identifier, lines: [of, at(release)] };
  }
  const left = turns.some((t) => t.from === on.lane);
  if (release === lane.to && lane.answer)
    return {
      title: name ?? id,
      lines: [
        ...(name === null ? [] : [id]),
        name === identifier || id.startsWith(identifier) ? "" : `What ${identifier} is now.`,
        at(release),
      ].filter(Boolean),
    };
  if (release === lane.to && !left)
    return { title: `${name ?? id} ends here`, lines: [`${id} has no successor.`, at(release)] };
  const before = lane.names.findIndex(([from]) => from === release && from > lane.from);
  const old = lane.names[before - 1]?.[1];
  if (old !== undefined && name !== null) return { title: `${old} becomes ${name}`, lines: [id, at(release)] };
  return { title: name ?? id, lines: [...(name === null ? [] : [id]), at(release), ...namedSo(lane, release, dates)] };
}

/** How long the gene has the name it has at a release, in years, where it had another before or after. */
function namedSo(lane: Lane, release: number, dates: ReleaseDates): string[] {
  const k = lane.names.findLastIndex(([from]) => from <= release);
  const [since, until] = [lane.names[k]?.[0], lane.names[k + 1]?.[0]];
  if (lane.names.length < 2 || since === undefined) return [];
  const [from, to] = [dateOf(dates, since)?.year, until === undefined ? null : dateOf(dates, until)?.year];
  if (from === undefined || to === undefined) return [];
  return [
    to === null
      ? `Named so since ${String(from)}`
      : k
        ? `Named so from ${String(from)} to ${String(to)}`
        : `Named so until ${String(to)}`,
  ];
}
