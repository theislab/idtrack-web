// The numbers of an organism's plate as a table, a row a release, in the place of its drawings, copied or saved.
import type { ReactNode } from "react";
import { groupedInteger } from "../../lib/numbers";
import { columnsOf, linesTsv, type ReleaseLine } from "../../lib/explore/sectionWords";
import { monthYear } from "../../lib/releaseDates";
import { saveText } from "../../lib/save";
import { Button, CopyButton, Mono, TableFrame } from "../ui";

const TSV = "text/tab-separated-values;charset=utf-8";

/** A value as the page writes it (the file keeps "2009-07"): a month in words, an assembly's name as data. */
function written(key: string, value: string | number | null, counted: boolean): ReactNode {
  if (value === null) return "–";
  if (typeof value === "number") return counted ? groupedInteger(value) : value;
  if (key !== "published") return <Mono>{value}</Mono>;
  const [year, month] = value.split("-").map(Number);
  return monthYear({ year: year ?? 0, month: month ?? 0 });
}

export function ReleaseTable({ organism, lines }: { organism: string; lines: readonly ReleaseLine[] }) {
  const last = lines.at(-1)?.release ?? 0;
  const columns = columnsOf(last);
  return (
    <div className="release-table">
      <h2 className="visually-hidden" tabIndex={-1}>
        The gene IDs of each release as a table
      </h2>
      <div className="release-table__take">
        <CopyButton text={() => linesTsv(lines, last)} what="the table" />
        <Button
          aria-label="Save the table"
          onClick={() => {
            saveText(linesTsv(lines, last), `idtrack_${organism}_ensembl${String(last)}_gene_ids.tsv`, TSV);
          }}
        >
          Save
        </Button>
      </div>
      <TableFrame label="The gene IDs of each release">
        <table className="table table--compact release-table__table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.release}>
                {columns.map((c, i) => {
                  const text = written(c.key, c.of(line), i > 0);
                  return i ? (
                    <td key={c.key}>{text}</td>
                  ) : (
                    <th key={c.key} scope="row">
                      {text}
                    </th>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </div>
  );
}
