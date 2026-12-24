// What an answer says in words (lib/answer/words.ts), on recorded answers of the api: the first sentence, the status,
// the way and the warnings of every status, every change and every kind of link.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { textOf, type Said } from "../src/lib/answer/said";
import {
  adviceOf,
  becameOf,
  howOf,
  carriedNames,
  decidedRoute,
  isRenamed,
  nameLivesOn,
  lastSeenOf,
  linkOf,
  reasonOf,
  releasesOfOtherMeanings,
  statusOf,
  sureOf,
  weighedOf,
} from "../src/lib/answer/words";
import { SHOWN } from "../src/lib/answer/shown";
import { toldStatus } from "../src/lib/noTarget";
import { datesOf } from "../src/lib/releaseDates";
import type { NameKind } from "../src/lib/answer/record";
import { conversions, fixture, releasesResponse } from "./fixtures";
import { result } from "./listResults";

const dates = datesOf(releasesResponse());
const answer = (name: string) => JSON.parse(fixture("homo_sapiens", `convert_${name}`).raw) as ConversionResult;
const text = (said: Said | null) => (said === null ? null : textOf(said));

/** Each recorded answer: its first sentence, its status, how the gene was reached, what to do with it (null: nothing). */
const SAID: Record<string, [sentence: string, status: string, link: string | null, advice: string | null]> = {
  // A name
  became_former_symbol: ["GNB2L1 is now RACK1.", "Converted", "read at release 116", null],
  became_renamed: ["GNB2L1 is now RACK1.", "Converted", "same gene ID", null],
  became_the_symbol: ["RACK1 is now the symbol of ENSG00000204628.", "Converted", "same gene ID", null],
  became_renamed_back: ["At release 75, RACK1 was called GNB2L1.", "Converted", "same gene ID", null],
  became_read_in_a_range: ["MLL2 is now KMT2D.", "Converted", "same gene ID", null],
  became_new_id: ["CCL5 has a new gene ID, ENSG00000271503.", "Converted", "recorded link", null],
  became_merged: [
    "DHRS3 is still the symbol of ENSG00000162496; another gene was merged into it.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_split: [
    "HIST1H4A was split into 6 genes.",
    "Tie of 6 genes",
    "recorded link",
    "Keep them all unless you know which one was measured. Never take the first.",
  ],
  became_split_name_of_two: [
    "SCARNA4 was split into 2 gene IDs: ENSG00000281394 and ENSG00000280466.",
    "Tie of 2 gene IDs",
    "recorded link",
    "Keep both unless you know which one was measured. Never take the first.",
  ],
  name_other_sources: [
    "At release 70, HLA-DRB3 names 2 genes, HLA-DQB1 and HLA-DRB1; it is the symbol of three other gene IDs.",
    "Tie of 2 genes",
    "read at release 70",
    "Keep both unless you know which one was measured. Never take the first.",
  ],
  became_name_passed_on: [
    "At release 75, NAA38 was the symbol of the gene now called LSM8; NAA38 is ENSG00000183011 now.",
    "LSM8 or NAA38",
    "same gene ID",
    null,
  ],
  became_name_on_two_genes: [
    "Ensembl shows ENSG00000310517 as CAST; CAST is the symbol of ENSG00000153113.",
    "ENSG00000310517 or CAST",
    "read at release 116",
    null,
  ],
  became_replaced_back: ["At release 93, SOD2 had the gene ID ENSG00000112096.", "Converted", "recorded link", null],
  became_two_readings: [
    "SEPT2 names 2 genes, SEPTIN6 and SEPTIN2.",
    "Tie of 2 genes",
    "read at release 116",
    "Give the release or the year of your data.",
  ],
  became_synonym: ["p53 is another name of TP53.", "Converted", "read at release 116", null],
  became_last_seen_clone_name: [
    "AL031985.3 was Ensembl’s name for ENSG00000260920 until release 103; it has no official symbol.",
    "Converted",
    "same gene ID",
    null,
  ],
  tp53: ["TP53 is the symbol of ENSG00000141510.", "Converted", "read at release 116", null],
  symbol_lowercase: ["ins is INS.", "Converted", "read at release 116", null],
  change_reassigned: [
    "At release 82, Vma21 is a synonym of ATP6V0E1; VMA21 is the symbol of ENSG00000160131.",
    "ATP6V0E1 or VMA21",
    "read at release 82",
    null,
  ],
  // The ID kept while its transcripts moved
  became_content_moved: [
    "The ID of MEG8 is now called MIR493HG; 6 of its 7 transcripts are in the gene now called MEG8.",
    "Tie of 2 genes",
    "ID kept, transcripts moved",
    "Counts under this ID may belong to either gene. Count again on the new annotation or compare the gene models; else keep the row under its old name, and mark it.",
  ],
  became_content_moved_same_name: [
    "The gene called HLA-V at release 93 kept its ID, but 3 of its 4 transcripts are now in ENSG00000290710.",
    "Tie of 2 gene IDs",
    "ID kept, transcripts moved",
    "Counts under this ID may belong to either gene. Count again on the new annotation or compare the gene models; else keep the row under its old name, and mark it.",
  ],
  became_content_moved_id: [
    "ENSG00000258399 is still in use, but 6 of its 7 transcripts are now in ENSG00000225746.",
    "Tie of 2 genes",
    "ID kept, transcripts moved",
    "Counts under this ID may belong to either gene. Count again on the new annotation or compare the gene models; else keep the row under its old name, and mark it.",
  ],
  became_content_moved_contested: [
    "At release 70, MEG8 was the symbol of the gene now called MIR493HG; MEG8 is ENSG00000225746 now.",
    "MIR493HG or MEG8",
    "same gene ID",
    null,
  ],
  became_content_moved_no_symbol: [
    "The gene called FAR2P1 at release 107 kept its ID, but 3 of its 4 transcripts are now in ENSG00000286058.",
    "Tie of 2 genes",
    "ID kept, transcripts moved",
    "Counts under this ID may belong to either gene. Count again on the new annotation or compare the gene models; else keep the row under its old name, and mark it.",
  ],
  // At a release before the last, nothing is said of now
  became_same_before_today: [
    "At release 70, GNB2L1 is still the symbol of ENSG00000204628.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_renamed_before_today: ["At release 95, GNB2L1 is called RACK1.", "Converted", "same gene ID", null],
  became_name_passed_on_back: [
    "At release 116, LINC00623 is the symbol of the gene called LINC00869 at release 72; LINC00623 is ENSG00000235398 at release 72.",
    "LINC00869 or 2 others",
    "same gene ID",
    null,
  ],
  became_transcript_before_today: [
    "ENST00000551800.4 was, until release 80, a transcript of the gene called CDK4 at release 95.",
    "Converted",
    "same gene ID",
    null,
  ],
  // The name of the gene, and a name beside it
  became_other_symbol_beside: [
    "At release 52, AREGB was a name of the gene now called AREG; a gene that has ended had the name longer.",
    "Not settled",
    "same gene ID",
    null,
  ],
  became_symbol_passed_on_merged: [
    "At release 67, MIR2682 was the symbol of the gene now called MIR137HG; MIR2682 is ENSG00000284247 now.",
    "MIR137HG or MIR2682",
    "same gene ID",
    null,
  ],
  became_symbol_split_back: [
    "At release 90, GNAS-AS1 was already the symbol of ENSG00000235590; another gene was later merged into it.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_range_two_genes: [
    "Within releases 48 to 60, HTT named different genes: SLC6A4 and HTT (ENSG00000197386).",
    "Tie of 2 genes",
    "same gene ID",
    "Give one release of the range to get one meaning.",
  ],
  // A gene ID
  became_versioned_id: [
    "ENSG00000163060 is still the ID of TEKT4; its version is now 10, and another gene was merged into it.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_versioned_id_back: [
    "At release 75, ENSG00000163060 was already the ID of TEKT4; its version was 6.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_contested_by_place: [
    "ENSG00000252303 is still the ID of RNU6-280P; its version is now 2; its place on the genome names ENSG00000283666.",
    "RNU6-280P or ENSG00000283666",
    "same gene ID",
    "Compare the two gene models before you rely on it.",
  ],
  became_gene_id: ["ENSG00000141510 is the ID of TP53.", "Converted", "read at release 116", null],
  became_many_ids: [
    "ENSG00000141510 has 25 RefSeq mRNA IDs at release 116.",
    "One gene, 25 IDs",
    "read at release 116",
    null,
  ],
  became_replaced: ["ENSG00000161570 is now ENSG00000271503.", "Converted", "recorded link", null],
  became_split_back: [
    "At release 75, ENSG00000271503 was already the ID of CCL5; another gene was later merged into it.",
    "Converted",
    "same gene ID",
    null,
  ],
  answered_by_transcript_record: [
    "ENSG00000199004 was retired after release 84; its one transcript is now in ENSG00000284190.",
    "Converted",
    "by its transcripts",
    null,
  ],
  became_same_place: [
    "ENSG00000253918 was retired after release 61; ENSG00000293138 lies at the same place.",
    "Converted",
    "inferred link: identical place",
    "Treat it as a lead. To leave such answers out, turn inferred links off.",
  ],
  became_shared_identifier: [
    "ENSG00000198477 was retired after release 75; ENSG00000275004 carried the same identifier, ZNF280B.",
    "Converted",
    "inferred link: shared identifier",
    "Treat it as a lead. To leave such answers out, turn inferred links off.",
  ],
  became_tied_by_inference: [
    "ENSG00000249559 was retired after release 59; ENSG00000268902 and ENSG00000290868 carried the same identifiers.",
    "Tie of 2 genes",
    "inferred link: shared identifier",
    "Keep both unless you know which one was measured. Never take the first.",
  ],
  became_read_elsewhere: [
    "ENSG00000242349 was retired after release 93; both its transcripts are now in ENSG00000011021.",
    "Converted",
    "by its transcripts",
    null,
  ],
  // An entry of another database, a transcript, a protein
  became_last_seen_accession: ["Ensembl linked Q49AI9 to ABCA8 until release 104.", "Converted", "same gene ID", null],
  became_transcript: ["ENST00000269305 is a transcript of TP53.", "Converted", "read at release 116", null],
  typed_isoform: ["P04637-2 belongs to TP53.", "Converted", "read at release 116", null],
  // No gene, or no ID in the target database
  became_retired: [
    "Ensembl links ENSG00000237683 to no gene of release 116.",
    "No gene at release 116",
    null,
    "See on the page of ENSG00000237683 where it lay.",
  ],
  backward_unresolved: [
    "Ensembl links ENSG00000237495.3 to no gene of release 48; its symbol at release 61, LY6G5C, is ENSG00000204428 at release 48.",
    "No gene at release 48",
    null,
    "Take LY6G5C (ENSG00000204428) if your data go by names. The pages of the IDs show where each lay, and so whether they are one gene.",
  ],
  match_embedded_exact: [
    "Ensembl links the gene of LOC101929917 to no gene of release 116.",
    "No gene at release 116",
    null,
    null,
  ],
  became_without_symbol: [
    "ENSG00000239945 has no HGNC symbol at release 116.",
    "Found, no HGNC symbol",
    "read at release 116",
    null,
  ],
  became_no_gene: ["1898 is no NCBI gene ID of the human data.", "No gene at release 116", null, null],
  became_entry_no_longer_linked: [
    "Ensembl linked O15016 to TRIM66 until release 103.",
    "Converted",
    "same gene ID",
    null,
  ],
  // A name that NCBI made of the number of a gene
  became_number_of_another: [
    "At release 72, LOC389458 was a name of the gene now called RBAK; NCBI gene 389458 leads to RBAKDN.",
    "RBAK or RBAKDN",
    "same gene ID",
    "Go by the number: it is what the name was made of.",
  ],
  became_number_given_up: [
    "At release 89, LOC100506746 was a name of the gene now called C4orf36; that gene has another entry now.",
    "Not settled",
    "same gene ID",
    null,
  ],
  became_number_kept: [
    "At release 49, LOC387911 was a name of the gene now called C1QTNF9B.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_transcripts_replaced: [
    "ENSG00000182230 was retired after release 106; all 15 of its transcripts were replaced by transcripts of ENSG00000289731.",
    "Converted",
    "by its transcripts",
    null,
  ],
  became_transcript_replaced: [
    "ENSG00000265925 was retired after release 75; its one transcript was replaced by a transcript of ENSG00000274020.",
    "Converted",
    "by its transcripts",
    null,
  ],
  became_shown_name: [
    "Ensembl linked CTD-2060L22.1 to ENSG00000283117 until release 89; Ensembl shows the gene as MGC4859.",
    "Converted",
    "same gene ID",
    null,
  ],
  became_name_lives_on: [
    "Ensembl links ENSG00000138297 (TIMM23) to no gene of release 116; TIMM23 is ENSG00000265354 now.",
    "No gene at release 116",
    null,
    "Take ENSG00000265354 if your data go by names. The pages of the IDs show where each lay, and so whether they are one gene.",
  ],
  became_listed_again: [
    "ENSG00000288593 is not listed at release 106; it returns at release 109.",
    "No gene at release 106",
    null,
    "Convert to release 109, or to a later one.",
  ],
  became_symbol_outside: [
    "At release 75, HLA-DRB4 was a name of the gene now called HLA-DRB1; HLA-DRB4 is the symbol of three other gene IDs now.",
    "HLA-DRB1 or 3 others",
    "same gene ID",
    null,
  ],
  became_symbol_outside_now: [
    "TAS2R45 is another name of TAS2R43; TAS2R45 is the symbol of ENSG00000261936.",
    "TAS2R43 or TAS2R45",
    "read at release 116",
    null,
  ],
  // Another gene of the name leads to the same answer by its own ID; what decided is not that.
  became_decided_by_transcripts: [
    "8 of the 10 transcripts of the gene called AKAP2 at release 75 are now in PALM2AKAP2.",
    "Converted",
    "by its transcripts",
    null,
  ],
  became_decided_by_place: [
    "The gene called KRTAP10-7 at release 75 was retired; KRTAP10-7 (ENSG00000272804) lies at the same place.",
    "Converted",
    "inferred link: identical place",
    "Treat it as a lead. To leave such answers out, turn inferred links off.",
  ],
  became_database_without_id: [
    "MT-TL1 has no Uniprot/SWISSPROT ID at release 116.",
    "Found, no Uniprot/SWISSPROT ID",
    "read at release 116",
    null,
  ],
  became_range_without_target: [
    "The genes of ADORA3 have no RFAM ID at release 116.",
    "Found, no RFAM ID",
    "same gene ID",
    "Give one release of the range to get one meaning.",
  ],
  note_number_read: [
    "124906412 belongs to 10 genes.",
    "Tie of 10 genes",
    "read at release 116",
    "Give the release or the year of your data.",
  ],
  number_other_scheme: [
    "Read as a Havana transcript number of release 52, 1898 was linked by Ensembl to a gene that was split into 5 copies; ENSG00000204569 is PPP1R10 too.",
    "Tie of 5 copies",
    "recorded link",
    "Keep them all, or take the one that your annotation lists.",
  ],
  became_not_of_database: [
    "ENSG00000141510 is an Ensembl ID, not one of the source database.",
    "Not an ID of that database",
    null,
    null,
  ],
  became_unknown_version: [
    "ENSG00000141510 is known, but no version 3 of it.",
    "Unknown version",
    null,
    "Leave the version out, or use one that the data has.",
  ],
  became_other_organism: ["ENSMUSG00000059552 is a mouse gene ID.", "Not found", null, null],
  not_found: ["NOT_A_GENE is not in the human data.", "Not found", null, null],
  typed_spreadsheet_date: ["1-Mar is a date, as a spreadsheet writes MARCH1, MARC1 or MAR1.", "Not found", null, null],
  typed_greek_letter: ["TNFα is not in the human data, but TNFA is.", "Not found", null, null],
  // Genes of one name, and a gene whose transcripts are divided
  became_copies: [
    "HLA-DRB4 names 3 copies of one gene, all outside the reference sequence.",
    "Tie of 3 copies",
    "read at release 116",
    "Keep them all, or take the one that your annotation lists.",
  ],
  became_two_of_one_name: [
    "At release 75, TUBB3 was the symbol of ENSG00000198211; TUBB3 is ENSG00000258947 now.",
    "ENSG00000198211 or TUBB3",
    "same gene ID",
    null,
  ],
  became_transcript_moved: [
    "At release 100, ENST00000456328 was a transcript of DDX11L1; it is in ENSG00000290825 now.",
    "DDX11L1 or ENSG00000290825",
    "same gene ID",
    null,
  ],
  became_even_share: ["PCDHB18 is now PCDHB18P.", "Converted", "same gene ID", null],
  tie_entry_genes: [
    "At release 60, MAT1 named more than one gene; they are now MNAT1 and PEA15.",
    "Tie of 2 genes",
    "same gene ID",
    "Keep both unless you know which one was measured. Never take the first.",
  ],
  split_back: [
    "ENSG00000239975 was 16 genes at release 48.",
    "Tie of 16 genes",
    "recorded link",
    "Keep them all unless you know which one was measured. Never take the first.",
  ],
  no_target_split_other_genes: [
    "The genes of ENSP00000490327.1 have no RefSeq mRNA ID at release 116.",
    "Found, no RefSeq mRNA ID",
    "recorded link",
    null,
  ],
  became_inference_off: [
    "Ensembl links ENSG00000198477 to no gene of release 116; its symbol at release 75, ZNF280B, is ENSG00000275004 now.",
    "No gene at release 116",
    null,
    "Allow inferred links to look for one.",
  ],
  node_active_ranges_1: [
    "Ensembl links the gene of ENST00000307499.4 to no gene of release 116.",
    "No gene at release 116",
    null,
    "See on the page of ENSG00000229450 where it lay, or convert the names it carried.",
  ],
};

/** The first and the last release of the human data the answers were recorded from. */
const FIRST = 48;
const LATEST = 116;
const human = { organism: "human", latest: LATEST };

const setting = (name: string) => {
  const { to_database: to, from_database: from, inference } = fixture("homo_sapiens", `convert_${name}`).query;
  return {
    ...human,
    database: typeof to === "string" ? to : null,
    fromDatabase: typeof from === "string" ? from : null,
    inference: inference !== "false",
  };
};

describe("the first sentence, and what to do with the answer", () => {
  it.each(Object.entries(SAID))("%s", (name, [sentence, status, link, advice]) => {
    const [result, asked] = [answer(name), setting(name)];
    expect([
      text(becameOf(result, asked)),
      statusOf(result, asked),
      linkOf(result),
      text(adviceOf(result, asked)),
    ]).toEqual([sentence, status, link, advice]);
  });

  it("covers every status and every change IDTrack gives an answer", () => {
    const answers = Object.keys(SAID).map(answer);
    expect(new Set(answers.map((r) => r.status))).toEqual(
      new Set(["converted", "tie", "no_target", "unresolved", "not_found", "unknown_version"]),
    );
    expect(new Set(answers.map((r) => r.change))).toEqual(
      new Set(["unchanged", "renamed", "reassigned", "replaced", "split", "merged", "retired", null]),
    );
    expect(new Set(answers.map((r) => r.decided_by))).toEqual(
      new Set(["same_release", "record", "content", "place", "shared_identifier", "tie", null]),
    );
  });

  it("says a conversion that raised an error as that, whatever else the row holds", () => {
    expect(text(becameOf({ ...answer("tp53"), status: "error" }, human))).toBe("TP53 could not be converted.");
  });

  it("says how an answer was reached by what decided it, not by the route of another gene of the name", () => {
    const transcripts = answer("became_decided_by_transcripts");
    expect([transcripts.route, transcripts.decided_by]).toEqual(["same_id", "content"]);
    expect(text(howOf(transcripts))).toBe("Ensembl’s gene history names no successor; the transcripts do.");
    const place = answer("became_decided_by_place");
    expect([place.route, place.decided_by]).toEqual(["same_id", "place"]);
    expect(text(howOf(place))).toBe("An inferred link of IDTrack, not a record of Ensembl.");
    expect(text(adviceOf(place))).toMatch(/^Treat it as a lead/);
    expect(text(sureOf(place))).toMatch(/^This rests on its place on the genome alone/);
  });

  it("says of a gene that ended what Ensembl records, which gene has its name, and what else was looked for", () => {
    const off = answer("became_inference_off");
    expect(text(howOf(off, { inference: false }))).toBe("Ensembl lists it last at release 75.");
    expect(text(howOf(off))).toBe("Ensembl lists it last at release 75. IDTrack found no inferred link either.");
    expect(carriedNames(off)).toEqual(["ZNF280B", "SUHW2"]);
    const name = answer("became_name_lives_on");
    expect(text(howOf(name))).toBe(
      "TIMM23 is the symbol of ENSG00000265354 at release 116; no record joins the two IDs.",
    );
    expect(nameLivesOn(name)).toBe("TIMM23");
    // The other gene's names are not the lost one's.
    expect(carriedNames(name)).toEqual([]);
    const none = { ...name, symbol_of: [] } as ConversionResult;
    expect(nameLivesOn(none)).toBeNull();
    expect(text(howOf(none))).toBe(
      "Ensembl lists ENSG00000138297 last at release 75. IDTrack found no inferred link either.",
    );
    expect(carriedNames({ ...none, query_id: "ENSG00000138297", graph_id: "ENSG00000138297.9" })).toEqual(["TIMM23"]);
    expect(text(howOf(answer("backward_unresolved")))).toMatch(/ first at release \d+\./);
    expect(howOf(answer("became_listed_again"))).toBeNull();
    // A row of a list holds no path, and so no ID of the gene.
    expect(text(becameOf({ ...name, path: null }, human))).toBe(
      "Ensembl links the gene of TIMM23 to no gene of release 116; TIMM23 is ENSG00000265354 now.",
    );
  });

  it("says that a name is another now only where the gene had it as its symbol and no other gene has it", () => {
    const renamed = answer("became_renamed");
    const [gene = ""] = renamed.answer_genes;
    const said = (more: object) => {
      const result = { ...renamed, ...more };
      const sentence = text(becameOf(result, human)) ?? "";
      expect(isRenamed(result)).toBe(sentence.includes(" is now "));
      return sentence;
    };
    const path = (names: [string, number, number][]) => ({
      path: {
        ...renamed.path,
        lives: renamed.path?.lives.map((life) => ({
          ...life,
          names: names.map(([name, first, last]) => ({ name, database: "HGNC Symbol", releases: [[first, last]] })),
        })),
      },
    });
    const candidates = (more: object) => ({ candidates: renamed.candidates.map((c) => ({ ...c, ...more })) });
    const symbol = "At release 75, GNB2L1 was the symbol of the gene now called RACK1.";
    const name = "At release 75, GNB2L1 was a name of the gene now called RACK1.";
    expect(said({})).toBe("GNB2L1 is now RACK1.");
    // Another gene's symbol today: one that the answer sets apart, too.
    expect(said({ symbol_of: ["ENSG00000000003.1"] })).toBe(symbol);
    expect(said({ symbol_of: [gene] })).toBe("GNB2L1 is now RACK1.");
    expect(said({ agreement: "contested" })).toBe(symbol);
    const [note] = renamed.notes;
    expect(said({ notes: [...renamed.notes, { ...note, code: "name_elsewhere" }] })).toBe(symbol);
    // Not its symbol then, nor before: only a name that a database gave it.
    const { had_by } = renamed;
    const only = {
      had_by: had_by && {
        ...had_by,
        genes: had_by.genes.map((one) => ({
          ...one,
          given_by: one.given_by.map((by) => ({ ...by, kind: "name" as const })),
        })),
      },
    };
    expect(said({ ...candidates({ authority: false }), ...only, ...path([["RACK1", 48, 116]]) })).toBe(name);
    expect(
      said({
        ...candidates({ authority: false }),
        ...only,
        ...path([
          ["GNB2L1", 48, 60],
          ["RACK1", 61, 116],
        ]),
      }),
    ).toBe("GNB2L1 is now RACK1.");
    // Both at once: neither took over.
    expect(
      said(
        path([
          ["GNB2L1", 48, 84],
          ["RACK1", 70, 116],
        ]),
      ),
    ).toBe(symbol);
    // Read as today, it is a synonym; the symbol of another gene since is no name of this one.
    const today = answer("became_former_symbol");
    const other = { reason: "other_release", match: "exact", genes: ["ENSG00000000003.1"], releases: [100, 101] };
    expect(text(becameOf(today, human))).toMatch(/ is now /);
    expect(
      text(becameOf({ ...today, other_readings: [...today.other_readings, other] } as ConversionResult, human)),
    ).toMatch(/ is another name of /);
  });

  it("says first what a bare number was read as, whatever became of its gene", () => {
    const result = answer("number_other_scheme");
    const single = {
      ...result,
      change: "renamed",
      answer_genes: result.answer_genes.slice(0, 1),
      display_names: {},
      certainty: null,
    };
    const [gene = ""] = single.answer_genes;
    const said = (more: object) => text(becameOf({ ...single, ...more } as ConversionResult, human));
    const symbols = { [gene]: "PPP1R10" };
    expect(said({ symbols })).toBe("Read as a Havana transcript number of release 52, 1898 leads to PPP1R10.");
    expect(said({ symbols, answer_read: [gene] })).toBe(
      "Read as a Havana transcript number of release 52, 1898 was linked by Ensembl to PPP1R10.",
    );
    expect(said({ symbols, answer_read: [gene], from_databases: ["EntrezGene"] })).toMatch(
      /^Read as an NCBI gene number of release 52, /,
    );
    expect(said({ status: "unresolved", change: "retired", answer_genes: [], candidates: [] })).toMatch(
      /^Read as a Havana transcript number of release 52, Ensembl links the gene of 1898 to no gene /,
    );
  });

  it("makes a character that shows nothing visible", () => {
    expect(text(becameOf({ ...answer("not_found"), query_id: "TP53\u200b" }, human))).toBe(
      "TP53⟨U+200B⟩ is not in the human data.",
    );
  });
});

describe("every recorded answer", () => {
  const all = conversions().map(({ entry, result }) => ({ name: `${entry.organism} ${entry.name}`, result }));

  it("is said whole: no hole, no doubled space, nothing of code", () => {
    for (const { name, result } of all) {
      const lines = [
        becameOf(result, human),
        howOf(result),
        sureOf(result),
        adviceOf(result),
        ...weighedOf(result, dates).flatMap((w) => [[w.lead], w.text]),
        ...result.answer_genes.map((g) => [reasonOf(result, g) ?? ""]),
      ].map(text);
      for (const line of lines) expect(line ?? "", name).not.toMatch(/undefined|null|NaN|\s[.,;]|\s\s|`/);
      // At its longest the answer names four IDs of 18 characters (a tie of three genes, the ID asked).
      expect(text(becameOf(result, human)), name).toMatch(/^\S.{8,160}\.$/u);
    }
  });

  it("is said by the words the documentation gives for its status and its route", () => {
    for (const { name, result } of all) {
      const begins = (said: string, family: string, code: string) =>
        SHOWN[family]?.[code]?.some((words) =>
          said.toLowerCase().startsWith(words.replace(/, several IDs$|(?<=, no) ID$/, "").toLowerCase()),
        );
      // One gene and a rival stand under their names, "HBD or HBB", in the place of "Not settled".
      const names = statusOf(result).includes(" or ") && result.certainty?.code === "to_decide" && !result.tie;
      const status = names ? "Not settled" : statusOf(result);
      if (status !== "Not an ID of that database")
        expect(begins(status, "statuses", toldStatus(result)), `${name}: ${status}`).toBe(true);
      const link = linkOf(result);
      const decided = decidedRoute(result);
      if (link === null || decided === null || link.startsWith("read at") || link.startsWith("ID kept")) continue;
      const route = decided === "same_id" && link === "recorded link" ? "gene_record" : decided;
      expect(begins(link, "routes", route), `${name}: ${link}`).toBe(true);
    }
  });

  it("is said an inferred link where it is one, and never claimed as what the gene is now", () => {
    for (const { name, result } of all.filter((a) => a.result.route === "inferred")) {
      expect(linkOf(result), name).toMatch(/^inferred link/);
      expect(text(becameOf(result, human)), name).not.toMatch(/ is now ENS/);
    }
  });

  it("claims no agreement where it was read at the target release, and says whose record it is", () => {
    for (const { name, result } of all.filter((a) => a.result.decided_by === "same_release" && !a.result.tie)) {
      expect(text(sureOf(result)), name).toBeNull();
      if (result.answer_genes.length) expect(text(howOf(result, human)), name).toMatch(/Ensembl|HGNC|MGI|NCBI|UniProt/);
    }
  });

  it.each([
    // The symbol of today, by all who call the gene so.
    ["tp53", "HGNC, NCBI and UniProt call this gene TP53 at release 116."],
    ["symbol_ins_to_56", "HGNC and NCBI call this gene INS at release 56."],
    // A former symbol: until when, who still lists it, and what a list of that time means.
    [
      "became_former_symbol",
      "GNB2L1 was this gene’s symbol until 2016; HGNC still lists it as another name. A list of that time means the same gene.",
    ],
    // CBWD3 was another gene's at other releases.
    ["case_other_release", "CBWD3 was this gene’s symbol until 2022; HGNC still lists it as another name."],
    ["became_synonym", "HGNC lists it as a synonym of the gene at release 116."],
    ["became_two_readings", "HGNC lists it as a synonym of both genes at release 116."],
    ["became_name_on_two_genes", "NCBI and UniProt give the gene this name at release 116."],
    ["became_gene_id", "The gene ID is current: Ensembl lists it at release 116."],
    ["retired_at_its_release", "Ensembl lists the gene ID at release 67."],
    ["became_transcript", "The transcript ID is current: Ensembl lists it with the gene at release 116."],
    ["typed_isoform", "Ensembl links this isoform to the gene at release 116."],
    ["note_number_read", "Ensembl links this NCBI gene ID to all 10 genes at release 116."],
  ])("says why an answer read at its target is right: %s", (name, how) => {
    expect(text(howOf(answer(name), { ...setting(name), dates }))).toBe(how);
  });

  it("names who gives a symbol by the organism: HGNC's are of human genes, and Ensembl carries them over", () => {
    const pig = JSON.parse(fixture("sus_scrofa", "convert_symbol_ins").raw) as ConversionResult;
    expect(text(howOf(pig, human))).toBe("Ensembl, NCBI and UniProt call this gene INS at release 116.");
  });

  it("says of a number read at an earlier release why there, and which numbers yours must be", () => {
    const said = (result: ConversionResult) => {
      const line = weighedOf(result, dates).find((w) => w.code === "bare_number");
      return line && textOf(line.text);
    };
    const result = answer("number_other_scheme");
    expect(said(result)).toBe(
      "No later release has 1898 as an ID, so it was read there. Check that your numbers are Havana transcript IDs.",
    );
    expect(said({ ...result, read_at_given: result.read_at })).toMatch(/^1898 is a bare number, /);
  });

  it("says of a gene whose transcripts are divided evenly where the others are, and not that nothing speaks against it", () => {
    expect(text(sureOf(answer("became_even_share")))).toBe("1 of the gene’s 2 transcripts is in ENSG00000290894.");
    for (const { result } of conversions()) {
      const read = new Set(result.answer_read);
      const kept = Math.max(0, ...result.candidates.filter((c) => c.best).map((c) => c.content?.[0] ?? 0));
      const even = result.candidates.some(
        (c) => c.content && c.content[0] >= kept && read.has(c.entry_gene) && !result.answer_genes.includes(c.gene),
      );
      if (even) expect(text(sureOf(result)) ?? "", result.query_id).not.toContain("nothing speaks against it");
    }
  });

  it("tells a transcript that is in another gene now than the one the answer follows", () => {
    const result = answer("became_transcript_moved");
    const [first] = weighedOf(result, dates);
    expect(text(sureOf(result))).toBeNull();
    expect(first && [first.tone, textOf(first.text)]).toEqual([
      "warning",
      "At release 116, Ensembl lists ENST00000456328 in ENSG00000290825. This answer is the gene it was in at release 100.",
    ]);
    // A row of a list, which holds no path, says it too.
    expect(weighedOf({ ...result, path: null }, dates)[0]).toEqual(first);
  });

  it("says which of two genes to take for a name read at a release, by who wrote it", () => {
    const said = (name: string) => {
      const line = weighedOf(answer(name), dates).find((w) => w.code === "rival");
      return line && [line.lead, textOf(line.text)];
    };
    // One gene had the name then, and another has it now.
    expect(said("became_name_passed_on")).toEqual([
      "Which one depends on your source",
      "NAA38 has been the symbol of ENSG00000183011 since release 76 (2014): take that gene if an author wrote the name. In a table made with release 75 it meant ENSG00000128534, which this answer follows.",
    ]);
    // Both had it then, by one database or another.
    expect(said("became_two_of_one_name")).toEqual([
      "Which one depends on your source",
      "TUBB3 has been the symbol of ENSG00000258947 since release 77 (2014), and a name of it since release 64 (2011): take that gene if an author wrote the name. In a table made with release 75 it can also mean ENSG00000198211, which this answer follows.",
    ]);
  });

  it("names the genes that have the name of a settled symbol too, or had it at the release asked, and when", () => {
    const covered = { began: 48, latest: 116 };
    const first = (name: string) =>
      weighedOf(answer(name), dates, covered)
        .filter((line) => line.first)
        .map((line) => [line.tone, line.lead, textOf(line.text)]);
    expect(first("became_named_today_too")).toEqual([
      ["fact", "Also a name of BRIP1", "HGNC lists BACH1 as a synonym of BRIP1 (ENSG00000136492)."],
    ]);
    expect(first("became_named_then_too")).toEqual([
      [
        "fact",
        "Also a name of MSANTD7 at release 95",
        "HSPA14 was the symbol of MSANTD7 (ENSG00000284024) at release 97 (July 2019), and a name of it at releases 92 to 104 (2018 to 2021).",
      ],
    ]);
    expect(first("became_named_then_too_longer")).toEqual([
      [
        "fact",
        "Also a name of another gene at release 84",
        "SERPINA3 was the symbol of ENSG00000273259 at releases 77 to 79 (2014 to 2015), and a name of it at releases 74 to 87 (2013 to 2016).",
      ],
    ]);
    // Asked of today, that gene had the name in passing: its own page of the record tells of it.
    const today = { ...answer("became_named_then_too"), read_at_given: null };
    expect(weighedOf(today, dates, covered).filter((line) => line.first)).toEqual([]);
  });

  it("says that nothing speaks against an answer only where no line of it names another gene", () => {
    const covered = { began: 48, latest: 116 };
    const alone = answer("became_number_kept");
    expect(text(sureOf(alone, covered))).toBe("No evidence contradicts it.");
    // The name went to another gene after the release that the answer is for.
    const later = { ...answer("became_named_today_too"), certainty: alone.certainty, to_release: 80 };
    const agreed: ConversionResult = { ...later, agreement: "single", read_at: { first: 70, last: 70 } };
    expect(weighedOf(agreed, dates, covered).map((line) => line.lead)).toContain("Also a name of BRIP1");
    expect(text(sureOf(agreed, covered)) ?? "").not.toMatch(/speaks against/);
  });

  it("weighs the number in a name that NCBI made of it", () => {
    const lines = (name: string) =>
      weighedOf(answer(name), dates, { began: 48, latest: 116 }).map((line) => [
        line.tone,
        `${line.lead}. ${textOf(line.text)}`,
      ]);
    expect(lines("became_number_of_another")[0]).toEqual([
      "warning",
      "Its number leads to another gene. NCBI makes such a name of a gene’s number. NCBI gene 389458 leads to RBAKDN (ENSG00000273313).",
    ]);
    expect(lines("became_number_given_up")[0]).toEqual([
      "warning",
      "This gene has another entry now. NCBI makes such a name of a gene’s number. Ensembl links number 100506746 to no gene any more, and this gene to another. The two were as likely entries of two genes: look it up in its database.",
    ]);
    // The number is the gene's still, so the answer does not rest on the release that last had the name.
    expect(lines("became_number_kept")[0]).toEqual([
      "fact",
      "Last seen at release 49 (March 2008). At release 116, Ensembl links the number in it, NCBI gene 387911, to this gene.",
    ]);
  });

  it("names the genes of such a number by what tells them apart", () => {
    const one = answer("became_number_of_another");
    const said = (genes: Record<string, string>) => {
      const rivals = Object.keys(genes).map((gene) => ({
        gene,
        claims: ["number_in_name" as const],
        symbol: null,
      }));
      const certainty = { code: "to_decide" as const, because: [], rivals };
      return textOf(becameOf({ ...one, symbols: { ...one.symbols, ...genes }, certainty }, human));
    };
    expect(said({ "ENSG1.1": "ONE", "ENSG2.1": "TWO" })).toMatch(/; NCBI gene 389458 leads to ONE and TWO\.$/);
    // One that is called as the answer's gene is, or as another of them, goes by its ID.
    expect(said({ "ENSG1.1": "RBAK", "ENSG2.1": "TWO" })).toMatch(/ leads to ENSG1 and TWO\.$/);
    expect(said({ "ENSG1.1": "TWO", "ENSG2.1": "TWO" })).toMatch(/ leads to ENSG1 and ENSG2\.$/);
    expect(said(Object.fromEntries(["1", "2", "3", "4", "5"].map((n) => [`ENSG${n}.1`, "MANY"])))).toMatch(
      / leads to 5 other gene IDs\.$/,
    );
  });

  it("says of transcripts whether they are in a gene or were replaced there, with their evidence and without", () => {
    const sentence = (result: ConversionResult) => textOf(becameOf(result, human));
    const one = answer("became_transcripts_replaced");
    expect(sentence({ ...one, evidence: [] })).toBe(sentence(one));
    const links: ConversionResult["candidates"][number]["links"] = ["kept_transcript", "transcript_history"];
    const mixed = { ...one, evidence: [], candidates: one.candidates.map((c) => ({ ...c, links })) };
    expect(sentence(mixed)).toBe(
      "ENSG00000182230 was retired after release 106; all 15 of its transcripts are now in ENSG00000289731, or were replaced by transcripts there.",
    );
  });

  it("advises what tells the genes of a tie apart, and nothing that was given already", () => {
    const advice = (result: ConversionResult, given = {}) => text(adviceOf(result, { ...human, ...given }));
    // A name: at an earlier release it was the symbol of one of the two.
    const name = answer("became_two_readings");
    expect(advice(name)).toBe("Give the release or the year of your data.");
    expect(advice({ ...name, read_at_given: name.read_at })).toMatch(/^Keep (both|them all) unless/);
    // A number: a database holds it for one of the genes and not for the others.
    const number = answer("note_number_read");
    const [database = ""] = number.from_databases;
    const candidates = number.candidates.map((c, i) => ({ ...c, entry_databases: i ? [database] : ["Another"] }));
    const read = { ...number, candidates, read_at_given: number.read_at };
    expect(advice(read)).toBe("Give the database the identifier comes from.");
    expect(advice({ ...read, read_at_given: null })).toBe(
      "Give the release or the year of your data, or the database the identifier comes from.",
    );
    expect(advice(read, { fromDatabase: database })).toMatch(/^Keep (both|them all) unless/);
  });

  it("counts the readings of a Greek letter in its verb", () => {
    const result = answer("typed_greek_letter");
    const [reading] = result.other_readings;
    if (!reading) throw new Error("no reading of the letter is recorded");
    const two = { ...result, other_readings: [reading, { ...reading, graph_id: "TNF-A" }] };
    expect(text(becameOf(two, human))).toBe("TNFα is not in the human data, but TNFA and TNF-A are.");
  });

  it("says the release where its year is not known", () => {
    expect(text(howOf(answer("became_former_symbol"), human))).toMatch(
      /^GNB2L1 was this gene’s symbol until release 84;/,
    );
  });

  it("has every warning of IDTrack listed, or said by a line above the list", () => {
    const above = ["tie", "contested", "transcript_record", "same_coordinates", "shared_identifier"];
    const said = ["id_kept_content_moved", "split", "spreadsheet_date", "greek_letter"];
    for (const { name, result } of all) {
      // Another meaning that leads to no gene, beside an answer that is no gene either, is nothing to weigh.
      const none = result.answer_genes.length ? [] : ["other_release"];
      const listed = new Set(weighedOf(result, dates).map((w) => w.code));
      // Whom a name was given to, and when, is said of its record: of a tie, with what each of its genes had it as.
      if (["also_given", "other_release", "rival", "tie_of_names"].some((code) => listed.has(code)))
        for (const code of ["other_release", "other_reading", "name_elsewhere", "name_now_another_gene"])
          listed.add(code);
      if (listed.has("tie_of_names")) listed.add("match_synonym");
      const how = text(howOf(result, human)) ?? "";
      const synonym = / as (?:a synonym|another name)/.test(how) ? ["match_synonym"] : [];
      // Another reading that leads to the same gene, or to none, is none to weigh either.
      const elsewhere = result.other_readings.some((read) =>
        read.genes.some((gene) => !result.answer_genes.includes(gene)),
      );
      const nowhere = ({ code }: ConversionResult["notes"][number]) =>
        !elsewhere && ["other_release", "other_reading"].includes(code);
      for (const note of result.notes.filter((n) => n.tone === "warning"))
        if (!listed.has(note.code) && !nowhere(note))
          expect([...above, ...said, ...none, ...synonym], `${name}: ${note.code}`).toContain(note.code);
    }
  });

  it("reads the same in a list, which holds no path, but for what only the path tells", () => {
    for (const { name, result } of all.filter((a) => a.result.path)) {
      const row = text(becameOf({ ...result, path: null }, human)) ?? "";
      const page = text(becameOf(result, human)) ?? "";
      const plain = (s: string) =>
        s
          .replace(/ after release \d+/, "")
          // The ID at which the history ends, which may be a later one than the ID asked, stands in the path alone.
          .replace(/^Ensembl’s history of (\S+) ends at release \d+/, "$1 was retired")
          // That the gene had both symbols at once is shown by the path alone.
          .replace(
            /^At releases? \d+(?: to \d+)?, (\S+) was (?:a name|the symbol) of the gene now called /,
            "$1 is now ",
          )
          .replace(/ is (?:now|another name of) /, " is, or was, ")
          .replace(/^Ensembl links .+ to no gene/, "Ensembl links it to no gene")
          .replace(/^\S+ is not listed at (release \d+); it returns at .+/, "Ensembl links it to no gene of $1.");
      expect(plain(row), name).toBe(plain(page));
    }
  });
});

describe("what to weigh", () => {
  const warnings = (name: string) =>
    weighedOf(answer(name), dates, { began: FIRST, latest: LATEST })
      .filter((w) => w.tone === "warning")
      .map((w) => `${w.lead}. ${textOf(w.text)}`);

  it("says when an identifier was last seen, where no release was given", () => {
    expect(warnings("became_last_seen_accession")).toEqual([
      "Last seen at release 104 (May 2021). No later release links Q49AI9 to a gene, so it was read there. Look it up in Uniprot/SPTREMBL before you rely on it.",
    ]);
    expect(warnings("became_last_seen_clone_name")).toEqual([
      "Last seen at release 103 (February 2021). No later release gives AL031985.3 to a gene, so it was read there.",
    ]);
    // An Ensembl ID that ended says so in its first sentence; an identifier read as given was asked there.
    for (const name of ["became_same_place", "became_shared_identifier", "became_renamed", "tp53"])
      expect(lastSeenOf(answer(name)), name).toBeNull();
  });

  it("takes a former symbol of the gene for no warning", () => {
    // Read at its target, the answer's own line says all of it.
    expect(weighedOf(answer("became_former_symbol"), dates)).toEqual([]);
    const later = conversions().filter(
      ({ result }) =>
        result.decided_by !== "same_release" &&
        weighedOf(result, dates).some((w) => w.lead === "A former symbol of this gene"),
    );
    expect(later.length).toBeGreaterThan(0);
    for (const { entry, result } of later)
      expect(weighedOf(result, dates).find((w) => w.code === "match_synonym")?.tone, entry.name).toBe("fact");
  });

  it("goes on with the name Ensembl shows for a gene without a symbol, where it is not the text typed", () => {
    const result = answer("became_last_seen_clone_name");
    const gene = result.answer_genes[0] ?? "";
    const shown = (name: string, more: Partial<ConversionResult> = {}) =>
      text(
        becameOf(
          { ...result, display_names: { [gene]: { database: "RFAM label", name } }, ...more },
          setting("became_last_seen_clone_name"),
        ),
      );
    expect(shown("Y_RNA")).toBe(
      "AL031985.3 was Ensembl’s name for ENSG00000260920 until release 103; it has no official symbol, and Ensembl shows it as Y_RNA.",
    );
    expect(shown("AL031985.3")).toBe(
      "AL031985.3 was Ensembl’s name for ENSG00000260920 until release 103; it has no official symbol.",
    );
    expect(shown("Y_RNA", { read_at_given: { first: 103, last: 103 } })).toBe(
      "At release 103, AL031985.3 was Ensembl’s name for ENSG00000260920, which has no official symbol; Ensembl shows it as Y_RNA.",
    );
    // A name that an authority gave and Ensembl did not show is not called Ensembl's.
    const candidates = result.candidates.map((c) => ({ ...c, display_name: false, authority: true }));
    expect(shown("Y_RNA", { candidates })).toMatch(/^AL031985.3 was a name of ENSG00000260920 until release 103;/);
  });

  it("names the gene whose symbol a text is in other letters, where it was read as another name in its own", () => {
    expect(warnings("change_reassigned")).toEqual([
      "Which one depends on your source. HGNC and NCBI listed Vma21 as a synonym of ATP6V0E1 (ENSG00000113732) at releases 48 to 87 (2007 to 2016); VMA21 has been the symbol of ENSG00000160131 since release 53 (2009).",
    ]);
  });

  it("says where the text leads to a gene that never had it, when it is read at another release", () => {
    const given = answer("became_former_symbol");
    const reading = { reason: "other_release", match: "exact", graph_id: "GNB2L1", releases: [60, 61] };
    const read = (genes: string[]) => ({ ...given, other_readings: [{ ...reading, genes }] }) as ConversionResult;
    const line = (genes: string[]) => {
      const found = weighedOf(read(genes), dates).find((w) => w.code === "other_release");
      return found && `${found.lead}. ${textOf(found.text)}`;
    };
    const [own = ""] = given.answer_genes;
    expect(line([own, "ENSG00000999999.1"])).toBe(
      "Another answer at other releases. Read at releases 60 and 61 (2010 to 2011), GNB2L1 leads to ENSG00000999999 as well. If your data is from then, give its release.",
    );
    expect(line(["ENSG00000999999.1"])).toMatch(/leads to ENSG00000999999 instead\./);
    expect(line([own])).toBeUndefined();
  });

  it("says a synonym, a score, an isoform and a name of other databases in the words of a reader", () => {
    const line = (result: ConversionResult, code: string) => {
      const found = weighedOf(result, dates, { latest: LATEST }).find((w) => w.code === code);
      return found && textOf(found.text);
    };
    expect(line(answer("name_other_sources"), "rival")).toBe(
      "HLA-DRB3 has been the symbol of ENSG00000196101 since release 55 (2009); it has been the symbol of ENSG00000230463 and ENSG00000231679 since release 61 (2011), with breaks, all outside the reference sequence.",
    );
    expect(line(answer("tie_entry_genes"), "tie_of_names")).toBe(
      "HGNC lists MAT1 as a synonym of MNAT1 (ENSG00000020426) and PEA15 (ENSG00000162734).",
    );
    expect(line(answer("became_copies"), "outside_reference")).toBe(
      "At release 116, all 3 copies lie on a haplotype, a patch or an alternative locus (HSCHR6_MHC_SSTO_CTG1, HSCHR6_MHC_MANN_CTG1 and HSCHR6_MHC_MCF_CTG1). Data aligned to the reference sequence alone has no counts for them.",
    );
    const scored = answer("became_renamed");
    const [note] = scored.notes.filter((n) => n.code === "lowest_score");
    if (!note) throw new Error("no score is recorded");
    const said = (text: string) => line({ ...scored, notes: [{ ...note, text }] }, "lowest_score");
    const steps = ` (highest possible: 1), from release ${note.releases.join(" to ")}.`;
    expect(said("… path is 0.738775, at 54→55.")).toBe(`0.739${steps}`);
    expect(said("… path is 0.99995, at 54→55.")).toBe(`0.99995${steps}`);
    expect(said("Another sentence.")).toBe("Another sentence.");
    const isoform = answer("typed_isoform");
    expect(line({ ...isoform, decided_by: "record", read_at: { first: 100, last: 100 } }, "match_isoform")).toBe(
      "Ensembl attaches P04637-2 to translations of this gene.",
    );
  });

  it("begins with what the text was read as, since that decides the rest", () => {
    const codes = (name: string) => weighedOf(answer(name), dates).map((w) => w.code);
    expect(codes("number_other_scheme")[0]).toBe("bare_number");
    const ofReading = /^(match_|bare_number$|number_read$|read_at_another_release$|answers_differ_in_range$)/;
    for (const { entry, result } of conversions()) {
      const own = new Set<string>(result.notes.filter((n) => n.code !== "other_release").map((n) => n.code));
      const lines = weighedOf(result, dates).filter((w) => own.has(w.code));
      const reading = lines.map((w) => w.tone === "warning" && ofReading.test(w.code));
      expect(reading, entry.name).toEqual([...reading].sort((a, b) => Number(b) - Number(a)));
    }
  });

  it("names another gene that had the same name, which IDTrack's own readings leave out", () => {
    expect(answer("other_meaning").other_readings).toEqual([]);
    expect(warnings("other_meaning")).toEqual([
      "Also once the symbol of MIR493HG. MEG8 was the symbol of MIR493HG (ENSG00000258399) at releases 65 to 88 (2011 to 2017). If your data is from then, give its release.",
    ]);
    expect(releasesOfOtherMeanings(answer("other_meaning"))).toEqual([88]);
    expect(answer("other_meaning_at_its_release").answer_genes).toEqual(["ENSG00000258399.10"]);
    // Read there, it is that gene, and nothing is said of other times.
    expect(warnings("other_meaning_at_its_release").join(" ")).not.toContain("at other times");
  });

  it("names the gene that the official symbol belongs to", () => {
    expect(warnings("became_name_on_two_genes")[0]).toBe(
      "Which one depends on your source. NCBI and UniProt give the name CAST to ENSG00000310517; it is the symbol of ENSG00000153113; HGNC lists it as a synonym of POLR1G (ENSG00000117877) and ERC2 (ENSG00000187672).",
    );
  });

  it("says what a contested answer rests on and what speaks against it", () => {
    expect(text(sureOf(answer("became_content_moved_contested")))).toBe(
      "Contested: its transcripts name ENSG00000225746. IDTrack follows Ensembl’s gene history.",
    );
  });

  it("names the gene that speaks against an answer where it is no candidate", () => {
    expect(text(sureOf(answer("became_contested_by_place")))).toBe(
      "Contested: its place on the genome names ENSG00000283666. IDTrack follows Ensembl’s gene history.",
    );
  });

  it("does not say that nothing speaks against an answer beside a warning that does", () => {
    expect(warnings("became_symbol_passed_on_merged")).toHaveLength(1);
    expect(text(sureOf(answer("became_symbol_passed_on_merged")))).toBeNull();
    expect(text(sureOf(answer("became_versioned_id")))).toBe("No evidence contradicts it.");
  });

  it("opens a sentence with a word, not with a number", () => {
    const merged = weighedOf(answer("became_symbol_passed_on_merged"), dates).find((w) => w.code === "merged");
    expect(text(merged?.text ?? null)).toMatch(/^Two other genes \(/);
  });

  it("says an error in plain words, without the exception", () => {
    const failed = (input_error: boolean): ConversionResult => ({
      ...answer("tp53"),
      status: "error",
      notes: [
        {
          code: "error",
          tone: "warning",
          text: "The conversion of 'X’ raised ValueError: `X`.",
          genes: [],
          releases: [],
        },
      ],
      error: { type: "ValueError", message: "`X`.", input_error, code: "invalid_argument" },
    });
    expect(weighedOf(failed(true)).map((w) => textOf(w.text))).toEqual([
      "IDTrack does not take this text as an identifier. The API’s answer has its message.",
    ]);
    expect(textOf(weighedOf(failed(false))[0]?.text ?? [])).toMatch(/^IDTrack met an error on this identifier/);
  });

  it("does not repeat IDTrack's words of a replacement where the ID was kept, nor back in time", () => {
    for (const name of ["became_content_moved", "became_replaced_back"])
      expect(
        weighedOf(answer(name), dates).map((w) => w.code),
        name,
      ).not.toContain("replaced");
  });

  it("says what each gene of a tie rests on", () => {
    const reasons = (name: string) => {
      const result = answer(name);
      return result.answer_genes.map((g) => reasonOf(result, g));
    };
    expect(reasons("became_content_moved")).toEqual(["keeps the gene ID", "has 6 of the 7 transcripts of release 84"]);
    expect(reasons("became_two_readings")).toEqual(["a synonym in HGNC Symbol", "its symbol at releases 48–97"]);
    expect(reasons("became_tied_by_inference")).toEqual([
      "carried ENST00000502581.1",
      expect.stringMatching(/^carried /) as string,
    ]);
  });
});

describe("an entry of a database that another gene has now", () => {
  const PROTEIN = "RefSeq_peptide";
  const given = (kind: NameKind, database: string, of: "translation", ...releases: [number, number][]) => ({
    kind,
    database,
    of,
    releases,
  });
  const dated = result("NP_000657", [["ENSG1.1", null]], {
    from_databases: [PROTEIN],
    decided_by: "record",
    change: "unchanged",
    answer_genes: ["ENSG1.1"],
    answer_read: ["ENSG1.1"],
    read_at: { first: 48, last: 48 },
    read_at_given: { first: 48, last: 48 },
    symbols: { "ENSG1.1": "ONE-TWO", "ENSG2.1": "TWO" },
    had_by: {
      count: 2,
      genes: [
        { gene: "ENSG1", genes: ["ENSG1.1"], given_by: [given("identifier", PROTEIN, "translation", [48, 55])] },
        { gene: "ENSG2", genes: ["ENSG2.1"], given_by: [given("identifier", PROTEIN, "translation", [56, 116])] },
      ],
    },
    certainty: {
      code: "to_decide",
      because: ["name_today"],
      rivals: [{ gene: "ENSG2.1", symbol: "TWO", claims: ["name_today"] }],
    },
  });

  it("is told as Ensembl's link that changed", () => {
    const accession = { ...dated, candidates: dated.candidates.map((one) => ({ ...one, authority: false })) };
    const [first] = weighedOf(accession, dates, { began: 48, latest: 116 });
    expect(first?.code).toBe("rival");
    expect(textOf(first?.text ?? [])).toBe(
      "NP_000657 is a RefSeq peptide ID of TWO (ENSG2). The ID is of one entry, whatever the release: look up there whose it is.",
    );
  });

  it("names two gene IDs of one symbol by their IDs", () => {
    const twins = { ...dated, symbols: { "ENSG1.1": "TWO", "ENSG2.1": "TWO" } };
    expect(statusOf(twins)).toBe("Two gene IDs of TWO");
    expect(textOf(becameOf(twins, { latest: 116, dates }))).toMatch(/it is now a RefSeq peptide ID of ENSG2\.$/);
    const accession = { ...twins, candidates: twins.candidates.map((one) => ({ ...one, authority: false })) };
    const [first] = weighedOf(accession, dates, { began: 48, latest: 116 });
    expect(first?.lead).toBe("Ensembl links it to another gene ID now");
  });
});

describe("a warning that names a gene", () => {
  it("is a first line where no other names the gene, and waits under the drawing where one does", () => {
    const read = result("NAME", [["ENSG1.1", "ONE"]], {
      certainty: { code: "noted", because: ["note"], rivals: [] },
      other_readings: [
        { reason: "other_release", releases: [83, 91], genes: ["ENSG1.1", "ENSG2.1"], match: "exact" },
      ] as ConversionResult["other_readings"],
      notes: [
        { code: "places_apart", tone: "warning", text: "A step to another place.", releases: [], genes: [] },
      ] as unknown as ConversionResult["notes"],
    });
    const firstOf = (answer: ConversionResult) =>
      Object.fromEntries(weighedOf(answer, dates).map(({ code, first = false }) => [code, first]));
    expect(firstOf(read)).toEqual({ other_release: true, places_apart: false });
    // Of an answer that is settled nothing is a warning.
    expect(firstOf({ ...read, certainty: { code: "settled", because: [], rivals: [] } })).toEqual({
      other_release: false,
      places_apart: false,
    });
  });
});

describe("a synonym read where the data hold the last of its database's", () => {
  it("is not said to be given up", () => {
    const read = result("nephrin", [["ENSG1.1", null]], {
      graph_id: "synonym_id::nephrin",
      match: "synonym:exact",
      from_databases: ["NCBI gene (formerly Entrezgene)"],
      decided_by: "record",
      change: "unchanged",
      answer_genes: ["ENSG1.1"],
      answer_read: ["ENSG1.1"],
      read_at: { first: 87, last: 87 },
      read_at_given: null,
      symbols: { "ENSG1.1": "ONE" },
    });
    const seen = (synonymsUntil: Record<string, number>) => {
      const lines = weighedOf(read, dates, { began: 48, latest: 116, synonymsUntil });
      return textOf(lines.find((line) => line.code === "last_seen")?.text ?? []);
    };
    expect(seen({ "NCBI gene (formerly Entrezgene)": 87 })).toBe(
      "Later releases have no NCBI synonyms, so nephrin was read there. Look it up in NCBI gene before you rely on it.",
    );
    expect(seen({})).toBe(
      "No later release links nephrin to a gene, so it was read there. Look it up in NCBI gene before you rely on it.",
    );
  });
});
