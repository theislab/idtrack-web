// What the identifiers of a list are, in their true name and by their form alone: a methods section says "NCBI gene IDs"
// and not "gene names", and a join by equal names has nothing to compare in a column of probe sets.
import { withoutNoGenes } from "../list/noGenes";
import type { Noun } from "../list/date";

export interface Kind extends Noun {
  /** They are what genes are called, which a join by equal names compares. */
  names: boolean;
}

const of = (one: string, many = `${one}s`, names = false): Kind => ({ one, many, names });

const FORMS: readonly (readonly [RegExp, Kind])[] = [
  [/^ENS[A-Z]*G\d{11}(?:\.\d+)?(?:_PAR_Y)?$/i, of("Ensembl gene ID")],
  [/^ENS[A-Z]*T\d{11}(?:\.\d+)?(?:_PAR_Y)?$/i, of("Ensembl transcript ID")],
  [/^ENS[A-Z]*P\d{11}(?:\.\d+)?$/i, of("Ensembl protein ID")],
  [/^\d+$/, of("NCBI gene ID")],
  [/^HGNC:\d+$/i, of("HGNC ID")],
  [/^[NX][MRP]_\d{6,9}(?:\.\d+)?$/, of("RefSeq accession")],
  // UniProt's own rule for its accessions.
  [/^(?:[OPQ]\d[A-Z0-9]{3}\d|[A-NR-Z]\d(?:[A-Z][A-Z0-9]{2}\d){1,2})(?:-\d{1,3})?$/, of("UniProt accession")],
  // The probe sets of Affymetrix, and the probes of Illumina and Agilent.
  [/^(?:\S+_at|ILMN_\d+|A_\d+_P\d+)$/, of("probe set ID")],
];
const NAMES = of("gene name", "gene names", true);
const MIXED = of("gene identifier");
const EITHER: Kind = { ...of("gene name or ID", "gene names and IDs"), names: true };

/** The share of a list from which on all of it goes by one form. */
const MOST = 0.9;
/** The share of forms that are no names up to which a list is one of names. */
const FEW = 0.1;

/** The kind of a list's identifiers, those left out that stand for no gene. A list of names holds a few of any other
 *  form, as one of clones holds accessions. */
export function kindOf(identifiers: readonly string[]): Kind {
  const genes = withoutNoGenes(identifiers).map((id) => id.trim());
  if (!genes.length) return MIXED;
  let formed = 0;
  for (const [form, kind] of FORMS) {
    const share = genes.filter((id) => form.test(id)).length / genes.length;
    if (share >= MOST) return kind;
    formed += share;
  }
  return formed <= FEW ? NAMES : formed < MOST ? EITHER : MIXED;
}
