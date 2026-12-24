// The table of more than two lists: a row a gene with what each list calls it and the columns taken along of its table, by how many lists hold it, or as one list
// has them where its head is pressed. What a list calls otherwise than the gene is called now leads to its conversion. Only the rows near the window are drawn.
import { useCallback, useDeferredValue, useMemo, useRef } from "react";
import { convertHref } from "../../lib/convertParameters";
import { geneHref } from "../../lib/genePage";
import { cellsAt, rowsFor, takenOf, type Taken, type TakenColumn } from "../../lib/join/columns";
import { byList, type ManyJoined, type ManyRow, type Member } from "../../lib/join/many";
import { symbolOf, tieWords } from "../../lib/join/manyFiles";
import type { OwnList } from "../../lib/join/own";
import { partOf, partsOf, partWords, type ManyPart } from "../../lib/join/manyWords";
import { rangeArgument } from "../../lib/list/date";
import { withoutVersion } from "../../lib/list/outcome";
import { groupedInteger, plural } from "../../lib/numbers";
import { useKept } from "../../lib/place";
import { useRowWindow } from "../../lib/useRowWindow";
import type { ReleaseRange } from "../../lib/values";
import { Find } from "../batch/Find";
import { Button, Link, TableFrame } from "../ui";

/** The head of a list's column. */
export interface ManyHead {
  letter: string;
  name: string;
  n: number;
  /** Where it was read, in words, and as it is asked (null: each identifier where the data holds it). */
  read: string;
  from: ReleaseRange | null;
  /** The name of a list that was added, by which it is taken away again; null: one of the first two. */
  id: string | null;
}

/** How the table is looked at, which stays with the page. */
interface Look {
  part: ManyPart | null;
  /** The list in whose order it stands (null: by how many lists hold each gene). */
  by: number | null;
  sought: string;
}
const isLook = (value: unknown): value is Look => typeof value === "object" && value !== null && "sought" in value;
const AT_FIRST: Look = { part: null, by: null, sought: "" };

/** The height of a row, px (join.css). */
const ROW = 32;
/** From so many rows on, one is sought by its text. */
const FIND_FROM = 30;
/** The identifiers of one gene in one list that are named; the file has them all. */
const NAMED = 3;

const holds = ({ genes, symbol, by }: ManyRow, text: string) =>
  symbol.toLowerCase().includes(text) ||
  genes.some((gene) => gene.toLowerCase().includes(text)) ||
  by.some((own) => own.some(({ query }) => query.toLowerCase().includes(text)));

export function ManyTable({
  joined: { rows },
  heads,
  own,
  taken,
  organism,
  to,
  database,
  kept,
  onRemove,
}: {
  joined: ManyJoined;
  heads: readonly ManyHead[];
  own: readonly OwnList[];
  /** The columns taken along of each list. */
  taken: Taken;
  organism: string;
  to: number;
  database: string | null;
  /** The name under which the way it is looked at is kept with the page. */
  kept: string;
  onRemove: (id: string) => void;
}) {
  const table = useRef<HTMLTableElement>(null);
  const [look, setLook] = useKept(`${kept}.look`, AT_FIRST, isLook);
  const { part, by, sought } = look;
  const text = useDeferredValue(sought).trim().toLowerCase();
  const parts = useMemo(() => partsOf(rows, heads.length), [rows, heads.length]);
  const keys = useMemo(() => {
    const places = new Map(rows.map((row, i) => [row, i]));
    const own = by === null ? rows : byList(rows, by);
    return own
      .filter((row) => (part === null || partOf(row) === part) && (!text || holds(row, text)))
      .flatMap((row) => places.get(row) ?? []);
  }, [rows, by, part, text]);
  const estimate = useCallback(() => ROW, []);
  const { start, end, above, below } = useRowWindow(table, keys, estimate, `${kept}.rows`);
  const beside = useMemo(() => takenOf(own, taken), [own, taken]);
  const columns = heads.length + beside.flat().length + 2;
  const linkOf = ({ query, readAt }: Member, { from }: ManyHead) =>
    convertHref(organism, {
      identifier: query,
      fromRelease: readAt ?? (from ? String(rangeArgument(from)) : null),
      toRelease: to,
      finalDatabase: database === "ensembl_gene" ? null : database,
      fromDatabase: null,
      inference: true,
    });
  return (
    <section className="many" aria-label="The genes of all lists">
      <div className="many__views">
        <div className="list-filters" role="group" aria-label="Which rows">
          {parts.map(([one, n]) => (
            <button
              key={one}
              type="button"
              className="chip"
              aria-pressed={one === part}
              onClick={() => {
                setLook({ ...look, part: one === part ? null : one });
              }}
            >
              <strong>{groupedInteger(n)}</strong> {partWords(one, n, heads.length)}
            </button>
          ))}
        </div>
        {rows.length > FIND_FROM ? (
          <Find
            value={sought}
            onChange={(next) => {
              setLook({ ...look, sought: next });
            }}
          />
        ) : null}
      </div>
      <TableFrame label="The table, which scrolls" className="many__frame">
        <table className="many__table" ref={table} aria-rowcount={keys.length + 1}>
          <thead>
            <tr>
              <th scope="col">
                {by === null ? (
                  "Gene now"
                ) : (
                  <button
                    type="button"
                    className="many__sort"
                    onClick={() => {
                      setLook({ ...look, by: null });
                    }}
                  >
                    Gene now
                  </button>
                )}
              </th>
              {heads.flatMap(({ letter, name, n, read, id }, at) => [
                <th key={id ?? letter} scope="col" aria-sort={by === at ? "ascending" : undefined}>
                  <button
                    type="button"
                    className="many__sort"
                    aria-pressed={by === at}
                    title={`In the order of list ${letter}`}
                    onClick={() => {
                      setLook({ ...look, by: by === at ? null : at });
                    }}
                  >
                    <strong>{letter}</strong> <bdi>{name}</bdi>
                  </button>
                  <span className="many__said">
                    {plural(n, "row")}, {read}
                  </span>
                  {id === null ? null : (
                    <Button
                      className="many__leave"
                      aria-label={`Leave out list ${letter}`}
                      onClick={() => {
                        onRemove(id);
                      }}
                    >
                      Leave out
                    </Button>
                  )}
                </th>,
                ...(beside[at] ?? []).map(({ title, column }) => (
                  <th key={title} scope="col" className="many__beside" title={column.title}>
                    <bdi>{column.title}</bdi>
                    <span className="visually-hidden"> of list {letter}</span>
                  </th>
                )),
              ])}
              <th scope="col">Gene ID</th>
            </tr>
          </thead>
          <Space height={above} columns={columns} />
          <tbody>
            {keys.slice(start, end).map((key, i) => {
              const row = rows[key];
              return row ? (
                <Row
                  key={row.key}
                  row={row}
                  index={start + i + 2}
                  heads={heads}
                  own={own}
                  beside={beside}
                  organism={organism}
                  linkOf={linkOf}
                />
              ) : null;
            })}
          </tbody>
          <Space height={below} columns={columns} />
        </table>
      </TableFrame>
      {keys.length ? null : <p className="list-table__none">No row has “{sought.trim()}”.</p>}
    </section>
  );
}

