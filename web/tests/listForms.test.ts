// The forms in which files write one identifier with more around it, each with a line of a public file or its real parts:
// UniProt's FASTA and MaxQuant's groups (PRIDE PXD061033 and PXD012172), DIA-NN's (PXD055337), GEO's annotations (GPL570,
// GPL6244), GENCODE's and Ensembl's files, ClinVar's names of variants.
import { describe, expect, it } from "vitest";
import { formOf, isChange, markOf } from "../src/lib/list/forms";
import { noGenesIn } from "../src/lib/list/noGenes";
import { readList, type ListReading } from "../src/lib/list/read";
import { nounOf, readingWords } from "../src/lib/list/words";

const asked = ({ question, header }: ListReading) =>
  question?.kind === "column" ? question.columns.map((c) => header?.[c]) : question;

describe("a form is read for its identifier", () => {
  it.each([
    ["sp|P05787|K2C8_HUMAN", "P05787"],
    ["tr|A0A024QZ42|A0A024QZ42_HUMAN", "A0A024QZ42"],
    ["sp|O75340-2|PDCD6_HUMAN", "O75340-2"],
    [">sp|P05787|K2C8_HUMAN Keratin, type II cytoskeletal 8 OS=Homo sapiens OX=9606 GN=KRT8 PE=1 SV=7", "P05787"],
    ["P05787|K2C8_HUMAN", "P05787"],
    ["K2C8_HUMAN|P05787", "P05787"],
    ["gi|4557757|ref|NP_000240.1|", "NP_000240.1"],
    ["ENST00000832824.1|ENSG00000290825.2|-|-|DDX11L16-260|DDX11L16|1379|lncRNA|", "ENST00000832824.1"],
    ["ENSG00000141510.18|ENST00000269305.9", "ENSG00000141510.18"],
    ["ENSG00000141510|TP53", "ENSG00000141510"],
    ["gene:ENSG00000186092", "ENSG00000186092"],
    ["transcript:ENST00000390473.1", "ENST00000390473.1"],
    ["uniprotkb:P05787", "P05787"],
    ["entrez gene/refseq:NM_000546.6", "NM_000546.6"],
    ["NM_000235.4(LIPA):c.129C>G (p.Tyr43Ter)", "NM_000235.4"],
    ["NM_001042492.3(NF1):c.6007-5A>G", "NM_001042492.3"],
    ["NM_001017995.3(SH3PXD2B):c.969del (p.Arg324fs)", "NM_001017995.3"],
    ["NM_004006.2:c.[2376G>C;3103del]", "NM_004006.2"],
    ["NC_000023.11(NM_004006.2):c.357+1G>A", "NM_004006.2"],
    ["ENST00000269305.9:c.215C>G", "ENST00000269305.9"],
    ["TP53:NM_000546:exon5:c.G473T:p.R158L", "NM_000546"],
    ["BRAF:p.V600E", "BRAF"],
    ["BRCA1 c.68_69delAG", "BRCA1"],
    ["TP53|7157", "TP53"],
    ["REV__sp|P05787|K2C8_HUMAN", "REV__P05787"],
    ["contam_sp|P02769|ALBU_BOVIN", "contam_P02769"],
  ])("%s", (given, identifier) => {
    expect(formOf(given)?.identifier).toBe(identifier);
  });

  it.each([
    "GNB2L1",
    "RP11-34P13.7",
    "HLA-DRB1",
    "l(2)gl",
    "mt:CoI",
    "Su(var)205",
    "HGNC:11577",
    "NC_000007.14:g.140753336A>T",
    "A|B|C",
    "RBP-L|SUHL",
    "gi|4557757",
    "ENSG00000141510|ENSG00000012048",
    "sp|P05787|K2C8_HUMAN;sp|O95678|K2C75_HUMAN",
    "CON__ENSEMBL:ENSBTAP00000038253",
    "p53",
  ])("nothing is taken from %s", (given) => {
    expect(formOf(given)).toBeNull();
  });

  it("a change in a sequence is no name", () => {
    for (const word of ["c.68_69delAG", "p.V600E", "p.(Glu23fs)", "(p.Tyr43Ter)", "g.140753336A>T"])
      expect(isChange(word), word).toBe(true);
    for (const word of ["p53", "c-Myc", "C1orf112", "n.a.", "p.a"]) expect(isChange(word), word).toBe(false);
  });

  it("ends in time, whatever the text repeats", () => {
    const begun = performance.now();
    for (const part of ["c.1A>G:", "sp|", "a:", ">a ", "(p.A1", "CON__REV__", "c.[1;", "A // ", "p.*?=(["])
      readList(`${part.repeat(20_000)}\n${"x.1 c.1".repeat(5000)}`);
    expect(performance.now() - begun).toBeLessThan(2000);
  });
});

