// What people paste, read as the list it is: each shape as its source writes it (a paper's text, a spreadsheet, R and
// Python, Cell Ranger, MSigDB, TCGA, BioMart), with what must be read of it and what must be asked.
import { describe, expect, it } from "vitest";
import {
  cellKind,
  fieldLines,
  inOtherCalendar,
  looksLikeSpreadsheetDate,
  shownDate,
  normalizeLines,
  placesWithControls,
  readList,
  splitCells,
  type ListReading,
} from "../src/lib/list/read";

interface Shape {
  name: string;
  text: string;
  is: ListReading["shape"];
  ids: string[];
  column?: number;
  asks?: "numbers" | number[];
  header?: string[] | null;
}

const E = ["ENSG00000141510", "ENSG00000012048", "ENSG00000204628"];
const [E1 = "", E2 = "", E3 = ""] = E;

const TEN = ["INS", "MYC", "KRAS", "EGFR", "BRAF", "PTEN", "RB1", "ATM", "TTN", "ACTB"];
const SHAPES: Shape[] = [
  { name: "one a line", text: "GNB2L1\nSEPT2\nTP53\n", is: "lines", ids: ["GNB2L1", "SEPT2", "TP53"], header: null },
  {
    name: "Windows and old Mac line ends",
    text: "GNB2L1\r\nSEPT2\rTP53",
    is: "lines",
    ids: ["GNB2L1", "SEPT2", "TP53"],
  },
  { name: "one identifier", text: "GNB2L1", is: "lines", ids: ["GNB2L1"] },
  { name: "a line of commas", text: "GNB2L1, ATP5A1, ATP5B", is: "words", ids: ["GNB2L1", "ATP5A1", "ATP5B"] },
  {
    name: "a line of commas and bare numbers",
    text: "RP11-54O7.3, AL031985.3, C22orf16, ENSG00000112478",
    is: "words",
    ids: ["RP11-54O7.3", "AL031985.3", "C22orf16", "ENSG00000112478"],
  },
  { name: "a line of semicolons", text: "GNB2L1;ATP5A1;ATP5B", is: "words", ids: ["GNB2L1", "ATP5A1", "ATP5B"] },
  { name: "a line of spaces", text: "GNB2L1 ATP5A1  ATP5B", is: "words", ids: ["GNB2L1", "ATP5A1", "ATP5B"] },
  {
    name: "a row copied from a spreadsheet",
    text: "GNB2L1\tATP5A1\tATP5B",
    is: "words",
    ids: ["GNB2L1", "ATP5A1", "ATP5B"],
  },
  {
    name: "a sentence's list",
    text: "GNB2L1, ATP5A1, ATP5B, and MYC.",
    is: "words",
    ids: ["GNB2L1", "ATP5A1", "ATP5B", "MYC"],
  },
  { name: "two joined by and", text: "GNB2L1, Trp53 and MYC", is: "words", ids: ["GNB2L1", "Trp53", "MYC"] },
  {
    name: "a paragraph broken over lines",
    text: "GNB2L1, ATP5A1, ATP5B,\nMYC, TP53, INS, PDX1,\nGCG",
    is: "words",
    ids: ["GNB2L1", "ATP5A1", "ATP5B", "MYC", "TP53", "INS", "PDX1", "GCG"],
  },
  {
    name: "names in rows of a page",
    text: "GNB2L1 ATP5A1 ATP5B\nMYC TP53 INS\nGCG",
    is: "words",
    ids: ["GNB2L1", "ATP5A1", "ATP5B", "MYC", "TP53", "INS", "GCG"],
  },
  {
    name: "a grid of names",
    text: "TP53\tINS\tPDX1\nMYC\tGCG\tSST\nPAX6\tARX\tISL1",
    is: "words",
    ids: ["TP53", "INS", "PDX1", "MYC", "GCG", "SST", "PAX6", "ARX", "ISL1"],
  },
  { name: "commas at the line ends", text: "TP53,\nINS,\nBRCA1", is: "lines", ids: ["TP53", "INS", "BRCA1"] },
  { name: "a trailing comma on every line", text: "TP53,\nINS,\nBRCA1,", is: "table", ids: ["TP53", "INS", "BRCA1"] },
  {
    name: "one cell of two names in a column",
    text: "TP53\nINS\nATP5B;ATP5A1\nBRCA1\nMYC\nGCG",
    is: "words",
    ids: ["TP53", "INS", "ATP5B", "ATP5A1", "BRCA1", "MYC", "GCG"],
  },
  { name: "an R vector", text: 'genes <- c("TP53", "INS",\n  "HLA-A")', is: "words", ids: ["TP53", "INS", "HLA-A"] },
  { name: "a Python list", text: "genes = ['TP53', 'INS', 'HLA-A']", is: "words", ids: ["TP53", "INS", "HLA-A"] },
  { name: "a JSON array over lines", text: '[\n  "TP53",\n  "INS"\n]', is: "lines", ids: ["TP53", "INS"] },
  { name: "a clause of SQL", text: "('TP53','INS')", is: "words", ids: ["TP53", "INS"] },
  {
    name: "a vector as R prints it",
    text: '[1] "TP53"  "INS"   "HLA-A"\n[4] "MYC"   "GCG"   "SST"\n[7] "ARX"',
    is: "words",
    ids: ["TP53", "INS", "HLA-A", "MYC", "GCG", "SST", "ARX"],
  },
  { name: "bullets", text: "• TP53\n• INS\n• MYC", is: "lines", ids: ["TP53", "INS", "MYC"] },
  { name: "a counted list", text: "1. TP53\n2. INS\n3. MYC", is: "lines", ids: ["TP53", "INS", "MYC"] },
  { name: "quoted lines", text: '"TP53"\n"INS"', is: "lines", ids: ["TP53", "INS"] },
  {
    name: "a column with its title",
    text: "Gene symbol\nTP53\nINS\nMYC",
    is: "lines",
    ids: ["TP53", "INS", "MYC"],
    header: ["Gene symbol"],
  },
  {
    name: "write.csv of a vector",
    text: '"","x"\n"1","TP53"\n"2","INS"\n"3","MYC"',
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 1,
    header: ["", "x"],
  },
  {
    name: "write.table without row names",
    text: '"x"\n"TP53"\n"INS"',
    is: "lines",
    ids: ["TP53", "INS"],
    header: ["x"],
  },
  {
    name: "genes.tsv of Cell Ranger 2",
    text: `${E1}\tTP53\n${E2}\tBRCA1\n${E3}\tGNB2L1`,
    is: "table",
    ids: E,
    column: 0,
    header: null,
  },
  {
    name: "features.tsv of Cell Ranger 3",
    text: `${E1}\tTP53\tGene Expression\n${E2}\tBRCA1\tGene Expression\n${E3}\tGNB2L1\tGene Expression`,
    is: "table",
    ids: E,
    column: 0,
  },
  {
    name: "genes.tsv of two genomes",
    text: "GRCh38_TP53\nGRCh38_INS\nGRCh38_MYC",
    is: "lines",
    ids: ["TP53", "INS", "MYC"],
  },
  {
    name: "a DESeq2 table with row numbers",
    text: '"","gene","log2FoldChange","padj"\n"1","TP53",-2.1,0.01\n"2","INS",1.4,0.02\n"3","MYC",0.2,0.5',
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 1,
  },
  {
    name: "a rank before the gene",
    text: "Rank\tGene\tlog2FC\n1\tGNB2L1\t2.1\n2\tSEPT2\t1.9\n3\tCHCHD10\t1.4",
    is: "table",
    ids: ["GNB2L1", "SEPT2", "CHCHD10"],
    column: 1,
  },
  {
    name: "a whole count before the gene",
    text: "baseMean\tGene\tlog2FC\tpadj\n120\tGNB2L1\t2.1\t0.01\n43\tSEPT2\t1.9\t0.2\n871\tCHCHD10\t1.4\t0.3",
    is: "table",
    ids: ["GNB2L1", "SEPT2", "CHCHD10"],
    column: 1,
  },
  {
    name: "row names without a title (write.table)",
    text: '"baseMean" "log2FC"\n"TP53" 120.5 2.1\n"INS" 43.2 1.9\n"MYC" 87.1 1.4',
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
    header: ["", "baseMean", "log2FC"],
  },
  {
    name: "Seurat's markers",
    text: '"","p_val","avg_log2FC","pct.1","pct.2","p_val_adj","cluster","gene"\n"LDHB",0,1.1,0.9,0.6,0,"0","LDHB"\n"CD3D",0,0.9,0.8,0.4,0,"0","CD3D"\n"LDHB.1",0,0.7,0.8,0.4,0,"1","LDHB"',
    is: "table",
    ids: ["LDHB", "CD3D", "LDHB"],
    column: 7,
  },
  {
    name: "a marker table with a species before",
    text: "species\tofficial gene symbol\tcell type\tnicknames\nMm Hs\tCTRB1\tAcinar cells\tCTRB\nHs\tKLK1\tAcinar cells\tKlk6\nMm Hs\tRBPJL\tAcinar cells\tRBP-L|SUHL",
    is: "table",
    ids: ["CTRB1", "KLK1", "RBPJL"],
    column: 1,
  },
  {
    name: "a cluster before the gene",
    text: "0\tT cell\tCD3D\n0\tT cell\tIL7R\n1\tB cell\tMS4A1\n1\tB cell\tCD79A",
    is: "table",
    ids: ["CD3D", "IL7R", "MS4A1", "CD79A"],
    column: 2,
  },
  {
    name: "BioMart's table",
    text: `Gene stable ID,Transcript stable ID,Gene name\n${E1},ENST00000269305,TP53\n${E2},ENST00000357654,BRCA1`,
    is: "table",
    ids: [E1, E2],
    column: 0,
    header: ["Gene stable ID", "Transcript stable ID", "Gene name"],
  },
  {
    name: "BioMart's table, transcripts first",
    text: `Transcript stable ID\tGene stable ID\nENST00000269305\t${E1}\nENST00000357654\t${E2}`,
    is: "table",
    ids: [E1, E2],
    column: 1,
  },
  {
    name: "a semicolon CSV with decimal commas",
    text: "gene;log2FC\nTP53;-2,1\nINS;1,4\nMYC;0,2",
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
  },
  {
    name: "a semicolon CSV with a space in its first title and one column of decimal commas",
    text: `Gene ID;log2FC\n${E1};14,168\n${E2};-84,049\n;0,5\n${E3};1,2`,
    is: "table",
    ids: E,
    column: 0,
    header: ["Gene ID", "log2FC"],
  },
  {
    name: "a semicolon CSV with spaces in its titles, thousands' points and a note at the end of some rows",
    text: `Gen-ID;Größe (kb);Mittelwert;p-Wert;Bemerkung\n${E1};46,6;35.540,87;0,3495;geprüft\n${E2};139,1;30.447,92;2,1E-05;\n${E3};8,6;612,85;0,69;für später`,
    is: "table",
    ids: E,
    column: 0,
    header: ["Gen-ID", "Größe (kb)", "Mittelwert", "p-Wert", "Bemerkung"],
  },
  {
    name: "R's write.csv2",
    text: `"";"log2FC";"p value"\n"${E1}";4,883;2,030\n"${E2}";97,293;29,964`,
    is: "table",
    ids: [E1, E2],
    column: 0,
    header: ["", "log2FC", "p value"],
  },
  {
    name: "a semicolon CSV whose decimal commas stand beside an error",
    text: "Gene name;change (± s.e.)\nTP53;-0,57 ± 0,08\nINS;1,24 ± 0,10",
    is: "table",
    ids: ["TP53", "INS"],
    column: 0,
    header: ["Gene name", "change (± s.e.)"],
  },
  {
    name: "a comma's CSV whose rows name two genes parted by a semicolon",
    text: "Gene names,log2FC,n\nMIR1;MIR2,3.5,12\nTP53;INS,43.5,9",
    is: "table",
    ids: ["MIR1", "MIR2", "TP53", "INS"],
    column: 0,
    header: ["Gene names", "log2FC", "n"],
  },
  {
    name: "a Markdown table",
    text: "| Gene | log2FC |\n|------|--------|\n| TP53 | 2.1 |\n| INS | 1.4 |",
    is: "table",
    ids: ["TP53", "INS"],
    column: 0,
    header: ["Gene", "log2FC"],
  },
  {
    name: "titles on a line of remarks",
    text: "# written by a tool\n#gene\tlog2FC\nTP53\t2.1\nINS\t1.4",
    is: "table",
    ids: ["TP53", "INS"],
    column: 0,
    header: ["gene", "log2FC"],
  },
  {
    name: "a caption over a sheet's titles",
    text: "Table S2. Genes that differ\t\t\n\t\t\nGene\tlog2FC\tpadj\nTP53\t2.1\t0.1\nINS\t1.4\t0.2",
    is: "table",
    ids: ["TP53", "INS"],
    column: 0,
    header: ["Gene", "log2FC", "padj"],
  },
  {
    name: "titles under a row of heads over groups of columns",
    text: "Gene Info\t\t\tExpression\t\nAffy ID\tEntrez Gene ID\tGene Symbol\t4h\t24h\n202687_s_at\t8743\tTNFSF10\t0.49\t1.2\n206337_at\t1236\tCCR7\t2.23\t0.1\n210029_at\t3620\tINDO\t0.86\t0.3",
    is: "table",
    ids: ["TNFSF10", "CCR7", "INDO"],
    column: 2,
    header: ["Affy ID", "Entrez Gene ID", "Gene Symbol", "4h", "24h"],
  },
  {
    name: "a column without a title of its own under such a head",
    text: "Gene\tMock\t\tInfected\t\n\tR1\tR2\tR3\tR4\nTP53\t1.5\t2.5\t3.5\t1.1\nINS\t1.4\t2.4\t3.4\t1.2\nMYC\t1.3\t2.3\t3.3\t1.3",
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
    header: ["Gene", "R1", "R2", "R3", "R4"],
  },
  {
    name: "a first row of words under one row of titles, which is a row of data",
    text: `Locus\tBiotype\tLog2FC\tP\nTP53\tprotein\tND\tND\n${TEN.map((name) => `${name}\tprotein\t1.4\t0.1`).join("\n")}`,
    is: "table",
    ids: ["TP53", ...TEN],
    column: 0,
  },
  {
    name: "a column whose title says that it holds the names, with an odd cell among them",
    text: "Gene\tlog2FC\tNote\nTP53\t2.1\tup in all\nA & B <x>\t1.4\tnot sure\nINS\t1\tup in one",
    is: "table",
    ids: ["TP53", "A & B <x>", "INS"],
    column: 0,
    header: ["Gene", "log2FC", "Note"],
  },
  {
    name: "names and values parted by spaces",
    text: "TP53 1.25\nINS 0.4\nMYC 2.2",
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
  },
  {
    name: "a quoted cell with a comma and a line end",
    text: 'gene,description\nTP53,"tumor protein p53, a\nsuppressor"\nINS,"insulin"\nMYC,"MYC, bHLH"',
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
  },
  {
    name: "proteomics rows of several genes",
    text: "Gene names\tIntensity\nHIST1H2AB;HIST1H2AE\t120.1\nTP53\t43.5\nMYC\t12.5",
    is: "table",
    ids: ["HIST1H2AB", "HIST1H2AE", "TP53", "MYC"],
    column: 0,
  },
  {
    name: "an Affymetrix annotation",
    text: "Probe Set\tGene Symbol\n1007_s_at\tDDR1 /// MIR4640\n1053_at\tRFC2\n117_at\t---\n121_at\tPAX8",
    is: "table",
    ids: ["DDR1", "MIR4640", "RFC2", "PAX8"],
    column: 1,
  },
  {
    name: "TCGA's names with their numbers",
    text: "gene_id\tTCGA-A1\nTP53|7157\t1204.5\nINS|3630\t0.4\n?|100130426\t0.0",
    is: "table",
    ids: ["TP53", "INS", "100130426"],
    column: 0,
  },
  {
    name: "DepMap's names with their numbers",
    text: "TP53 (7157)\nINS (3630)\nMYC (4609)",
    is: "lines",
    ids: ["TP53", "INS", "MYC"],
  },
  { name: "an Ensembl ID joined to its name", text: `${E1}_TP53\n${E2}_BRCA1\n${E3}_GNB2L1`, is: "lines", ids: E },
  {
    name: "a name joined to its Ensembl ID",
    text: `TP53_${E1}.9\nBRCA1_${E2}.13`,
    is: "lines",
    ids: [`${E1}.9`, `${E2}.13`],
  },
  { name: "GFF's prefixed IDs", text: `gene:${E1}\ngene:${E2}`, is: "lines", ids: [E1, E2] },
  {
    name: "a gene set of MSigDB",
    text: "HALLMARK_NOTCH\thttp://www.gsea-msigdb.org/x\tJAG1\tNOTCH3\tHES1",
    is: "sets",
    ids: ["JAG1", "NOTCH3", "HES1"],
  },
  {
    name: "several gene sets",
    text: "SET_A\tna\tJAG1\tNOTCH3\tHES1\nSET_B\tna\tTP53\tHES1",
    is: "sets",
    ids: ["JAG1", "NOTCH3", "HES1", "TP53", "HES1"],
  },
  {
    name: "an Enrichr library",
    text: "Notch signaling\t\tJAG1,1.0\tNOTCH3,1.0\nP53\t\tTP53,1.0",
    is: "sets",
    ids: ["JAG1", "NOTCH3", "TP53"],
  },
  { name: "missing values", text: "TP53\nNA\n#N/A\nINS\n\nMYC", is: "lines", ids: ["TP53", "INS", "MYC"] },
  { name: "a spreadsheet's dates", text: "1-Mar\n2-Sep\nSEPT2", is: "lines", ids: ["1-Mar", "2-Sep", "SEPT2"] },
  {
    name: "text around with invisible marks",
    text: "\ufeffTP53\u00a0\n\u200bINS\nMYC ",
    is: "lines",
    ids: ["TP53", "INS", "MYC"],
  },
  {
    name: "a name of several words is one",
    text: "tumor protein p53\ninsulin",
    is: "lines",
    ids: ["tumor protein p53", "insulin"],
  },
  { name: "bare numbers", text: "7157\n3630\n4609", is: "lines", ids: ["7157", "3630", "4609"], asks: "numbers" },
  {
    name: "bare numbers that say what they are",
    text: "entrez_id\n7157\n3630\n4609",
    is: "lines",
    ids: ["7157", "3630", "4609"],
  },
  {
    name: "a column of NCBI IDs by its title",
    text: "row\tentrez\tlogFC\n1\t7157\t0.1\n2\t3630\t0.3\n3\t4609\t0.4",
    is: "table",
    ids: ["7157", "3630", "4609"],
    column: 1,
  },
  {
    name: "two columns of names",
    text: "TP53\tP04637\nINS\tP01308\nMYC\tP01106",
    is: "table",
    ids: [],
    asks: [0, 1],
  },
  {
    name: "names beside UniProt's entry names, which no release holds",
    text: "P53_HUMAN\tTP53\nINS_HUMAN\tINS\nMYC_HUMAN\tMYC",
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 1,
  },
  {
    name: "two lists side by side",
    text: "up\tdown\nTP53\tINS\nMYC\tGCG\nARX\tSST\nISL1\tPAX6",
    is: "table",
    ids: [],
    asks: [0, 1],
  },
  {
    name: "the same column twice",
    text: "TP53\tTP53\nINS\tINS\nMYC\tMYC",
    is: "table",
    ids: ["TP53", "INS", "MYC"],
    column: 0,
  },
];

