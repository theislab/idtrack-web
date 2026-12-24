// What a text that IDTrack does not read is, by its form (lib/answer/forms.ts): one plain sentence, what to do instead,
// and the page of the database that has it.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { formPages, formSaid, searchPages, togetherWords } from "../src/lib/answer/forms";
import { textOf } from "../src/lib/answer/said";
import { vocabularyResponse } from "./fixtures";
import { result } from "./listResults";

type Form = NonNullable<ConversionResult["form"]>;
const typed = (text: string, code: Form["code"], identifiers: string[] = []) =>
  result(text, [], { status: "not_found", form: { code, identifiers } });
/** The sentence, and what to do instead. */
const said = (...of: Parameters<typeof typed>) => {
  const found = formSaid(typed(...of), "the human data");
  return found && [textOf(found.what), found.instead];
};
const pages = (...of: Parameters<typeof typed>) => formPages(typed(...of), "homo_sapiens").map((page) => page.href);

describe("a text that IDTrack does not read", () => {
  it("is called what it is where its number is another authority's", () => {
    expect(said("HGNC:11998", "authority_number", ["TP53"])).toEqual(["HGNC:11998 is HGNC’s number of TP53.", null]);
    expect(said("HGNC:99999999", "authority_number")).toEqual([
      "HGNC:99999999 is a number of HGNC that no gene of the human data has.",
      null,
    ]);
    expect(said("GeneID:7157", "ncbi_number", ["7157"])).toEqual(["GeneID:7157 is NCBI gene 7157.", null]);
    expect(said("LOC999999999", "ncbi_number")).toEqual([
      "LOC999999999 is a gene at NCBI that Ensembl links to no gene of the human data.",
      null,
    ]);
    expect(said("604370", "omim_or_ncbi_number")?.[0]).toBe(
      "604370 has the form of an OMIM number, and is no NCBI gene of the human data.",
    );
  });

  it("is a variant, a place, a probe or another's ID, with what to convert instead", () => {
    expect(said("NM_000492.3:c.1521_1523del", "variant", ["NM_000492.3"])).toEqual([
      "NM_000492.3:c.1521_1523del is a variant of NM_000492.3.",
      null,
    ]);
    expect(said("rs1799966", "variant_number")).toEqual([
      "rs1799966 is a variant’s number at dbSNP, not a gene.",
      "Its record names the gene: convert that.",
    ]);
    expect(said("COSV123456", "variant_number")?.[0]).toBe("COSV123456 is a variant’s number at COSMIC, not a gene.");
    expect(said("RCV000007535", "variant_number")?.[0]).toBe(
      "RCV000007535 is a variant’s number at ClinVar, not a gene.",
    );
    expect(said("201746_at", "probe")?.[0]).toBe("201746_at is a probe of a microarray, not a gene.");
    expect(said("chr17:7661779-7687550", "genome_position")?.[0]).toBe(
      "chr17:7661779-7687550 is a place on the genome, not a gene.",
    );
    expect(said("ENSGR0000182378.8", "y_copy", ["ENSG00000182378.8_PAR_Y"])?.[0]).toBe(
      "ENSGR0000182378.8 is GENCODE’s older ID of a gene’s copy on chromosome Y.",
    );
  });

  it("holds identifiers, which are asked one by one or together", () => {
    expect(said("TP53;BRCA1", "holds_identifiers", ["TP53", "BRCA1"])?.[0]).toBe(
      "TP53;BRCA1 contains 2 identifiers, TP53 and BRCA1.",
    );
    expect(said("TP53|x", "holds_identifiers", ["TP53"])?.[0]).toBe("TP53|x contains an identifier, TP53.");
    expect([togetherWords(2), togetherWords(5)]).toEqual(["Convert both as a list", "Convert the 5 as a list"]);
  });

  it("leads to the page of the database that has it", () => {
    expect(pages("HGNC:11998", "authority_number", ["TP53"])).toEqual([
      "https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:11998",
    ]);
    expect(pages("OMIM:604370", "omim_number")).toEqual(["https://www.omim.org/entry/604370"]);
    expect(pages("604370", "omim_or_ncbi_number")).toEqual([
      "https://www.omim.org/entry/604370",
      "https://www.ncbi.nlm.nih.gov/gene/604370",
    ]);
    expect(pages("rs1799966", "variant_number")).toEqual(["https://www.ncbi.nlm.nih.gov/snp/rs1799966"]);
    expect(pages("chr17:7,661,779-7,687,550", "genome_position")).toEqual([
      "https://www.ensembl.org/Homo_sapiens/Location/View?r=17%3A7661779-7687550",
    ]);
    // A band has no page of its own, and COSMIC's numbers are read by its own search alone.
    expect(pages("17q21", "genome_position")).toEqual([]);
    expect(pages("COSV123456", "variant_number")).toEqual([]);
  });

  it("has a sentence for every form the api tells", () => {
    const { text_forms: forms } = vocabularyResponse();
    expect(forms.length).toBeGreaterThan(10);
    for (const { code } of forms)
      for (const held of [[], ["TP53"]]) {
        const [sentence = ""] = said("TP53", code as Form["code"], held) ?? [];
        expect(sentence, code).toMatch(/^TP53 .+[^,;]\.$/);
      }
    expect(said("TP53", "not_a_form" as Form["code"])).toBeNull();
    expect(formSaid(result("TP53", [], { form: null }), "the human data")).toBeNull();
  });

  it("is a genomic sequence of RefSeq by its letters alone, and leads to NCBI's record", () => {
    const found = result("NG_007400.1", [], { status: "not_found", form: null });
    expect(textOf(formSaid(found, "the human data")?.what ?? [])).toBe(
      "NG_007400.1 is a stretch of the genome at NCBI, not a gene.",
    );
    expect(formPages(found, "homo_sapiens").map(({ href }) => href)).toEqual([
      "https://www.ncbi.nlm.nih.gov/nuccore/NG_007400.1",
    ]);
  });

  it("is looked for elsewhere where nothing is known of it", () => {
    expect(searchPages("A&B", "homo_sapiens").map(({ href }) => href)).toEqual([
      "https://www.ensembl.org/Homo_sapiens/Search/Results?q=A%26B;site=ensembl",
      "https://www.ncbi.nlm.nih.gov/gene/?term=A%26B",
    ]);
  });
});
