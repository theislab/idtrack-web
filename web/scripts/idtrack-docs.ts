// What idtrack's documentation says that the pages show where it is used, generated from the documentation of idtrack
// at one commit (the documentation commit, below):
//
// - the data sources idtrack names (docs/authors.rst, "Data Sources": each resource, its address and description);
// - what each database name of a graph holds (docs/databases.rst, "The names a graph lists": the table "Which name to
//   pass", the names of labels and of the databases whose labels they are, the databases that hold display names with
//   what each group of them is, and the phrase that names the symbols projected onto other organisms' genes);
// - the states a search visits by default at most (docs/limitations.rst).
//
// and, in a small file of its own that every page may read (src/generated/idtrack.json):
//
// - the citation (docs/authors.rst, "Citing IDTrack": the BibTeX entry as written, and the sentence after it);
// - the version the documentation describes and the day it was released (docs/changes.rst, its first entry);
// - the organisms IDTrack supports (docs/organisms.rst, "Supported organisms": each one's own name and its common name,
//   in the page's order) with the releases of the graph the code fetches for each by name
//   (idtrack/default_config/released_graphs.json at the code commit).
//
// The documentation commit is the code commit the api is pinned to (api/uv.lock) or a later commit of idtrack whose
// changes since it touch only documentation (docs/ and README.rst, never the package): the documentation of the code
// that answers, as up to date as idtrack has written it. The generator checks that the changes between the two commits
// are documentation only (`git diff --name-only`, in the checkout given or in a clone of GitHub's repository without the files' contents) and
// refuses a commit whose changes touch anything else.
//
//   npm run idtrack-docs [-- --docs-commit <sha>]          fetch the files from GitHub, write the file (the docs commit:
//                                                          the one given, else the one the file names, else the pin)
//   npm run idtrack-docs -- --from <dir> [--docs-commit <sha>]   read a local checkout of idtrack instead
//   npm run idtrack-docs:check [-- --from <dir>]           fail when a generated file is not what they give
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, dirname } from "node:path";
import { format, resolveConfig } from "prettier";
import { changedPaths, isDocumentation, pinnedCommit } from "./limitations.ts";

// Whether a path is documentation is one rule for both generated files (scripts/limitations.ts).
export { isDocumentation };

const lockUrl = new URL("../../api/uv.lock", import.meta.url);
const target = fileURLToPath(new URL("../src/generated/idtrack_docs.json", import.meta.url));
const smallTarget = fileURLToPath(new URL("../src/generated/idtrack.json", import.meta.url));
const REPOSITORY = "https://github.com/theislab/idtrack";

/** The titles of the documentation's sections by their labels (`.. _reading-rules:` over "Four rules between
 *  readings"), learnt from every page read, so that a cross-reference reads as the title Sphinx shows for it. */
const REF_TITLES = new Map<string, string>();