describe("what people paste", () => {
  it.each(SHAPES)("$name", (shape) => {
    const read = readList(shape.text);
    const asks = read.question?.kind === "column" ? read.question.columns : read.question?.kind;
    expect({ shape: read.shape, ids: read.identifiers, asks }).toEqual({
      shape: shape.is,
      ids: shape.ids,
      asks: shape.asks,
    });
    if (shape.column !== undefined) expect(read.column).toBe(shape.column);
    if (shape.header !== undefined) expect(read.header).toEqual(shape.header);
    expect(read.rows).toHaveLength(read.identifiers.length);
  });

  it("is at least forty shapes", () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(40);
  });
});

describe("what the person says against a reading", () => {
  it("another column, no header, one set, every cell, the numbers", () => {
    const two = "TP53\tP53_HUMAN\nINS\tINS_HUMAN";
    expect(readList(two, { column: 1 }).identifiers).toEqual(["P53_HUMAN", "INS_HUMAN"]);
    expect(readList(two, { shape: "words" }).identifiers).toEqual(["TP53", "P53_HUMAN", "INS", "INS_HUMAN"]);
    expect(readList("gene\nTP53", { header: false }).identifiers).toEqual(["gene", "TP53"]);
    expect(readList("SET_A\tna\tJAG1\tHES1\nSET_B\tna\tTP53", { set: 1 }).identifiers).toEqual(["TP53"]);
    expect(readList("7157\n3630", { numbers: true }).question).toBeNull();
    expect(readList("TP53\tINS\tMYC", { shape: "table", column: 1 }).identifiers).toEqual(["INS"]);
    expect(readList("TP53 INS\nMYC GCG", { shape: "lines" }).identifiers).toEqual(["TP53 INS", "MYC GCG"]);
  });
});

