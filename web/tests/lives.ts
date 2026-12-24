// The explained answers and gene pages the tests of the life line are held to: every recorded answer of the five
// organisms, and those the pages draw before anything is asked.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ConversionResult, GeneLife } from "../src/api/types";

const ROOT = join(import.meta.dirname, "fixtures");
const ORGANISMS = ["homo_sapiens", "mus_musculus", "sus_scrofa", "macaca_mulatta", "macaca_fascicularis"];

/** The answers of an organism's examples (scripts/check_examples.py --record). */
const examplesOf = (organism: string) =>
  (
    JSON.parse(
      readFileSync(join(ROOT, "..", "..", "src", "generated", "example_answers", `${organism}.json`), "utf8"),
    ) as { answers: Record<string, ConversionResult> }
  ).answers;

const read = (path: string): unknown => JSON.parse(readFileSync(join(ROOT, path), "utf8"));

export const answers: [string, ConversionResult][] = ORGANISMS.flatMap((organism) =>
  [
    ...readdirSync(join(ROOT, organism))
      .filter((f) => f.startsWith("convert_") && f.endsWith(".json"))
      .map((f): [string, ConversionResult] => [`${organism}/${f}`, read(`${organism}/${f}`) as ConversionResult]),
    ...Object.entries(examplesOf(organism)).map(([key, result]): [string, ConversionResult] => [
      `${organism}/example ${key}`,
      result,
    ]),
  ].filter(([, r]) => Boolean(r.path)),
);

export function answer(name: string): ConversionResult {
  const found = answers.find(([f]) => f === `homo_sapiens/convert_${name}.json`);
  if (!found) throw new Error(`no recorded answer ${name}`);
  return found[1];
}

export const genePage = read("gene_life_cut.json") as GeneLife;
