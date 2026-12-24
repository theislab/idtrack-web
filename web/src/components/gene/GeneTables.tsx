// Everything of a gene's plate as tables (DESIGN.md, "A gene's page"), in the place of its drawing: each table copied as
// it stands, the version the page's address names marked. A reader who does not see the drawing reads the page here.
import type { GeneLife } from "../../api/types";
import { geneHref } from "../../lib/genePage";
import { tableText, type Cell, type PlainTable } from "../../lib/gene/tables";
import { groupedInteger } from "../../lib/numbers";
import { termsOf } from "../../lib/terms";
import { useVocabulary } from "../../lib/vocabularyContext";
import { CopyButton, Link, Mono, TableFrame } from "../ui";
import { InfoPanel } from "../v2/InfoPanel";

export function GeneTables({
  gene,
  organism,
  tables,
}: {
  gene: GeneLife;
  organism: string;
  tables: readonly PlainTable[];
}) {
  const vocabulary = useVocabulary();
  return (
    <div className="gene-tables">
      <h2 className="visually-hidden" tabIndex={-1}>
        {gene.gene} as tables
      </h2>
      {tables.map((table) => (
        <div key={table.key} className="gene-tables__part">
          <div className="gene-tables__head part-head">
            <h3>{table.title}</h3>
            {table.key === "events" && table.rows.length ? (
              <InfoPanel
                about="events"
                name="Ensembl’s events"
                terms={termsOf(
                  vocabulary,
                  [...gene.before, ...gene.after].map((step) => ["placeRelations", step.places] as const),
                )}
              />
            ) : null}
            {table.rows.length ? (
              <CopyButton what={`the table “${table.title}”`} text={() => tableText(table)} />
            ) : null}
          </div>
          {table.rows.length ? <PlainTableView table={table} organism={organism} /> : <p>{table.none}</p>}
        </div>
      ))}
    </div>
  );
}

function PlainTableView({ table, organism }: { table: PlainTable; organism: string }) {
  const { columns, words, rows, title } = table;
  const cell = ({ value, gene }: Cell, column: string) => {
    const text = typeof value === "number" ? groupedInteger(value) : value;
    if (words.includes(column)) return text;
    return gene ? (
      <Link to={geneHref(organism, gene)}>
        <Mono>{text}</Mono>
      </Link>
    ) : (
      <Mono>{text}</Mono>
    );
  };
  return (
    <TableFrame label={title} className="table-frame--cards">
      <table className="table table--compact table--cards gene-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells: [first, ...rest], marked }) => (
            <tr key={key} className={marked ? "is-marked" : undefined} aria-current={marked ? "true" : undefined}>
              <th scope="row" data-label={columns[0]}>
                {first ? cell(first, columns[0] ?? "") : null}
              </th>
              {rest.map((one, i) => (
                <td key={columns[i + 1]} data-label={columns[i + 1]}>
                  {cell(one, columns[i + 1] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}
