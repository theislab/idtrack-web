// Fails when a stylesheet of the app styles a class that no code of the app names: a rule left from a part that was
// replaced or removed (no stale code, README "Code"). Every class selector of src/**/*.css is looked for in the code
// (src/**/*.ts, *.tsx and index.html) as a whole word; a class the code builds from a variable is named by the
// template it is built in (`load-dot--${state}` names every class that begins with `load-dot--`), so no list of
// exceptions is kept. A custom property (`--name:`) that a stylesheet defines and no `var(--name` of a stylesheet and
// no code reads is stale the same way.
//
//   node scripts/unused-classes.ts    the classes styled and the properties defined that nothing names, by file and
//                                     line; exit 1 when any
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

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

/** The names the code gives: every word that can be a class, and the beginnings of the classes it builds. A beginning
 *  is the text glued to a value in a template (`name--${x}`) or a concatenation ("name--" + x) whose value is a class's
 *  last part: a template whose value is a text of its own (`name${open ? " name--open" : ""}`, a sentence) builds no
 *  class from its beginning. */
export function namesOf(code: string): { words: Set<string>; prefixes: string[] } {
  const words = new Set(code.match(/[\w-]+/g) ?? []);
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

export function unusedClasses(): { file: string; line: number; name: string }[] {
  const code = [
    ...files(src, (n) => /\.(ts|tsx)$/.test(n)).map((f) => readFileSync(f, "utf8")),
    readFileSync(join(root, "index.html"), "utf8"),
  ].join("\n");
  const { words, prefixes } = namesOf(code);
  const out: { file: string; line: number; name: string }[] = [];
  for (const file of files(src, (n) => n.endsWith(".css")).sort()) {
    for (const [name, line] of classesOf(readFileSync(file, "utf8"))) {
      if (words.has(name) || prefixes.some((p) => builtFrom(name, p))) continue;
      out.push({ file: relative(root, file), line, name });
    }
  }
  return out;
}

/** The custom properties a stylesheet defines that no stylesheet reads (`var(--name`) and no code names. */
export function unusedProperties(): { file: string; line: number; name: string }[] {
  const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const sheets = files(src, (n) => n.endsWith(".css"))
    .sort()
    .map((file) => ({ file, text: plain(readFileSync(file, "utf8")) }));
  const code = [
    ...files(src, (n) => /\.(ts|tsx)$/.test(n)).map((f) => readFileSync(f, "utf8")),
    readFileSync(join(root, "index.html"), "utf8"),
  ].join("\n");
  const read = new Set([
    ...sheets.flatMap(({ text }) => [...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] ?? "")),
    ...(code.match(/--[A-Za-z][\w-]*/g) ?? []),
  ]);
  const out: { file: string; line: number; name: string }[] = [];
  const seen = new Set<string>();
  for (const { file, text } of sheets)
    for (const m of text.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) {
      const name = m[1] ?? "";
      if (read.has(name) || seen.has(name)) continue;
      seen.add(name);
      out.push({ file: relative(root, file), line: text.slice(0, m.index).split("\n").length, name });
    }
  return out;
}

if (import.meta.main) {
  const unused = unusedClasses();
  for (const u of unused) console.log(`${u.file}:${u.line}: .${u.name} is styled but never named in src`);
  console.log(unused.length ? `${unused.length} classes styled and never named` : "every class styled is named");
  const properties = unusedProperties();
  for (const u of properties) console.log(`${u.file}:${u.line}: ${u.name} is defined but never read`);
  console.log(
    properties.length ? `${properties.length} properties defined and never read` : "every property defined is read",
  );
  process.exit(unused.length || properties.length ? 1 : 0);
}
