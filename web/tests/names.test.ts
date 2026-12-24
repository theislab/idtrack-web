// The rule of scripts/names.ts: IDTrack in the pages' words and the documents, `idtrack` only as code.
import { describe, expect, it } from "vitest";
import { FIELDS, fieldBare, htmlBare, markdownBare, pageBare } from "../scripts/names.ts";

describe("the name in the pages and the documents", () => {
  it("finds the bare name in a page's words and its read attributes, with their lines", () => {
    const page = 'const A = () => (\n  <p title="by idtrack">\n    Converted by idtrack.\n  </p>\n);\n';
    expect(pageBare("a.tsx", page).map((b) => b.line)).toEqual([2, 3]);
  });

  it("leaves code, addresses, joined names and the source's own strings alone", () => {
    const page = [
      "const B = () => (",
      "  <p>",
      "    Run <code>idtrack verify</code>, <Mono>import idtrack</Mono>, `idtrack-web` and idtrack-web,",
      "    https://idtrack.readthedocs.io/ or idtrack.API; IDTrack is the name.",
      "  </p>",
      ");",
      'const key = "idtrack";',
    ].join("\n");
    expect(pageBare("b.tsx", page)).toEqual([]);
  });

  it("reads Markdown's prose only", () => {
    const text = [
      "# IDTrack web app",
      "The web app of idtrack.",
      "```console",
      "$ idtrack build pig 115",
      "```",
      "[IDTrack](https://github.com/theislab/idtrack) and `idtrack`.",
      "> idtrack's own words, quoted.",
    ].join("\n");
    expect(markdownBare("a.md", text).map((b) => b.line)).toEqual([2]);
  });

  it("reads an HTML page's text and read attributes, not its style, scripts or other tags", () => {
    const page = [
      '<meta name="description" content="Gene ids through idtrack." />',
      "<title>IDTrack</title>",
      "<style>.idtrack { color: red }</style>",
      '<a href="https://github.com/theislab/idtrack" class="idtrack">the source</a>',
      "<p>Served by idtrack while it restarts; <code>idtrack</code> is code.</p>",
    ].join("\n");
    expect(htmlBare("a.html", page).map((b) => b.line)).toEqual([1, 5]);
  });

  it("reads a package's description, a manifest's name and every workflow, job and step name", () => {
    expect(
      fieldBare("pyproject.toml", 'name = "idtrack-web-api"\ndescription = "The api of idtrack."', FIELDS.toml),
    ).toHaveLength(1);
    expect(fieldBare("pyproject.toml", 'description = "The web API of IDTrack."', FIELDS.toml)).toEqual([]);
    expect(
      fieldBare("package.json", '  "name": "idtrack-web-frontend",\n  "description": "For idtrack.",', FIELDS.json).map(
        (b) => b.line,
      ),
    ).toEqual([2]);
    const workflow = [
      "name: idtrack checks",
      "jobs:",
      "  api:",
      "    name: the api of IDTrack",
      "    steps:",
      "      - name: test idtrack",
      "      - name: idtrack-web e2e",
    ].join("\n");
    expect(fieldBare("ci.yml", workflow, FIELDS.workflow).map((b) => b.line)).toEqual([1, 6]);
  });
});