describe("what is kept beside an identifier", () => {
  it("its line, the person's cells, and the lines that gave none", () => {
    const table = readList(`gene\tn\nTP53\t1.5\nNA\t2.5\nINS\t3.5`);
    expect(table.rows.map((r) => r.line)).toEqual([2, 4]);
    expect(table.rows[1]?.cells).toEqual(["INS", "3.5"]);
    expect(table.lines).toEqual([2, 3, 4]);
    expect(table.nameless).toEqual([{ line: 3, textLine: 3, cells: ["NA", "2.5"] }]);
    const column = readList("TP53\n\nINS\nNA\n\n");
    expect(column.lines).toEqual([1, 2, 3, 4]);
    expect(column.nameless.map((r) => r.line)).toEqual([4]);
    expect(readList("SET_A\tna\tJAG1\tHES1\nSET_B\tna\tTP53").rows[2]?.cells).toEqual(["SET_B", "TP53"]);
  });

  it("its line as a spreadsheet numbers it: titles, remarks and blank rows count, and a cell of two lines is one", () => {
    const read = readList(
      '# made in 2016\n\ngene,n,note\n,,\nTP53,1.5,"first\nsecond"\n\n,,\n,2.5,no name\nINS,3.5,\n,,\n',
    );
    expect(read.identifiers).toEqual(["TP53", "INS"]);
    expect(read.rows.map((r) => [r.line, r.textLine])).toEqual([
      [5, 5],
      [9, 10],
    ]);
    // From the first row of data to the last: the blank ones between them too, and not those around them.
    expect(read.lines).toEqual([5, 6, 7, 8, 9]);
    expect(read.nameless).toEqual([{ line: 8, textLine: 9, cells: ["", "2.5", "no name"] }]);
    expect(fieldLines(read, 24)).toEqual([4, 9]);
    expect(readList('genes = [\n  "TP53",\n  "INS",\n]').rows.map((r) => r.line)).toEqual([2, 3]);
  });

  it("the person's cells as they were given, whatever is read of them", () => {
    const read = readList("gene;note\n TP53 ;' kept '\n'INS'; two\u00a0\nMYC;\"a;b\"");
    expect(read.identifiers).toEqual(["TP53", "INS", "MYC"]);
    expect(read.rows.map((r) => r.cells)).toEqual([
      [" TP53 ", "' kept '"],
      ["'INS'", " two\u00a0"],
      ["MYC", "a;b"],
    ]);
  });

  it("nothing of an empty text", () => {
    expect(readList(" \n\n").identifiers).toEqual([]);
    expect(readList("# only a remark").identifiers).toEqual([]);
  });

  it("the columns to choose among, each with its first values", () => {
    const read = readList("TP53\tP53_HUMAN\nINS\tINS_HUMAN");
    expect(read.columns).toEqual([
      { index: 0, title: null, examples: ["TP53", "INS"] },
      { index: 1, title: null, examples: ["P53_HUMAN", "INS_HUMAN"] },
    ]);
  });
});

