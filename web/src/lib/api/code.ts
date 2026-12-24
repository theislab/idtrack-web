// A request of the API in curl, Python (requests), R (httr2) and JavaScript (fetch): short enough to read, whole enough
// to run as copied. Each sends the same request (tests/apiCode.test.ts runs every one of them against a server that
// writes down what it was sent), stops with the API's own words where the API refuses, and ends by showing what most
// people want of the answer.
import type { LanguageKey } from "../codeLanguage";
import type { CodeLanguage } from "../codeTokens";
import {
  addressOf,
  answerForm,
  laidOut,
  LIST_FILE,
  parsed,
  queryOf,
  sentBody,
  urlOf,
  type ApiRequest,
} from "./request";

/** Code in one of the site's languages. */
export interface CodeText {
  key: LanguageKey;
  label: string;
  /** What it is written in, for its reading (a program that Python runs is started from a shell). */
  language: CodeLanguage;
  text: string;
}

/** How many names of a list, and how many characters, stand in the code itself. */
const WRITTEN_OUT = { names: 12, characters: 160 } as const;

/** Whether the code reads the request's list from `LIST_FILE`. */
export function readsFile(request: ApiRequest): boolean {
  if (request.body?.kind !== "list") return false;
  const { names, file } = request.body;
  return file === true || names.length > WRITTEN_OUT.names || names.join(" ").length > WRITTEN_OUT.characters;
}

