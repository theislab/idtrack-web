// The Key of a gene's plate (DESIGN.md, "A gene's page"): a life's own (lib/life/key.ts), in the words of a page whose
// every name is the gene's. Pure: the page shows it and a saved picture carries it.
import { lifeKeyOf } from "../life/key";
import { marksOf } from "../life/layout";
import { signMarks } from "../life/sign";
import type { KeyLine } from "../life/swatches";
import type { GeneLayout } from "./layout";

/** The Key's lines for a plate laid out; `symbols`: the databases its symbols come from, in words; `live`: a press on a
 *  row opens more, as none does in a picture. */
export const geneKeyOf = ({ head, groups }: GeneLayout, symbols: string, live = false): KeyLine[] =>
  lifeKeyOf([...marksOf(head), ...groups.flatMap((group) => group.marks), ...(live ? signMarks(0, 0) : [])], {
    name: `a symbol of the gene, as ${symbols} gives it`,
    version: "a new version of the ID",
  });
