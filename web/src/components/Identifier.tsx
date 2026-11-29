// An identifier of an answer is plain monospaced text wherever it stands (the verdict, a table, the path in words, a
// drawing): it opens nothing (`PlainId`, with the symbol IDTrack gives a gene, `SymbolOf`). The answer offers its ways
// on once, in the one menu of its actions row (`idWays.tsx`).
import type { Symbols } from "../lib/symbols";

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
