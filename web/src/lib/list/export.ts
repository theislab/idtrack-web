// A list's answers to take away: every answer with all that is known of it, a row for each place of the list in its order,
// as TSV, JSON and a sheet of an Excel workbook; a column to paste beside the person's own table (which comes back as a
// file too: ./ownTable.ts); the same for R and for Python; the record of the run, and the sentence for a methods section.
// Each gives a gene the person chose in a tie as the row's gene, and says so.
import type { GraphDescription, VersionResponse } from "../../api/types";
import { NO_DATES, type ReleaseDates } from "../releaseDates";
import { joined as saidJoined } from "../answer/said";
import { databaseIdWords } from "../databases";
import { readInMethods, releasesInMethods, sourceInMethods, weInMethods } from "../methods";
import { groupedInteger } from "../numbers";
import { organismName } from "../organismNames";
import {
  baseOf,
  columnOf,
  idsText,
  inPlainSigns,
  moreText,
  namesText,
  safeText,
  separated,
  symbolsText,
} from "./cells";
import { otherRange, rangeArgument, rangeOfArgument } from "./date";
import {
  chosenOf,
  countsOf,
  genesOf,
  isToDecide,
  isUntold,
  otherDatabase,
  withoutVersions,
  withoutVersion,
  type Answered,
  type Gene,
} from "./outcome";
import { noGenesIn } from "./noGenes";
import { certaintyCode, genesOfRow, isTable, ownRows, ownSheet } from "./ownTable";
import { rowsOfSeveral } from "./rows";
import { rowsOf, type ListRun, type MoreIds } from "./run";
import { sharersOf } from "./shared";
import { cameWords, happened, knowSentences, nounOf, nowOf } from "./words";
import type { SheetRows } from "./workbookWrite";

export interface Takeaway {
  run: ListRun;
  description: GraphDescription;
  version: VersionResponse | null;
  dates?: ReleaseDates;
  /** The site's address, for the record. */
  site: string;
  now?: Date;
}

interface Column {
  /** Its name, the same in every file, so that one line of code reads each. */
  name: string;
  /** Its width in a workbook, in characters. */
  width: number;
  means: string;
  of: (row: FileRow) => string | number | null;
}

/** A row of a file: an identifier with its answer, and its line in the person's list. */
interface FileRow {
  answer: Answered;
  line: number | null;
}

/** The rows of a file in the person's order: every identifier that is answered. */
const fileRows = (run: ListRun): FileRow[] =>
  rowsOf(run).map(({ row, place }) => ({ answer: row, line: run.list.lines?.of[place] ?? null }));

const LINE = "its line in the table given, where the header and blank rows count, as a spreadsheet numbers its rows";