function Space({ height, columns }: { height: number; columns: number }) {
  if (!height) return null;
  return (
    <tbody aria-hidden="true">
      <tr>
        <td className="list-table__space" colSpan={columns} style={{ height }} />
      </tr>
    </tbody>
  );
}

function Row({
  row,
  index,
  heads,
  own: lists,
  beside,
  organism,
  linkOf,
}: {
  row: ManyRow;
  index: number;
  heads: readonly ManyHead[];
  own: readonly OwnList[];
  beside: readonly (readonly TakenColumn[])[];
  organism: string;
  linkOf: (member: Member, head: ManyHead) => string;
}) {
  const { kind, genes, by } = row;
  const [gene = ""] = genes;
  const symbol = symbolOf(row).replaceAll(";", ", ");
  return (
    <tr aria-rowindex={index} data-kind={kind}>
      <th scope="row">
        {kind === "gene" ? (
          <Link to={geneHref(organism, gene)}>{symbol || withoutVersion(gene)}</Link>
        ) : (
          <span className="many__none">{kind === "tie" ? tieWords(row) : "no gene"}</span>
        )}
      </th>
      {heads.flatMap((head, at) => {
        const own = by[at] ?? [];
        const list = lists[at];
        const places = list ? rowsFor(row, at, list) : [];
        const tied = kind === "gene" && own.length > 0 && own.every((member) => member.genes.length > 1);
        return [
          <td key={head.letter}>
            {own.length ? (
              <>
                {own.slice(0, NAMED).map((member, i) => (
                  <span key={member.query}>
                    {i ? ", " : ""}
                    {member.query === symbol ? (
                      <bdi className="mono many__same">{member.query}</bdi>
                    ) : (
                      <Link to={linkOf(member, head)}>
                        <bdi className="mono">{member.query}</bdi>
                      </Link>
                    )}
                  </span>
                ))}
                {own.length > NAMED ? <span className="many__aside"> and {own.length - NAMED} more</span> : null}
                {tied ? <span className="many__aside many__tie"> tie</span> : null}
              </>
            ) : (
              <span className="many__absent">
                <span aria-hidden="true">–</span>
                <span className="visually-hidden">not in list {head.letter}</span>
              </span>
            )}
          </td>,
          ...(beside[at] ?? []).map(({ title, column }) => {
            const text = cellsAt(column.cells, places);
            return (
              <td key={title} className="mono many__beside" title={places.length > 1 ? text : undefined}>
                <bdi>{text}</bdi>
              </td>
            );
          }),
        ];
      })}
      <td className="mono many__id">{genes.length > 1 ? "" : withoutVersion(gene)}</td>
    </tr>
  );
}
