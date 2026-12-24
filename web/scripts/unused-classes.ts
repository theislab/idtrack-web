// Fails when a stylesheet of the app styles a class that no code of the app names: a rule left from a part that was
// replaced or removed (no stale code, README "Code"). Every class selector of src/**/*.css is looked for in the code
// (src/**/*.ts, *.tsx and index.html) as a whole word of its strings, never of a comment or of a variable's name; a class
// the code builds from a variable is named by the template it is built in (`load-dot--${state}` names every class that begins with `load-dot--`), so no list of
// exceptions is kept. A custom property (`--name:`) that a stylesheet defines and no `var(--name` of a stylesheet and
// no code reads is stale the same way; one that a stylesheet reads and that no stylesheet defines and no code sets is a
// value nobody gave (the browser then drops the whole declaration in silence).
//
//   node scripts/unused-classes.ts    the classes styled and the properties defined that nothing names, and the
//                                     properties read that nothing defines, by file and line; exit 1 when any
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const root = join(import.meta.dirname, "..");
const src = join(root, "src");

function files(dir: string, keep: (name: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path, keep));
    else if (keep(name)) out.push(path);
  }
  return out;
}

/** The class selectors of a stylesheet with the line each is first styled at (comments and strings left out). */
export function classesOf(css: string): Map<string, number> {
  const found = new Map<string, number>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
  let line = 1;
  let depth = 0;
  let selector = "";
  let selectorLine = 1;
  for (const ch of text) {
    if (ch === "\n") line++;
    if (ch === "{") {
      // A block's head is a selector unless it is an at-rule's (@media, @keyframes, @supports …).
      if (!selector.trim().startsWith("@") && !/^\s*(from|to|\d+%)\s*$/.test(selector)) {
        for (const m of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
          const name = m[1] ?? "";
          if (!found.has(name)) found.set(name, selectorLine);
        }
      }
      depth++;
      selector = "";
      continue;
    }
    if (ch === "}") {
      depth = Math.max(0, depth - 1);
      selector = "";
      continue;
    }
    if (ch === ";") {
      selector = "";
      continue;
    }
    if (!selector.trim()) selectorLine = line;
    selector += ch;
  }
  return found;
}

/** The code as it runs, without its comments. */
function codeOf(path: string): ts.SourceFile {
  const kind = path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, kind);
}

const printer = ts.createPrinter({ removeComments: true });

/** The texts of a module, a line each: its strings and the parts of its templates. */
function stringsOf(source: ts.SourceFile): string {
  const found: string[] = [];
  const read = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) found.push(node.text);
    ts.forEachChild(node, read);
  };
  read(source);
  return found.join("\n");
}

/** The names the code gives: every word of its strings, and the beginnings of the classes it builds. A beginning
 *  is the text glued to a value in a template (`name--${x}`) or a concatenation ("name--" + x) whose value is a class's
 *  last part: a template whose value is a text of its own (`name${open ? " name--open" : ""}`, a sentence) builds no
 *  class from its beginning. */
export function namesOf(code: string, strings = code): { words: Set<string>; prefixes: string[] } {
  const words = new Set(strings.match(/[\w-]+/g) ?? []);
  const prefixes = new Set<string>();
  for (const m of code.matchAll(/([A-Za-z][\w-]*)\$\{(?=([^}]*))/g)) {
    if (opensText(m[2] ?? "")) continue;
    prefixes.add(m[1] ?? "");
  }
  for (const m of code.matchAll(/["'`]([A-Za-z][\w-]*)["'`]\s*\+/g)) prefixes.add(m[1] ?? "");
  return { words, prefixes: [...prefixes].filter((p) => p.length > 2) };
}

/** Whether a template's value holds a literal that begins with anything but a class's character (a text of its own). */
function opensText(value: string): boolean {
  let quote: string | null = null;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i] ?? "";
    if (quote !== null) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      if (!/[\w-]/.test(value[i + 1] ?? "")) return true;
      quote = ch;
    }
  }
  return false;
}

/** A class is built from a beginning when what follows it is one value's text: words joined by single hyphens or underscores (a
 *  state, a kind, a number), never another element or modifier of the class (`__`, `--`). */
export function builtFrom(name: string, prefix: string): boolean {
  return name.startsWith(prefix) && /^[A-Za-z0-9]+([_-][A-Za-z0-9]+)*$/.test(name.slice(prefix.length));
}

export function unusedClasses(): Found[] {
  const modules = files(src, (n) => /\.(ts|tsx)$/.test(n)).map(codeOf);
  const html = readFileSync(join(root, "index.html"), "utf8");
  const { words, prefixes } = namesOf(
    modules.map((m) => printer.printFile(m)).join("\n"),
    [...modules.map(stringsOf), html].join("\n"),
  );
  const out: Found[] = [];
  for (const file of files(src, (n) => n.endsWith(".css")).sort()) {
    for (const [name, line] of classesOf(readFileSync(file, "utf8"))) {
      if (words.has(name) || prefixes.some((p) => builtFrom(name, p))) continue;
      out.push({ file: relative(root, file), line, name });
    }
  }
  return out;
}

interface Found {
  file: string;
  line: number;
  name: string;
}

/** The custom properties a stylesheet defines that no stylesheet reads (`var(--name`) and no code names, and those a
 *  stylesheet reads that no stylesheet defines and no code names. */
export function strayProperties(): { unread: Found[]; undefinedOnes: Found[] } {
  const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const sheets = files(src, (n) => n.endsWith(".css"))
    .sort()
    .map((file) => ({ file, text: plain(readFileSync(file, "utf8")) }));
  const code = [
    ...files(src, (n) => /\.(ts|tsx)$/.test(n)).map((f) => readFileSync(f, "utf8")),
    readFileSync(join(root, "index.html"), "utf8"),
  ].join("\n");
  const inCode = new Set(code.match(/--[A-Za-z][\w-]*/g) ?? []);
  /** Every place a form of a property stands in the stylesheets, the first of each name. */
  const places = (form: RegExp): Found[] => {
    const seen = new Set<string>();
    return sheets.flatMap(({ file, text }) =>
      [...text.matchAll(form)].flatMap((m) => {
        const name = m[1] ?? "";
        if (seen.has(name)) return [];
        seen.add(name);
        return [{ file: relative(root, file), line: text.slice(0, m.index).split("\n").length, name }];
      }),
    );
  };
  const defined = places(/(?<![\w-])(--[\w-]+)\s*:/g);
  const read = places(/var\(\s*(--[\w-]+)/g);
  const without = (all: Found[], others: Found[]) =>
    all.filter(({ name }) => !inCode.has(name) && !others.some((o) => o.name === name));
  return { unread: without(defined, read), undefinedOnes: without(read, defined) };
}

if (import.meta.main) {
  const unused = unusedClasses();
  for (const u of unused) console.log(`${u.file}:${u.line}: .${u.name} is styled but never named in src`);
  console.log(unused.length ? `${unused.length} classes styled and never named` : "every class styled is named");
  const { unread, undefinedOnes } = strayProperties();
  for (const u of unread) console.log(`${u.file}:${u.line}: ${u.name} is defined but never read`);
  for (const u of undefinedOnes) console.log(`${u.file}:${u.line}: ${u.name} is read but nothing defines it`);
  const stray = unread.length + undefinedOnes.length;
  console.log(
    stray
      ? `${stray} properties defined and never read, or read and never defined`
      : "every property is defined and read",
  );
  process.exit(unused.length || stray ? 1 : 0);
}