/** Learn the labelled sections of a page: a label, blank lines, then a title over its underline. */
export function learnRefTitles(rst: string): void {
  const lines = rst.split("\n");
  lines.forEach((line, i) => {
    const label = /^\.\. _([\w-]+):\s*$/.exec(line)?.[1];
    if (!label) return;
    let k = i + 1;
    while (k < lines.length && (lines[k] ?? "").trim() === "") k += 1;
    const title = (lines[k] ?? "").trim();
    if (title && /^([=\-~^"'*+#])\1{2,}$/.test((lines[k + 1] ?? "").trim())) REF_TITLES.set(label, title);
  });
}

/** A cross-reference as Sphinx shows it: its explicit text, else the title of the section it names, else its label's
 *  words (never a bare label). */
function refText(label: string, explicit: string | undefined): string {
  const target = (explicit ?? "").replace(/^<|>$/g, "").trim();
  if (explicit) return label.trim();
  return REF_TITLES.get(label.trim()) ?? REF_TITLES.get(target) ?? label.trim().replace(/-/g, " ");
}

/** RST inline markup as the page writes text: ``code`` and `code` as `code`, roles by their target's last name, a
 *  cross-reference by the title it shows. */
export function plain(text: string): string {
  return text
    .replace(/:py:\w+:`~?([^`<]+?)(\s*<[^>]+>)?`/g, (_, name: string) => `\`${name.trim().split(".").pop() ?? name}\``)
    .replace(/:ref:`([^`<]+?)\s*(<[^>]+>)?`/g, (_, label: string, explicit: string | undefined) =>
      refText(label, explicit),
    )
    .replace(/:doc:`([^`<]+?)\s*(<[^>]+>)?`/g, (_, label: string) => label.trim())
    .replace(/``([^`]+)``/g, "`$1`")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** The lines of the section titled `title` (underlined by `mark`), up to the next title of that mark. */
export function sectionOf(rst: string, title: string, mark: string): string[] {
  const lines = rst.split("\n");
  const under = (i: number) => new RegExp(`^\\${mark}{3,}$`).test(lines[i + 1] ?? "");
  const start = lines.findIndex((l, i) => l.trim() === title && under(i));
  if (start < 0) throw new Error(`no section '${title}'`);
  const rest = lines.slice(start + 2);
  const next = rest.findIndex((l, i) => /^\S/.test(l) && new RegExp(`^\\${mark}{3,}$`).test(rest[i + 1] ?? ""));
  return next < 0 ? rest : rest.slice(0, next);
}

/** Paragraphs of RST lines (blank lines apart), directives and labels left out. */
function paragraphs(lines: string[]): string[] {
  return lines
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith(".. "));
}

/** The citation: the BibTeX entry of "Citing IDTrack", dedented, its year, and the sentence that follows it. */
export function citationOf(rst: string): { bibtex: string; year: string; note: string | null } {
  const lines = sectionOf(rst, "Citing IDTrack", "-");
  const at = lines.findIndex((l) => l.trim() === ".. code-block:: bibtex");
  if (at < 0) throw new Error("'Citing IDTrack' has no BibTeX block");
  const block: string[] = [];
  let i = at + 1;
  for (let line = lines[i]; line !== undefined && (line.trim() === "" || /^\s/.test(line)); line = lines[++i])
    block.push(line);
  const body = block.filter((l) => l.trim());
  const indent = Math.min(...body.map((l) => l.length - l.trimStart().length));
  const bibtex = body.map((l) => l.slice(indent)).join("\n");
  const year = /year = \{(\d{4})\}/.exec(bibtex)?.[1];
  if (!year) throw new Error("the BibTeX entry has no year");
  const after = paragraphs(lines.slice(i))[0];
  return { bibtex, year, note: after ? plain(after) : null };
}

/** The ``names`` of an RST cell, each with the note in parentheses that follows it. Names joined by "and" share the
 *  note that follows the last of them ("``VGNC Symbol`` and ``HGNC Symbol`` (pig, ...)": both are the pig's), and a
 *  name the cell gives twice, for two groups ("``HGNC Symbol`` (human, ...)" and again "(pig, ...)"), is one name
 *  whose notes are joined by "; ". */
export function namesOf(cell: string): { name: string; note: string | null }[] {
  const found = [...cell.matchAll(/``([^`]+)``(?:\s*\(([^)]*)\))?/g)];
  const named: { name: string; note: string | null }[] = [];
  let waiting: { name: string; note: string | null }[] = [];
  found.forEach((m, i) => {
    const item = { name: m[1] ?? "", note: m[2] ? plain(m[2]) : null };
    waiting.push(item);
    const next = found[i + 1];
    const between = next ? cell.slice(m.index + m[0].length, next.index) : "";
    if (item.note !== null || !/^\s+and\s+$/.test(between)) {
      for (const w of waiting) named.push({ name: w.name, note: w.note ?? item.note });
      waiting = [];
    }
  });
  const merged = new Map<string, { name: string; note: string | null }>();
  for (const n of named) {
    if (/^_|_$/.test(n.name)) continue; // a part of a name (``_predicted``, ``XM_``), not a database
    const had = merged.get(n.name);
    if (!had) merged.set(n.name, { ...n });
    else if (n.note !== null) had.note = had.note === null ? n.note : `${had.note}; ${n.note}`;
  }
  return [...merged.values()];
}

/** What each database name holds, by idtrack's page of external databases. */
/** A database name and what it holds, with the page's note and the part of the page that says it. */
export interface DatabaseMeaning {
  name: string;
  holds: string;
  note: string | null;
  source: "which-name-to-pass" | "labels" | "display-names";
}

/** The rows of an RST list-table: each row's first cell and second cell. */
type Rows = [string, string][];