describe("proteomics", () => {
  const GROUPS = [
    "Protein IDs\tMajority protein IDs\tPeptides\tEvidence IDs",
    "CON__P02769;sp|P02768|ALBU_HUMAN;CON__P02768-1\tCON__P02769\t14\t37252;37253",
    "sp|P05787|K2C8_HUMAN;CON__P05787;CON__Q9H552;CON__H-INV:HIT000292931;sp|O95678|K2C75_HUMAN\tsp|P05787|K2C8_HUMAN;CON__P05787\t15\t9879;9880",
    "sp|P07996|TSP1_HUMAN;CON__Q28194\tsp|P07996|TSP1_HUMAN;CON__Q28194\t9\t1",
    "sp|O43303|CP110_HUMAN;REV__sp|Q6ZUS5|CC121_HUMAN\tsp|O43303|CP110_HUMAN\t2\t29579;29580",
  ].join("\n");

  it("MaxQuant's groups give their accessions, and count what is none of the sample's", () => {
    const asks = readList(GROUPS);
    expect(asked(asks)).toEqual(["Protein IDs", "Majority protein IDs"]);
    const read = readList(GROUPS, { column: 0 });
    expect(read.identifiers.filter((id) => markOf(id) === null)).toEqual([
      "P02768",
      "P05787",
      "O95678",
      "P07996",
      "O43303",
    ]);
    expect(noGenesIn(read.identifiers)).toEqual({ contaminant: 6, decoy: 1, spike: 0, sum: 0 });
    expect(nounOf(read.identifiers)).toEqual({ one: "name", many: "names" });
    expect(readingWords(read)).toEqual([
      "column 1, Protein IDs",
      "4 rows, 4 of them with several",
      "6 contaminants",
      "1 decoy",
    ]);
    expect(read.unwrapped).toEqual([{ cell: "sp|P02768|ALBU_HUMAN", identifier: "P02768" }]);
    // The person's own cells stay as they were.
    expect(read.rows[1]?.cells[0]).toBe("CON__P02769;sp|P02768|ALBU_HUMAN;CON__P02768-1");
  });

  it("the marks of other programs are told too, a decoy of a contaminant as a decoy", () => {
    for (const id of [
      "REV__P05787",
      "rev_P05787",
      "XXX_P05787",
      "DECOY_P05787",
      "REV__CON__P05787",
      "CON__REV__P05787",
    ])
      expect(markOf(id), id).toBe("decoy");
    for (const id of ["CON__P02769", "contam_P02769", "Cont_P02769"]) expect(markOf(id), id).toBe("contaminant");
    for (const id of ["REV1", "REV3L", "CON", "CONT", "XXX", "DECOY"]) expect(markOf(id), id).toBeNull();
  });

  it("DIA-NN's table offers its key first, and not the entry names", () => {
    const text = [
      "Protein.Group\tProtein.Ids\tProtein.Names\tGenes",
      "A0A024RBG1;O95989;Q96G61;Q9NZJ9\tQ8NFP7;A0A024RBG1;Q96G61;O95989;Q9NZJ9\tNUD11_HUMAN;NUD4B_HUMAN\tNUDT11;NUDT3;NUDT4;NUDT4B",
      "A0A024RBG1;Q96G61;Q9NZJ9\tQ8NFP7;A0A024RBG1;Q96G61;Q9NZJ9\tNUD11_HUMAN;NUDT4_HUMAN\tNUDT11;NUDT4;NUDT4B",
      "A0A024RBG1;Q9NZJ9\tQ8NFP7;A0A024RBG1;Q96G61;Q9NZJ9\tNUD4B_HUMAN\tNUDT4;NUDT4B",
    ].join("\n");
    expect(asked(readList(text))).toEqual(["Protein.Group", "Protein.Ids", "Genes"]);
  });

  it("a pasted column of UniProt's heads is a list, and no table of their parts", () => {
    const read = readList("sp|P05787|K2C8_HUMAN\nsp|P35527|K1C9_HUMAN\ntr|A0A024QZ42|A0A024QZ42_HUMAN");
    expect(read.shape).toBe("lines");
    expect(read.identifiers).toEqual(["P05787", "P35527", "A0A024QZ42"]);
    expect(read.rows[0]?.cells).toEqual(["sp|P05787|K2C8_HUMAN"]);
    const headers = readList(
      "Fasta headers\tn\n>tr|A0A024QZ42|A0A024QZ42_HUMAN HCG1985580, isoform CRA_c OS=Homo sapiens GN=PDCD6 PE=1 SV=1;>sp|O75340-2|PDCD6_HUMAN Isoform 2 of Programmed cell death protein 6 OS=Homo sapiens GN=PDCD6\t2\n;sp|P02765|FETUA_HUMAN Alpha-2-HS-glycoprotein OS=Homo sapiens OX=9606 GN=AHSG PE=1 SV=2\t4",
      { column: 0 },
    );
    expect(headers.identifiers).toEqual(["A0A024QZ42", "O75340-2", "P02765"]);
  });
});

