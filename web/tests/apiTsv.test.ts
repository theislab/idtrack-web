import { describe, expect, it } from "vitest";
import { cutAnswer } from "../src/lib/api/cut";
import { readTsv } from "../src/lib/api/tsv";

const HEAD = "# IDTrack 0.2.0\n# options {}\n";
const TABLE = 'query\tnote\n"# up, padj < 0.05"\t"""x"" is not found"\nTP53\t\n';

describe("the reader of the API's tables", () => {
  it("tells the lines that made a table from the row of an identifier that begins as they do", () => {
    const rows = [
      ["# up, padj < 0.05", '"x" is not found'],
      ["TP53", ""],
    ];
    expect(readTsv(HEAD + TABLE)).toEqual({ made: HEAD.trimEnd().split("\n"), columns: ["query", "note"], rows });
    expect(readTsv(TABLE)).toEqual({ made: [], columns: ["query", "note"], rows });
    // Written without the quotes, the row is still a row: only the first run of such lines stands above the table.
    expect(readTsv(`${HEAD}query\tnote\nTP53\t\n# up\t\n`).rows).toEqual([["TP53", ""], ["# up", ""]]); // prettier-ignore
  });

  it("reads a table without its last line end, a line end in a cell, and an empty text", () => {
    expect(readTsv('a\tb\n1\t"2\n3"').rows).toEqual([["1", "2\n3"]]);
    expect(readTsv("a\tb").columns).toEqual(["a", "b"]);
    expect(readTsv("")).toEqual({ made: [], columns: [], rows: [] });
    expect(readTsv("a\tb\n1\t").rows).toEqual([["1", ""]]);
  });

  it("is what a sample of the guide is cut from", () => {
    const cut = cutAnswer({ type: "text/tab-separated-values; charset=utf-8", text: HEAD + TABLE }, ["query"]);
    expect(cut).toEqual({ kind: "table", columns: ["query"], rows: [["# up, padj < 0.05"], ["TP53"]], of: 2 });
  });
});
