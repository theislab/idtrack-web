// What a batch's exports carry beside the api's own bytes: a table of one row per identifier made from the answer
// shown (the person's own columns kept when a table was pasted), as TSV or CSV, and the provenance of the answer (the
// organism, the versions and commits of the api and IDTrack, the graph's content digest, the request as sent and as
// the server resolved it, every other request whose answers the table holds, the times), as JSON and as a methods
// sentence. The api's JSON and TSV (IDTrack's own table) are saved as they came and never changed; these files say where
// they came from. The table's columns that carry IDTrack's values are IDTrack's: its standard columns by their names
// (`standard_columns` of `GET /api/v1/vocabulary`) and the result's fields by theirs; every code a file writes is
// defined in it, by the vocabulary.
import type { BatchRequest, GraphDescription, VersionResponse } from "../api/types";
import type { Life } from "./batchLives";
import { SEPARATOR_WORDS, type Separator } from "./batchList";
import { fromListWords, rangeOfArgument, type ListDating } from "./batchDating";
import type { PartAnswer, PathsRefused } from "./batchRun";
import { eventsWords, rangeArgumentText, type BatchRow } from "./batchTable";
import { NO_DATES, releaseInMethods, type ReleaseDates } from "./releaseDates";
import { meaningOf, NO_VOCABULARY, type Vocabulary } from "./vocabulary";

/** Where the identifiers of a batch came from: the column read of the list or table given, with the person's cells,
 *  and the range the list was read at where the person took it from the list's dating. */
export interface BatchSource {
  separator: Separator | null;
  header: string[] | null;
  column: number;
  /** For each identifier sent, in order: its line of the list (from 1) and every cell of that line. */
  rows: { line: number; cells: string[] }[];
  /** The range read at, as IDTrack's dating of the list gave it (`POST …/dating`). */
  dated?: ListDating | null;
  /** Where each different identifier was sent once (a list over the server's bound by its repeats alone): for each
   *  place of the list, the index of its identifier among those sent. */
  places?: number[] | null;
}

/** The names of the genes at the target release in another database, from a second batch of the genes. */
export interface GeneNames {
  database: string;
  /** For each gene: its ids in the database (empty: none there), or null when its conversion gave no answer. */
  names: Map<string, string[] | null>;
  /** The requests that gave them. */
  requestIds: (string | null)[];
}

/** A request of the same endpoint whose answers the table holds beside the batch's own. */
export interface OtherRequest {
  /** What it asked, in words. */
  about: string;
  body: Omit<Required<BatchRequest>, "identifiers"> & { identifiers: number };
  request_ids: (string | null)[];
}

export interface BatchProvenance {
  about: string;
  organism: string;
  api_version: string | null;
  idtrack_version: string | null;
  idtrack_commit: string | null;
  graph: {
    content_digest: string | null;
    snapshot_release: number;
    build_date: string | null;
    built_by_idtrack: string | null;
    built_by_commit: string | null;
    format_version: number | null;
  };
  /** The request as sent, and as the server resolved it (an empty target is the graph's last release, which a later
   *  graph moves: `resolved` pins it; with no release read at, each identifier is read by IDTrack's default reading). */
  request: {
    method: "POST";
    path: string;
    body: Required<BatchRequest>;
    resolved: { to_release: number; from_release: number | string };
  };
  answer: {
    request_id: string | null;
    server_timing: string | null;
    answered_at: string | null;
    count: number;
    /** A list asked in parts (more different identifiers than one request takes): each request in the order sent,
     *  its identifiers' number, its id, its timing and the graph that answered it; null for one request. */
    parts:
      | { identifiers: number; request_id: string | null; server_timing: string | null; graph_digest: string | null }[]
      | null;
  };
  /** The batch was answered without its paths: the code and message of the refusal, and whether the person chose to
   *  ask without them after a refusal for time. */
  paths_refused: PathsRefused | null;
  /** IDTrack's table of the request (the api's TSV), where it was asked (a second request, answered by the same
   *  graph). */
  tsv: { request_id: string | null; server_timing: string | null; answered_at: string } | null;
  /** The other requests whose answers the table holds: the names beside the genes, what retired identifiers were. */
  other_requests: OtherRequest[];
  /** The range read at, where the person took it from IDTrack's dating of the list. */
  dating: ListDating | null;
  source: string;
  exported_at: string;
}

