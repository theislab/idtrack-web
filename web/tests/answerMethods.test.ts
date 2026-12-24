// The sentence of a methods section (lib/answer/methods.ts), written out for every status of an answer and every kind of
// identifier, on recorded answers of the api: read as a referee reads it, each says what was asked, what came back and
// what that rests on, and names the database that was asked.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { methodsWords } from "../src/lib/answer/methods";
import { conversions, description, fixture } from "./fixtures";

const graph = description("homo_sapiens");

function said(name: string): string {
  const { query, raw } = fixture("homo_sapiens", `convert_${name}`);
  const asked = (key: string) => (typeof query[key] === "string" ? query[key] : null);
  return methodsWords(JSON.parse(raw) as ConversionResult, graph, {
    database: asked("to_database"),
    fromDatabase: asked("from_database"),
  });
}

/** Each after "With IDTrack 0.2.0 [ref], we", and before its source. */
const METHODS: Record<string, string> = {
  // A gene of Ensembl: by its name, its ID, its transcript, an entry of a database
  became_renamed:
    "read GNB2L1 (Homo sapiens) at Ensembl release 75 and traced it to release 116, where it corresponds to the gene RACK1, ENSG00000204628.14.",
  became_former_symbol:
    "read GNB2L1 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to the gene RACK1, ENSG00000204628.14.",
  became_replaced:
    "read ENSG00000161570 (Homo sapiens) at Ensembl release 75 and traced it to release 116, where it corresponds to the gene CCL5, ENSG00000271503.8.",
  became_transcript:
    "read ENST00000269305 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to the gene TP53, ENSG00000141510.21.",
  typed_isoform:
    "read P04637-2 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to the gene TP53, ENSG00000141510.21.",
  became_replaced_back:
    "read SOD2 (Homo sapiens) at Ensembl release 116 and traced it to release 93, where it corresponds to the gene SOD2, ENSG00000112096.17. The identifier was once also a name of another gene.",
  // Read elsewhere than stated; as a number; in a range
  became_read_elsewhere:
    "read ENSG00000242349 (Homo sapiens), which release 98, given with it, does not list, at Ensembl release 93 and traced it to release 116, where it corresponds to the gene CLCN6, ENSG00000011021.25, by both its transcripts.",
  versioned_number:
    "read 2633.1 (Homo sapiens), given without a release, as a Havana translation number at Ensembl release 51 and traced it to release 116, where it corresponds to the gene TNNI3K, ENSG00000116783.17. Its transcripts name ENSG00000259030.8 (FPGT-TNNI3K) and ENSG00000254685.10 (FPGT) instead. The identifier can also mean ENSG00000117228.13 (GBP1).",
  became_read_in_a_range:
    "read MLL2 (Homo sapiens) at Ensembl releases 74 to 76 and traced it to release 116, where it corresponds to the gene KMT2D, ENSG00000167548.19. The identifier is also a name of KMT2B.",
  // What it rests on, where Ensembl's gene history does not lead there, and what speaks against it
  answered_by_transcript_record:
    "read ENSG00000199004 (Homo sapiens) at Ensembl release 84 and traced it to release 116, where it corresponds to the gene MIR21, ENSG00000284190.1, by its one transcript.",
  became_decided_by_transcripts:
    "read AKAP2 (Homo sapiens) at Ensembl release 75 and traced it to release 116, where it corresponds to the gene PALM2AKAP2, ENSG00000157654.21, by 8 of the 10 transcripts of ENSG00000241978.5.",
  became_same_place:
    "read ENSG00000253918 (Homo sapiens), given without a release, at Ensembl release 61 and traced it to release 116, where it corresponds to ENSG00000293138.1, by a link that IDTrack infers from their identical place.",
  became_shared_identifier:
    "read ENSG00000198477 (Homo sapiens), given without a release, at Ensembl release 75 and traced it to release 116, where it corresponds to the gene ZNF280B, ENSG00000275004.5, by a link that IDTrack infers from an identifier that both carried.",
  became_contested_by_place:
    "read ENSG00000252303.1 (Homo sapiens) at Ensembl release 61 and traced it to release 116, where it corresponds to the gene RNU6-280P, ENSG00000252303.2. Its place on the genome names ENSG00000283666.1 instead.",
  became_content_moved_contested:
    "read MEG8 (Homo sapiens) at Ensembl release 70 and traced it to release 116, where it corresponds to the gene MIR493HG, ENSG00000258399.10. Its transcripts name ENSG00000225746.15 (MEG8) instead.",
  // Several genes, and why
  became_split:
    "read HIST1H4A (Homo sapiens) at Ensembl release 75 and traced it to release 116, where it corresponds equally to six genes, ENSG00000273542.3 (H4C12), ENSG00000274618.2 (H4C6), ENSG00000275126.2 (H4C13), ENSG00000276966.3 (H4C5) and 2 more, because Ensembl split the gene. The identifier was also a name of 7 other genes at release 75.",
  became_two_readings:
    "read SEPT2 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds equally to two genes, ENSG00000125354.26 (SEPTIN6) and ENSG00000168385.20 (SEPTIN2), because it names more than one gene at release 116.",
  became_content_moved:
    "read MEG8 (Homo sapiens) at Ensembl release 84 and traced it to release 116, where it corresponds equally to two genes, ENSG00000258399.10 (MIR493HG) and ENSG00000225746.15 (MEG8), because its ID and its transcripts lead to different genes.",
  became_range_two_genes:
    "read HTT (Homo sapiens) at Ensembl releases 48 to 60 and traced it to release 116, where it corresponds equally to two genes, ENSG00000108576.12 (SLC6A4) and ENSG00000197386.15 (HTT), because it means different genes within these releases.",
  number_other_scheme:
    "read 1898 (Homo sapiens), given without a release, as a Havana transcript number at Ensembl release 52 and traced it to release 116, where it corresponds equally to five gene IDs, ENSG00000227804.7 (PPP1R10), ENSG00000230995.7 (PPP1R10), ENSG00000231737.7 (PPP1R10), ENSG00000235291.7 (PPP1R10) and ENSG00000238104.7 (PPP1R10), because Ensembl split the gene. The identifier can also mean ENSG00000204569.12 (PPP1R10).",
  became_tied_by_inference:
    "read ENSG00000249559 (Homo sapiens), given without a release, at Ensembl release 59 and traced it to release 116, where it corresponds equally to two genes, ENSG00000268902.5 (CSAG2) and ENSG00000290868.1, by links that IDTrack infers with equal weight.",
  tie_back:
    "read ENSG00000234278 (Homo sapiens) at Ensembl release 115 and traced it to release 48, where it corresponds equally to three genes, ENSG00000204914.1, ENSG00000204916.1 and ENSG00000204917.1, because Ensembl’s gene history names each of them.",
  // IDs of another database
  tp53_to_hgnc:
    "read TP53 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to the HGNC symbol TP53 of ENSG00000141510.21.",
  became_many_ids:
    "read ENSG00000141510 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to 25 RefSeq mRNA IDs of the gene TP53, ENSG00000141510.21.",
  note_number_read:
    "read 124906412 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds equally to ten genes, ENSG00000228856.3 (USP17L30), ENSG00000229579.5 (USP17L26), ENSG00000230430.5 (USP17L25), ENSG00000231051.3 (USP17L28) and 6 more, with 27 RefSeq mRNA IDs, because it belongs to more than one gene at release 116. The identifier was once also an ID of USP17L2.",
  name_other_sources:
    "read HLA-DRB3 (Homo sapiens) at Ensembl release 70, where it corresponds equally to two genes, ENSG00000179344.11 (HLA-DQB1) and ENSG00000196126.6 (HLA-DRB1), with the HGNC symbols HLA-DQB1 and HLA-DRB1, because it names more than one gene at release 70. The identifier can also mean ENSG00000196101.4 (HLA-DRB3), ENSG00000230463.2 (HLA-DRB3) or ENSG00000231679.2 (HLA-DRB3).",
  // A gene, and no ID of the database asked
  became_database_without_id:
    "read MT-TL1 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to the gene MT-TL1, ENSG00000209082.1, which has no Uniprot/SWISSPROT ID.",
  became_range_without_target:
    "read ADORA3 (Homo sapiens) at Ensembl releases 80 to 81 and traced it to release 116, where it corresponds to ENSG00000121933.20 (TMIGD3) and ENSG00000282608.3 (ADORA3), which have no RFAM ID.",
  became_without_symbol:
    "read ENSG00000239945 (Homo sapiens), given without a release, at Ensembl release 116, where it corresponds to ENSG00000239945.1, which has no HGNC symbol.",
  no_target_split_other_genes:
    "read ENSP00000490327.1 (Homo sapiens), given without a release, at Ensembl release 87 and traced it to release 116, where it corresponds to ENSG00000283893.3, ENSG00000283830.3, ENSG00000283834.4 (DUX4L2), ENSG00000283898.3 and 7 more, which have no RefSeq mRNA ID.",
  // No gene
  became_retired:
    "read ENSG00000237683 (Homo sapiens), given without a release, at Ensembl release 75 and traced it to release 116, where it leads to no gene.",
  became_name_lives_on:
    "read TIMM23 (Homo sapiens) at Ensembl release 75 and traced it to release 116, where it leads to no gene. There, TIMM23 is the symbol of ENSG00000265354.6.",
  became_listed_again:
    "read ENSG00000288593 (Homo sapiens) at Ensembl release 102 and traced it to release 106, which does not list it. Release 109 lists it again.",
  backward_unresolved:
    "read ENSG00000237495.3 (Homo sapiens), given without a release, at Ensembl release 61 and traced it to release 48, where it leads to no gene.",
  became_no_gene:
    "looked up 1898 in the data of Homo sapiens, Ensembl releases 48 to 116, where it is no NCBI gene ID.",
  became_not_of_database:
    "looked up ENSG00000141510 in the data of Homo sapiens, Ensembl releases 48 to 116, where it is an Ensembl ID and no HGNC symbol.",
  // Not in the data
  not_found: "looked for NOT_A_GENE in the data of Homo sapiens, Ensembl releases 48 to 116, and did not find it.",
  became_other_organism:
    "looked for ENSMUSG00000059552 in the data of Homo sapiens, Ensembl releases 48 to 116, and did not find it.",
  became_unknown_version:
    "looked up ENSG00000141510.3 in the data of Homo sapiens, Ensembl releases 48 to 116, which have no such version of ENSG00000141510.",
};

