// The reader of the documentation's texts (src/docs/*.md): the small part of Markdown they use and the directives of
// DESIGN.md, "The documentation", into the data the pages draw (src/lib/docs/types.ts). It is strict: a construct it
// does not know, a hard-wrapped paragraph or a mark left open is a fault with the file and the line, so that nothing a
// text says is lost or drawn as it was not meant.
import type { Shown } from "../../src/lib/api/cut.ts";
import type { ApiRequest } from "../../src/lib/api/request.ts";
import { typeset } from "../../src/lib/typeset.ts";
import type {
  DocBlock,
  DocInline,
  DocList,
  DocName,
  DocNames,
  DocRequest,
  DocSection,
} from "../../src/lib/docs/types.ts";

/** What a text may refer to, given by the caller. */
export interface Context {
  /** The page's address, which a link to a place of the same page (`#codes`) is written out with. */
  path: string;
  /** What a drawing needs of the graph an organism's recorded answers come from. */
  graph: (organism: string) => unknown;
  /** The place of a term of the glossary (`[[contested]]`), or null where the glossary has none of that name. */
  term: (name: string) => string | null;
  /** A bound's value as recorded (`{limit:batch_max}`), or null where the server has none of that name. */
  limit: (name: string) => string | null;
  /** The recorded answer of an example's request, or undefined where none is recorded. */
  answer: (request: DocRequest) => unknown;
  /** The recorded answer of a name a text draws, or undefined where none is recorded. */
  named: (name: DocName) => unknown;
  /** A list of the site's examples by its key, or null where there is none. */
  list: (key: string) => DocList | null;
  /** The recorded date of such a list, or undefined where none is recorded. */
  dating: (list: DocList) => unknown;
  /** The recorded answer of a few names, or of two lists of them, or undefined where none is recorded. */
  converted: (list: DocNames) => unknown;
  joined: (a: DocNames, b: DocNames) => unknown;
  /** An endpoint of the API by its method and its path as the document writes it: its name there and its parameters. */
  endpoint: (method: string, path: string) => { operation: string; parameters: string[] } | null;
  /** The recorded answer of a request of the API, cut to `shows`, or undefined where none is recorded. */
  shown: (request: ApiRequest, shows: string[]) => Shown | undefined;
  /** The blocks of a directive that stands alone on its line (`{codes:notes}`), or null where there is none. */
  directive: (name: string, argument: string) => DocBlock[] | null;
}

/** What the texts state in words of a conversion or of a list's date (the fence `facts`), for a server to confirm. */
export type Fact =
  | {
      kind: "conversion";
      request: DocRequest;
      status: string;
      /** The answer's genes, their ids without version; empty: not stated. */
      genes: string[];
      /** Codes the answer also holds: of its notes, its change, its route, what decided it. */
      codes: string[];
    }
  | { kind: "date"; identifiers: string[]; written: string | null; first: number; last: number; dated: boolean };

export interface Text {
  lede: DocInline[];
  figure?: DocBlock;
  sections: DocSection[];
  facts: Fact[];
  /** The other words a reader uses for the page (`""`) and for its sections and their parts (each by its place). */
  also: Record<string, string>;
}

const LANGUAGES = { bash: "Shell", python: "Python", r: "R", json: "JSON" } as const;
type Language = keyof typeof LANGUAGES;
const isLanguage = (name: string): name is Language => name in LANGUAGES;