export function databasesOf(rst: string): DatabaseMeaning[] {
  const lines = sectionOf(rst, "The names a graph lists", "-");
  const out: DatabaseMeaning[] = [];
  // The table "Which name to pass": each row what one gets, and the names that give it.
  const at = lines.findIndex((l) => l.trim().startsWith("Which name to pass"));
  if (at < 0) throw new Error("no table 'Which name to pass'");
  const rows: Rows = [];
  for (const line of lines.slice(at)) {
    const first = /^\s{4}\* - (.*)$/.exec(line)?.[1];
    const second = /^\s{6}- (.*)$/.exec(line)?.[1];
    const more = /^\s{8}(\S.*)$/.exec(line)?.[1];
    const row = rows[rows.length - 1];
    if (first !== undefined) rows.push([first, ""]);
    else if (second !== undefined && row) row[1] = second;
    else if (more !== undefined && row) {
      if (row[1]) row[1] += ` ${more}`;
      else row[0] += ` ${more}`;
    }
  }
  for (const [get, cell] of rows.slice(1)) {
    const what = plain(get);
    // "A / B" against "``x`` / ``y``": each name takes its part; a part of one word completes the first part in its
    // place ("The Ensembl gene id with version (default) / without": "The Ensembl gene id without version").
    const parts = what.split(" / ").map((part, i, all) => (i ? completePart(all[0] ?? "", part) : part));
    const cells = cell.split(" / ").map(namesOf);
    const paired = parts.length > 1 && parts.length === cells.length && parts.every((p) => p.split(" ").length > 1);
    (paired ? cells : [cells.flat()]).forEach((names, i) => {
      for (const { name, note } of names)
        out.push({ name, holds: paired ? (parts[i] ?? what) : what, note, source: "which-name-to-pass" });
    });
  }
  // The names of labels ("the labels of ``A``, ``B`` and ``C`` are ``A label``, ..."), and the databases that hold
  // display names (point 2).
  const text = paragraphs(lines).join(" ").replace(/\s+/g, " ");
  const labels = /the labels of ((?:``[^`]+``(?:, | and )?)+) are ((?:``[^`]+``(?:, | and )?)+)/.exec(text);
  if (!labels) throw new Error("no sentence naming the labels' names");
  const sources = [...(labels[1] ?? "").matchAll(/``([^`]+)``/g)].map((m) => m[1] ?? "");
  const named = [...(labels[2] ?? "").matchAll(/``([^`]+)``/g)].map((m) => m[1] ?? "");
  if (sources.length !== named.length) throw new Error("the labels' sentence names unequal lists");
  named.forEach((name, i) =>
    out.push({ name, holds: `the labels of ${sources[i] ?? ""}`, note: null, source: "labels" }),
  );
  // "Where Ensembl gives the labels and the accessions of a database one name, the labels take a name of their own":
  // the database's own name then holds its accessions.
  if (!text.includes("the labels and the accessions of a database one name, the labels take a name of their own"))
    throw new Error("no sentence saying that a database's labels take a name of their own");
  sources.forEach((name, i) =>
    out.push({ name, holds: `the accessions of ${name}`, note: `its labels are ${named[i] ?? ""}`, source: "labels" }),
  );
  const display = /\*\*Display names are held under the name of their database's labels\.\*\*(.+?)They are not in/.exec(
    text,
  );
  const point = display?.[1];
  if (point === undefined) throw new Error("no point on display names");
  const sentence = plain(point.split(":")[0] ?? "");
  // Each group of names with what the page says its names are ("(HGNC's projections)", "(UniProt's entry names)").
  for (const { name, group } of groupedNames(point.slice(point.indexOf(":") + 1)))
    out.push({ name, holds: sentence, note: group, source: "display-names" });
  const seen = new Set<string>();
  for (const d of out) {
    if (seen.has(d.name)) throw new Error(`the page of databases describes '${d.name}' twice`);
    seen.add(d.name);
  }
  return out;
}

/** The data sources of docs/authors.rst ("Data Sources"): each row's resources (name and address) and description. */
export function sourcesOf(rst: string): { resources: { name: string; url: string | null }[]; description: string }[] {
  const lines = sectionOf(rst, "Data Sources", "~");
  const rows = listRows(lines);
  const out = rows.slice(1).map(([cell, description]) => {
    const links = [...cell.matchAll(/`([^`<]+?)\s*<([^>]+)>`_/g)].map((m) => ({
      name: (m[1] ?? "").trim(),
      url: m[2] ?? null,
    }));
    // Resources named without an address ("CCDS, Havana and Vega"): the words of the cell outside its links.
    const bare = cell
      .replace(/`[^`]+`_/g, "")
      .split(/,|\band\b/)
      .map((w) => w.trim())
      .filter(Boolean)
      .map((name) => ({ name, url: null as string | null }));
    return { resources: [...links, ...bare], description: plain(description) };
  });
  if (!out.length) throw new Error("'Data Sources' lists no resource");
  return out;
}

/** "with version (default)" and "without": a part of one word that begins with a word of the first part takes that
 *  word's place in it (its asides left out), so that each of "A / B" says what it is in words. */
