// What a text that IDTrack does not read is, by its form alone (the api's `form`, the same rules for every organism):
// the answer's first sentence, what to do instead, and the page of the database that has it. Pure.
import type { ConversionResult } from "../../api/types";
import { ensemblSpecies } from "../ensemblSite";
import { groupedInteger, plural } from "../numbers";
import { joined, visibleCharacters, type Said, type Word } from "./said";

/** A page elsewhere that has the text. */
export interface Elsewhere {
  href: string;
  words: string;
}

export interface FormSaid {
  /** What the text is, as the answer's first sentence. */
  what: Said;
  /** What to do instead, beside the identifiers to ask; null where those say it. */
  instead: string | null;
}

/** The pages of the name authorities' own records of a gene, by the letters before their numbers. */
export const AUTHORITIES: Readonly<Record<string, (number: string) => string>> = {
  HGNC: (number) => `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:${number}`,
  MGI: (number) => `https://www.informatics.jax.org/accession/MGI:${number}`,
};

const ncbiGene = (number: string): Elsewhere => ({
  href: `https://www.ncbi.nlm.nih.gov/gene/${number}`,
  words: `NCBI’s record of ${number}`,
});
const omimEntry = (number: string): Elsewhere => ({
  href: `https://www.omim.org/entry/${number}`,
  words: `OMIM’s entry ${number}`,
});
const uniprotEntry = (accession: string): Elsewhere => ({
  href: `https://www.uniprot.org/uniprotkb/${accession}/entry`,
  words: `UniProt’s entry ${accession}`,
});

/** A place on the genome as Ensembl's browser reads one ("chr7:117,559,590-117,559,600"). */
const PLACE = /^(?:chr)?(\w{1,2})\s*[:-]\s*(?:g\.)?([\d,]+)(?:\s*(?:-|\.\.)\s*([\d,]+))?/i;

function placeAt(text: string, organism: string): Elsewhere[] {
  const [, chromosome, first, last = first] = PLACE.exec(text) ?? [];
  if (chromosome === undefined || first === undefined || last === undefined) return [];
  const at = `${chromosome.toUpperCase()}:${first.replaceAll(",", "")}-${last.replaceAll(",", "")}`;
  return [
    {
      href: `https://www.ensembl.org/${ensemblSpecies(organism)}/Location/View?r=${encodeURIComponent(at)}`,
      words: "The genes at this place in Ensembl’s present assembly",
    },
  ];
}

/** A genomic sequence of RefSeq, among them those of RefSeqGene, which cover one gene each. */
const GENOMIC = /^NG_\d+(?:\.\d+)?$/;

/** The page of a variant's number, at dbSNP or ClinVar. */
function variantAt(number: string): Elsewhere[] {
  const database = variantDatabase(number);
  if (database === "COSMIC") return [];
  return [
    {
      href:
        database === "dbSNP"
          ? `https://www.ncbi.nlm.nih.gov/snp/${number.toLowerCase()}`
          : `https://www.ncbi.nlm.nih.gov/clinvar/?term=${encodeURIComponent(number)}`,
      words: `${database}’s record of ${number}`,
    },
  ];
}

/** What a text not found is by its form; null where its form says nothing. `data`: "the human data". */
export function formSaid(result: ConversionResult, data: string): FormSaid | null {
  const { form } = result;
  const text = visibleCharacters(result.query_id.trim());
  const asked: Word = { asked: text };
  if (GENOMIC.test(text))
    return {
      what: [asked, " is a stretch of the genome at NCBI, not a gene."],
      instead: "Its record names the gene: convert that.",
    };
  if (!form) return null;
  const held = form.identifiers;
  const [first] = held;
  switch (form.code) {
    case "y_copy":
      return {
        what: [asked, " is GENCODE’s older ID of a gene’s copy on chromosome Y."],
        instead: first === undefined ? `${capital(data)} has no gene of this ID.` : null,
      };
    case "authority_number": {
      const { authority } = numberOf(text);
      return {
        what:
          first === undefined
            ? [asked, ` is a number of ${authority} that no gene of ${data} has.`]
            : [asked, ` is ${authority}’s number of `, { symbol: joined(held) }, "."],
        instead: null,
      };
    }
    case "ncbi_number":
      return {
        what:
          first === undefined
            ? [asked, ` is a gene at NCBI that Ensembl links to no gene of ${data}.`]
            : [asked, ` is NCBI gene ${first}.`],
        instead: null,
      };
    case "omim_number":
      return { what: [asked, " is a number of OMIM, of a disease or of a gene."], instead: OMIM_INSTEAD };
    case "omim_or_ncbi_number":
      return {
        what: [asked, ` has the form of an OMIM number, and is no NCBI gene of ${data}.`],
        instead: OMIM_INSTEAD,
      };
    case "genome_position":
      return {
        what: [asked, " is a place on the genome, not a gene."],
        instead: "Look up the genes that lie there, in the assembly of your data, and convert those.",
      };
    case "variant_number":
      return {
        what: [asked, ` is a variant’s number at ${variantDatabase(text)}, not a gene.`],
        instead: "Its record names the gene: convert that.",
      };
    case "variant":
      return {
        what:
          first === undefined
            ? [asked, " is a variant, not a gene."]
            : [asked, " is a variant of ", { asked: first }, "."],
        instead:
          first === undefined ? `${capital(data)} has no gene or transcript of the name before the change.` : null,
      };
    case "probe":
      return {
        what: [asked, " is a probe of a microarray, not a gene."],
        instead: "The array’s annotation file gives the gene ID of each probe: convert those.",
      };
    case "uniprot_accession":
      return {
        what: [asked, ` has the form of a UniProt accession, and ${data} does not have it.`],
        instead: "If it is one, UniProt may have merged it into another entry: convert the accession of that entry.",
      };
    case "uniprot_isoform":
      return {
        what: [asked, " is an isoform at UniProt", first === undefined ? ` whose entry ${data} does not have.` : "."],
        instead: null,
      };
    case "uniprot_entry_name":
      return {
        what: [asked, " is the name of an entry at UniProt, not its accession."],
        instead: "Convert the entry’s accession, or its gene.",
      };
    case "rnacentral":
      return {
        what: [asked, ` is an ID of RNAcentral, which ${data} does not have.`],
        instead: "Convert the gene’s symbol or its Ensembl ID.",
      };
    case "holds_identifiers":
      return {
        what:
          first !== undefined && held.length === 1
            ? [asked, " contains an identifier, ", { asked: first }, "."]
            : [asked, ` contains ${plural(held.length, "identifier")}${held.length > 3 ? "" : `, ${joined(held)}`}.`],
        instead: null,
      };
    default:
      return null;
  }
}