export function batchProvenance({
  description,
  version,
  request,
  requestId,
  serverTiming,
  answeredAt,
  count,
  source,
  resolvedTo,
  pathsRefused = null,
  parts = null,
  tsv = null,
  others = [],
  now = new Date(),
}: {
  description: GraphDescription;
  version: VersionResponse | null;
  request: Required<BatchRequest>;
  requestId: string | null;
  serverTiming: string | null;
  answeredAt: string | null;
  count: number;
  source: BatchSource | null;
  /** The target release the server answered at (every result's `to_release`). */
  resolvedTo: number;
  pathsRefused?: BatchProvenance["paths_refused"];
  parts?: readonly PartAnswer[] | null;
  tsv?: BatchProvenance["tsv"];
  others?: OtherRequest[];
  now?: Date;
}): BatchProvenance {
  return {
    about:
      "The provenance of a batch conversion of IDTrack's web app: the server, the graph and the requests that gave the answer.",
    organism: description.organism,
    api_version: version?.api_version ?? null,
    idtrack_version: version?.idtrack_version ?? null,
    idtrack_commit: version?.idtrack_commit ?? null,
    graph: {
      content_digest: description.content_digest,
      snapshot_release: description.snapshot_release,
      build_date: description.build_date ?? null,
      built_by_idtrack: description.package_version ?? null,
      built_by_commit: description.package_commit ?? null,
      format_version: description.format_version,
    },
    request: {
      method: "POST",
      path: `/api/v1/organisms/${description.organism}/convert/batch`,
      body: request,
      resolved: {
        to_release: resolvedTo,
        from_release: request.from_release ?? DEFAULT_READING,
      },
    },
    answer: {
      request_id: requestId,
      server_timing: serverTiming,
      answered_at: answeredAt,
      count,
      parts: parts
        ? parts.map((p) => ({
            identifiers: p.identifiers,
            request_id: p.requestId,
            server_timing: p.serverTiming,
            graph_digest: p.graphDigest,
          }))
        : null,
    },
    paths_refused: pathsRefused,
    tsv,
    other_requests: others,
    dating: source?.dated ?? null,
    source: sourceWords(source),
    exported_at: now.toISOString(),
  };
}

/** What `from_release` resolves to where none is sent: IDTrack's default reading, in words. */
const DEFAULT_READING =
  "each identifier by IDTrack's default reading: at the target release where it holds there, else at its latest release";

/** Which column of what the person gave was read, in words. */
function sourceWords(source: BatchSource | null): string {
  const once = source?.places
    ? ` Each different identifier was sent once, and its answer is given at every place of its identifier (${String(source.places.length)} places).`
    : "";
  if (!source?.separator) return `One identifier per line of the list given.${once}`;
  const name = source.header?.[source.column];
  return `Column ${String(source.column + 1)}${name ? ` (${name})` : ""} of a ${SEPARATOR_WORDS[source.separator]}-separated table${source.header ? ", whose first line was taken as its header" : ""}.${once}`;
}

/** A cell a spreadsheet would read as a formula (it begins with =, +, -, @, a tab or a carriage return and is not a
 *  number) is written after an apostrophe, which spreadsheets show as text; every other cell as it is. */
export function spreadsheetSafe(cell: string): string {
  if (!/^[=+\-@\t\r]/.test(cell)) return cell;
  if (/^[-+]?(\d+([.,]\d*)?|[.,]\d+)([eE][-+]?\d+)?%?$/.test(cell)) return cell;
  return `'${cell}`;
}

export type TableFormat = "tsv" | "csv";

/** A cell of the table: in a TSV, tabs and line breaks (which no identifier holds) as spaces; in a CSV, quoted where it
 *  holds a comma, a quote or a line break (RFC 4180); then made safe for a spreadsheet. */
