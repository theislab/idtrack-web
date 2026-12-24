// What is said of a list that this browser keeps, wherever it is offered again.
import { groupedInteger } from "../numbers";
import { commonName, organismName } from "../organismNames";
import type { ReleaseDates } from "../releaseDates";
import { yearsWords } from "./date";
import type { KeptHead } from "./keep";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });

/** What a kept list is known by beside its name: its size, its date, and when it was converted to what. */
export function keptWords({ count, from, dated, to, at, done, organism }: KeptHead, dates: ReleaseDates): string {
  return [
    `${groupedInteger(count)} ${commonName(organism) ?? organismName(organism)}`,
    from === null ? "read as today" : `${dated ? "dated" : "read as of"} ${yearsWords(from, dates)}`,
    to === null ? null : `at Ensembl ${String(to)}`,
    day.format(new Date(at)),
    done ? null : "not finished",
  ]
    .filter((part) => part !== null)
    .join(" · ");
}
