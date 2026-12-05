// The settings of a conversion in one line of words, the same on every page of Convert (one identifier, a list, the
// answer of a list): every setting in force said, the defaults too, so that the folded line is the whole setting
// ("each from its own release to 115 · Ensembl gene · read in any database · inference allowed"); or, `brief` (Convert,
// A list and Names alike), the target and only what is not a default ("to release 115 · Ensembl gene", "from 67 to
// release 115 · HGNC Symbol · no inference"), the whole in the opened settings. A setting that differs from its default
// is always on the line. A release field's text is written as a release only where it is one of the graph's releases:
// a range of the graph's releases is written as one ("from 74–75"), and `infer` as the releases IDTrack infers; a year
// (which its field answers with that year's releases, never sending it or choosing one) is a piece of its own
// that asks for a release ("from 2012: choose a release"); any other text is written as typed and said to be no release
// ("to 300, not a release"). Names' settings are said the same way (`namePieces`).
import { databaseLabel } from "./databases";
import { typedYear, type ReleaseDates } from "./releaseDates";

export interface SettingFacts {
  /** Where the identifiers are read, as typed or sent: a release, a range of releases (`74-75`) or `infer` (empty or
   *  null: each identifier at its own release). */
  from: string | number | null;
  /** The target release, as typed or sent (empty or null: the graph's last). */
  to: string | number | null;
  /** The graph's last release. */
  snapshot: number;
  /** The graph's releases: a release field's text that is none of them is written as no release. */
  releases: readonly number[];
  /** The months of Ensembl's releases (a year is told from any other text that is no release by them). */
  dates: ReleaseDates;
  finalDatabase: string | null;
  fromDatabase: string | null;
  /** IDTrack's inferences allowed beside Ensembl's record (the argument `inference`). */
  inference: boolean;
  /** A list (each identifier at its own release) or one identifier (its own release). */
  many: boolean;
  /** The paths: asked or not (one identifier's switch, a list's answer); left unsaid where null. */
  paths?: "every" | "none" | null;
}

/** A piece of the line: its parts, a release among them written in the data's type. */
export type SettingPiece = { text: string; release?: boolean }[];

const text = (value: string | number | null) => (value === null ? "" : String(value).trim());

/** What the line knows of the graph to write a release field's text: its releases and the months of Ensembl's. */
type Graph = Pick<SettingFacts, "releases" | "dates">;

/** A release field's text after its word ("from", "to release", "at release"): a release of the graph in the data's
 *  type; a year, which asks for a release ("from 2012: choose a release"); any other text as typed, without the word
 *  "release", and said to be no release. */
function releasePiece(word: string, value: string, graph: Graph): SettingPiece {
  if (isRelease(value, graph.releases)) return [{ text: `${word} ` }, { text: value, release: true }];
  const plain = word.replace(/ release$/, "");
  if (typedYear(graph.dates, graph.releases, value)) return [{ text: `${plain} ${value}: choose a release` }];
  return [{ text: `${plain} ${value}, not a release` }];
}

const isRelease = (value: string, releases: readonly number[]) =>
  /^\d+$/.test(value) && releases.includes(Number(value));

/** A range of the graph's releases as typed (`74-75`, both ends releases of the graph, the first not after the last),
 *  in the data's type ("74–75"); null otherwise. */
function rangeWords(value: string, releases: readonly number[]): string | null {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(value);
  if (!m?.[1] || !m[2] || !isRelease(m[1], releases) || !isRelease(m[2], releases) || Number(m[1]) > Number(m[2]))
    return null;
  return `${m[1]}–${m[2]}`;
}

/** Whether a "from" text reads as releases: a release, a range of releases or `infer`. */
const readsAsFrom = (value: string, releases: readonly number[]) =>
  isRelease(value, releases) || rangeWords(value, releases) !== null || value === "infer";

/** The release read at, as the first piece of the line: with the target where it is a release ("from 67 to release
 *  115"); else a piece of its own before the target's ("from 2012: choose a release · to release 115"), and the same
 *  where it is no release ("from abc, not a release · to release 115"). */
function withFrom(from: string, to: SettingPiece, graph: Graph): SettingPiece[] {
  if (!from) return [to];
  const range = rangeWords(from, graph.releases);
  const piece: SettingPiece =
    from === "infer"
      ? [{ text: "from the releases inferred" }]
      : range
        ? [{ text: "from " }, { text: range, release: true }]
        : releasePiece("from", from, graph);
  return readsAsFrom(from, graph.releases) ? [[...piece, { text: " " }, ...to]] : [piece, to];
}

/** The line's pieces, in order: the releases, the target database, the source database, the inference (and the paths);
 *  `brief`: the target, and the others only where they are not the default (`briefPieces`). */
export function settingPieces(facts: SettingFacts, brief = false): SettingPiece[] {
  if (brief) return briefPieces(facts);
  const from = text(facts.from);
  const to = text(facts.to) || String(facts.snapshot);
  const target = releasePiece("to", to, facts);
  const pieces: SettingPiece[] = [
    ...(from
      ? withFrom(from, target, facts)
      : [[{ text: `${facts.many ? "each from its own release" : "from its own release"} ` }, ...target]]),
    [{ text: facts.finalDatabase ? databaseLabel(facts.finalDatabase) : "Ensembl gene" }],
    [{ text: `read in ${facts.fromDatabase ? databaseLabel(facts.fromDatabase) : "any database"}` }],
    [{ text: facts.inference ? "inference allowed" : "no inference" }],
  ];
  if (facts.paths === "every") pieces.push([{ text: "with every path" }]);
  if (facts.paths === "none") pieces.push([{ text: facts.many ? "without the paths" : "no path" }]);
  return pieces;
}

/** The line's pieces where it is brief (Convert, A list and Names): the target always ("to release 115 · Ensembl
 *  gene"), then only what differs from a default (a release read, a source database, no inference, no path); the whole
 *  setting is in the fields the line opens. A setting that differs from its default is always on the line. */
export function briefPieces(facts: SettingFacts): SettingPiece[] {
  const from = text(facts.from);
  const to = text(facts.to) || String(facts.snapshot);
  const pieces: SettingPiece[] = [
    ...withFrom(from, releasePiece("to release", to, facts), facts),
    [{ text: facts.finalDatabase ? databaseLabel(facts.finalDatabase) : "Ensembl gene" }],
  ];
  if (facts.fromDatabase) pieces.push([{ text: `read in ${databaseLabel(facts.fromDatabase)}` }]);
  if (!facts.inference) pieces.push([{ text: "no inference" }]);
  if (facts.paths === "none") pieces.push([{ text: facts.many ? "without the paths" : "no path" }]);
  return pieces;
}

/** Names' settings in the line's words: the release asked at ("at release 98"; "every release" where none is) and,
 *  for a name, any letter case where it is asked. */
export function namePieces(release: string, foldCase: boolean, graph: Graph): SettingPiece[] {
  const at = release.trim();
  const pieces: SettingPiece[] = [at ? releasePiece("at release", at, graph) : [{ text: "every release" }]];
  if (foldCase) pieces.push([{ text: "any letter case" }]);
  return pieces;
}
