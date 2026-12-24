// The order of a list's rows, one menu that says which it is: by their date, as the person had them, what weighs most
// first among those left to decide, or by a column of numbers of the person's own table.
import { useMemo } from "react";
import { hasMeasures, measuresOf, type Measure, type Order } from "../../lib/list/order";
import type { ListTaken } from "../../lib/list/run";
import { Menu } from "../v2/Menu";

const WORDS = {
  weight: "Most at stake first",
  date: "By their date",
  yours: "In your order",
} as const;

export function OrderRows({
  list,
  order,
  measure,
  deciding,
  onOrder,
}: {
  list: ListTaken;
  order: Order;
  /** The column the rows stand by. */
  measure: Measure | null;
  /** The rows shown are those left to decide. */
  deciding: boolean;
  onOrder: (order: Order) => void;
}) {
  const now = measure ? `By ${measure.title}` : order in WORDS ? WORDS[order as keyof typeof WORDS] : WORDS.date;
  return (
    <Menu trigger={now} label={`Order of the rows: ${now}`} title="Order of the rows" className="list-menu">
      {(close) => {
        const choose = (next: Order) => () => {
          onOrder(next);
          close();
        };
        return (
          <>
            {(["weight", "date", "yours"] as const)
              .filter((one) => one !== "weight" || deciding)
              .map((one) => (
                <Choice key={one} chosen={order === one} label={WORDS[one]} onPress={choose(one)} />
              ))}
            {hasMeasures(list) ? <Columns list={list} order={order} onChoose={choose} /> : null}
          </>
        );
      }}
    </Menu>
  );
}

/** The columns of numbers, read only once the menu is open. */
function Columns({ list, order, onChoose }: { list: ListTaken; order: Order; onChoose: (order: Order) => () => void }) {
  const measures = useMemo(() => measuresOf(list), [list]);
  return measures.map(({ column, title, way }) => (
    <Choice
      key={column}
      chosen={order === `column:${column}`}
      label={`By ${title}`}
      note={`${way} first`}
      onPress={onChoose(`column:${column}`)}
    />
  ));
}

function Choice({
  chosen,
  label,
  note,
  onPress,
}: {
  chosen: boolean;
  label: string;
  note?: string;
  onPress: () => void;
}) {
  return (
    <button type="button" className="list-choice" aria-pressed={chosen} onClick={onPress}>
      <span>{label}</span>
      {note ? <span className="list-choice__note">{note}</span> : null}
    </button>
  );
}