describe("GEO's annotations", () => {
  const GPL570 = [
    "^Annotation",
    "!Annotation_date = Aug 09 2016",
    "#ID = ID from Platform data table",
    "!platform_table_begin",
    "ID\tGene title\tGene symbol\tGene ID",
    "1007_s_at\tmicroRNA 4640///discoidin domain receptor tyrosine kinase 1\tMIR4640///DDR1\t100616237///780",
    "1053_at\treplication factor C subunit 2\tRFC2\t5982",
    "117_at\theat shock protein family A (Hsp70) member 6\tHSPA6\t3310",
    "1552258_at\tuncharacterized LOC101930489///long intergenic non-protein coding RNA 152\tLOC101930489///LINC00152\t101930489///112597",
    "!platform_table_end",
  ].join("\n");

  it("three slashes part the names of a cell, and its numbers", () => {
    expect(readList(GPL570).header).toEqual(["ID", "Gene title", "Gene symbol", "Gene ID"]);
    expect(asked(readList(GPL570))).toEqual(["ID", "Gene symbol", "Gene ID"]);
    const names = readList(GPL570, { column: 2 });
    expect(names.identifiers).toEqual(["MIR4640", "DDR1", "RFC2", "HSPA6", "LOC101930489", "LINC00152"]);
    expect(readingWords(names)).toEqual(["column 3, Gene symbol", "4 rows, 2 of them with several"]);
    expect(readList(GPL570, { column: 3 }).identifiers).toEqual([
      "100616237",
      "780",
      "5982",
      "3310",
      "101930489",
      "112597",
    ]);
    expect(readList("MIR4640///DDR1\nRFC2").identifiers).toEqual(["MIR4640", "DDR1", "RFC2"]);
  });

  it("the fields about an accession are not names of their own", () => {
    const read = readList(
      "ID\tgene_assignment\n7900340\tNM_181809 // BMP8A // bone morphogenetic protein 8a // 1p34.3 // 353500\n7901913\tNM_012183 // FOXD3 // forkhead box D3 // 1p31.3 // 27022 /// ENST00000371116 // FOXD3 // forkhead box D3 // 1p31.3 // 27022\n7892501\t---",
      { column: 1 },
    );
    expect(read.identifiers).toEqual(["NM_181809", "NM_012183", "ENST00000371116"]);
    expect(read.nameless).toHaveLength(1);
  });
});

