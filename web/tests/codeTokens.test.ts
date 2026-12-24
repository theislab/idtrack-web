// The code view's reading of a program by kind: the text exactly, each kind where it is.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pythonFloat } from "../src/lib/numbers";
import { codeTokens, type CodeLanguage } from "../src/lib/codeTokens";

const kinds = (code: string, language: CodeLanguage) =>
  codeTokens(code, language)
    .filter((t) => t.kind !== "plain")
    .map((t) => `${t.kind}:${t.text}`);

/** A client the API serves, as it is written (the page shows programs of the same two languages). */
const client = (file: string) =>
  readFileSync(join(import.meta.dirname, "../../api/idtrack_web_api/clients", file), "utf8");

describe("code read by kind", () => {
  it("gives back the text exactly, for every language and whole programs", () => {
    const texts: [string, CodeLanguage][] = [
      [client("idtrack_list.py"), "python"],
      [client("idtrack_list.R"), "r"],
      ['{"a": [1, 2.5e3, true, null], "b": "c\\"d"}', "json"],
      ["curl -sS 'http://x/api/v1?a=1#b' \\\n  -H 'Accept: application/json'", "bash"],
      ['const a = `x ${y}`; // done\nif (!r.ok) throw new Error("no");', "javascript"],
    ];
    for (const [text, language] of texts) {
      expect(
        codeTokens(text, language)
          .map((t) => t.text)
          .join(""),
      ).toBe(text);
    }
    expect(pythonFloat(1)).toBe("1.0"); // the page's numbers are untouched by the code view
  });

  it("sets comments, strings, numbers, words and literals apart", () => {
    expect(kinds('x = f"{a}" + 3  # a "note"\nif x is None: pass', "python")).toEqual([
      'string:f"{a}"',
      "number:3",
      'comment:# a "note"',
      "keyword:if",
      "keyword:is",
      "literal:None",
      "keyword:pass",
    ]);
    expect(kinds("x <- TRUE # yes", "r")).toEqual(["literal:TRUE", "comment:# yes"]);
    expect(kinds("curl -sS 'http://h/#x' -H 'A: b'", "bash")).toEqual([
      "keyword:curl",
      "keyword:-sS",
      "string:'http://h/#x'",
      "keyword:-H",
      "string:'A: b'",
    ]);
    expect(kinds("a1 = b2", "python")).toEqual([]); // a number inside a name is the name's
    expect(kinds("pip install idtrack==0.2.0", "bash")).toEqual(["number:0.2.0"]); // a version is one number
  });
});
