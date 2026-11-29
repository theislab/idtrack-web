// @vitest-environment jsdom
// The answer's mark (the filled square at the answer) has one rule, the path engine's (lib/path/lineage.ts): in ink
// where the answer is an Ensembl id (the database asked is Ensembl's gene, none, or another of Ensembl's own forms), in
// the external hue where it is the id of another database. Method's answer close-up is a table and draws no mark of its
// own (the stage's drawing is the path engine's).
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { AnswerFigure } from "../src/components/method/AnswerFigure";
import { isEnsembl } from "../src/lib/databases";
import { lineageOf } from "../src/lib/path/lineage";
import { conversions } from "./fixtures";

afterEach(cleanup);

const external = (r: ConversionResult) => r.final_database !== null && !isEnsembl(r.final_database);

describe("the answer's mark", () => {
  const answered = conversions()
    .map((c) => c.result)
    .filter((r): r is ConversionResult => r.candidates.some((c) => c.best) && r.path !== null);
  const ensembl = answered.find((r) => !external(r));
  const other = answered.find(external);

  it("is the engine's answer in ink for an Ensembl id, and its external answer for another database's id", () => {
    let seen = { ink: 0, external: 0 };
    for (const result of answered) {
      const lineage = lineageOf(result);
      if (!lineage) continue;
      const kinds = lineage.knots.map((k) => k.kind).filter((k) => k === "answer" || k === "answer-external");
      for (const kind of kinds) expect(kind, result.query_id).toBe(external(result) ? "answer-external" : "answer");
      if (!kinds.length) continue;
      seen = external(result) ? { ...seen, external: seen.external + 1 } : { ...seen, ink: seen.ink + 1 };
    }
    expect(seen.ink).toBeGreaterThan(0);
    expect(seen.external).toBeGreaterThan(0);
  });

  it("is not drawn again by Method's answer close-up: a table of the best answers, no marks of its own", () => {
    for (const result of [ensembl, other]) {
      expect(result).toBeDefined();
      if (!result) continue;
      const { container } = render(<AnswerFigure result={result} href={null} />);
      expect(container.querySelectorAll("svg").length, result.query_id).toBe(0);
      for (const c of result.candidates.filter((x) => x.best).slice(0, 12))
        expect(container.textContent, result.query_id).toContain(c.target);
      cleanup();
    }
  });
});