/** The columns of a file, in their order. */
export function columnsOf({ run }: Pick<Takeaway, "run">): Column[] {
  const { chosen, list } = run;
  const plain = withoutVersions(run);
  const sharers = sharersOf(
    rowsOf(run).map(({ row }) => row),
    chosen,
  );
  const text = (name: string, width: number, means: string, of: (row: Answered) => string | null): Column => ({
    name,
    width,
    means,
    of: ({ answer }) => of(answer),
  });
  return [
    text("query", 20, "the identifier given, without the spaces and quotes around it", (r) => r.id),
    text(
      "symbol",
      16,
      "the gene's official symbol at the target release (a tie: each, parted by ;, in the order of the column gene)",
      (r) => symbolsText(genesOf(r, chosen)),
    ),
    text("shown_name", 16, "the name Ensembl shows for a gene without an official symbol", (r) =>
      genesOf(r, chosen)
        .filter((g) => !g.official)
        .map((g) => g.name ?? "")
        .filter(Boolean)
        .join(";"),
    ),
    text("gene", 22, `the gene's Ensembl ID${plain ? ", without its version, as asked" : " with its version"}`, (r) =>
      genesOf(r, chosen)
        .map((g) => (plain ? withoutVersion(g.gene) : g.gene))
        .join(";"),
    ),
    text(
      "target",
      20,
      `the answer in the database asked (${run.ask.database ?? "ensembl_gene"}): the gene's IDs there, parted by a comma; empty where it has none (a tie: each gene's, parted by ;)`,
      (r) => idsText(genesOf(r, chosen)),
    ),
    ...run.more.map((more) =>
      text(columnOf(more.database), 20, `the gene's IDs in ${more.database}, parted as in the column target`, (r) =>
        moreText(genesOf(r, chosen), more),
      ),
    ),
    text("what_happened", 30, "in a few words; empty where nothing changed", (r) => inPlainSigns(happened(r, run))),
    text(
      "certainty",
      11,
      "IDTrack's code: settled, noted (settled, with something to know) or to_decide; empty where there is no gene and none to propose; not_known where a fault of the server kept back how sure the answer is, which is whole all the same (because and rivals are then empty, and symbol where the gene's name was kept back too)",
      certaintyCode,
    ),
    text("because", 24, "IDTrack's codes: why it is left to decide", (r) => (r.certainty?.because ?? []).join(";")),
    text("rivals", 24, "the genes beside the answer that have a claim to the identifier", (r) =>
      (r.certainty?.rivals ?? []).map(({ gene }) => gene.gene).join(";"),
    ),
    text("chosen", 9, "yes: the gene was chosen by the person who converted the list", (r) =>
      chosenOf(r, chosen) ? "yes" : "",
    ),
    text("same_gene_as", 16, "the other identifiers of this list that lead to the same gene, parted by ;", (r) =>
      (sharers.get(r.id) ?? []).join(";"),
    ),
    text("other_genes", 24, "genes the evidence also leads to, below the answer", (r) =>
      [...r.best.filter((g) => !genesOf(r, chosen).some((held) => held.gene === g.gene)), ...r.others]
        .map((g) => g.gene)
        .join(";"),
    ),
    text(
      "authority_id",
      14,
      "the gene's number at the organism's name authority, such as HGNC:1101 (a tie: each, parted by ;, in the order of the column gene); empty where it has none, and for a gene chosen from beside the answer",
      (r) =>
        genesOf(r, chosen)
          .map((g) => g.number ?? "")
          .join(";")
          .replace(/^;+$/, ""),
    ),
    text("read_as", 18, "the identifier of the data that it was read as", (r) => r.as),
    text("read_at", 10, "the Ensembl release or releases it was read at", (r) =>
      r.at ? String(rangeArgument(r.at)) : "",
    ),
    ...(["status", "change", "route"] as const).map((key) =>
      text(key, 13, `IDTrack's code (GET /api/v1/vocabulary)`, (r) => r[key]),
    ),
    text("decided_by", 16, "IDTrack's code: the kind of statement that decided the answer", (r) => r.decidedBy),
    text("agreement", 14, "IDTrack's code: how independent origins agree on it", (r) => r.agreement),
    text("what_to_know", 60, "what to know before using the answer", (r) => inPlainSigns(knowSentences(r).join(" "))),
    ...(list.lines ? [{ name: "line", width: 8, means: LINE, of: (row: FileRow) => row.line }] : []),
  ];
}

/* The record */

/** What was asked and what answered, for whoever has to do it again. Its counts are of different identifiers, as those of
 *  the page. */
export function recordOf(taken: Takeaway) {
  const { run, description, version, site, now = new Date() } = taken;
  const missing = run.different - run.answered;
  const { identifiers } = run.list;
  const several = run.list.lines ? rowsOfSeveral(run.list.lines.of) : 0;
  const counts = countsOf([...run.answers.values()], run.chosen);
  const apart = noGenesIn(run.answers.keys());
  return {
    about: "A list of gene identifiers converted by IDTrack's web app.",
    site,
    list: run.list.name,
    organism: run.organism,
    identifiers: identifiers.length,
    ...(identifiers.length > run.different ? { different_identifiers: run.different } : {}),
    ...(several ? { rows_with_several_identifiers: several } : {}),
    ...(run.list.nameless?.length ? { rows_without_identifier: run.list.nameless.length } : {}),
    ...(missing ? { not_converted_yet: missing } : {}),
    from_release: run.ask.from,
    list_date: run.date ? inPlainSigns(run.date.sentence) : null,
    to_release: run.to,
    to_database: run.ask.database ?? "ensembl_gene",
    ...(run.more.length ? { more_databases: run.more.map((one) => one.database) } : {}),
    from_database: run.ask.source,
    inferred_links: run.ask.inference,
    one_gene: counts.one,
    left_to_decide: counts.decide,
    ...(counts.kinds.untold ? { certainty_not_known: counts.kinds.untold } : {}),
    ...(apart.contaminant ? { contaminants: apart.contaminant } : {}),
    ...(apart.decoy ? { decoys: apart.decoy } : {}),
    ...(apart.spike ? { spike_ins: apart.spike } : {}),
    ...(apart.sum ? { summary_rows: apart.sum } : {}),
    ...(otherDatabase(run) === null
      ? {}
      : { with_one_id: counts.ids.one, with_several_ids: counts.ids.several, with_no_id: counts.ids.none }),
    chosen: run.chosen,
    idtrack_version: version?.idtrack_version ?? null,
    idtrack_commit: version?.idtrack_commit ?? null,
    api_version: version?.api_version ?? null,
    data: {
      content_digest: run.digest ?? description.content_digest,
      last_release: description.snapshot_release,
      build_date: description.build_date ?? null,
    },
    request: `POST /api/v1/organisms/${run.organism}/convert/batch`,
    request_ids: run.requests.map((r) => r.requestId),
    answered_at: run.at,
    exported_at: now.toISOString(),
  };
}

