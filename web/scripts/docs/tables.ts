// The documentation's tables that are generated, never written: the codes of the api's vocabulary, the columns of its
// tables and its bounds. Each row is a place a link can lead to.
import type { DocBlock, DocInline, DocRow } from "../../src/lib/docs/types.ts";
import { SHOWN } from "../../src/lib/answer/shown.ts";
import { slugOf } from "../../src/lib/api/places.ts";
import { familiesIn, isFamily, rowOf, type Family } from "../../src/lib/docs/codes.ts";
import type { Header } from "../../src/lib/openapi.ts";
import { prose } from "../../src/lib/prose.ts";

/** A code of the vocabulary (api/vocabulary.json), as these tables read it. */
export interface Code {
  code: string;
  title: string;
  meaning: string | null;
  tone?: string;
  status?: number;
}

/** The vocabulary: its families of codes; `report_classes` holds one list for each kind of report. */
export type Vocabulary = Record<string, Code[] | Record<string, Code[]>>;

const slug = (code: string) => code.replaceAll("_", "-");

/** What is code in a sentence of the api or of IDTrack: what stands between backticks, a field's or a code's name
 *  (`entry_gene`) and JSON's own `null`, each written with or without them. */
const CODE = /(`[^`]+`|\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b|\bnull\b)/;

/** A sentence of the api or of IDTrack as a run of text: its code as code, a family of codes it names as a link to
 *  where these stand, the rest as the site writes it. */
export function sentence(text: string): DocInline[] {
  return familiesIn(prose(text)).flatMap((part): DocInline[] =>
    typeof part === "string"
      ? part
          .split(CODE)
          .map((piece, i): DocInline => (i % 2 ? { kind: "code", text: piece.replaceAll("`", "") } : piece))
          .filter((piece) => piece !== "")
      : [{ kind: "link", to: part.to, content: [{ kind: "code", text: part.name }] }],
  );
}

/** A title of the api or of IDTrack, which is plain text: what it names as code stands between quotation marks. */
export const titleOf = (title: string) => prose(title).replace(/`([^`]*)`/g, "“$1”");

/** A code's title with its first letter as a sentence has it (`via a shared id` is `Via a shared ID`). */
const titled = (title: string) => titleOf(title).replace(/^[a-z]/, (c) => c.toUpperCase());

/** The codes of a family, `notes`, or of a part of it: one tone of the notes (`notes.warning`), one kind of report's
 *  classes (`report_classes.join`). Null where the vocabulary has no such family or part. */
function codesOf(
  vocabulary: Vocabulary,
  argument: string,
): { family: Family; report: string | undefined; codes: Code[] } | null {
  const [family = "", part] = argument.split(".");
  const held = vocabulary[family];
  if (!held || !isFamily(family)) return null;
  if (!Array.isArray(held)) {
    const codes = part === undefined ? undefined : held[part];
    return codes ? { family, report: part, codes } : null;
  }
  const codes = part === undefined ? held : held.filter((c) => c.tone === part);
  return codes.length ? { family, report: undefined, codes } : null;
}

/** `{codes:<family>}`: a family of the vocabulary, a row for each code. */
export function codesTable(vocabulary: Vocabulary, argument: string): DocBlock | null {
  const found = codesOf(vocabulary, argument);
  if (!found) return null;
  const { family, report, codes } = found;
  const statuses = codes.some((c) => c.status !== undefined);
  // Under its code what the pages call it, else its title, but in a family whose titles are its codes with spaces.
  const named = codes.some((c) => c.title.toLowerCase() !== c.code.replaceAll("_", " "));
  const shown = report === undefined ? SHOWN[family] : undefined;
  const calledOf = (c: Code): string | null =>
    shown ? (shown[c.code]?.join("; ") ?? null) : named ? titled(c.title) : null;
  const rows = codes.map((c): DocRow => {
    const called = calledOf(c);
    return {
      id: rowOf(family, c.code, report),
      cells: [
        [{ kind: "code", text: c.code }, ...(called === null ? [] : [` ${called}`])],
        ...(statuses ? [[String(c.status ?? "")]] : []),
        sentence(c.meaning ?? ""),
      ],
    };
  });
  const [, part] = argument.split(".");
  const tone = family === "notes" && part !== undefined;
  return {
    kind: "table",
    codes: `\`${tone ? family : argument}\` of \`GET /api/v1/vocabulary\`${tone ? ` with \`tone\` \`${part}\`` : ""}`,
    head: ["Code", ...(statuses ? ["Status"] : []), "What it says"],
    rows,
  };
}

/** A column of a table the api answers with (`x-columns` of the OpenAPI document). */
export interface Column {
  name: string;
  description: string;
}

/** `{columns:batch}`, `{columns:join}`: the columns of the table a list's or a join's answer is as text, and of the
 *  files the pages save (`{columns:list-file}`). `codes` says where a program finds the same. */
export function columnsTable(columns: Column[], of: string, codes: string | null): DocBlock {
  return {
    kind: "table",
    codes,
    head: ["Column", "What it holds"],
    rows: columns.map((c) => ({
      id: `${of}-column-${slug(c.name)}`,
      cells: [[{ kind: "code", text: c.name }], sentence(c.description)],
    })),
  };
}

/** `{headers}`: the headers an answer may carry, each with what it says. */
export const headersTable = (headers: readonly Header[]): DocBlock => ({
  kind: "table",
  head: ["Header", "What it says"],
  rows: headers.map((h) => ({ cells: [[{ kind: "code", text: h.name }], sentence(h.description)] })),
});

/** What a table of endpoints reads of the OpenAPI document. */
type Paths = Record<string, Record<string, { operationId: string; summary: string; tags?: string[] }>>;

/** `{endpoints:conversion}`: the endpoints of one group of the document, each leading to its page of the reference. */
export function endpointsTable(paths: Paths, tag: string): DocBlock | null {
  const rows = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).flatMap(([method, operation]): DocRow[] =>
      operation.tags?.[0] === tag
        ? [
            {
              cells: [
                [
                  {
                    kind: "link",
                    to: `/docs/api/reference/${slugOf(operation.operationId)}`,
                    content: [
                      { kind: "code", text: `${method.toUpperCase()} ${path.replace(/^\/api\/v1/, "") || "/"}` },
                    ],
                  },
                ],
                sentence(operation.summary),
              ],
            },
          ]
        : [],
    ),
  );
  return rows.length ? { kind: "table", head: ["Endpoint", "What it answers"], rows, addresses: true } : null;
}
