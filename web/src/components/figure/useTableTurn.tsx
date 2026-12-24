// A plate that is a drawing or, at a press, the same as a table (web/DESIGN.md, "The plate"): the one takes the other's
// place, and the reader is at its beginning, with the focus on what stands first there. To a reader who does not see the
// drawing the press comes first (FirstStop.tsx).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AS_TABLE } from "../../lib/geneWords";
import { Button } from "../ui";
import { FirstStop } from "./FirstStop";

export interface TableTurn {
  asTable: boolean;
  /** The box the plate stands in, whose tables begin with a heading that takes the focus. */
  box: RefObject<HTMLDivElement | null>;
  /** The press before a drawing, for the keyboard and the screen reader; nothing before the table. */
  first: ReactNode;
  /** The press among the plate's tools. */
  press: ReactNode;
}

export function useTableTurn(firstWords: string): TableTurn {
  const [asTable, setAsTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const turned = useRef(false);
  const turn = () => {
    turned.current = true;
    setAsTable(!asTable);
  };
  useEffect(() => {
    if (!turned.current || !box.current) return;
    const masthead = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    if (box.current.getBoundingClientRect().top < masthead)
      box.current.scrollIntoView({ block: "start", behavior: "instant" });
    box.current.querySelector<HTMLElement>(asTable ? "h2" : ".first-stop")?.focus();
  }, [asTable]);
  return {
    asTable,
    box,
    first: asTable ? null : <FirstStop onPress={turn}>{firstWords}</FirstStop>,
    press: <Button onClick={turn}>{asTable ? "As a drawing" : AS_TABLE}</Button>,
  };
}