/** The record as lines of text, one thing a line. */
export function recordLines(taken: Takeaway): string[] {
  const { about, request_ids, chosen, data, ...rest } = recordOf(taken);
  const said = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));
  const picks = Object.entries(chosen);
  return [
    about,
    ...Object.entries(rest)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => `${key}: ${said(value)}`),
    ...Object.entries(data)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => `data ${key}: ${said(value)}`),
    `chosen by hand: ${picks.length ? picks.map(([id, target]) => `${id} = ${target}`).join(", ") : "none"}`,
    `request_ids: ${request_ids.map((id) => id ?? "none").join(" ")}`,
  ];
}

const meanings = (columns: readonly Column[]) => columns.map((c) => `${c.name}: ${c.means}`);

/* The tables */

/** Every answer as a table of tabs, begun by the record as lines of `#`. No program passes over these by itself, and one
 *  told that `#` begins a remark cuts a row at its `#N/A`; so the first line says how many lines to skip, in the calls of
 *  R and of Python. */
export function answersText(taken: Takeaway): string {
  const columns = columnsOf(taken);
  const line = separated("\t");
  const record = [...recordLines(taken), ...meanings(columns)];
  const skip = String(record.length + 1);
  const file = JSON.stringify(fileName(taken.run, "tsv", "answers"));
  return [
    `# To read this table: read.delim(${file}, skip = ${skip}) in R, pandas.read_csv(${file}, sep="\\t", skiprows=${skip}) in Python.`,
    ...record.map((l) => `# ${l.replace(/[\r\n]+/g, " ")}`),
    line(columns.map((c) => c.name)),
    ...fileRows(taken.run).map((row) => line(columns.map((c) => safeText(String(c.of(row) ?? ""))))),
    "",
  ].join("\n");
}

export function answersJson(taken: Takeaway): string {
  const columns = columnsOf(taken);
  const rows = fileRows(taken.run).map((row) => Object.fromEntries(columns.map((c) => [c.name, c.of(row) ?? ""])));
  return `${JSON.stringify({ record: recordOf(taken), columns: Object.fromEntries(columns.map((c) => [c.name, c.means])), rows }, null, 1)}\n`;
}

/** The sheets of the workbook: the person's table with today's columns (./ownTable.ts), every answer, and the record with
 *  what each column of the answers holds. */
export function sheetsOf(taken: Takeaway): SheetRows[] {
  const columns = columnsOf(taken);
  return [
    { name: isTable(taken.run) ? "Your table" : "Your list", ...ownSheet(taken.run) },
    {
      name: "Answers",
      widths: columns.map((c) => c.width),
      rows: [columns.map((c) => c.name), ...fileRows(taken.run).map((row) => columns.map((c) => c.of(row)))],
    },
    {
      name: "Record",
      widths: [120],
      plain: true,
      rows: [["How these answers were made"], ...[...recordLines(taken), ...meanings(columns)].map((l) => [l])],
    },
  ];
}

/* What is copied */

/** A column of the answers to a list, with a line for each line of it, from the first that holds data to the last and the
 *  blank ones too, so that it pastes beside the person's own; two identifiers of one line stand on it together. */
export function columnText(run: ListRun, what: "ids" | "plain_ids" | "names" | "both" | MoreIds): string {
  if (what === "both") {
    const [names, ids] = [columnText(run, "names").split("\n"), columnText(run, "ids").split("\n")];
    return names.map((name, i) => `${name}\t${ids[i] ?? ""}`).join("\n");
  }
  const plain = (gene: Gene) => ({ ...gene, ids: gene.ids.map(withoutVersion) });
  return ownRows(run)
    .map((row) => {
      const genes = genesOfRow(row, run);
      if (typeof what === "object") return moreText(genes, what);
      if (what === "names") return namesText(genes);
      return idsText(what === "ids" ? genes : genes.map(plain));
    })
    .join("\n");
}

/** The list as a lookup of a program: each different name and its gene, or that gene's IDs in the database asked. A name
 *  without one says why beside it: whose tie it is, or what became of it. */
