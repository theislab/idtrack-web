// An identifier of an answer is monospaced text wherever it stands (a sentence, a table, a drawing). An Ensembl gene ID
// is a link to the gene's page (`GeneId`, lib/genePage.ts), the one place that tells its whole life; every other
// identifier opens nothing (`PlainId`).
import { geneHref, isGeneId } from "../lib/genePage";
import { Link } from "./ui";

/** An identifier as text: the monospaced face, set apart from the page's words; strong for an answer. */
export function PlainId({ id, strong = false, className = "" }: { id: string; strong?: boolean; className?: string }) {
  return (
    <span className={`mono ${strong ? "mono--strong" : ""} ${className}`.trim()}>
      <bdi>{id}</bdi>
    </span>
  );
}

/** A gene id an answer names: a link to its page in the answer's organism (with its version, the page marks that
 *  version); any other identifier as plain text. */
export function GeneId({
  id,
  organism,
  strong = false,
  className = "",
}: {
  id: string;
  /** The answer's organism (null: plain text, as where no organism is known). */
  organism: string | null;
  strong?: boolean;
  className?: string;
}) {
  if (organism === null || !isGeneId(id)) return <PlainId id={id} strong={strong} className={className} />;
  return (
    <Link to={geneHref(organism, id)}>
      <PlainId id={id} strong={strong} className={className} />
    </Link>
  );
}
