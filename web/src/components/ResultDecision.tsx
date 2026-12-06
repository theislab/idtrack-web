// The Decision tab of a result: what IDTrack says decided the answer, in one sentence (the kind of statement that
// decided and the answer's genes, how many independent origins agree, and what Ensembl's record alone gives where it
// differs), each kind of statement in IDTrack's order one flat fold away (`statementRows`), and every candidate one
// flat fold away, as IDTrack lists them (the best first), each row its values in their columns and, for the first
// four, a button that draws it strong on the path. Every code is shown by its title in the api's vocabulary, its
// meaning on pointing at it. Nothing in a fold opens again.
import { startTransition, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Candidate, ConversionResult } from "../api/types";
import { databaseLabel } from "../lib/databases";
import type { Highlight } from "../lib/highlight";
import { groupedInteger, plural } from "../lib/numbers";
import { placeClassOf, statementRows, type Standing, type StatementRow } from "../lib/statements";
import { ABSENT, contentText } from "../lib/values";
import type { Vocabulary } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { GeneId, SymbolOf, type IdContext } from "./Identifier";
import { Code, Term } from "./ResultParts";
import { usePhone } from "../lib/usePhone";
import { navigate } from "../lib/router";
import { Button, TableFrame } from "./ui";
import { Expandable } from "./v2/Expandable";

/** The candidates of the first places that every drawing of the path holds (a phone's drawing holds four): each of
 *  them can be drawn strong on the Path tab from its row. */
const ON_PATH = 4;

/** Open the answer's Path tab (the first: the address without `tab`). */
function showPath() {
  const search = new URLSearchParams(window.location.search);
  search.delete("tab");
  const text = search.toString();
  navigate(`${window.location.pathname}${text ? `?${text}` : ""}`, { replace: true });
}

/** Items in a sentence: "a", "a and b", "a, b and c". */
function listed(items: readonly ReactNode[]): ReactNode {
  return items.map((item, i) => (
    <span key={i}>
      {i === 0 ? "" : i === items.length - 1 ? " and " : ", "}
      {item}
    </span>
  ));
}

/** Genes of the target release as the answer names them: each id with the symbol IDTrack gives it there. */
function Genes({
  genes,
  context,
  strong = false,
}: {
  genes: readonly string[];
  /** The answer's context, for each gene's symbol (none: the ids alone). */
  context: IdContext | null;
  strong?: boolean;
}) {
  if (!genes.length) return <>no gene</>;
  return (
    <>
      {listed(
        genes.map((gene) => (
          <span key={gene}>
            <GeneId organism={context?.organism ?? null} id={gene} strong={strong} />
            {context ? <SymbolOf gene={gene} context={context} lead=" " /> : null}
          </span>
        )),
      )}
    </>
  );
}

const sameGenes = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((g, i) => g === [...b].sort()[i]);

/** The decision in one sentence: what decided (its title, its meaning on pointing at it) and the answer's genes; how
 *  many independent origins agree, with the origins for and against; and what Ensembl's record alone gives where it
 *  differs from the answer (IDTrack keeps it beside every answer, so that an answer that departs from the record never
 *  does so silently). */
function DecisionSentence({ result, context }: { result: ConversionResult; context: IdContext }) {
  const decided = result.decided_by;
  if (decided === null) return null;
  const genes = result.answer_genes;
  const answer = <Genes genes={genes} context={context} strong />;
  const head =
    decided === "tie" ? (
      <>
        A <Code table="decidedBy" code={decided} /> of {plural(genes.length, "gene")}: {answer}.
      </>
    ) : decided === "same_release" ? (
      <>
        <Code table="decidedBy" code={decided} capital />: release {String(result.to_release)}&apos;s own table gives{" "}
        {answer}.
      </>
    ) : (
      <>
        Decided by <Code table="decidedBy" code={decided} />: {answer}.
      </>
    );
  const origins = (codes: readonly string[]) =>
    codes.length ? listed(codes.map((o) => <Code key={o} table="origins" code={o} />)) : "none";
  const record = result.record_answer;
  return (
    <p className="decision__sentence">
      {head}
      {result.agreement !== null ? (
        <>
          {" "}
          <Code table="agreements" code={result.agreement} capital />: for {origins(result.origins_for)}
          {result.origins_against.length ? <>; against {origins(result.origins_against)}</> : null}.
        </>
      ) : null}
      {record !== null && !sameGenes(record, genes) ? (
        <>
          {" "}
          Ensembl&apos;s record alone gives <Genes genes={record} context={context} />.
        </>
      ) : null}
    </p>
  );
}