describe("the files of a genome", () => {
  it("a FASTA file gives its heads", () => {
    const read = readList(
      ">ENSP00000452345.1 pep chromosome:GRCh38:14:22450089:22450139:1 gene:ENSG00000211825.1 transcript:ENST00000390473.1 gene_symbol:TRDJ1 description:T cell receptor delta joining 1 [Source:HGNC Symbol;Acc:HGNC:12257]\nTDKLIFGKGTRVTVEP\n>sp|P05787|K2C8_HUMAN Keratin, type II cytoskeletal 8 OS=Homo sapiens OX=9606 GN=KRT8 PE=1 SV=7\nMSIRVTQKSYKVSTSGPRAFSSRSYTSGPGSRISSSSFSRVGSSNFRGGLGGGYGGASGM\nGGITAVTVNQSLLSPLVLEVDPNIQAVRTQEKEQIKTLNNKFASFIDKVRFLEQQNKMLE",
    );
    expect(read.identifiers).toEqual(["ENSP00000452345.1", "P05787"]);
    expect(read.rows.map((row) => row.line)).toEqual([1, 3]);
    expect(readingWords(read)[0]).toBe("the sequences are left out");
  });

  it("a GFF gives the gene of its attributes", () => {
    const line = (gene: string, name: string) =>
      `1\tensembl_havana\tgene\t65419\t71585\t.\t+\t.\tID=gene:${gene};Name=${name};biotype=protein_coding;gene_id=${gene};version=7`;
    expect(
      readList([line("ENSG00000186092", "OR4F5"), line("ENSG00000284733", "OR4F29")].join("\n")).identifiers,
    ).toEqual(["ENSG00000186092", "ENSG00000284733"]);
  });

  it("ClinVar's names give the transcript, and a report's changes no names", () => {
    const names = ["NM_000235.4(LIPA):c.129C>G (p.Tyr43Ter)", "NM_000274.4(OAT):c.994G>A (p.Val332Met)"];
    const column = readList(`Name\tGeneSymbol\n${names[0] ?? ""}\tLIPA\n${names[1] ?? ""}\tOAT`, { column: 0 });
    expect(column.identifiers).toEqual(["NM_000235.4", "NM_000274.4"]);
    const pasted = readList(names.join("\n"));
    expect(pasted.identifiers).toEqual(["NM_000235.4", "NM_000274.4"]);
    // One of the form is said, whole.
    expect(pasted.unwrapped).toEqual([{ cell: names[0], identifier: "NM_000235.4" }]);
    expect(readList("NM_001017995.3(SH3PXD2B):c.969del (p.Arg324fs)").identifiers).toEqual(["NM_001017995.3"]);
    expect(readList("Gene\tHGVSc\nBRCA1\tc.68_69del\nTP53\tc.215C>G\nMYC\tc.1A>G").identifiers).toEqual([
      "BRCA1",
      "TP53",
      "MYC",
    ]);
  });
});

it("only a sign between names is said to separate them, never one within a name", () => {
  const separator = (text: string) => readList(text).separator;
  expect(separator("sp|P05787|K2C8_HUMAN\nDDX11L1 /// MIR4640")).toBeNull();
  expect(separator("sp|P05787|K2C8_HUMAN, sp|P35527|K1C9_HUMAN")).toBe(",");
  expect(separator("TP53|INS|MYC")).toBe("|");
  expect(separator("TP53 INS MYC")).toBe(" ");
});

it("numbers of another authority are not taken for NCBI's by the title of their column", () => {
  const rows = "\n300394\t1.5\n113705\t0.4\n160760\t2.2";
  expect(readList(`MIM gene ID\tn${rows}`).question).toEqual({ kind: "numbers" });
  expect(readList(`Entrez gene ID\tn${rows}`).identifiers).toHaveLength(3);
});

it("dashes with spaces between are no name", () => {
  const read = readList("GeneSymbol\tn\nIL8\t1\n- - -\t2\nSCD\t3");
  expect(read.identifiers).toEqual(["IL8", "SCD"]);
  expect(read.nameless).toHaveLength(1);
});
