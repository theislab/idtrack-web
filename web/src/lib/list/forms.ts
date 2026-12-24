// The forms in which files write one identifier with more around it: a bar, a colon, a bracket or a space is part of
// each, and parts nothing. UniProt and NCBI put the name of the database before an accession and other names behind it
// (`sp|P05787|K2C8_HUMAN`), GENCODE every ID of a transcript (`ENST…|ENSG…|…`), Ensembl's GFF the kind of its features
// (`gene:ENSG…`), HGVS a variant behind the sequence it is counted on (`NM_000116.4(TAZ):c.153C>G`), Affymetrix fields
// about an accession (`NM_001005484 // OR4F5 // …`), and a search program marks its decoys and contaminants
// (`REV__sp|…`). Each rule is on the form alone, holds for a single cell, and says what it read: nothing here knows a
// gene, and what fits no form is left as it was given.

/** An identifier read of a piece of a cell; `form` is null where the piece is read as it stands. */
export interface Piece {
  /** The piece as it was given. */
  given: string;
  identifier: string;
  form: Form | null;
}

export type Form = "head" | "transcript" | "prefix" | "variant" | "number" | "record";

const ENSEMBL = "ENS[A-Z]*(?:GT|FM|[EGPRT])\\d{11}(?:\\.\\d+)?";
const REFSEQ = "[NX][MRP]_\\d{6,9}(?:\\.\\d+)?";
/** An accession of UniProt by its own rule, and one of its isoforms. */
const UNIPROT = "(?:[OPQ]\\d[A-Z0-9]{3}\\d|[A-NR-Z]\\d(?:[A-Z][A-Z0-9]{2}\\d){1,2})(?:-\\d{1,3})?";

/** The marks that search programs write before a protein: MaxQuant `REV__` and `CON__`; FragPipe, MS-GF+, OpenMS, Comet
 *  and the common libraries of contaminants `rev_`, `XXX_`, `DECOY_`, `contam_`, `Cont_`. One may stand before another. */
const DECOY = "(?:REV__|rev_|XXX_|DECOY_|decoy_)";
const CONTAMINANT = "(?:CON__|contam_|CONTAM_|Cont_|cRAP-)";
const MARKED = `(?:${DECOY}|${CONTAMINANT})`;
const IS_DECOY = new RegExp(`^${CONTAMINANT}*${DECOY}`);
const IS_CONTAMINANT = new RegExp(`^${CONTAMINANT}`);

/** Whether a protein's name is marked as a decoy, or as a contaminant; null where it is marked as neither. */
export const markOf = (id: string): "decoy" | "contaminant" | null =>
  IS_DECOY.test(id) ? "decoy" : IS_CONTAMINANT.test(id) ? "contaminant" : null;

/** The databases as the heads of FASTA name them (NCBI's own list). A piece that is one of these is no identifier. */
const TAGS = "sp|tr|ref|gb|emb|dbj|tpg|tpe|tpd";
const IS_TAG = new RegExp(`^${MARKED}*(?:${TAGS}|gi|pir|prf|pdb|pat|gnl|lcl)$`);

/** A head: its marks, the database, the accession, and the names after it, up to a space. */
const HEAD = new RegExp(`^(${MARKED}*)(?:gi\\|\\d+\\|)?(?:${TAGS})\\|([^|\\s]+)(?:\\|[^|\\s]*)*$`);
const ENTRY_NAME = /^[A-Z0-9]{1,11}_(?:[A-Z][A-Z0-9]{2,4}|9[A-Z]{4})$/;
const IS_ENSEMBL = new RegExp(`^${ENSEMBL}$`);
const IS_UNIPROT = new RegExp(`^${UNIPROT}$`);

/** Whether a word has the form of a protein's entry name in UniProt: a mnemonic and that of its organism. */
export const isEntryName = (word: string): boolean => ENTRY_NAME.test(word);

/** An accession that its form alone tells, after the name of its kind or of its database. */
const PREFIXED = new RegExp(`^[A-Za-z][\\w ./-]{0,30}:(${ENSEMBL}|${REFSEQ}|${UNIPROT})$`);

/** A change in a sequence, as HGVS writes it: `c.153C>G`, `p.(Glu23fs)`, `c.[2376G>C;3103del]`. */
const CHANGE =
  "(?:[cgmnr]\\.(?:(?=\\[)|[\\d*(?=-]|[ACGT]\\d)|p\\.(?:(?=\\[)|\\(?[A-Z*?=0]))(?:\\[[^\\]]*\\]|[^\\s;,:|\\[])*";
const IS_CHANGE = new RegExp(`^\\(?${CHANGE}$`);
/** The sequence a change is counted on, with its gene or transcript in brackets, and an annotation's gene and exon. */
const VARIANT = new RegExp(
  `^(?:[^\\s:|;,]+:(?=${REFSEQ}|${ENSEMBL}))?([^\\s:|;,()]+)(?:\\(([^\\s()]+)\\))?(?::exon\\d+)?(?::\\s?|\\s+)${CHANGE}(?:[\\s:,;]+\\(?${CHANGE})*$`,
);
/** A sequence that holds many genes, of which it names none. */
const OF_MANY = /^(?:(?:NC|NG|NT|NW|AC)_\d+(?:\.\d+)?|(?:chr)?(?:\d{1,2}|X|Y|MT?))$/i;

