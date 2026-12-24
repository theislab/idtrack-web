// Which columns of each table go along into the table of a join: a fold change, a p value, any other. They are read in the
// browser, and stand on the page, in the files and in the lines of R and Python alike.
import type { Taken } from "../../lib/join/columns";
import { letterOf } from "../../lib/join/many";
import type { OwnList } from "../../lib/join/own";
import { shortened } from "../../lib/list/words";
import { Menu } from "../v2/Menu";

export function ColumnsMenu({
  own,
  taken,
  onTake,
}: {
  own: readonly OwnList[];
  taken: Taken;
  onTake: (at: number, columns: readonly number[]) => void;
}) {
  if (!own.some(({ columns }) => columns.length)) return null;
  return (
    <Menu trigger="Columns" label="Columns of your tables" className="list-menu many-columns">
      {own.map(({ name, columns }, at) => {
        const held = taken[at] ?? [];
        return columns.length ? (
          <div
            key={letterOf(at)}
            role="group"
            aria-labelledby={`columns-${letterOf(at)}`}
            className="many-columns__list"
          >
            <p id={`columns-${letterOf(at)}`} className="list-menu__note">
              <strong>{letterOf(at)}</strong> <bdi>{name ?? "pasted"}</bdi>
            </p>
            {columns.map(({ index, title, cells }) => {
              const isTaken = held.includes(index);
              const rest = held.filter((one) => one !== index);
              return (
                <button
                  key={index}
                  type="button"
                  className="list-choice"
                  aria-pressed={isTaken}
                  onClick={() => {
                    onTake(at, isTaken ? rest : [...rest, index].sort((a, b) => a - b));
                  }}
                >
                  <bdi>{shortened(title)}</bdi>
                  <span className="list-choice__note">
                    {shortened(cells.find((cell) => cell.trim() !== "")?.trim() ?? "")}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null;
      })}
    </Menu>
  );
}