export function lookupText(run: ListRun, language: "r" | "python"): string {
  const quoted = (text: string) => JSON.stringify(text);
  const rows = [...run.answers.values()].map((row): [name: string, value: string | null, why: string] => {
    const genes = genesOf(row, run.chosen);
    const now = nowOf(row, run);
    if (genes.length === 1 && genes[0]?.ids.length)
      return [
        quoted(row.id),
        quoted(idsText(genes)),
        !chosenOf(row, run.chosen) && now.note && (isToDecide(row, run.chosen) || isUntold(row))
          ? `  # ${isUntold(row) ? "" : "to decide: "}${inPlainSigns(now.note)}`
          : "",
      ];
    const why = "words" in now ? now.words : `${now.gene.name ?? now.gene.gene} has ${now.id} there`;
    return [quoted(row.id), null, `  # ${inPlainSigns(why)}`];
  });
  const from = run.ask.from === null ? "each name as today" : `read at Ensembl ${String(run.ask.from)}`;
  const partial =
    run.answered < run.different ? `, the ${String(run.answered)} of ${String(run.different)} answered so far` : "";
  const note = `# IDTrack: ${run.organism}, ${from}, answered at Ensembl ${String(run.to)}${partial}`;
  if (language === "python")
    return `${note}\ngenes = {\n${rows.map(([name, value, why]) => `    ${name}: ${value ?? "None"},${why}`).join("\n")}\n}\n`;
  const last = rows.length - 1;
  return `${note}\ngenes <- c(\n${rows.map(([name, value, why], i) => `  ${name} = ${value ?? "NA"}${i < last ? "," : ""}${why}`).join("\n")}\n)\n`;
}

/** The sentence of a methods section that says what was done and what came of it, in the counts of the page: of different
 *  identifiers. `[ref]` stands literally in it: IDTrack's reference goes there. */
export function methodsText({ run, description, version, dates = NO_DATES, site }: Takeaway): string {
  const rows = [...run.answers.values()].filter((row) => row.kind !== "apart");
  const { identifiers } = run.list;
  const noun = nounOf(identifiers);
  const what = `${identifiers.length > run.different ? "different " : ""}gene ${rows.length === 1 ? noun.one : noun.many}`;
  const range = rangeOfArgument(run.ask.from);
  const to = run.to ?? description.snapshot_release;
  const asked = otherDatabase(run);
  const fits = range || !run.date ? null : otherRange(run.date, to);
  const target = releasesInMethods(dates, { first: to, last: to });
  const read = range
    ? `, read ${readInMethods(dates, range, run.date !== null)},`
    : fits
      ? `, which fit Ensembl ${releasesInMethods(dates, fits)},`
      : "";
  const each = range
    ? ""
    : `, reading ${rows.length === 1 ? "it" : "each"} at that release or at the last one that had it`;
  const { came, there } = cameWords(rows, run);
  const source = sourceInMethods({
    address: site,
    digest: run.digest ?? description.content_digest,
    day: run.at ? new Date(run.at) : new Date(),
  });
  return `${weInMethods(version)} converted ${groupedInteger(rows.length)} ${what} of ${organismName(run.organism)}${read} to ${asked ? `${databaseIdWords(asked)}s at ` : ""}${range || fits ? "" : "Ensembl "}${target}${each}: ${came}${there ? `. ${there}` : ""} ${source}.`;
}

/** What the sentence leaves to its author: ties nobody decided, identifiers without a gene, and, where another database
 *  is asked, the genes of which it has several IDs or none. */
export function authorsPart(run: ListRun): string | null {
  const rows = [...run.answers.values()].filter((row) => row.kind !== "apart");
  const { several, none } = countsOf(rows, run.chosen).ids;
  const asked = otherDatabase(run);
  const what = asked === null ? "" : databaseIdWords(asked);
  const parts = [
    rows.some((row) => genesOf(row, run.chosen).length > 1) ? "with the ties" : null,
    rows.some((row) => row.best.length === 1 && isToDecide(row, run.chosen)) ? "with the answers left to decide" : null,
    rows.some((row) => isUntold(row) && !chosenOf(row, run.chosen)) ? "with the answers of unknown certainty" : null,
    rows.some((row) => genesOf(row, run.chosen).length === 0) ? "with the identifiers that gave no gene" : null,
    asked !== null && several + none > 0
      ? `with the genes of ${several ? `several ${what}s${none ? " or none" : ""}` : `no ${what}`}`
      : null,
  ];
  const said = parts.filter((part) => part !== null);
  return said.length ? `Say what you did ${saidJoined(said)}.` : null;
}

/** The name of a file: what was converted, to which release, whether only a part of it is, and what the file holds where
 *  that is not the person's own table. */
export function fileName(run: ListRun, extension: string, holds: "answers" | null = null): string {
  const name = baseOf(run.list.name ?? "list");
  const partial = run.answered < run.different ? "_partial" : "";
  return `idtrack_${name || "list"}_ensembl${String(run.to ?? "")}${partial}${holds ? `_${holds}` : ""}.${extension}`;
}
