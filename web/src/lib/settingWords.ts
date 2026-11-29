// The settings of a conversion in one line of words, the same on every page of Convert (one identifier, a list, the
// answer of a list): every setting in force said, the defaults too, so that the folded line is the whole setting
// ("each from its own release to 115 · Ensembl gene · read in any database · bridges allowed"); or, `brief` (Convert,
// A list and Names alike), the target and only what is not a default ("to release 115 · Ensembl gene", "from 67 to
// release 115 · HGNC Symbol · no bridges"), the whole in the opened settings. A setting that differs from its default
// is always on the line.
import { databaseLabel } from "./databases";

export interface SettingFacts {
  /** The release read at, as typed or sent (empty or null: each identifier at its own release). */
  from: string | number | null;
  /** The target release, as typed or sent (empty or null: the graph's last). */
  to: string | number | null;
  /** The graph's last release. */
  snapshot: number;
  finalDatabase: string | null;
  fromDatabase: string | null;
  allowBridges: boolean;
  /** A list (each identifier at its own release) or one identifier (its own release). */
  many: boolean;
  /** The paths: asked or not (one identifier's switch, a list's answer); left unsaid where null. */
  paths?: "every" | "none" | null;
}

/** A piece of the line: its parts, a release among them written in the data's type. */
export type SettingPiece = { text: string; release?: boolean }[];

const text = (value: string | number | null) => (value === null ? "" : String(value).trim());

/** The line's pieces, in order: the releases, the target database, the source database, the bridges (and the paths);
 *  `brief`: the target, and the others only where they are not the default (`briefPieces`). */
export function settingPieces(facts: SettingFacts, brief = false): SettingPiece[] {
  if (brief) return briefPieces(facts);
  const from = text(facts.from);
  const to = text(facts.to) || String(facts.snapshot);
  const pieces: SettingPiece[] = [
    [
      ...(from
        ? [{ text: "from " }, { text: from, release: true }]
        : [{ text: facts.many ? "each from its own release" : "from its own release" }]),
      { text: " to " },
      { text: to, release: true },
    ],
    [{ text: facts.finalDatabase ? databaseLabel(facts.finalDatabase) : "Ensembl gene" }],
    [{ text: `read in ${facts.fromDatabase ? databaseLabel(facts.fromDatabase) : "any database"}` }],
    [{ text: facts.allowBridges ? "bridges allowed" : "no bridges" }],
  ];
  if (facts.paths === "every") pieces.push([{ text: "with every path" }]);
  if (facts.paths === "none") pieces.push([{ text: facts.many ? "without the paths" : "no path" }]);
  return pieces;
}

/** The line as plain text. */
export function settingText(facts: SettingFacts, brief = false): string {
  return settingPieces(facts, brief)
    .map((piece) => piece.map((p) => p.text).join(""))
    .join(" · ");
}

/** The line's pieces where it is brief (Convert, A list and Names): the target always ("to release 115 · Ensembl
 *  gene"), then only what differs from a default (a release read, a source database, no bridges, no path); the whole
 *  setting is in the fields the line opens. A setting that differs from its default is always on the line. */
export function briefPieces(facts: SettingFacts): SettingPiece[] {
  const from = text(facts.from);
  const to = text(facts.to) || String(facts.snapshot);
  const pieces: SettingPiece[] = [
    [
      ...(from ? [{ text: "from " }, { text: from, release: true }, { text: " " }] : []),
      { text: "to release " },
      { text: to, release: true },
    ],
    [{ text: facts.finalDatabase ? databaseLabel(facts.finalDatabase) : "Ensembl gene" }],
  ];
  if (facts.fromDatabase) pieces.push([{ text: `read in ${databaseLabel(facts.fromDatabase)}` }]);
  if (!facts.allowBridges) pieces.push([{ text: "no bridges" }]);
  if (facts.paths === "none") pieces.push([{ text: facts.many ? "without the paths" : "no path" }]);
  return pieces;
}
