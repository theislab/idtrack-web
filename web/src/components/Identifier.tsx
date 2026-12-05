// An identifier of an answer is monospaced text wherever it stands (the verdict, a table, the path in words, a
// drawing). An Ensembl gene id the answer names in its words and tables is a link to the gene's page (`GeneId`,
// lib/genePage.ts), the one place that tells its whole life; every other identifier opens nothing (`PlainId`, with the
// symbol IDTrack gives a gene, `SymbolOf`). The answer offers its other ways on once, in the one menu of its actions row
// (`idWays.tsx`).
import { geneHref, isGeneId } from "../lib/genePage";
import type { Symbols } from "../lib/symbols";
import { Link } from "./ui";

/** What an identifier's ways on need of the answer it stands in. */
export interface IdContext {
  organism: string;
  /** The answer's target release. */
  toRelease: number;
  /** The database the conversion asked for (`null`: Ensembl genes). */
  finalDatabase: string | null;
  symbols: Symbols | null;
  /** The graph's first release, where an Ensembl gene's history can be followed from (absent: not offered). */
  firstRelease?: number | null;
}

/** The symbol idtrack gives an Ensembl gene at the answer's release (none where it gives none). */
export function SymbolOf({
  gene,
  context,
  except,
  lead = "",
}: {
  gene: string;
  context: IdContext;
  except?: string;
  /** Text set before the symbol where one is shown (a space), and nothing where none is. */
  lead?: string;
}) {
  const symbols = context.symbols?.of.get(gene);
  // A symbol that is the id shown beside it already (an answer in the authority's database) is not said twice.
  if (!symbols?.length || !context.symbols || (except !== undefined && symbols.every((s) => s === except))) return null;
  return (
    <>
      {lead}
      <span className="symbol">
        <span className="visually-hidden">, {context.symbols.database}: </span>
        {symbols.join(" / ")}
      </span>
    </>
  );
}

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
