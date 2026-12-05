// @vitest-environment jsdom
// The rules of the answer that a reader checks with the numbers beside them: scores cut, never rounded; an identifier
// not found told what its form is, by the form alone; a tie of genes said as IDTrack says it, gene by gene, and a tie of
// the ids of one gene not drawn as one; the places' drawing with no label in a band of bars. (Each kind of step is
// named by its reason's title on every figure and table: result.test.ts.)
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { ResultView } from "../src/components/ResultView";
import { placeLayout } from "../src/lib/places";
import { notHeldScheme } from "../src/lib/noTarget";
import { shortScore } from "../src/lib/resultWords";
import { readVocabulary, titleOf } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { openTab, resetAddress } from "./disclose";
import { conversions, description, vocabularyResponse, type Recorded } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
afterEach(() => {
  cleanup();
  resetAddress();
});

/** The first recorded conversion that holds a property. */
function first(test: (result: ConversionResult) => boolean): Recorded {
  const found = conversions().find(({ result }) => test(result));
  if (!found) throw new Error("no recorded conversion holds the property");
  return found.entry;
}

const genesOf = (result: ConversionResult) => new Set(result.candidates.filter((c) => c.best).map((c) => c.gene));

function show(recorded: Recorded) {
  const result = JSON.parse(recorded.raw) as ConversionResult;
  const database = (recorded.query["to_database"] as string | undefined) ?? null;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={result}
        raw={recorded.raw}
        description={description(recorded.organism)}
        requestedDatabase={database}
      />
    </VocabularyContext.Provider>,
  );
  return result;
}

describe("scores in a table", () => {
  it("cuts after six significant digits with an ellipsis, never rounds, and keeps the whole value", () => {
    expect(shortScore(0.8019000000000001)).toEqual({ text: "0.8019…", exact: "0.8019000000000001" });
    expect(shortScore(0.7909885957885995)).toEqual({ text: "0.790988…", exact: "0.7909885957885995" });
    expect(shortScore(0.940993)).toEqual({ text: "0.940993", exact: "0.940993" });
    expect(shortScore(1)).toEqual({ text: "1.0", exact: "1.0" });
    expect(shortScore(0.0012345678)).toEqual({ text: "0.00123456…", exact: "0.0012345678" });
  });
});

describe("an identifier not found", () => {
  it("is told the scheme its form is of, by its published form alone", () => {
    expect(notHeldScheme("Q15086")).toBe("uniprot_accession");
    expect(notHeldScheme("A0A024R1R8")).toBe("uniprot_accession");
    expect(notHeldScheme("P04637-2")).toBe("uniprot_isoform");
    expect(notHeldScheme("P53_HUMAN")).toBe("uniprot_entry_name");
    expect(notHeldScheme("URS0000761A87")).toBe("rnacentral");
    for (const other of ["TP53", "ENSG00000141510", "HGNC:11998", "1-Mar", "NM_000546", "MIR21"])
      expect(notHeldScheme(other)).toBeNull();
  });
});

describe("a tie", () => {
  it("of genes of different entry genes is said as IDTrack says it: a tie of its genes, a note for each gene", () => {
    const result = show(
      first(
        (r) => r.decided_by === "tie" && genesOf(r).size > 1 && new Set(r.candidates.map((c) => c.entry_gene)).size > 1,
      ),
    );
    const genes = genesOf(result);
    openTab(/^Decision/);
    expect(document.querySelector(".decision__sentence")?.textContent).toMatch(
      new RegExp(`^A ${titleOf(vocabulary, "decidedBy", "tie")} of ${String(result.answer_genes.length)} genes: `),
    );
    // IDTrack's note of the tie says each gene, and the verdict counts them rather than repeat them.
    const notes = result.notes.filter((n) => n.code === "tie");
    expect(notes.length).toBe(genes.size);
    const line = [...document.querySelectorAll(".answer__caution")].find((l) =>
      l.textContent.startsWith(titleOf(vocabulary, "notes", "tie").replace(/^./, (c) => c.toUpperCase())),
    );
    expect(line?.textContent).toContain(`one note for each of ${String(genes.size)} genes`);
    // What a tie of genes means for a list, in IDTrack's terms, with its documentation.
    expect(screen.getByText(/For a list or a count matrix/)).toBeTruthy();
  });

  it("of the ids of one gene is not drawn as a tie between genes", () => {
    // Several ids of one gene: IDTrack's word "tie", without a tie's colour or its words for genes.
    show(
      first(
        (r) =>
          r.tie && genesOf(r).size === 1 && new Set(r.candidates.filter((c) => c.best).map((c) => c.target)).size > 1,
      ),
    );
    expect(document.querySelector(".answer__codes--one-gene")).not.toBeNull();
    expect(document.querySelector(".answer-panel--warn")).toBeNull();
    expect(document.querySelector(".answer__count")?.textContent).toContain("all part of the best answer");
    expect(screen.queryByText(/For a list or a count matrix/)).toBeNull();
    cleanup();
    show(first((r) => r.tie && genesOf(r).size > 1 && !r.no_target));
    expect(document.querySelector(".answer__codes--one-gene")).toBeNull();
    expect(document.querySelector(".answer-panel--warn")).not.toBeNull();
  });
});

describe("the places' drawing", () => {
  it("draws each row's labels in bands of their own: names over bars, the axis and its bases under the last bar", () => {
    const rows = [1, 2, 3].map((n) => ({
      assembly: 1,
      region: String(n),
      reference: n !== 3,
      spans: Array.from({ length: n }, (_, i) => ({ start: i, end: 10 + i, strand: 1, genes: [`G${i}`] })),
    }));
    for (const named of [true, false]) {
      const { rows: laid, height } = placeLayout(rows, named);
      let bottom = 0;
      for (const row of laid) {
        expect(row.top).toBeGreaterThanOrEqual(bottom);
        row.bars.forEach((y, i) => {
          // The span's versions stand over its bar (baseline 6 px above), clear of the bar above.
          const label = [y - 13, y - 6];
          const above = row.bars[i - 1];
          if (above !== undefined) expect(label[0]).toBeGreaterThan(above + 3);
          expect(label[1]).toBeLessThan(y - 3);
        });
        const last = row.bars[row.bars.length - 1] ?? 0;
        expect(row.axis).toBeGreaterThan(last + 3);
        expect(row.bases - 9).toBeGreaterThan(row.axis);
        bottom = row.top + row.height;
      }
      expect(height).toBeGreaterThanOrEqual(bottom);
    }
  });
});