const OMIM_INSTEAD = "IDTrack does not read OMIM’s numbers. The entry names its gene: convert that.";
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** The letters before a number, and the number: "HGNC" and "11998" of "HGNC:11998". */
function numberOf(text: string): { authority: string; digits: string } {
  const [, authority = "", digits = ""] = /([A-Z]*)[^A-Z\d]*(\d+)\D*$/i.exec(text) ?? [];
  return { authority: authority.toUpperCase(), digits };
}

const variantDatabase = (number: string): string =>
  /^rs/i.test(number) ? "dbSNP" : /^cos/i.test(number) ? "COSMIC" : "ClinVar";

/** What a number of a name authority is that was read as its gene: "HGNC:1101 is HGNC’s number of BRCA2, read as its
 *  gene ID, ENSG00000139618." */
export const numberSaid = (text: string, symbol: string, gene: string): Said => [
  { asked: text },
  ` is ${numberOf(text).authority}’s number of `,
  { symbol },
  ", read as its gene ID, ",
  { id: gene },
  ".",
];

/** The page elsewhere that has a text which IDTrack does not read, by its form. */
export function formPages(result: ConversionResult, organism: string): Elsewhere[] {
  const text = result.query_id.trim();
  if (GENOMIC.test(text))
    return [{ href: `https://www.ncbi.nlm.nih.gov/nuccore/${text}`, words: `NCBI’s record of ${text}` }];
  const { authority, digits } = numberOf(text);
  const none = !result.form?.identifiers.length;
  switch (result.form?.code) {
    case "authority_number": {
      const page = AUTHORITIES[authority];
      return page ? [{ href: page(digits), words: `${authority}’s record of ${digits}` }] : [];
    }
    case "ncbi_number":
      return none ? [ncbiGene(digits)] : [];
    case "omim_number":
      return [omimEntry(digits)];
    case "omim_or_ncbi_number":
      return none && result.status === "not_found" ? [omimEntry(digits), ncbiGene(digits)] : [omimEntry(digits)];
    case "genome_position":
      return placeAt(text, organism);
    case "variant_number":
      return variantAt(text);
    case "uniprot_accession":
    case "uniprot_isoform":
      return [uniprotEntry(text.replace(/-\d+$/, ""))];
    case "uniprot_entry_name":
      return [
        { href: `https://www.uniprot.org/uniprotkb?query=${encodeURIComponent(text)}`, words: "The entry at UniProt" },
      ];
    case "rnacentral":
      return [{ href: `https://rnacentral.org/rna/${text.replace("_", "/")}`, words: "The record at RNAcentral" }];
    default:
      return [];
  }
}

/** Where a text that nothing is known of can be looked for. */
export const searchPages = (text: string, organism: string): Elsewhere[] => [
  {
    href: `https://www.ensembl.org/${ensemblSpecies(organism)}/Search/Results?q=${encodeURIComponent(text)};site=ensembl`,
    words: "Search Ensembl",
  },
  { href: `https://www.ncbi.nlm.nih.gov/gene/?term=${encodeURIComponent(text)}`, words: "Search NCBI Gene" },
];

/** How several identifiers of one text are asked together: "Convert both as a list". */
export const togetherWords = (count: number): string =>
  `Convert ${count === 2 ? "both" : `the ${groupedInteger(count)}`} as a list`;