describe("the sentence of a methods section", () => {
  it.each(Object.entries(METHODS))("%s", (name, sentence) => {
    expect(said(name)).toBe(sentence);
  });

  it("is written out for every status", () => {
    const status = (name: string) =>
      (JSON.parse(fixture("homo_sapiens", `convert_${name}`).raw) as ConversionResult).status;
    expect(new Set(Object.keys(METHODS).map(status))).toEqual(
      new Set(["converted", "tie", "no_target", "unresolved", "not_found", "unknown_version"]),
    );
  });

  it("says as what an identifier was read where its database was given", () => {
    const { raw } = fixture("homo_sapiens", "convert_became_renamed");
    expect(methodsWords(JSON.parse(raw) as ConversionResult, graph, { fromDatabase: "HGNC Symbol" })).toContain(
      "read GNB2L1 (Homo sapiens) among the HGNC symbols at Ensembl release 75 and traced it to ",
    );
  });

  it("names a gene ID as no other database's, in any recorded answer", () => {
    for (const { entry, result } of conversions()) {
      const database = entry.query["to_database"];
      if (!result.no_target || typeof database !== "string") continue;
      const sentence = methodsWords(result, description(entry.organism), { database });
      expect(sentence, entry.name).toMatch(/ corresponds to .+, which ha(s|ve) no .+\.$/);
      expect(sentence, entry.name).not.toContain("no Ensembl gene ID");
    }
  });
});
