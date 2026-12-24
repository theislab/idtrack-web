// The way out for a list that a spreadsheet changed names of into dates (MARCH1 to 1-Mar): a join reads such a cell as
// it stands and leaves it alone, and which gene it was is chosen on the page of one list, whose file a join then reads.
import { looksLikeSpreadsheetDate } from "../../lib/list/read";
import { giveList, heldList } from "../../lib/list/source";
import { letterOf } from "../../lib/join/many";
import { href, navigate } from "../../lib/router";
import { Button } from "../ui";
import { fieldOf } from "./useJoinLists";

export function SettleDates({
  at,
  identifiers,
  organism,
}: {
  /** The place of the list (from 0). */
  at: number;
  /** Of the list, or of what it has alone. */
  identifiers: readonly string[];
  organism: string;
}) {
  if (!identifiers.some(looksLikeSpreadsheetDate)) return null;
  const list = `list ${letterOf(at)}`;
  return (
    <div className="join-dates">
      <p>
        A join finds no gene for the dates in {list}. Convert the list alone, choose the gene of each, and open its file
        here.
      </p>
      <Button
        onClick={() => {
          giveList(heldList(fieldOf(at)));
          navigate(href("/batch", { organism }));
        }}
      >
        Convert {list} alone
      </Button>
    </div>
  );
}
