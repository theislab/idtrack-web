// A request of the API as the site holds it: which endpoint, its values as typed, and its body. One description makes
// the address the console asks, the code in each language (./code.ts) and the reference's address with the fields filled
// in, so that all of them are the same request.

/** The organism the recorded requests ask. */
export const RECORDED = "homo_sapiens";

/** The file a list is read from where it is too long to be written out in the code. */
export const LIST_FILE = "genes.txt";

/** What a request sends: JSON as text, or a list as the API takes it from a file, one name a line. */
export type ApiBody =
  | { kind: "json"; text: string }
  /** `file`: the code reads the list from genes.txt even where it is short enough to write out. */
  | { kind: "list"; names: readonly string[]; file?: true };

export interface ApiRequest {
  /** The endpoint's name in the API's document (its `operationId`). */
  operation: string;
  method: string;
  /** The path as the document writes it, `{name}` for each value it holds. */
  path: string;
  /** The values as typed: those of the path, then those of the query in their order. An empty one is not sent. */
  values: Readonly<Record<string, string>>;
  body: ApiBody | null;
}

const PLACE = /\{([^}]+)\}/g;

function inPath(request: ApiRequest): Set<string> {
  return new Set([...request.path.matchAll(PLACE)].map((m) => m[1] ?? ""));
}

/** The query's pairs in their order, without the empty ones (the API's defaults hold then). */
export function queryOf(request: ApiRequest): [string, string][] {
  const path = inPath(request);
  return Object.entries(request.values).filter(([name, value]) => value !== "" && !path.has(name));
}

/** A value as an address holds it (an apostrophe and an exclamation mark too, so that an address can stand in the single
 *  and in the double quotes of a shell). */
const encoded = (text: string) => encodeURIComponent(text).replace(/'/g, "%27").replace(/!/g, "%21");

/** The request's address without its query, on `origin`. */
export function addressOf(origin: string, request: ApiRequest): string {
  return origin + request.path.replace(PLACE, (_, name: string) => encoded(request.values[name] ?? ""));
}

/** A query as an address writes it. */
function written(pairs: readonly [string, string][]): string {
  return pairs.map(([name, value]) => `${encoded(name)}=${encoded(value)}`).join("&");
}

/** The request's whole address on `origin`. */
export function urlOf(origin: string, request: ApiRequest): string {
  const query = written(queryOf(request));
  return addressOf(origin, request) + (query ? `?${query}` : "");
}

/** A list as the API takes it. */
export function listText(names: readonly string[]): string {
  return names.join("\n");
}

/** The body as sent, and its kind; null: none. */
export function sentBody(request: ApiRequest): { text: string; type: string } | null {
  if (!request.body) return null;
  return request.body.kind === "json"
    ? { text: request.body.text, type: "application/json" }
    : { text: listText(request.body.names), type: "text/plain" };
}

/** What comes back: a table for a list sent as text (unless JSON is asked) and where a table is asked, a page where one
 *  is asked, else JSON. */
export function answerForm(request: ApiRequest): "json" | "table" | "page" {
  const format = request.values["format"];
  if (format === "html") return "page";
  if (format === "tsv") return "table";
  return request.operation === "convert_batch" && request.body?.kind === "list" && format !== "json" ? "table" : "json";
}

/** The value of a JSON text; undefined where it is none. */
export function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A value on one line, with room after its commas. */
function spaced(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(spaced).join(", ")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const held = Object.entries(value).map(([name, one]) => `${JSON.stringify(name)}: ${spaced(one)}`);
  return `{${held.join(", ")}}`;
}

/** A JSON body a field a line, as a form and a command show it; a text that is no JSON as it is. */
export function laidOut(text: string): string {
  const value = parsed(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) return text;
  const lines = Object.entries(value).map(([name, held]) => `  ${JSON.stringify(name)}: ${spaced(held)}`);
  return `{\n${lines.join(",\n")}\n}`;
}