/** A word for a shell: bare where nothing in it means something to a shell, else in single quotes. */
export function shellWord(text: string): string {
  return /^[\w.,:/@%+=-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`;
}

const asString = (text: string) => JSON.stringify(text);

/** The most characters a line of the code takes where it can be broken: what its frame holds beside the words. */
const LINE = 72;
/** The most characters the frame shows of a line that stands as it is. */
const FRAME = 77;

/** Items one after the other, as many as a line takes. */
function filled(items: readonly string[], between: string, room = LINE - 4): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const line = lines.at(-1);
    if (line !== undefined && line.length + between.length + item.length <= room)
      lines[lines.length - 1] = line + between + item;
    else lines.push(item);
  }
  return lines;
}

/** A value of the query in Python or R: a release or a number of rows as the number it is, anything else as text. */
function scalar(name: string, value: string): string {
  return /(?:^|_)(?:release|limit)$/.test(name) && /^(?:0|[1-9]\d{0,8})$/.test(value) ? value : asString(value);
}

function curl(origin: string, request: ApiRequest): string {
  const query = queryOf(request);
  const body = request.body;
  const lines: string[] = [];
  let before = "";
  let after = "";
  // A long address stands on a line of its own, so that what is asked for is read beside the command.
  const base = addressOf(origin, request);
  const own = (body !== null && query.length > 0) || base.length > LINE - "    curl -sSG '' \\".length;
  if (own) before = `url='${base}'\n`;
  const address = own
    ? `"$url${body ? urlOf(origin, request).slice(base.length) : ""}"`
    : `'${body ? urlOf(origin, request) : base}'`;
  if (body?.kind === "list") {
    // Asked for a table, curl stops at a refusal (-f), so that no file of a pipeline holds an error for a table.
    const file = readsFile(request);
    if (!file) before += `printf '%s\\n' ${filled(body.names.map(shellWord), " ", LINE - 14).join(" \\\n    ")} |\n  `;
    lines.push(`curl -sSf ${address}`, "-H 'Content-Type: text/plain'");
    lines.push(`--data-binary @${file ? LIST_FILE : "-"}`);
    if (file) after = answerForm(request) === "table" ? " > converted.tsv" : "";
  } else if (body) {
    lines.push(`curl -sS ${address}`, "-H 'Content-Type: application/json'");
    // `-d @name` would read a file of that name.
    const text = body.text.length > LINE ? laidOut(body.text) : body.text;
    lines.push(`${text.startsWith("@") ? "--data-raw" : "-d"} ${shellWord(text)}`);
  } else {
    lines.push(`curl -sS${query.length ? "G" : ""} ${address}`);
    // A plain value stands as it is; any other is encoded by curl, so that it can be edited as it reads.
    for (const [name, value] of query)
      lines.push(/^[\w.-]+$/.test(value) ? `-d ${name}=${value}` : `--data-urlencode ${shellWord(`${name}=${value}`)}`);
  }
  return before + lines.join(` \\\n${before.endsWith("  ") ? "    " : "  "}`) + after;
}

const INDENT = "    ";

/** A JSON value as a Python literal. */
export function pythonLiteral(value: unknown, depth = 1): string {
  if (value === null || value === undefined) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value !== "object") return JSON.stringify(value);
  const pad = INDENT.repeat(depth);
  const end = INDENT.repeat(depth - 1);
  const wrap = (open: string, items: string[], close: string, lines = items) => {
    const flat = open + items.join(", ") + close;
    return flat.length <= LINE ? flat : `${open}\n${lines.map((i) => `${pad}${i},`).join("\n")}\n${end}${close}`;
  };
  if (!Array.isArray(value))
    return wrap("{", Object.entries(value).map(([k, v]) => `${asString(k)}: ${pythonLiteral(v, depth + 1)}`), "}"); // prettier-ignore
  const items = value.map((v) => pythonLiteral(v, depth + 1));
  return wrap("[", items, "]", value.some((v) => typeof v === "object") ? items : filled(items, ", "));
}

/** The last line of a program: what most people want of the answer of an endpoint, in each language. */
const SHOWN: Record<string, { python: string; r: string; javascript: string }> = {
  convert: {
    python: 'targets = [c["target"] for c in answer["candidates"] if c["best"]]\nprint(answer["status"], targets)',
    r: "answer$status\nsapply(Filter(\\(c) c$best, answer$candidates), \\(c) c$target)",
    javascript:
      "const best = answer.candidates.filter((c) => c.best);\nconsole.log(answer.status, best.map((c) => c.target));",
  },
  dating: {
    python: 'print(answer["dating"]["sentence"])\nprint("Send from_release:", answer["read_at"])',
    r: "answer$dating$sentence\nanswer$read_at  # what to send as from_release",
    javascript: "console.log(answer.dating.sentence);\nconsole.log(answer.read_at); // what to send as from_release",
  },
  join: {
    python: 'print(answer["join"]["methods_sentence"])\nprint(pandas.DataFrame(answer["join"]["table"]))',
    r: "answer$join$methods_sentence\nanswer$join$table",
    javascript: "console.log(answer.join.methods_sentence);\nconsole.table(answer.join.table);",
  },
  genes_named: {
    python: 'for gene in answer["genes"]:\n    print(gene["gene"], [now["symbol"] for now in gene["genes"]])',
    r: 'for (gene in answer$genes)\n  cat(gene$gene, sapply(gene$genes, \\(now) now$symbol), "\\n")',
    javascript: "for (const { gene, genes } of answer.genes)\n  console.log(gene, genes.map((now) => now.symbol));",
  },
  history: {
    python: 'for one in answer["releases"]:\n    print(one["release"], one["genes_active"])',
    r: 'for (one in answer$releases) cat(one$release, one$genes_active, "\\n")',
    javascript: "console.table(answer.releases);",
  },
};
const ANY = { python: "print(answer)", r: "str(answer, max.level = 2)", javascript: "console.log(answer);" };

/** Whether the table that comes back begins with its record, in lines of `#`: a join's always, another's where asked. */
const withRecord = (request: ApiRequest): boolean =>
  request.operation === "join" || queryOf(request).some(([name, value]) => name === "provenance" && value === "true");

function python(origin: string, request: ApiRequest): string {
  const query = queryOf(request);
  const body = request.body;
  const form = answerForm(request);
  const shown = (SHOWN[request.operation] ?? ANY).python;
  const packages = [...(form === "table" || shown.includes("pandas.") ? ["pandas"] : []), "requests"];
  const lines = [...(form === "table" ? ["import io", ""] : []), ...packages.map((p) => `import ${p}`), ""];
  if (body?.kind === "list")
    lines.push(
      readsFile(request)
        ? `genes = open("${LIST_FILE}", encoding="utf-8").read().splitlines()`
        : `genes = ${pythonLiteral(body.names)}`,
    );
  lines.push(`response = requests.${request.method.toLowerCase()}(`, `    ${asString(addressOf(origin, request))},`);
  if (query.length) {
    const items = query.map(([k, v]) => `${asString(k)}: ${scalar(k, v)}`);
    const flat = `{${items.join(", ")}}`;
    lines.push(
      flat.length <= LINE
        ? `    params=${flat},`
        : `    params={\n${items.map((i) => `        ${i},`).join("\n")}\n    },`,
    );
  }
  if (body?.kind === "list")
    lines.push(`    headers={"Content-Type": "text/plain"},`, `    data="\\n".join(genes).encode(),`);
  else if (body) {
    const value = parsed(body.text);
    if (value !== undefined) lines.push(`    json=${pythonLiteral(value, 2)},`);
    else lines.push(`    headers={"Content-Type": "application/json"},`, `    data=${asString(body.text)}.encode(),`);
  }
  lines.push("    timeout=60,", ")", "if not response.ok:", "    raise SystemExit(response.text)  # what to change, in words"); // prettier-ignore
  if (form === "table")
    lines.push(
      ...(withRecord(request)
        ? [
            "# The lines before the table say how it was made.",
            "lines = response.text.splitlines()",
            'record = next(i for i, line in enumerate(lines) if line[:1] != "#")',
          ]
        : []),
      "table = pandas.read_csv(",
      `    io.StringIO(response.text), sep="\\t", dtype=str, keep_default_na=False${withRecord(request) ? "," : ""}`,
      ...(withRecord(request) ? ["    skiprows=record,"] : []),
      ")",
      request.operation === "convert_batch" ? `print(table[["query", "status", "target"]])` : "print(table)",
    );
  else if (form === "page") lines.push(`open("${request.operation}.html", "w", encoding="utf-8").write(response.text)`);
  else lines.push("answer = response.json()", shown);
  return lines.join("\n");
}

/** A name in R: bare where it is syntactic, else between backticks with a backslash and a backtick inside escaped, so
 *  that no name a person types can become code. */
export function rName(name: string): string {
  if (/^[A-Za-z][A-Za-z0-9._]*$/.test(name)) return name;
  const escaped = name
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
  return `\`${escaped}\``;
}

/** A JSON value as R for httr2's `req_body_json()` (jsonlite, scalars unboxed): a list for an array or object. */
export function rLiteral(value: unknown, depth = 1): string {
  if (value === null || value === undefined) return "NA";
  if (value === true) return "TRUE";
  if (value === false) return "FALSE";
  if (typeof value !== "object") return JSON.stringify(value);
  const pad = "  ".repeat(depth + 1);
  const end = "  ".repeat(depth);
  const wrap = (items: string[], lines = items) => {
    const flat = `list(${items.join(", ")})`;
    return flat.length <= LINE ? flat : `list(\n${lines.map((i) => `${pad}${i}`).join(",\n")}\n${end})`;
  };
  if (Array.isArray(value)) {
    const items = value.map((v) => rLiteral(v, depth + 1));
    return wrap(items, value.some((v) => typeof v === "object") ? items : filled(items, ", "));
  }
  const entries = Object.entries(value);
  if (!entries.length) return "structure(list(), names = character(0))";
  return wrap(entries.map(([k, v]) => `${rName(k)} = ${rLiteral(v, depth + 1)}`));
}

function r(origin: string, request: ApiRequest): string {
  const query = queryOf(request);
  const body = request.body;
  const form = answerForm(request);
  const lines = ["library(httr2)", ""];
  if (body?.kind === "list") {
    const names = filled(body.names.map(asString), ", ");
    const written = names.length > 1 ? `c(\n  ${names.join(",\n  ")}\n)` : `c(${names.join("")})`;
    lines.push(`genes <- ${readsFile(request) ? `readLines("${LIST_FILE}")` : written}`);
  }
  lines.push(`answer <- request(${asString(addressOf(origin, request))}) |>`);
  if (query.length) {
    const items = query.map(([k, v]) => `${rName(k)} = ${scalar(k, v)}`);
    const flat = `  req_url_query(${items.join(", ")}) |>`;
    lines.push(flat.length <= FRAME ? flat : `  req_url_query(\n${items.map((i) => `    ${i}`).join(",\n")}\n  ) |>`);
  }
  if (body?.kind === "list") lines.push(`  req_body_raw(paste(genes, collapse = "\\n"), type = "text/plain") |>`);
  else if (body) {
    const value = parsed(body.text);
    lines.push(
      value !== undefined
        ? `  req_body_json(${rLiteral(value, 1)}) |>`
        : `  req_body_raw(${asString(body.text)}, type = "application/json") |>`,
    );
  }
  lines.push(
    "  # What to change, in words.",
    "  req_error(body = \\(refusal) resp_body_string(refusal)) |>",
    "  req_perform() |>",
  );
  if (form === "table")
    lines.push(
      "  resp_body_string()",
      ...(withRecord(request)
        ? [
            "# The lines before the table say how it was made.",
            `lines <- strsplit(answer, "\\n")[[1]]`,
            `record <- which(!startsWith(lines, "#"))[1] - 1`,
            "table <- read.delim(",
            `  text = answer, skip = record, na.strings = "", colClasses = "character"`,
            ")",
          ]
        : [`table <- read.delim(text = answer, na.strings = "", colClasses = "character")`]),
      request.operation === "convert_batch" ? `table[c("query", "status", "target")]` : "table",
    );
  else if (form === "page") lines.push("  resp_body_string()", `writeLines(answer, "${request.operation}.html")`);
  else
    lines.push(
      request.operation === "join" ? "  resp_body_json(simplifyVector = TRUE)" : "  resp_body_json()",
      (SHOWN[request.operation] ?? ANY).r,
    );
  return lines.join("\n");
}

function javascript(origin: string, request: ApiRequest): string {
  const query = queryOf(request);
  const body = request.body;
  const form = answerForm(request);
  const key = (name: string) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : asString(name));
  const lines: string[] = [];
  const file = readsFile(request);
  if (file) lines.push(`import { readFile } from "node:fs/promises";`, "");
  if (body?.kind === "list") {
    const flat = asString(body.names.join("\n"));
    const names = filled(body.names.map(asString), ", ");
    const written = flat.length <= LINE ? flat : `[\n${names.map((line) => `  ${line},`).join("\n")}\n].join("\\n")`;
    lines.push(`const genes = ${file ? `await readFile("${LIST_FILE}", "utf8")` : written};`);
  }
  if (query.length) {
    const items = query.map(([k, v]) => `${key(k)}: ${asString(v)}`);
    const flat = `{ ${items.join(", ")} }`;
    lines.push(
      `const query = new URLSearchParams(${flat.length <= 40 ? flat : `{\n${items.map((i) => `  ${i},`).join("\n")}\n}`});`,
      `const url = "${addressOf(origin, request)}?" + query;`,
    );
  } else lines.push(`const url = "${addressOf(origin, request)}";`);
  const sent = sentBody(request);
  if (body && sent) {
    const held = body.kind === "json" ? parsed(body.text) : undefined;
    const value =
      body.kind === "list"
        ? "genes"
        : held !== undefined
          ? `JSON.stringify(${JSON.stringify(held, null, 2).replace(/\n/g, "\n  ")})`
          : asString(body.text);
    lines.push(
      "const response = await fetch(url, {",
      `  method: ${asString(request.method)},`,
      `  headers: { "Content-Type": ${asString(sent.type)} },`,
      `  body: ${value},`,
      "});",
    );
  } else lines.push("const response = await fetch(url);");
  lines.push("// What to change, in words.", "if (!response.ok) throw new Error(await response.text());");
  if (form === "json")
    lines.push("const answer = await response.json();", (SHOWN[request.operation] ?? ANY).javascript);
  else lines.push("console.log(await response.text());");
  return lines.join("\n");
}

/** A request in each of the site's languages, against the API on `origin`. */
export function codeOf(origin: string, request: ApiRequest): CodeText[] {
  return [
    { key: "curl", label: "curl", language: "bash", text: curl(origin, request) },
    { key: "python", label: "Python", language: "python", text: python(origin, request) },
    { key: "r", label: "R", language: "r", text: r(origin, request) },
    { key: "javascript", label: "JavaScript", language: "javascript", text: javascript(origin, request) },
  ];
}

/** The program in R as a file of the reader's own, so that a script runs what it ran before. */
const sourceR = (origin: string): string[] => [
  `download.file("${origin}/clients/idtrack_list.R", "idtrack_list.R")`,
  `source("idtrack_list.R")  # needs httr2 and jsonlite`,
];

/** A list longer than one request takes, converted by the programs the API serves: they send it in parts, wait as the
 *  server asks and write one table (api/idtrack_web_api/clients/). */
export function longListCode(origin: string, request: ApiRequest): CodeText[] {
  const given = Object.fromEntries(queryOf(request));
  const organism = request.values["organism"] ?? "";
  const options: string[] = [];
  if (organism !== "homo_sapiens") options.push(`--organism ${shellWord(organism)}`);
  options.push(`--from-release ${shellWord(given["from_release"] ?? "none")}`);
  const named: string[] = [`from_release = ${given["from_release"] ? scalar("from_release", given["from_release"]) : "NULL"}`]; // prettier-ignore
  if (organism !== "homo_sapiens") named.unshift(`organism = ${asString(organism)}`);
  for (const name of ["to_release", "to_database", "from_database"]) {
    const value = given[name];
    if (value === undefined) continue;
    options.push(`--${name.replace("_", "-")} ${shellWord(value)}`);
    named.push(`${name} = ${scalar(name, value)}`);
  }
  if (given["inference"] === "false") {
    options.push("--no-inference");
    named.push("inference = FALSE");
  }
  return [
    {
      key: "python",
      label: "Python",
      language: "bash",
      text: [
        `curl -sSfO ${origin}/clients/idtrack_list.py`,
        [`python3 idtrack_list.py ${LIST_FILE} converted.tsv`, ...options].join(" \\\n  "),
      ].join("\n"),
    },
    {
      key: "r",
      label: "R",
      language: "r",
      text: [
        ...sourceR(origin),
        "table <- convert_list(",
        [`lines_of("${LIST_FILE}")`, ...named].map((line) => `  ${line}`).join(",\n"),
        ")",
      ].join("\n"),
    },
  ];
}

/** A list that one request takes: the request in each language, and for R the program's one call, which gives the table
 *  as other packages of R do. A list short enough to be written out stands in the place of its file. */
export function shortListCode(origin: string, request: ApiRequest): CodeText[] {
  const program = longListCode(origin, request).find(({ key }) => key === "r");
  const { body } = request;
  if (!program || body?.kind !== "list") return codeOf(origin, request);
  const names = `c(${body.names.map(asString).join(", ")})`;
  const text = readsFile(request) ? program.text : program.text.replace(/\w+\("[^"]*"\)(?=,\n)/, () => names);
  return codeOf(origin, request).map((code) => (code.key === "r" ? { ...program, text } : code));
}

/** The programs the API serves for a list of any length: the lines that fetch and run each, for a shell and for R, and
 *  what a Nextflow pipeline holds. */
export function programCode(origin: string): { list: CodeText[]; pipeline: CodeText[] } {
  const database = "HGNC Symbol";
  const text = (lines: string[]) => lines.join("\n");
  return {
    list: [
      {
        key: "python",
        label: "Python",
        language: "bash",
        text: text([
          `curl -sSfO ${origin}/clients/idtrack_list.py`,
          `python3 idtrack_list.py ${LIST_FILE} converted.tsv \\`,
          `  --to-database '${database}'`,
        ]),
      },
      {
        key: "r",
        label: "R",
        language: "r",
        text: text([
          ...sourceR(origin),
          `table <- convert_list(lines_of("${LIST_FILE}"), to_database = "${database}")`,
        ]),
      },
    ],
    pipeline: [
      {
        key: "curl",
        label: "Nextflow: once, in the pipeline’s folder",
        language: "bash",
        text: text([
          `curl -sSfO ${origin}/clients/idtrack_list.nf`,
          "curl -sSf --create-dirs -o bin/idtrack_list.py \\",
          `  ${origin}/clients/idtrack_list.py`,
          "chmod +x bin/idtrack_list.py",
        ]),
      },
      {
        key: "javascript",
        label: "Nextflow: main.nf",
        language: "javascript",
        text: text([
          "include { IDTRACK_LIST } from './idtrack_list'",
          "",
          "workflow {",
          "    IDTRACK_LIST(",
          "        Channel.fromPath('lists/*.txt'),",
          `        '--to-database "${database}"'`,
          "    )",
          "}",
        ]),
      },
    ],
  };
}