function cellOf(value: string | number | boolean | null, format: TableFormat): string {
  const text = spreadsheetSafe(value === null ? "" : String(value).replace(/[\t\r\n]+/g, " "));
  if (format === "tsv" || !/[",]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

/** The rows a table holds where they are a part of the batch: those the page shows under its filter, how many the
 *  batch has in all, and the filter in words. */
export interface TableSubset {
  of: number;
  words: string;
}

/** How a table is written: TSV (the default) or CSV; its notes (provenance, the columns, the codes) as lines starting
 *  with `#` before its header, or left out (a spreadsheet's table, whose notes go to a file of their own,
 *  `tableNotes`); the part of the batch it holds, where it is one. */
export interface TableOptions {
  format?: TableFormat;
  notes?: boolean;
  subset?: TableSubset | null;
  /** IDTrack's vocabulary: the titles and meanings the lines of notes give. */
  vocabulary?: Vocabulary;
}

/** The text of a result's first warning, or without one of its first fact; empty without a note (IDTrack's column
 *  `note`). */
export function firstNote(row: Pick<BatchRow, "notes">): string {
  return (row.notes.find((n) => n.tone === "warning") ?? row.notes[0])?.text ?? "";
}

/** The columns of the table that hold IDTrack's values, by IDTrack's names: its standard columns that the answer
 *  holds (`symbol` and `class` are IDTrack's own table's, the api's TSV) and two fields of the result. */
const IDTRACK_COLUMNS = ["query", "read_as", "match", "read_at", "status", "gene", "target"] as const;
const IDTRACK_AFTER = ["route", "change", "decided_by", "agreement", "record_answer", "candidates"] as const;
const IDTRACK_NOTES = ["notes", "note"] as const;

/** The table of one row per identifier, in the order given, begun (unless `notes` is false) by lines starting with
 *  `#` that give its provenance and define its columns (most readers skip them: R `comment.char = "#"`, pandas
 *  `comment="#"`). The page's columns (its place, the person's cells, the names beside each gene, the other genes, the
 *  history on the path, what an identifier that converts to nothing was, the rows that share an answer) stand around
 *  IDTrack's, which hold IDTrack's values as its own table writes them. */
export function rowTable(
  rows: readonly BatchRow[],
  provenance: BatchProvenance,
  source: BatchSource | null,
  names: GeneNames | null,
  lives: ReadonlyMap<number, Life> | null = null,
  options: TableOptions = {},
): string {
  const format = options.format ?? "tsv";
  const vocabulary = options.vocabulary ?? NO_VOCABULARY;
  const own = source !== null && (source.header !== null || source.rows.some((r) => r.cells.length > 1));
  const width = own ? Math.max(1, ...source.rows.map((r) => r.cells.length), source.header?.length ?? 0) : 0;
  const ownNames = Array.from({ length: width }, (_, c) =>
    (source?.header?.[c] ?? "") !== "" ? (source?.header?.[c] ?? "") : `column_${String(c + 1)}`,
  );
  const namesColumn = names ? `names_${slug(names.database)}` : null;
  const namesOf = (gene: string) => (names?.names.get(gene) ?? []).join(",");
  const header = [
    "index",
    "line",
    ...ownNames,
    ...IDTRACK_COLUMNS,
    ...(namesColumn ? [namesColumn] : []),
    ...IDTRACK_AFTER,
    "other_genes",
    ...(namesColumn ? [`other_genes_${namesColumn}`] : []),
    "history_events",
    "last_release",
    "name_at_read_release",
    ...IDTRACK_NOTES,
    "shared_with",
  ];
  const lineOf = (index: number) => source?.rows[index]?.line ?? index + 1;
  const body = rows.map((row) => {
    const r = row.result;
    const cells = source?.rows[row.index]?.cells ?? [];
    const life = lives?.get(row.index) ?? null;
    const lifeGene = life?.genes[0];
    return [
      row.index + 1,
      lineOf(row.index),
      ...Array.from({ length: width }, (_, c) => cells[c] ?? ""),
      r.query_id,
      r.graph_id ?? "",
      r.match ?? "",
      r.read_at ? rangeArgumentText(r.read_at) : "",
      r.status,
      row.genes.join(";"),
      row.answers.join(";"),
      ...(namesColumn ? [row.genes.length ? row.genes.map(namesOf).join(";") : ""] : []),
      r.route ?? "",
      r.change ?? "",
      r.decided_by ?? "",
      r.agreement ?? "",
      (r.record_answer ?? []).join(";"),
      r.candidates.length,
      row.otherGenes.join(";"),
      ...(namesColumn ? [row.otherGenes.length ? row.otherGenes.map(namesOf).join(";") : ""] : []),
      eventsWords(row.crossed),
      lifeGene?.last ?? "",
      life?.names?.join(",") ?? "",
      [...new Set(row.notes.map((n) => n.code))].join(";"),
      firstNote(row),
      row.shared.map((j) => String(j + 1)).join(";"),
    ].map((value) => cellOf(value, format));
  });
  const notes =
    options.notes === false ? [] : tableNotes(rows, provenance, source, names, options.subset ?? null, vocabulary);
  const lines = [
    ...notes.map((line) => `# ${line}`),
    header.map((h) => cellOf(h, format)).join(format === "tsv" ? "\t" : ","),
    ...body.map((cells) => cells.join(format === "tsv" ? "\t" : ",")),
  ];
  return `${lines.join("\n")}\n`;
}

/** The notes of a table of one row per identifier, one a line: where it came from (the server, the graph, the
 *  request, every other request whose answers it holds, the part of the batch it holds) and what each column and each
 *  code it writes means (IDTrack's columns and codes by the vocabulary's meanings). A table that opens in a spreadsheet
 *  has them as a file of their own; the others begin with them, each line after `# `. */
export function tableNotes(
  rows: readonly BatchRow[],
  provenance: BatchProvenance,
  source: BatchSource | null,
  names: GeneNames | null,
  subset: TableSubset | null = null,
  vocabulary: Vocabulary = NO_VOCABULARY,
): string[] {
  const request = provenance.request.body;
  const target = provenance.request.resolved.to_release;
  const namesColumn = names ? `names_${slug(names.database)}` : null;
  // Each note code the file writes, with its tone and IDTrack's meaning of it.
  const codes = new Map(rows.flatMap((row) => row.notes.map((n) => [n.code, n.tone] as const)));
  const meaning = (column: string) =>
    meaningOf(vocabulary, "standardColumns", column) ?? "(the API gives no text for this column)";
  const dating = provenance.dating;
  return [
    provenance.about,
    `One row per identifier, in the order given; ${source ? sourceWords(source) : "one identifier per line."}`,
    ...(subset
      ? [
          `rows: ${String(rows.length)} of the ${String(subset.of)} rows of the batch, those the page showed under its filter: ${subset.words}`,
        ]
      : []),
    `organism ${provenance.organism}; IDTrack ${provenance.idtrack_version ?? "unknown"} (commit ${provenance.idtrack_commit ?? "unknown"}); API ${provenance.api_version ?? "unknown"}`,
    `graph content digest ${provenance.graph.content_digest ?? "unknown"}; snapshot release ${String(provenance.graph.snapshot_release)}; built ${provenance.graph.build_date ?? "at an unknown date"}`,
    `request ${provenance.request.method} ${provenance.request.path} ${JSON.stringify({ ...request, identifiers: `${String(request.identifiers.length)} identifiers: the column query` })}; answered at release ${String(target)}${request.from_release === null ? `, ${DEFAULT_READING}` : ""}`,
    `answer ${provenance.answer.parts ? `in ${String(provenance.answer.parts.length)} requests (more different identifiers than one takes; each name with its copies in one), request ids ${provenance.answer.parts.map((p) => p.request_id ?? "none").join(", ")}` : `request id ${provenance.answer.request_id ?? "none"}`}; answered ${provenance.answer.answered_at ?? "at an unknown time"}; exported ${provenance.exported_at}`,
    ...(dating
      ? [
          `from_release ${rangeArgumentText(dating.range)}, the range IDTrack's dating of the list gave it (POST /api/v1/organisms/${provenance.organism}/dating, request id ${dating.request_id ?? "none"}): ${dating.sentence}`,
        ]
      : []),
    ...provenance.other_requests.map(
      (o) => `${o.about}: request ids ${o.request_ids.map((id) => id ?? "none").join(", ")}`,
    ),
    "index: the row's place in the list (# on the page); line: its line in what was given; shared_with: the index of every other row whose best answer shares a target with this one",
    ...[
      ...IDTRACK_COLUMNS,
      ...IDTRACK_AFTER.filter((c) => c !== "decided_by" && c !== "agreement"),
      ...IDTRACK_NOTES,
    ].map((column) => `${column}: ${meaning(column)}`),
    "decided_by and agreement: the result's fields of these names: the kind of statement that produced the answer (a key of decided_by of GET /api/v1/vocabulary), and how the independent origins of the evidence agree on it (a key of agreements)",
    ...(namesColumn && names
      ? [
          `${namesColumn}: the ids in ${names.database} of each gene at release ${String(target)} (genes separated by ; in the order of gene, a gene's ids by ,), from a second request of the same endpoint with the genes as identifiers, read and answered at ${String(target)}; other_genes_${namesColumn}: the same of each gene of other_genes`,
        ]
      : []),
    `other_genes: the genes of the candidates below the best answer (the identifier leads to them too); history_events: the steps of Ensembl's history on the best answer's path, each its step reason, in Ensembl's direction (old release->new release)${request.explain ? "" : ", empty: the batch was answered without its paths"}`,
    "last_release and name_at_read_release: for an identifier that converts to nothing, the last release of the gene it was at its release, and the name the organism's name authority gave it there",
    `status, match, route, change, decided_by, agreement, notes and history_events are IDTrack's codes (GET /api/v1/vocabulary); the codes of notes, each with its tone (warning: ${meaningOf(vocabulary, "noteTones", "warning") ?? "(no text)"} fact: ${meaningOf(vocabulary, "noteTones", "fact") ?? "(no text)"}):`,
    ...[...codes].map(
      ([code, tone]) =>
        `  ${code} (${tone}): ${meaningOf(vocabulary, "notes", code) ?? "(the API gives no text for this code)"}`,
    ),
    `a cell that begins with = + - @ and is no number is written after an apostrophe, so that a spreadsheet shows it as text`,
  ];
}

/** The sentence of a methods section that says what the batch did, written from the run: the number of identifiers and
 *  the organism, the releases, the database, the settings, IDTrack's and the api's versions, the graph's digest, the
 *  date, and what came back. */
export function methodsSentence({
  provenance,
  organismName,
  counts,
  statusWords,
  databaseWords,
  subset = null,
  dates = NO_DATES,
}: {
  provenance: BatchProvenance;
  organismName: string;
  counts: readonly [string, number][];
  statusWords: (status: string, n: number) => string;
  databaseWords: string;
  /** The part of the batch a table saved with it holds, where it is one (the rows the page showed under a filter). */
  subset?: (TableSubset & { rows: number }) | null;
  /** The dates of the releases (GET /api/v1/releases): each release is written with its month. */
  dates?: ReleaseDates;
}): string {
  const body = provenance.request.body;
  const n = body.identifiers.length;
  const dating = provenance.dating;
  const range = rangeOfArgument(body.from_release);
  const fromList =
    dating !== null && range !== null && dating.range.first === range.first && dating.range.last === range.last;
  const from =
    body.from_release === null
      ? ", each read where it holds at the target release, else at its latest release (IDTrack's default reading),"
      : range === null
        ? `, read at the range IDTrack dated the list to (from_release ${String(body.from_release)}),`
        : range.first === range.last
          ? ` from Ensembl release ${withNote(releaseInMethods(dates, range.first), fromList ? fromListWords(dating) : null)}`
          : ` from Ensembl releases ${releaseInMethods(dates, range.first)} to ${withNote(releaseInMethods(dates, range.last), fromList ? fromListWords(dating) : null)}`;
  const requests = provenance.answer.parts ? ` in ${String(provenance.answer.parts.length)} requests` : "";
  const date = (provenance.answer.answered_at ?? provenance.exported_at).slice(0, 10);
  const digest = provenance.graph.content_digest ? provenance.graph.content_digest.slice(0, 12) : "unknown";
  const outcome = counts.map(([status, count]) => statusWords(status, count)).join(", ");
  return `${String(n)} gene identifier${n === 1 ? "" : "s"} of ${organismName} were converted${from} to Ensembl release ${releaseInMethods(dates, provenance.request.resolved.to_release)} (${databaseWords}) with IDTrack ${provenance.idtrack_version ?? "(version unknown)"} through its web server${requests} (API ${provenance.api_version ?? "unknown"}; graph content digest ${digest}; ${body.inference ? "IDTrack's inferences read beside Ensembl's record" : "Ensembl's record alone"}) on ${date}, with these statuses: ${outcome}.${subset ? ` The table holds ${String(subset.rows)} of the ${String(subset.of)} rows: ${subset.words}.` : ""}`;
}

/** A release in words with a note after it, in one parenthesis: `75 (February 2014; the range …)`. */
function withNote(release: string, note: string | null): string {
  if (note === null) return release;
  return release.endsWith(")") ? `${release.slice(0, -1)}; ${note})` : `${release} (${note})`;
}

/** A database's name as a part of a column's name: letters and digits, the rest as `_`. */
function slug(name: string): string {
  return name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
