// Another organism's name authority is told apart from this organism's by the graphs' own symbol databases: the same
// rule for a list's target database and for the names beside each gene.
import { expect, test } from "vitest";
import { foreignOf } from "../src/lib/foreignAuthority";

const symbols = new Map([
  ["homo_sapiens", ["HGNC Symbol"]],
  ["mus_musculus", ["MGI Symbol"]],
  ["sus_scrofa", ["VGNC Symbol"]],
]);

test("a database that only another graph names its authority is another organism's names", () => {
  expect(foreignOf(symbols, "mus_musculus", "HGNC Symbol")).toEqual({ of: ["homo_sapiens"], own: ["MGI Symbol"] });
  expect(foreignOf(symbols, "mus_musculus", "MGI Symbol")).toBeNull();
  expect(foreignOf(symbols, "mus_musculus", "UniProtKB Gene Name")).toBeNull();
});