/** How a kind of statement stood, in the page's words around the values (each code in them is by its title). */
function standingWords(standing: Standing): string {
  switch (standing) {
    case "decided":
      return "spoke first and decided";
    case "agrees":
      return "agrees";
    case "dissents":
      return "names only other genes";
    case "nothing":
      return "decides nothing";
    case "silent":
      return "silent";
  }
}

/** The kinds of the rows a kind of statement rests on, each by its title with its count ("kept transcript × 2"). */
function RowKinds({ row, vocabulary }: { row: StatementRow; vocabulary: Vocabulary }) {
  if (!row.rows.length) return <>{ABSENT}</>;
  const counts = new Map<string, number>();
  for (const r of row.rows) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  // In the vocabulary's order of the kinds of evidence (the strongest first).
  const order = [...vocabulary.evidenceKinds.keys()];
  const kinds = [...counts.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return (
    <>
      {kinds.map((kind, i) => (
        <span key={kind}>
          {i ? ", " : ""}
          <Code table="evidenceKinds" code={kind} />
          {(counts.get(kind) ?? 0) > 1 ? ` × ${String(counts.get(kind))}` : ""}
        </span>
      ))}
    </>
  );
}

/** Every kind of statement, a row in IDTrack's order: the genes its rows of evidence name at the target release, how it
 *  stood, and the kinds of row it rests on (each row in full on the Evidence tab and in the API's answer). The table
 *  alone: the Decision tab folds it under its sentence, and Method's act of the decision shows it on its answer. */
export function StatementTable({ result, context = null }: { result: ConversionResult; context?: IdContext | null }) {
  const vocabulary = useVocabulary();
  const rows = statementRows(result, vocabulary);
  if (!rows.length) return <p className="decision-none">The API&apos;s vocabulary is not read: no kind is named.</p>;
  return (
    <div className="decision__compare">
      <table className="compare">
        <caption className="visually-hidden">
          Each kind of statement in IDTrack&apos;s order: the genes its rows of evidence name at the target release, how
          it stood, and the kinds of row it rests on.
        </caption>
        <thead>
          <tr>
            <th scope="col">Kind of statement</th>
            <th scope="col">Genes it names</th>
            <th scope="col">How it stood</th>
            <th scope="col">Rows</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.kind} className={`compare__row compare__row--${row.standing}`}>
              <th scope="row" className="compare__kind">
                <Code table="statements" code={row.kind} />
              </th>
              <td data-label="Genes it names">
                {row.genes.length ? <Genes genes={row.genes} context={context} /> : ABSENT}
                {row.kind === "content" && row.genes.length ? (
                  <span className="compare__votes">
                    {" "}
                    · {contentText(result.candidates.find((c) => c.gene === row.genes[0])?.content ?? null)} transcripts
                  </span>
                ) : null}
              </td>
              <td className="compare__state" data-label="How it stood">
                {standingWords(row.standing)}
              </td>
              <td data-label="Rows">
                <RowKinds row={row} vocabulary={vocabulary} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The rows of a page drawn in the first task (the rest in the next). */
const FIRST_ROWS = 10;

/** The candidates of one page of the table (fewer on a phone, where each is a card). */
const PAGE_SIZE = 25;
const PAGE_SIZE_PHONE = 10;

function CandidateRow({
  c,
  i,
  place,
  unvoted,
  geneColumn,
  highlight,
  context,
  onPath,
}: {
  c: Candidate;
  i: number;
  /** The class of the candidate's place against the gene read (null: no row gives one). */
  place: string | null;
  /** The kinds of the rows that name its gene and do not vote. */
  unvoted: readonly string[];
  geneColumn: boolean;
  highlight: Highlight;
  context: IdContext;
  /** Draw this candidate strong on the Path tab and open it (none: no path is drawn, or the drawing may not hold it). */
  onPath: (() => void) | null;
}) {
  const vocabulary = useVocabulary();
  const lit = useSyncExternalStore(highlight.subscribe, () => highlight.candidate() === i);
  return (
    <tbody className={`cand ${c.best ? "is-best" : ""} ${lit ? "is-highlighted" : ""}`}>
      <tr
        className={`cand__row ${c.best ? "is-best" : ""} ${lit ? "is-highlighted" : ""}`}
        onPointerEnter={() => highlight.setCandidate(i)}
        onPointerLeave={() => highlight.setCandidate(null)}
      >
        <td className="num cand__rank" data-label="#">
          <span className="mono">{i + 1}</span>
          {c.best ? <span className="tag tag--best">best</span> : null}
        </td>
        <td data-label="Target">
          <GeneId organism={context.organism} id={c.target} strong={c.best} />
          {c.target === c.gene ? (
            <>
              {" "}
              <SymbolOf gene={c.gene} context={context} />
            </>
          ) : null}
        </td>
        {geneColumn ? (
          <td data-label="Gene">
            <GeneId organism={context.organism} id={c.gene} />{" "}
            <SymbolOf gene={c.gene} context={context} except={c.target} />
          </td>
        ) : null}
        <td data-label="Entry gene">
          <GeneId organism={context.organism} id={c.entry_gene} />
        </td>
        <td data-label="Read through" className="cand__through">
          {c.entry_databases.length ? c.entry_databases.map(databaseLabel).join(", ") : ABSENT}
          {c.authority ? (
            <>
              {" "}
              <Term
                code="authority"
                meaning={vocabulary.candidateFields.get("authority")?.meaning}
                words={<span className="tag">authority</span>}
              />
            </>
          ) : null}
        </td>
        <td data-label="Route">{c.route !== null ? <Code table="routes" code={c.route} /> : ABSENT}</td>
        <td data-label="Links" className="cand__links">
          {c.links.length ? (
            c.links.map((link, j) => (
              <span key={link}>
                {j ? ", " : ""}
                <Code table="evidenceKinds" code={link} />
              </span>
            ))
          ) : unvoted.length ? (
            <span className="cand__unvoted">
              none: only rows that do not vote name it (
              {unvoted.map((kind, j) => (
                <span key={kind}>
                  {j ? ", " : ""}
                  <Code table="evidenceKinds" code={kind} />
                </span>
              ))}
              )
            </span>
          ) : (
            ABSENT
          )}
        </td>
        <td className="num" data-label="Content">
          <span className="mono">{contentText(c.content)}</span>
        </td>
        <td data-label="Place at the target">{place !== null ? <Code table="placeClasses" code={place} /> : ABSENT}</td>
        <td className="cand__path" data-label="On the path">
          {onPath ? (
            <Button
              className="cand__draw"
              aria-label={`Draw candidate ${i + 1}, ${c.target}, strong on the path`}
              onClick={onPath}
              onFocus={() => highlight.setCandidate(i)}
              onBlur={() => highlight.setCandidate(null)}
            >
              Draw
            </Button>
          ) : null}
        </td>
      </tr>
    </tbody>
  );
}

function Candidates({
  result,
  highlight,
  context,
}: {
  result: ConversionResult;
  highlight: Highlight;
  context: IdContext;
}) {
  const vocabulary = useVocabulary();
  // The path is drawn (its tab exists): a candidate of the first places, which every drawing holds, can be shown on it.
  const drawn = (result.path?.steps.length ?? 0) > 0;
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("");
  const size = usePhone() ? PAGE_SIZE_PHONE : PAGE_SIZE;
  const fieldText = (field: string) => vocabulary.candidateFields.get(field)?.meaning ?? null;
  // The gene column only where a target is not the gene itself (a database other than Ensembl's).
  const geneColumn = result.candidates.some((c) => c.target !== c.gene);
  const places = useMemo(
    () => new Map(result.candidates.map((c) => [c.gene, placeClassOf(result, c.gene, vocabulary)])),
    [result, vocabulary],
  );
  // The kinds of the rows that name a candidate's gene and do not vote: what names a candidate without links.
  const unvoted = useMemo(() => {
    const kinds = new Map<string, string[]>();
    for (const r of result.evidence)
      if (!r.votes) kinds.set(r.gene, [...new Set([...(kinds.get(r.gene) ?? []), r.kind])]);
    return kinds;
  }, [result]);
  const rows = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const all = result.candidates.map((c, i) => ({ c, i }));
    if (!needle) return all;
    return all.filter(({ c }) =>
      [c.target, c.gene, c.entry_gene, ...(context.symbols?.of.get(c.gene) ?? [])].some((v) =>
        v.toLowerCase().includes(needle),
      ),
    );
  }, [result.candidates, filter, context.symbols]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages - 1);
  const pageRows = rows.slice(at * size, (at + 1) * size);
  // A page is drawn in two parts, each in a task of its own: its first rows at once, the rest just after (a page of
  // records and menus is a long commit for a phone).
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    if (whole) return;
    const timer = window.setTimeout(() => {
      startTransition(() => {
        setWhole(true);
      });
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [whole]);
  const shown = whole ? pageRows : pageRows.slice(0, FIRST_ROWS);
  const paged = result.candidates.length > size;
  const head = (label: string, field: string, className?: string) => (
    <th scope="col" className={className}>
      <Term code={field} meaning={fieldText(field)} words={label} />
    </th>
  );
  return (
    <>
      {paged ? (
        <div className="cand__tools">
          <label className="field__label" htmlFor={`${context.organism}-cand-filter`}>
            Find a candidate
          </label>
          <input
            id={`${context.organism}-cand-filter`}
            className="input input--mono cand__filter"
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="target, gene or symbol"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          />
          <Pager
            at={at}
            pages={pages}
            size={size}
            rows={rows.length}
            total={result.candidates.length}
            onPage={setPage}
            where="above"
          />
        </div>
      ) : null}
      <TableFrame label="Every candidate" className="table-frame--cards">
        <table className="table table--candidates table--cards">
          <caption className="visually-hidden">
            Every target the search reached, the best first as IDTrack lists them: the gene, the gene read, the
            databases read through, the route and the kinds of evidence that name the gene and vote, its share of the
            transcripts and where it lies against the gene read.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="cand__rank">
                #
              </th>
              <th scope="col">Target</th>
              {geneColumn ? <th scope="col">Gene</th> : null}
              {head("Entry gene", "entry_gene")}
              {head("Read through", "entry_databases")}
              {head("Route", "route")}
              {head("Links", "links")}
              {head("Content", "content", "num")}
              {head("Place at the target", "place_at_target")}
              <th scope="col" className="cand__path">
                Path
              </th>
            </tr>
          </thead>
          {shown.map(({ c, i }) => (
            <CandidateRow
              key={`${c.gene}|${c.target}|${i}`}
              c={c}
              i={i}
              place={places.get(c.gene) ?? null}
              unvoted={unvoted.get(c.gene) ?? []}
              geneColumn={geneColumn}
              highlight={highlight}
              context={context}
              onPath={
                drawn && i < ON_PATH
                  ? () => {
                      highlight.setCandidate(i);
                      showPath();
                    }
                  : null
              }
            />
          ))}
        </table>
      </TableFrame>
      {paged ? (
        <div className="cand__tools cand__tools--foot">
          <Pager
            at={at}
            pages={pages}
            size={size}
            rows={rows.length}
            total={result.candidates.length}
            onPage={setPage}
            where="below"
          />
        </div>
      ) : null}
    </>
  );
}

function Pager({
  at,
  pages,
  size,
  rows,
  total,
  onPage,
  where,
}: {
  at: number;
  pages: number;
  size: number;
  rows: number;
  total: number;
  onPage: (page: number) => void;
  /** Above or below the table: each pager is named apart. */
  where: "above" | "below";
}) {
  const first = rows ? at * size + 1 : 0;
  const last = Math.min(rows, (at + 1) * size);
  return (
    <nav className="pager" aria-label={`Pages of the candidates, ${where} the table`}>
      <span className="pager__where mono" aria-live="polite">
        {groupedInteger(first)}–{groupedInteger(last)} of {groupedInteger(rows)}
        {rows !== total ? ` (of ${groupedInteger(total)})` : ""}
      </span>
      <Button disabled={at === 0} onClick={() => onPage(at - 1)}>
        <span aria-hidden="true">← </span>Previous
      </Button>
      <Button disabled={at >= pages - 1} onClick={() => onPage(at + 1)}>
        Next<span aria-hidden="true"> →</span>
      </Button>
    </nav>
  );
}

/** An answer IDTrack names nothing as decided for (`decided_by` empty: the releases of a range read give different
 *  answers, or the conversion does not state it): said once, with the answer's genes. */
function NoDecision({ result, context }: { result: ConversionResult; context: IdContext }) {
  return (
    <p className="decision-none">
      IDTrack names no kind of statement that decided this answer
      {result.answer_genes.length ? (
        <>
          ; its {result.answer_genes.length === 1 ? "gene" : "genes"}:{" "}
          <Genes genes={result.answer_genes} context={context} />
        </>
      ) : null}
      .
    </p>
  );
}

export function DecisionPanelBody({
  result,
  highlight,
  listId,
  context,
}: {
  listId: string;
  result: ConversionResult;
  highlight: Highlight;
  context: IdContext;
}) {
  const title = "Every candidate";
  // What decided is the panel's claim; the kinds of statement fold under it, and every candidate into one row under
  // them, its count at the row's end.
  return (
    <>
      {result.decided_by !== null ? (
        <div className="decision">
          <DecisionSentence result={result} context={context} />
          <Expandable className="decision__compare-fold" summary="Statement by statement">
            <p className="decision__meanings">
              Each kind of statement IDTrack reads at release {String(result.to_release)}, in its order, with the genes
              its rows of evidence name there and how it stood. Pointing at a kind says what it is.
            </p>
            <StatementTable result={result} context={context} />
          </Expandable>
        </div>
      ) : (
        <NoDecision result={result} context={context} />
      )}
      <Expandable
        className="decision__candidates"
        summary={title}
        meta={`${groupedInteger(result.candidates.length)} candidate${result.candidates.length === 1 ? "" : "s"}`}
      >
        <h3 className="visually-hidden" id={listId}>
          {title}
        </h3>
        <Candidates result={result} highlight={highlight} context={context} />
      </Expandable>
    </>
  );
}