/** The characters that begin a mark: any other character of a line is a word's. */
const MARK = /[`*[\]{}<>\\]/;

const HEAD = /^(#{2,3}) (.+?) \{#([a-z0-9][a-z0-9-]*)\}$/;
const DIRECTIVE = /^\{([a-z]+)(?::([a-z0-9_.-]+))?\}$/;
/** The line under a heading, or under a page's lede, that says what else a reader calls it (`readAlso`). */
const ALSO = /^also: (.*)$/;
const TERM = /^\*\*([^*]+)\*\* \{#([a-z0-9][a-z0-9-]*)\}: (.+)$/;
/** An address a link may lead to: a page of the site, a place of the same page, a page of the Python package's
 *  documentation (`idtrack:joining.html`, `idtrack:` its first), or another site's. */
const TARGET = /^(?:\/[^\s/]?[^\s]*|#[a-z0-9-]+|idtrack:[^\s]*|https:\/\/\S+)$/;

/** The parts between the bars of a table's row (`\|` is a bar of the text, and `[[tie|Ties]]` holds its own). */
const cellsOf = (line: string) =>
  line
    .slice(1, -1)
    .split(/(?<!\\)\|(?![^[\]]*\]\])/)
    .map((c) => c.trim().replaceAll("\\|", "|"));

/** The other words of a place as written (phrases between commas), or null where they are not such a line. */
export function readAlso(written: string): string | null {
  const phrases = written.split(", ");
  const whole = phrases.every((phrase) => /^[^\s,](?:[^,]*[^\s,.])?$/.test(phrase));
  return whole && new Set(phrases).size === phrases.length ? written : null;
}

/** One text being read: its lines, the line at hand, and what the page has met so far. */
class Reader {
  readonly facts: Fact[] = [];
  readonly also: Record<string, string> = {};
  private readonly file: string;
  private readonly context: Context;
  private readonly lines: string[];
  private readonly ids = new Set<string>();
  private readonly terms = new Set<string>();
  private at = 0;

  constructor(file: string, text: string, context: Context) {
    this.file = file;
    this.context = context;
    this.lines = text.split("\n");
  }

  fail(message: string, line = this.at): never {
    throw new Error(`${this.file}:${String(line + 1)}: ${message}`);
  }

  private get line(): string {
    return this.lines[this.at] ?? "";
  }

  private get done(): boolean {
    return this.at >= this.lines.length;
  }

  /** A place of the page, named once. */
  private place(id: string): string {
    if (this.ids.has(id)) this.fail(`the place #${id} is named twice`);
    this.ids.add(id);
    return id;
  }

  /** The other words of the place just named, where the next line gives them: the search finds it by them, and no page
   *  shows them. */
  private otherWords(id: string, line = this.line): void {
    const written = ALSO.exec(line)?.[1];
    if (written === undefined) return;
    const words = readAlso(written);
    if (words === null) this.fail("the other words of a place are `also: ` and phrases between commas, each once");
    this.also[id] = words;
    this.at += 1;
  }

  /** The whole text: its lede (one paragraph), a drawing of what it speaks of where it has one, then its sections. */
  read(): Text {
    this.skipBlank();
    if (this.line === "" || this.line.startsWith("#")) this.fail("a page begins with its lede, one paragraph");
    const lede = this.inline(this.paragraph());
    this.otherWords("");
    this.skipBlank();
    const figure = this.line.startsWith("```") ? this.figure() : null;
    const sections: DocSection[] = [];
    this.skipBlank();
    while (!this.done) {
      const head = HEAD.exec(this.line);
      if (!head?.[2] || !head[3] || head[1] !== "##") this.fail("a section begins with `## Title {#place}`");
      const section = { id: this.place(head[3]), title: this.title(head[2]) };
      this.at += 1;
      this.otherWords(section.id);
      sections.push({ ...section, blocks: this.blocks() });
    }
    if (!sections.length) this.fail("a page has sections");
    return { lede, ...(figure && { figure }), sections, facts: this.facts, also: this.also };
  }

  /** The one block that may stand between the lede and the first section. */
  private figure(): DocBlock {
    const from = this.at;
    const [block] = this.fence();
    if (block?.kind !== "answer" && block?.kind !== "named" && block?.kind !== "dated")
      this.fail("under the lede stands a drawing (example, named or dated) or nothing", from);
    return block;
  }

  private skipBlank(): void {
    while (!this.done && this.line.trim() === "") this.at += 1;
  }

  /** The blocks up to the next section. */
  private blocks(): DocBlock[] {
    const blocks: DocBlock[] = [];
    this.skipBlank();
    while (!this.done && !this.line.startsWith("## ")) {
      for (const block of this.block()) {
        const last = blocks[blocks.length - 1];
        // One piece of code in several languages is written as fences one after another.
        if (block.kind === "code" && last?.kind === "code" && !last.samples.some((s) => s.language === "json")) {
          const sample = block.samples[0];
          if (sample && !last.samples.some((s) => s.language === sample.language)) {
            last.samples.push(sample);
            continue;
          }
        }
        blocks.push(block);
      }
      this.skipBlank();
    }
    if (!blocks.length) this.fail("a section says something");
    return blocks;
  }

  private block(): DocBlock[] {
    const line = this.line;
    if (line.startsWith("### ")) return [this.heading(line)];
    if (line.startsWith("```")) return this.fence();
    if (line.startsWith("> ") || line === ">") return [this.note()];
    if (line.startsWith("|")) return [this.table()];
    if (/^(?:- |\d+\. )/.test(line)) return [this.list()];
    const directive = DIRECTIVE.exec(line);
    if (directive?.[1] && directive[1] !== "limit") return this.directive(directive[1], directive[2] ?? "");
    if (ALSO.test(line)) this.fail("the line `also: ` stands right under a heading or a page's lede");
    if (/^(?:#|\s|[*+] |---|===|!\[|<)/.test(line)) this.fail(`not a construct of these texts: ${line}`);
    return [{ kind: "text", content: this.inline(this.paragraph()) }];
  }

  /** A paragraph is one line: lines are never hard-wrapped. */
  private paragraph(): string {
    const line = this.line;
    this.at += 1;
    if (!this.done && this.line.trim() !== "" && !/^(?:```|- |\d+\. |> |\||#|also: )/.test(this.line)) {
      this.fail("a paragraph is one line");
    }
    return line;
  }

  private heading(line: string): DocBlock {
    const head = HEAD.exec(line);
    if (!head?.[2] || !head[3]) this.fail("a heading is `### Title {#place}`");
    const block = { kind: "heading" as const, id: this.place(head[3]), title: this.title(head[2]) };
    this.at += 1;
    this.otherWords(block.id);
    return block;
  }

  /** The words of a heading, which stand in the contents, the search and the browser's tab too: words alone. */
  private title(words: string): string {
    if (MARK.test(words)) this.fail("a heading is plain words, without a mark");
    return typeset(words);
  }

  private directive(name: string, argument: string): DocBlock[] {
    const blocks = this.context.directive(name, argument);
    if (!blocks) this.fail(`no directive {${name}${argument ? `:${argument}` : ""}}`);
    for (const block of blocks) {
      if (block.kind === "table") for (const row of block.rows) if (row.id !== undefined) this.place(row.id);
    }
    this.at += 1;
    return blocks;
  }

  private note(): DocBlock {
    const blocks: DocBlock[] = [];
    while (!this.done && (this.line.startsWith("> ") || this.line === ">")) {
      const text = this.line.slice(2);
      if (text) blocks.push({ kind: "text", content: this.inline(text) });
      this.at += 1;
    }
    return { kind: "note", blocks };
  }

  private list(): DocBlock {
    const ordered = !this.line.startsWith("- ");
    const mark = ordered ? /^\d+\. / : /^- /;
    const items: string[] = [];
    const lines: number[] = [];
    while (!this.done && mark.test(this.line)) {
      items.push(this.line.replace(mark, ""));
      lines.push(this.at);
      this.at += 1;
      // A word of the glossary has its other words under it.
      const term = TERM.exec(items[items.length - 1] ?? "")?.[2];
      if (term !== undefined && this.line.startsWith("  also: ")) this.otherWords(term, this.line.trimStart());
    }
    if (!this.done && this.line.trim() !== "")
      this.fail("an item of a list is one line, and a blank line ends the list");
    const terms = items.map((item) => TERM.exec(item));
    if (terms.some((t) => t !== null)) {
      return {
        kind: "terms",
        items: terms.map((t, i) => {
          if (!t?.[1] || !t[2] || !t[3])
            this.fail("every item of a list of terms is `- **Term** {#place}: ...`", lines[i]);
          // The meaning stands beside its word as a sentence of its own.
          const meaning = t[3].charAt(0).toUpperCase() + t[3].slice(1);
          return { id: this.place(t[2]), term: typeset(t[1]), content: this.inline(meaning, lines[i]) };
        }),
      };
    }
    return { kind: "list", ordered, items: items.map((item, i) => this.inline(item, lines[i])) };
  }

  private table(): DocBlock {
    const from = this.at;
    const rows: string[][] = [];
    while (!this.done && this.line.startsWith("|")) {
      if (!this.line.endsWith("|")) this.fail("a table's row ends with a bar");
      rows.push(cellsOf(this.line));
      this.at += 1;
    }
    const [head, rule, ...body] = rows;
    if (!head || !rule?.every((c) => c === "---") || !body.length)
      this.fail("a table is a head, a rule and rows", from);
    return {
      kind: "table",
      head: head.map(typeset),
      rows: body.map((cells, i) => {
        const line = from + 2 + i;
        if (cells.length !== head.length) this.fail(`a row of ${String(head.length)} cells`, line);
        const place = / \{#([a-z0-9][a-z0-9-]*)\}$/.exec(cells[0] ?? "");
        const first = place ? (cells[0] ?? "").slice(0, place.index) : (cells[0] ?? "");
        return {
          ...(place?.[1] === undefined ? {} : { id: this.place(place[1]) }),
          cells: [first, ...cells.slice(1)].map((c) => this.inline(c, line)),
        };
      }),
    };
  }

  private fence(): DocBlock[] {
    const from = this.at;
    const name = this.line.slice(3).trim();
    const body: string[] = [];
    this.at += 1;
    while (!this.done && this.line !== "```") {
      body.push(this.line);
      this.at += 1;
    }
    if (this.done) this.fail("a fence left open", from);
    this.at += 1;
    if (name === "facts") {
      this.facts.push(...body.map((line, i) => this.fact(line, from + 1 + i)));
      return [];
    }
    if (name === "example") return [this.example(body, from)];
    if (name === "named") return [this.named(body, from)];
    if (name === "dated") return [this.dated(body, from)];
    if (name === "converted") return [this.converted(body, from)];
    if (name === "joined") return [this.joined(body, from)];
    if (name === "rings") return [this.rings(body, from)];
    if (name === "request") return [this.call(body, from)];
    if (!isLanguage(name))
      this.fail(
        `a fence of ${Object.keys(LANGUAGES).join(", ")}, example, named, dated, converted, joined, rings, request or facts`,
        from,
      );
    const text = body.join("\n");
    // A shell sample that is one request is named for what sends it, as the API's page names it.
    const label = name === "bash" && text.startsWith("curl ") ? "curl" : LANGUAGES[name];
    return [{ kind: "code", samples: [{ language: name, label, text }] }];
  }

  /** `GNB2L1 from 84 to 116 as RefSeq_mRNA`: the request, in the words of the form. */
  private request(words: string, line: number): DocRequest {
    const [identifier, ...rest] = words.split(/\s+/);
    if (!identifier) this.fail("a request begins with its identifier", line);
    const request: DocRequest = { organism: "homo_sapiens", identifier };
    for (let i = 0; i < rest.length; i += 2) {
      const value = rest[i + 1];
      if (value === undefined) this.fail(`'${rest[i] ?? ""}' names nothing`, line);
      if (rest[i] === "from") request.from_release = value;
      else if (rest[i] === "to") request.to_release = value;
      else if (rest[i] === "as") request.to_database = value;
      else this.fail(`a request is '<identifier> [from <release>] [to <release>] [as <database>]'`, line);
    }
    return request;
  }

  /** `MEG8 from 74-75: converted ENSG00000258399, contested`: a request, its status, its genes and further codes; or
   *  `list A B C written 2012: 49-69 undated`: a list, when it was written, its range and whether that is a date. */
  private fact(line: string, at: number): Fact {
    const list = /^list (.+?)(?: written (\d{4}(?:-\d{2})?))?: (\d+)-(\d+) (dated|undated)$/.exec(line);
    if (list?.[1]) {
      return {
        kind: "date",
        identifiers: list[1].split(" "),
        written: list[2] ?? null,
        first: Number(list[3]),
        last: Number(list[4]),
        dated: list[5] === "dated",
      };
    }
    const parts = /^(.+?): ([a-z_]+)((?: ENSG\d+)*)(?:, ([a-z_ ,]+))?$/.exec(line);
    if (!parts?.[1] || !parts[2]) this.fail("a fact is '<request>: <status> [<gene> ...][, <code>, ...]'", at);
    return {
      kind: "conversion",
      request: this.request(parts[1], at),
      status: parts[2],
      genes: (parts[3] ?? "").split(" ").filter(Boolean),
      codes: (parts[4] ?? "").split(/,\s*/).filter(Boolean),
    };
  }

  /** The fence `example`: a line of the request, then a line of what the drawing shows. */
  private example(body: string[], from: number): DocBlock {
    const [words, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (words === undefined || caption === undefined || more.length) {
      this.fail("an example is its request and its caption, a line each", from);
    }
    const request = this.request(words, from + 1);
    const recorded = this.context.answer(request);
    if (recorded === undefined) {
      this.fail(
        `no answer is recorded of '${requestKey(request)}': npm run docs:answers -- --server <address>`,
        from + 1,
      );
    }
    const graph = this.context.graph(request.organism);
    return { kind: "answer", request, caption: this.inline(caption, from + 2), graph, recorded };
  }

  /** The fence `named`: a name, then in a line what the drawing of the genes it has named says. */
  private named(body: string[], from: number): DocBlock {
    const [written, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (written === undefined || caption === undefined || more.length) {
      this.fail("a name drawn is the name and its caption, a line each", from);
    }
    const name: DocName = { organism: "homo_sapiens", name: written };
    const recorded = this.context.named(name);
    if (recorded === undefined) {
      this.fail(`no answer is recorded of '${written}': npm run docs:answers -- --server <address>`, from + 1);
    }
    const graph = this.context.graph(name.organism);
    return { kind: "named", name, caption: this.inline(caption, from + 2), graph, recorded };
  }

  /** The fence `dated`: the key of a list of the site's examples, then a line of what the drawing of its date shows. */
  private dated(body: string[], from: number): DocBlock {
    const [key, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (key === undefined || caption === undefined || more.length) {
      this.fail("a dated list is its key and its caption, a line each", from);
    }
    const list = this.context.list(key) ?? this.fail(`the site has no example list '${key}'`, from + 1);
    const recorded = this.context.dating(list);
    if (recorded === undefined) {
      this.fail(`no date is recorded of '${key}': npm run docs:answers -- --server <address>`, from + 1);
    }
    const graph = this.context.graph(list.organism);
    return { kind: "dated", list, caption: this.inline(caption, from + 2), graph, recorded };
  }

  /** `GNB2L1 SELT from 75`: names, and the release they are read at. */
  private names(line: string, at: number): DocNames {
    const written = /^(\S+(?: \S+)*) from (\d+)$/.exec(line);
    if (!written?.[1]) this.fail("names drawn are 'A B C from <release>'", at);
    return { organism: "homo_sapiens", identifiers: written[1].split(" "), from_release: Number(written[2]) };
  }

  /** The fence `converted`: names and their release, then a line of what the drawing of their answers shows. */
  private converted(body: string[], from: number): DocBlock {
    const [names, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (names === undefined || caption === undefined || more.length) {
      this.fail("names converted are the names with their release and a caption, a line each", from);
    }
    const list = this.names(names, from + 1);
    const recorded = this.context.converted(list);
    if (recorded === undefined) {
      this.fail(`no answer is recorded of '${names}': npm run docs:answers -- --server <address>`, from + 1);
    }
    const graph = this.context.graph(list.organism);
    return { kind: "converted", list, caption: this.inline(caption, from + 2), graph, recorded };
  }

  /** The fence `joined`: the names of list A and of list B, each with its release, then what the drawing shows. */
  private joined(body: string[], from: number): DocBlock {
    const [one, other, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (one === undefined || other === undefined || caption === undefined || more.length) {
      this.fail("two lists joined are the names of each with their release and a caption, a line each", from);
    }
    const [a, b] = [this.names(one, from + 1), this.names(other, from + 2)];
    const recorded = this.context.joined(a, b);
    if (recorded === undefined) {
      this.fail(`no join is recorded of these lists: npm run docs:answers -- --server <address>`, from + 1);
    }
    const graph = this.context.graph(a.organism);
    return { kind: "joined", a, b, caption: this.inline(caption, from + 3), graph, recorded };
  }

  /** The fence `rings`: an organism, then in a line what its rings show. */
  private rings(body: string[], from: number): DocBlock {
    const [organism, caption, ...more] = body.filter((l) => l.trim() !== "");
    if (organism === undefined || caption === undefined || more.length) {
      this.fail("the rings are an organism and a caption, a line each", from);
    }
    return { kind: "rings", organism, caption: this.inline(caption, from + 2) };
  }

  /** The fence `request`: a request of the API as a line of its method and path, then a line for each value
   *  (`from_release: 84`), its body (`list: A B C`, `file: A B C` where the code reads it from a file, or `json: {...}`)
   *  and what of its answer is shown (`shows: status, candidates.0.target`; the columns of a table). */
  private call(body: string[], from: number): DocBlock {
    const [line = "", ...rest] = body;
    const [, method = "", path = ""] = /^(GET|POST) (\/\S+)$/.exec(line) ?? [];
    const endpoint = this.context.endpoint(method, `/api/v1${path}`);
    if (!endpoint) this.fail(`no endpoint '${line}'`, from + 1);
    const values: Record<string, string> = {};
    let sent: ApiRequest["body"] = null;
    let shows: string[] = [];
    rest.forEach((given, i) => {
      const [, name = "", value = ""] = /^([a-z_]+): (.+)$/.exec(given) ?? [];
      if (name === "shows") shows = value.split(/,\s*/);
      else if (name === "json") sent = { kind: "json", text: JSON.stringify(JSON.parse(value)) };
      else if (name === "list" || name === "file")
        sent = { kind: "list", names: value.split(" "), ...(name === "file" ? { file: true as const } : {}) };
      else if (endpoint.parameters.includes(name)) values[name] = value;
      else this.fail(`'${given}' names no parameter of ${line}`, from + 2 + i);
    });
    if (!shows.length) this.fail("a request says what of its answer it shows (`shows: ...`)", from);
    const request = { operation: endpoint.operation, method, path: `/api/v1${path}`, values, body: sent };
    const shown = this.context.shown(request, shows);
    if (shown === undefined) {
      this.fail(`no answer is recorded of '${line}': npm run docs:answers -- --server <address>`, from + 1);
    }
    return { kind: "request", request, shown };
  }

  /** A line's words and marks. */
  inline(text: string, line = this.at - 1): DocInline[] {
    const out: DocInline[] = [];
    let plain = "";
    let rest = typeset(text);
    const push = (piece: DocInline, length: number) => {
      if (plain) out.push(plain);
      plain = "";
      out.push(piece);
      rest = rest.slice(length);
    };
    while (rest) {
      const next = rest.search(MARK);
      if (next !== 0) {
        plain += next < 0 ? rest : rest.slice(0, next);
        rest = next < 0 ? "" : rest.slice(next);
        continue;
      }
      let m: RegExpExecArray | null;
      if ((m = /^\\([`*[\]{}<>|\\])/.exec(rest))) {
        plain += m[1] ?? "";
        rest = rest.slice(m[0].length);
      } else if ((m = /^`([^`]+)`/.exec(rest))) push({ kind: "code", text: m[1] ?? "" }, m[0].length);
      else if ((m = /^\*\*([^*]+)\*\*/.exec(rest))) {
        push({ kind: "strong", content: this.inline(m[1] ?? "", line) }, m[0].length);
      } else if ((m = /^\*([^*]+)\*/.exec(rest))) {
        push({ kind: "em", content: this.inline(m[1] ?? "", line) }, m[0].length);
      } else if ((m = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(rest))) {
        push(this.term(m[1] ?? "", m[2] ?? m[1] ?? "", line), m[0].length);
      } else if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest))) {
        const to = m[2] ?? "";
        if (!TARGET.test(to))
          this.fail(`a link leads to /a/page, #a-place, idtrack:page.html or https://...: ${to}`, line);
        push(
          {
            kind: "link",
            to: to.startsWith("#") ? `${this.context.path}${to}` : to,
            content: this.inline(m[1] ?? "", line),
          },
          m[0].length,
        );
      } else if ((m = /^\{limit:([a-z_]+)\}/.exec(rest))) {
        const recorded = this.context.limit(m[1] ?? "");
        if (recorded === null) this.fail(`no bound '${m[1] ?? ""}'`, line);
        push({ kind: "limit", name: m[1] ?? "", recorded }, m[0].length);
      } else this.fail(`a mark that is not closed or not known: ${rest.slice(0, 24)}`, line);
    }
    if (plain) out.push(plain);
    return out;
  }

  /** A word of the glossary, a link where a page first uses it. */
  private term(name: string, words: string, line: number): DocInline {
    const id = this.context.term(name);
    if (id === null) this.fail(`the glossary has no '${name}'`, line);
    if (this.terms.has(id)) this.fail(`'${name}' is a link once a page, where it is first used`, line);
    this.terms.add(id);
    return { kind: "link", to: `/docs/glossary#${id}`, content: [words], term: true };
  }
}

/** The words that name a request: its recorded answer's key. */
export function requestKey(request: DocRequest): string {
  const { organism, identifier, from_release: from, to_release: to, to_database: as } = request;
  return [organism, identifier, from ? `from ${from}` : "", to ? `to ${to}` : "", as ? `as ${as}` : ""]
    .filter(Boolean)
    .join(" ");
}

/** A page's text read. Throws on the first fault, naming the file and the line. */
export function parseText(file: string, text: string, context: Context): Text {
  return new Reader(file, text, context).read();
}

/** The words that name names with their release, and two lists of them: the recorded answers' keys. */
export const namesKey = ({ identifiers, from_release }: DocNames): string =>
  `${identifiers.join(" ")} from ${String(from_release)}`;
export const pairKey = (a: DocNames, b: DocNames): string => `${namesKey(a)} | ${namesKey(b)}`;
