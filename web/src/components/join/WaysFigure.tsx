// The ways of joining compared (DESIGN.md, "Several lists"): a table whose rows are drawn: for each way and each list one
// bar, the part joined to a row of the same gene, the part joined to another gene and the part left alone, with the
// three numbers beside it. A list with counts has a second bar, of the share of its counts.
import type { JoinSummary } from "../../api/types";
import { LIST, SIDES } from "../../lib/join/pairs";
import { totalOf, wayLines, type WayCounts } from "../../lib/join/report";
import { groupedInteger, percent } from "../../lib/numbers";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Mono, TableFrame } from "../ui";
import { Ending } from "../Line";
import { InfoPanel } from "../v2/InfoPanel";

export function WaysFigure({ summary, copied, beside }: { summary: JoinSummary; copied: boolean; beside: boolean }) {
  const vocabulary = useVocabulary();
  const lines = wayLines(summary, vocabulary);
  const counted = SIDES.some((side) => summary.sides[side]?.counts);
  return (
    <>
      <p className="join-ways__say">
        <Ending text="Each list by its rows">
          <InfoPanel about="join-ways" name="Ways of joining" />
        </Ending>
        {counted ? " and by its counts" : null}
        {copied ? ". A copy of a gene outside the reference sequence is counted as a gene of its own here." : null}
        {beside ? ". The names or IDs in the other columns of your tables are not part of this comparison." : null}
      </p>
      <TableFrame label="The rows of each list, way by way" className="join-ways__frame">
        <table className="table join-ways">
          <thead>
            <tr>
              <th scope="col">Way</th>
              <th scope="col">List</th>
              <td className="join-ways__bar-head" />
              <th scope="col" className="num">
                Joined
              </th>
              <th scope="col" className="num">
                To another gene
              </th>
              <th scope="col" className="num">
                No partner
              </th>
            </tr>
          </thead>
          {lines.map((line) => {
            const bars = SIDES.flatMap((side) => {
              const { rows, counts } = line.sides[side];
              return [{ side, of: rows, shares: false }, ...(counts ? [{ side, of: counts, shares: true }] : [])];
            });
            return (
              <tbody key={line.code} data-way={line.code}>
                {bars.map(({ side, of, shares }, i) => (
                  <tr key={`${side}${String(shares)}`}>
                    {i === 0 ? (
                      <th scope="rowgroup" rowSpan={bars.length} className="join-ways__way">
                        {line.words}
                        {line.title.toLowerCase() === line.words.toLowerCase() ? null : (
                          <span className="join-ways__title">{line.title}</span>
                        )}
                      </th>
                    ) : null}
                    <th scope="row" className="join-ways__list">
                      <span className="visually-hidden">
                        {LIST[side]}
                        {shares ? ", its counts" : ""}
                      </span>
                      <span aria-hidden="true">{shares ? "counts" : side.toUpperCase()}</span>
                    </th>
                    <td className="join-ways__bar">
                      <Bar counts={of} followed={line.code === "history"} />
                    </td>
                    {(["kept", "another", "lost"] as const).map((part) => (
                      <td key={part} className={`num${of[part] ? "" : " is-none"}`} data-part={part}>
                        <Mono>{shares ? percent(of[part] / totalOf(of), 1) : groupedInteger(of[part])}</Mono>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </TableFrame>
    </>
  );
}

const WIDE = 1000;

/** The three parts of a list on one bar, the whole list its length. */
function Bar({ counts, followed }: { counts: WayCounts; followed: boolean }) {
  const whole = totalOf(counts) || 1;
  const kept = (counts.kept / whole) * WIDE;
  const another = (counts.another / whole) * WIDE;
  return (
    <svg viewBox={`0 0 ${String(WIDE)} 10`} preserveAspectRatio="none" className="join-ways__svg" aria-hidden="true">
      <rect x={0} y={0} width={WIDE} height={10} className="join-ways__whole" />
      <rect x={0} y={0} width={kept} height={10} className={followed ? "life-fill--history" : "life-fill--gene"} />
      <rect x={kept} y={0} width={another} height={10} className="life-fill--apart" />
    </svg>
  );
}