/** The rows of an RST list-table of two columns: each row's first cell and its second, trimmed. */
function listRows(lines: string[]): Rows {
  const rows: Rows = [];
  for (const line of lines) {
    const first = /^\s{4}\* - (.*)$/.exec(line)?.[1];
    const second = /^\s{6}- (.*)$/.exec(line)?.[1];
    const row = rows[rows.length - 1];
    if (first !== undefined) rows.push([first, ""]);
    else if (second !== undefined && row) row[1] = second.trim();
  }
  return rows;
}

export function completePart(first: string, part: string): string {
  if (part.includes(" ")) return part;
  const words = first.replace(/\s*\([^)]*\)/g, "").split(" ");
  const at = words.findIndex((w) => part.startsWith(w) && part !== w);
  if (at < 0) return part;
  return [...words.slice(0, at), part, ...words.slice(at + 1)].join(" ");
}

/** The names of a list of RST names, each group of them with the words in parentheses that follow the group. */
function groupedNames(text: string): { name: string; group: string | null }[] {
  const out: { name: string; group: string | null }[] = [];
  let pending: string[] = [];
  for (const m of text.matchAll(/``([^`]+)``|\(([^()]*)\)/g)) {
    if (m[1] !== undefined) pending.push(m[1]);
    else {
      for (const name of pending) out.push({ name, group: plain(m[2] ?? "") });
      pending = [];
    }
  }
  for (const name of pending) out.push({ name, group: null });
  return out;
}

/** The phrase of the page of databases that names the symbols of one authority projected onto other organisms' genes
 *  ("the HGNC symbols projected onto the genes of pig, the macaques, ..."): the authority's database and the organisms' words. */
export function projectionsOf(rst: string): { phrase: string; database: string; organisms: string[] }[] {
  const text = rst.replace(/\s+/g, " ");
  return [...text.matchAll(/the (\w+) symbols projected onto the genes of ([a-z ,]+?)(?= were\b| \(|[.;:])/g)].map(
    ([, authority = "", onto = ""]) => ({
      phrase: `the ${authority} symbols projected onto the genes of ${onto}`,
      database: `${authority} Symbol`,
      organisms: onto
        .split(/,\s*|\s+and\s+/)
        .map((w) => w.trim().replace(/^the\s+/, ""))
        .filter(Boolean),
    }),
  );
}

/** A `list-table` of a section: its rows of cells (the header row first), each cell one line of text. */
function listTableOf(lines: string[]): string[][] {
  const start = lines.findIndex((l) => l.trim().startsWith(".. list-table::"));
  if (start < 0) throw new Error("the section has no list table");
  const rows: string[][] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    // A row's first cell may be empty (a header row over the rows' names): "* -" alone.
    const row = /^\s+\* -(?: (.*))?$/.exec(line);
    const cell = /^\s+-(?: (.*))?$/.exec(line);
    if (row) rows.push([row[1] ?? ""]);
    else if (cell) rows[rows.length - 1]?.push(cell[1] ?? "");
    else if (line.trim() && !line.trim().startsWith(":") && rows.length) {
      const last = rows[rows.length - 1] ?? [];
      last[last.length - 1] = `${last[last.length - 1] ?? ""} ${line.trim()}`;
    }
  }
  return rows.map((cells) => cells.map((c) => plain(c)));
}

/** The version the documentation describes and the day it was released: the first entry of the page of changes
 *  ("0.2.0 (2026-12-17)" over its underline). */
export function releaseOf(changes: string): { version: string; date: string } {
  const found = /^(\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\n-{3,}$/m.exec(changes);
  if (!found) throw new Error("docs/changes.rst opens with no version and its day");
  return { version: found[1] ?? "", date: found[2] ?? "" };
}

/** The organisms IDTrack supports, in the order of the table "Supported organisms": each one's own name (the first of
 *  its names, `homo_sapiens`), its common name as the table writes it, and the first and the last release of the graph
 *  that the package fetches for it by name (its catalogue of released graphs). An organism without a released graph is
 *  one the package supports and has none to fetch: it carries none. */
export function supportedOrganisms(
  organisms: string,
  catalogue: string,
): { organism: string; name: string; graph: { first: number; last: number } | null }[] {
  const { graphs } = JSON.parse(catalogue) as {
    graphs: { organism: string; first_release: number; snapshot_release: number }[];
  };
  const [, ...rows] = listTableOf(sectionOf(organisms, "Supported organisms", "-"));
  const supported = rows.map(([name = "", identifiers = ""]) => {
    const organism = /"([a-z_]+)"/.exec(identifiers)?.[1];
    if (!name || organism === undefined) throw new Error(`a row of "Supported organisms" names no organism: '${name}'`);
    const held = graphs.find((g) => g.organism === organism);
    return { organism, name, graph: held ? { first: held.first_release, last: held.snapshot_release } : null };
  });
  if (!supported.length) throw new Error('"Supported organisms" lists none');
  return supported;
}

/** The states a search visits by default at most: the default `budget_states` that the section of docs/limitations.rst
 *  labelled `limitation-budget` states. */
export function searchBudgetOf(rst: string): number {
  const at = rst.indexOf("\n.. _limitation-budget:\n");
  if (at < 0) throw new Error("docs/limitations.rst has no section labelled 'limitation-budget'");
  const budget = /``budget_states``:\s*([\d,]+)\s+search\s+states\s+by\s+default/.exec(rst.slice(at))?.[1];
  if (budget === undefined) throw new Error("the section labelled 'limitation-budget' states no default budget_states");
  return Number(budget.replace(/,/g, ""));
}

const argument = (name: string): string | null => {
  const at = process.argv.indexOf(name);
  return at < 0 ? null : (process.argv[at + 1] ?? null);
};

async function main() {
  const commit = pinnedCommit(await readFile(lockUrl, "utf8"));
  const from = argument("--from");
  const previous = JSON.parse(await readFile(target, "utf8").catch(() => "{}")) as {
    commit?: string;
    docsCommit?: string;
  };
  // The documentation commit named, else the one the file names while the pin is the same, else the pin itself.
  const docsCommit = argument("--docs-commit") ?? (previous.commit === commit ? previous.docsCommit : null) ?? commit;
  if (!/^[0-9a-f]{40}$/.test(docsCommit)) throw new Error(`name the documentation commit in full: '${docsCommit}'`);
  const other = (await changedPaths(from, commit, docsCommit)).filter((path) => !isDocumentation(path));
  if (other.length)
    throw new Error(
      `idtrack ${docsCommit.slice(0, 12)} changes more than documentation since ${commit.slice(0, 12)}: ${other.join(", ")}`,
    );
  const read = from
    ? (path: string) =>
        Promise.resolve(execFileSync("git", ["-C", from, "show", `${docsCommit}:${path}`], { encoding: "utf8" }))
    : async (path: string) => {
        const raw = `https://raw.githubusercontent.com/theislab/idtrack/${docsCommit}/${path}`;
        const response = await fetch(raw);
        if (!response.ok) throw new Error(`${raw}: ${response.status}`);
        return response.text();
      };
  const blob = (path: string, anchor: string) =>
    `${REPOSITORY}/blob/${docsCommit}/${path}${anchor ? `#${anchor}` : ""}`;
  const authors = await read("docs/authors.rst");
  const databases = await read("docs/databases.rst");
  const concepts = await read("docs/concepts.rst");
  const limitations = await read("docs/limitations.rst");
  const organisms = await read("docs/organisms.rst");
  // The titles cross-references show, from every page read and the page of reading (whose sections they name).
  for (const page of [authors, databases, concepts, limitations, await read("docs/reading.rst")]) learnRefTitles(page);
  const document = {
    about: "Generated by scripts/idtrack-docs.ts from idtrack's documentation at the commit: do not edit.",
    commit,
    docsCommit,
    sources: { source: blob("docs/authors.rst", "data-sources"), items: sourcesOf(authors) },
    databases: {
      items: databasesOf(databases),
      projections: projectionsOf(databases),
    },
    searchBudget: { budget: searchBudgetOf(limitations) },
  };
  const files: [string, unknown][] = [
    [target, document],
    [
      smallTarget,
      {
        about:
          "Generated by scripts/idtrack-docs.ts from idtrack's documentation and its catalogue of graphs: do not edit.",
        docsCommit,
        citation: { ...citationOf(authors), source: blob("docs/authors.rst", "citing-idtrack") },
        release: releaseOf(await read("docs/changes.rst")),
        organisms: supportedOrganisms(organisms, await read("idtrack/default_config/released_graphs.json")),
      },
    ],
  ];
  for (const [path, content] of files) {
    const name = `src/generated/${basename(path)}`;
    const text = await format(JSON.stringify(content), { ...(await resolveConfig(path)), filepath: path });
    if (process.argv.includes("--check")) {
      if ((await readFile(path, "utf8").catch(() => "")) !== text) {
        console.error(`${name} is not what idtrack's documentation gives: run \`npm run idtrack-docs\`.`);
        process.exitCode = 1;
      } else console.log(`${name} matches idtrack ${docsCommit.slice(0, 12)}`);
    } else {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text);
      console.log(`wrote ${name} from idtrack ${docsCommit.slice(0, 12)}`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