describe("the parts of the reader", () => {
  it("splits cells outside quotes and reads quoted cells without their quotes", () => {
    expect(splitCells('"a,b", c ,"say ""x"""', ",")).toEqual(["a,b", " c ", 'say "x"']);
    expect(splitCells('"a b"  c', " ")).toEqual(["a b", "c"]);
  });

  it("judges cells by their form", () => {
    const kinds = ["-2.86", "1,5", `${E1}.9`, "ENSMUSG00000051951", "TP53", "", "NA"].map(cellKind);
    expect(kinds).toEqual(["number", "number", "ensembl", "ensembl", "text", "empty", "empty"]);
  });

  it("knows the forms a spreadsheet gives a date", () => {
    for (const date of ["1-Mar", "2-Sep", "Sep-2", "01-mar-2020", "2023-09-02", "9/2/2023"])
      expect(looksLikeSpreadsheetDate(date)).toBe(true);
    for (const name of ["MARCH1", "SEPT2", "MAT1", "TP53", "NM_000207", "1"])
      expect(looksLikeSpreadsheetDate(name)).toBe(false);
  });

  it("shows a date as a spreadsheet does, and any other text as it is", () => {
    expect(["2016-09-08", "2023-03-01", "2023-12-11"].map(shownDate)).toEqual(["8-Sep", "1-Mar", "11-Dec"]);
    for (const text of ["2016-13-08", "2016-09-00", "8-Sep", "9/8/2016", "SEPT8", "NM_000207"])
      expect(shownDate(text)).toBe(text);
  });

  it("finds the day that a date is in the other of Excel's calendars", () => {
    // Eight symbols of one supplement, whose days are counted from 1904 and shown as counted from 1900: DEC1, MARCH5, SEPT5 ...
    const shown = ["Nov-97", "Feb-01", "Aug-01", "Feb-97", "Feb-03", "Feb-02", "Aug-02", "Aug-06"];
    expect(shown.map(inOtherCalendar)).toEqual([
      "Dec-01",
      "Mar-05",
      "Sep-05",
      "Mar-01",
      "Mar-07",
      "Mar-06",
      "Sep-06",
      "Sep-10",
    ]);
    expect(["31-Aug-2001", "31-Aug", "28-Feb-01"].map(inOtherCalendar)).toEqual(["1-Sep-2005", "1-Sep", "1-Mar-05"]);
    for (const text of ["SEPT5", "Aug-2001", "Aug", "NOV-1", "2001-08-31"]) expect(inOtherCalendar(text)).toBeNull();
  });

  it("writes every line end as one, and finds control characters", () => {
    expect(normalizeLines("a\r\nb\rc\u2028d\u0085e")).toBe("a\nb\nc\nd\ne");
    expect(placesWithControls(["TP53", "IN\u0001S"])).toEqual([2]);
  });

  it("passes a long run of one character once", () => {
    const textsOf = (length: number) => {
      const run = (of: string) => of.repeat(length);
      return [
        `TP53${run(" ")}INS`,
        `TP53${run("\u200b")}INS`,
        `TP53${run(" ")};INS${run(" ")}x`,
        `gene\tn\nTP53${run(" ")}x\t1.5\nINS;MYC${run(" ")}x\t2.5\nMYC\t3.5`,
        `("TP53", "INS"${run(" ")}`,
        `("TP53", "INS${run(" ")}x")`,
        `${run('"')}\tx`,
        `${run('"\t')}x`,
        `${run("[")}x`,
        `${run("| ")}|`,
        `ENS${run("A")}`,
        `gene${run("_")}`,
        `TP53 ${run("(")}`,
        `${run("1,")}x`,
        `${run("/")} INS`,
      ];
    };
    // The faster of two, so that another program's work is not counted.
    const time = (text: string) => {
      const once = () => {
        const start = performance.now();
        readList(text);
        return performance.now() - start;
      };
      return Math.min(once(), once());
    };
    // Four times the length takes four times as long in one pass, and sixteen times where each character is read again.
    const longer = textsOf(200_000);
    for (const [i, text] of textsOf(50_000).entries())
      expect(time(longer[i] ?? ""), text.slice(0, 12)).toBeLessThan(100 + 8 * time(text));
  });

  it("takes a quote that is never closed for a character, in a line and in its cells", () => {
    const read = readList('gene\tx\n"TP53\t1\nINS\t2\n"MYC\t3');
    expect(read.identifiers).toEqual(['"TP53', "INS", '"MYC']);
    expect(read.rows.map((r) => r.cells[1])).toEqual(["1", "2", "3"]);
    expect(splitCells('"a,b', ",")).toEqual(['"a', "b"]);
    expect(splitCells('5" x,"y, z"', ",")).toEqual(['5" x', "y, z"]);
  });

  it("gives a cell with what it took away around its identifier", () => {
    expect(readList("GRCh38_TP53\nGRCh38_INS").unwrapped).toEqual([{ cell: "GRCh38_TP53", identifier: "TP53" }]);
    expect(readList("gene_id\tA\nTP53|7157\t1204.5\nINS|3630\t0.4").unwrapped).toEqual([
      {
        cell: "TP53|7157",
        identifier: "TP53",
      },
    ]);
    expect(readList("TP53\nINS").unwrapped).toEqual([]);
  });

  it("reads a whole reference at once", () => {
    const text = Array.from(
      { length: 60_000 },
      (_, i) => `ENSG${String(i).padStart(11, "0")}\tG${String(i)}\tGene Expression`,
    ).join("\n");
    const start = performance.now();
    expect(readList(text).identifiers).toHaveLength(60_000);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