/** Whether a word tells a change in a sequence, and names none. */
export const isChange = (word: string): boolean => IS_CHANGE.test(word);

const asItStands = (given: string): Piece => ({ given, identifier: given, form: null });
const as = (given: string, identifier: string, form: Form): Piece => ({ given, identifier, form });

/** The identifier of a piece that is wholly of one form; null for any other. */
export function formOf(given: string): Piece | null {
  if (given.length > 2000 || !/[|:>.]/.test(given)) return null;
  // The first word of a FASTA head, and what is read of it.
  const [, word = ""] = /^>([A-Za-z][^\s;,]*)(?:\s|$)/.exec(given) ?? [];
  if (word) return as(given, formOf(word)?.identifier ?? word, "head");
  if (given.includes("|")) return barred(given);
  const [, accession] = PREFIXED.exec(given) ?? [];
  if (accession && !markOf(given)) return as(given, accession, "prefix");
  const [, sequence, within] = /[cgmnpr]\./.test(given) ? (VARIANT.exec(given) ?? []) : [];
  if (sequence === undefined) return null;
  const named = OF_MANY.test(sequence) ? within : sequence;
  return named === undefined ? null : as(given, named, "variant");
}

/** The one identifier that bars join with its other names. */
function barred(given: string): Piece | null {
  const [bars = ""] = given.split(/\s/, 1);
  if (/[;,]|\/{3}/.test(bars)) return null;
  const [, marks = "", accession] = HEAD.exec(bars) ?? [];
  if (accession) return as(given, marks + accession, "head");
  const fields = given.split("|").filter((field) => field !== "");
  const ensembl = fields.filter((field) => IS_ENSEMBL.test(field));
  const kinds = new Set(ensembl.map((id) => id.replace(/\d.*$/, "")));
  // A transcript, its gene and its protein are one thing; several IDs of one kind are several.
  if (ensembl[0] !== undefined && kinds.size === ensembl.length) return as(given, ensembl[0], "transcript");
  const [first = "", second = "", ...more] = fields;
  if (more.length) return null;
  if (IS_UNIPROT.test(first) && ENTRY_NAME.test(second)) return as(given, first, "head");
  if (ENTRY_NAME.test(first) && IS_UNIPROT.test(second)) return as(given, second, "head");
  // A name with its number behind it (`TP53|7157`).
  return /\p{L}/u.test(first) && /^\d+$/.test(second) && !IS_TAG.test(first) ? as(given, first, "number") : null;
}

/** Where a head begins within a text. */
const HEAD_AHEAD = `(?=>|${MARKED}*(?:gi\\|\\d+\\|)?(?:${TAGS})\\|)`;
const BEFORE_HEAD = new RegExp(`\\s*(?:[;,]|\\/{3,})\\s*${HEAD_AHEAD}`);
/** A head with a description after it, which may hold any sign (`>sp|P02538|K2C6A_HUMAN Keratin, type II …`). */
const DESCRIBED = new RegExp(`^(?:>[A-Za-z]\\S*|${MARKED}*(?:gi\\|\\d+\\|)?(?:${TAGS})\\|\\S+)\\s+\\S`);
/** What parts the names of a cell: a semicolon, a comma, the `///` of GEO, and a ` // `. */
const PARTS = /[;,]|\/{3,}|\s\/\/\s/;

/** The pieces of a text that signs part, each with the identifier read of it. What stands within one form is never
 *  parted; bars part names, and nothing where one of the pieces is the name of a database. */
export function piecesOf(text: string, clean: (piece: string) => string): Piece[] {
  if (!/[;,|:>]|\/{2}|[cgmnpr]\./.test(text)) return [asItStands(text)];
  if (DESCRIBED.test(text) && BEFORE_HEAD.test(text))
    return text.split(BEFORE_HEAD).flatMap((head) => piecesOf(head, clean));
  const whole = formOf(text);
  if (whole) return [whole];
  // Fields about one accession (` // `), where one of them is no name.
  if (/\s\/\/\s/.test(text)) {
    const records = text.split(/\s*\/{3,}\s*/).map((record) => record.split(/\s+\/\/\s+/).map(clean));
    if (records.some((fields) => fields.some((field) => /\s/.test(field))))
      return records.map(([accession = "", ...about]) =>
        about.length ? as([accession, ...about].join(" // "), accession, "record") : asItStands(accession),
      );
  }
  return text.split(PARTS).flatMap((part) => {
    const given = clean(part);
    const one = formOf(given);
    if (one) return [one];
    const names = given.split("|");
    return (names.some((name) => IS_TAG.test(name)) ? [given] : names.map(clean)).map(asItStands);
  });
}
