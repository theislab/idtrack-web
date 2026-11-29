// @vitest-environment jsdom
// The answer's mark (the filled square of `final`) takes one hue on every figure and in every key (`answerHue`): ink
// where the answer is an Ensembl id, the external hue where it is the id of another database. Method's answer stage
// draws it by that rule, on recorded answers of both kinds.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { answerHue } from "../src/components/figure/glyph";
import { AnswerFigure } from "../src/components/method/AnswerFigure";
import { conversions } from "./fixtures";

afterEach(cleanup);

/** The hues of the answer's marks drawn: the figure's and its key's. */
function finalHues(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".fig-glyph--final")].map(
    (e) => [...e.classList].find((c) => c.startsWith("fig-hue--"))?.slice("fig-hue--".length) ?? "",
  );
}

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

  it("is drawn by that rule on Method's answer stage, in the figure and in its key", () => {
    for (const result of [ensembl, other]) {
      expect(result).toBeDefined();
      if (!result) continue;
      const { container } = render(<AnswerFigure result={result} />);
      const hues = finalHues(container);
      expect(hues.length, result.query_id).toBeGreaterThan(0);
      for (const hue of hues) expect(hue, result.query_id).toBe(answerHue(result.final_database));
      cleanup();
    }
  });
});
