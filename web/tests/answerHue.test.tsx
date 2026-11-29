// @vitest-environment jsdom
// The answer's mark (the filled square of `final`) takes one hue on every figure and in every key (`answerHue`): ink
// where the answer is an Ensembl id, the external hue where it is the id of another database. Method's answer close-up
// is a table and draws no mark of its own (the stage's drawing is the path engine's).
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { answerHue } from "../src/components/figure/glyph";
import { AnswerFigure } from "../src/components/method/AnswerFigure";
import { conversions } from "./fixtures";

afterEach(cleanup);

describe("the answer's mark", () => {
  const answered = conversions()
    .map((c) => c.result)
    .filter((r): r is ConversionResult => r.candidates.some((c) => c.best) && r.path !== null);
  const ensembl = answered.find((r) => answerHue(r.final_database) === "ink");
  const other = answered.find((r) => answerHue(r.final_database) === "external");

  it("is ink for an Ensembl id and the external hue for another database's id", () => {
    expect(answerHue(null)).toBe("ink");
    expect(answerHue("ensembl_gene")).toBe("ink");
    expect(answerHue("HGNC Symbol")).toBe("external");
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
