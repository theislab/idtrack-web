// What a reader takes along from an answer (lib/answer/take.ts) and why it was given (lib/answer/why.ts), on recorded
// answers of the api.
import { describe, expect, it } from "vitest";
import type { ConversionResult, VersionResponse } from "../src/api/types";
import { fileStem, methodsText, notebookLine, provenanceOf, savedAnswer, type Taken } from "../src/lib/answer/take";
import { copiesBeside, evidenceOfAnswer, placesOf, reachedGenes, readAtWords, setApart } from "../src/lib/answer/why";
import { datesOf } from "../src/lib/releaseDates";
import { readVocabulary } from "../src/lib/vocabulary";
import { conversions, description, fixture, releasesResponse, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const dates = datesOf(releasesResponse());
const version = JSON.parse(fixture("homo_sapiens", "version").raw) as VersionResponse;
const graph = description("homo_sapiens");
const digest = graph.content_digest?.slice(0, 12) ?? "";
const answer = (name: string) => JSON.parse(fixture("homo_sapiens", `convert_${name}`).raw) as ConversionResult;

function taken(name: string): Taken {
  const { query } = fixture("homo_sapiens", `convert_${name}`);
  const result = answer(name);
  return {
    result,
    description: graph,
    parameters: {
      identifier: result.query_id,
      fromRelease: (query["from_release"] as number | undefined) ?? null,
      toRelease: null,
      finalDatabase: (query["to_database"] as string | undefined) ?? null,
      fromDatabase: null,
      inference: query["inference"] !== false,
    },
    version,
    dates,
    received: new Date(2026, 11, 23, 12),
    origin: "https://site.test",
  };
}

describe("one line for a notebook", () => {
  const line = (name: string) => notebookLine(taken(name));
  const head = (name: string) => line(name).split(", Ensembl ")[0];

  it("says what was asked and answered, of which release, by which version, on which day, and where", () => {
    expect(line("became_renamed")).toBe(
      `GNB2L1 (Ensembl 75) → RACK1 (ENSG00000204628.14), Ensembl 116, June 2026, IDTrack ${version.idtrack_version}, 23 December 2026, https://site.test/convert?organism=homo_sapiens&id=GNB2L1&from=75&to=116&graph=${digest}`,
    );
  });

  it("names an ID of another database with its gene, and a tie as one", () => {
    // A name that was another gene's too says so in the line, which stands without its page.
    expect(head("symbol_ins_to_hgnc")).toMatch(/^INS → INS \(ENSG\d+\.\d+\); also once the symbol of INS-IGF2$/);
    expect(head("became_name_passed_on")).toMatch(
      /^NAA38 \(Ensembl 75\) → LSM8 \(ENSG\d+\.\d+\); NAA38 \(ENSG\d+\.\d+\) can be meant too$/,
    );
    expect(head("became_two_readings")).toMatch(/^SEPT2 → a tie of SEPTIN6 \(.*\) and SEPTIN2 \(.*\)$/);
    // Not more than five are written out.
    expect(head("became_split")).toMatch(/ and 2 more; also a name of 7 other genes at release 75$/);
  });

  it("says plainly that there is no gene, no ID or no such text", () => {
    expect(head("became_retired")).toBe("ENSG00000237683 (Ensembl 75) → no gene");
    expect(head("became_without_symbol")).toBe("ENSG00000239945 → no HGNC symbol");
    expect(head("became_database_without_id")).toBe("MT-TL1 → no Uniprot/SWISSPROT ID");
    expect(head("not_found")).toBe("NOT_A_GENE → not found");
    expect(head("became_unknown_version")).toBe("ENSG00000141510.3 → version not known");
  });
});

describe("the sentence of a methods section", () => {
  const sentence = (name: string) => methodsText(taken(name));

  it("names the release read and the target with their months, IDTrack's version and the address", () => {
    expect(methodsText(taken("became_renamed"))).toBe(
      `With IDTrack ${version.idtrack_version} [ref], we read GNB2L1 (Homo sapiens) at Ensembl release 75 (February 2014) and traced it to release 116 (June 2026), where it corresponds to the gene RACK1, ENSG00000204628.14 (https://site.test/convert?organism=homo_sapiens&id=GNB2L1&from=75&to=116&graph=${digest}; graph ${digest}; 23 December 2026).`,
    );
  });

  it("says why it was read where it was: no release stated, or one that does not list it", () => {
    expect(sentence("became_inference_off")).toContain(
      ", given without a release, at Ensembl release 75 (February 2014) and ",
    );
    expect(sentence("became_read_elsewhere")).toContain(
      ", which release 98, given with it, does not list, at Ensembl release 93 (July 2018) and traced it to ",
    );
  });
});

describe("the answer as a file", () => {
  it("is named by what was asked, and holds what gave it and the answer as the server sent it", () => {
    const own = taken("became_renamed");
    expect(fileStem(own)).toBe(`idtrack-${version.idtrack_version}_homo_sapiens_GNB2L1_to-116_${digest}_2026-12-23`);
    const { raw } = fixture("homo_sapiens", "convert_became_renamed");
    const provenance = provenanceOf(own, {
      apiUrl: "/api/v1/organisms/homo_sapiens/convert?identifier=GNB2L1&from_release=75&to_release=116",
      requestId: "abc",
    });
    const text = savedAnswer(provenance, raw);
    expect(text).toContain(raw.trim());
    const file = JSON.parse(text) as { provenance: typeof provenance; answer: unknown };
    expect(file.answer).toEqual(JSON.parse(raw));
    expect(file.provenance.graph.content_digest).toBe(graph.content_digest);
    expect(file.provenance.request).toEqual({
      method: "GET",
      path: "/api/v1/organisms/homo_sapiens/convert",
      query: { identifier: "GNB2L1", from_release: "75", to_release: "116" },
      request_id: "abc",
    });
    expect(file.provenance.methods_sentence).toBe(methodsText(own));
  });
});

describe("why an answer was given", () => {
  const says = (name: string) =>
    evidenceOfAnswer(answer(name), vocabulary)?.lines.map((l) => `${l.who} ${l.says}`) ?? null;

  it("says of each kind of evidence whether it names the answer, and which one decided", () => {
    expect(says("became_renamed")?.[0]).toBe("Ensembl’s gene history names the answer, and decided it");
    expect(says("became_contested_by_place")).toContain("Its place on the genome names another gene");
    // In a tie nothing decided.
    for (const line of says("became_content_moved") ?? []) expect(line).not.toContain("decided");
    expect(says("became_content_moved")?.[0]).toBe("Ensembl’s gene history names one gene of the tie");
    // A release's own table weighs nothing.
    expect(says("tp53")).toBeNull();
  });

  it("weighs only the rows about the genes read that the answer rests on", () => {
    // The name was several genes at the release read; what became of the others speaks of them, not of the answer.
    const split = answer("became_split");
    expect(new Set(split.evidence.map((r) => r.entry_gene)).size).toBeGreaterThan(split.answer_read.length);
    expect(says("became_split")).toEqual([
      "Ensembl’s gene history names every gene of the tie",
      "Its transcripts name one gene of the tie: 1 of 1 transcript",
      "Its place on the genome is nearest to the answer, but was not used to decide",
      "The records of other databases share 3 entries with the answer, but were not used to decide",
      "A shared identifier was not needed",
    ]);
    expect(evidenceOfAnswer(split, vocabulary)?.record).toBeNull();
  });

  it("names where it was read, as given or as found", () => {
    expect(readAtWords(answer("became_renamed"), dates)).toBe("Release 75 (February 2014), as given");
    expect(readAtWords(answer("not_found"), dates)).toBeNull();
  });

  it("lists every gene reached once, those of the answer first, and says how each was reached", () => {
    for (const { result } of conversions()) {
      const genes = reachedGenes(result, vocabulary);
      expect(genes.map((g) => g.gene)).toEqual([...new Set(result.candidates.map((c) => c.gene))]);
      const last = genes.map((g) => g.best).lastIndexOf(true);
      expect(genes.slice(0, last + 1).every((g) => g.best)).toBe(true);
    }
    for (const gene of reachedGenes(answer("became_split"), vocabulary)) expect(gene.by).not.toBe("");
  });

  it("gives a gene's place at its own release, as the path holds it", () => {
    const lines = placesOf(answer("became_replaced"));
    expect(lines.map((l) => l.release)).toEqual([75, 116]);
  });
});

describe("the copies set apart from the candidates", () => {
  it("are each named with what they are, but for one that is the answer itself", () => {
    expect(setApart(answer("tp53"))).toEqual({ genes: ["LRG_321.1"], what: "an LRG record, not a candidate" });
    const copies = setApart(answer("typed_separator"));
    expect(copies?.genes).toHaveLength(7);
    expect(copies?.what).toBe("copies on patches, haplotypes, alternative loci or Y, not candidates");
    expect(setApart(answer("typed_par_y"))?.what).toBe(
      "a copy on a patch, a haplotype, an alternative locus or Y, not a candidate",
    );
    expect(answer("lrg_gene_listed_as_copy").alternative_locus_genes).not.toEqual([]);
    expect(setApart(answer("lrg_gene_listed_as_copy"))).toBeNull();
    // Under the ID stand the copies alone: a record of LRG is no gene that a count could be under.
    expect(copiesBeside(answer("tp53"))).toBeNull();
    expect(copiesBeside(answer("typed_separator"))).toBe("7 copies on haplotypes, patches or Y");
    // A gene with another symbol is no copy of the answer's, though the identifier leads to it too.
    const [first = "", ...rest] = copies?.genes ?? [];
    const other = answer("typed_separator");
    const named = { ...other, symbols: { ...other.symbols, [first]: "ANOTHER" } };
    expect(copiesBeside(named)).toBe(`${String(rest.length)} copies on haplotypes, patches or Y`);
    expect(setApart(named)?.what).toBe("genes on patches, haplotypes, alternative loci or Y, not candidates");
    expect(copiesBeside(answer("typed_par_y"))).toBe("a copy on a haplotype, a patch or Y");
  });
});
