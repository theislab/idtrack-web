// A join in an address, as a list is (lib/list/share.ts): of each list its names and what else the join reads of it, its
// counts and the column that a plain join compares, and where it is read. Whoever opens the address has the form filled
// with them and pressed, so that the lists are joined anew as they would be by hand.
import { isRecord } from "../drafts";
import { INFER } from "../convertParameters";
import { chosenOf, packAddress, unpackAddress } from "../list/share";
import { NO_LIST, type ListSource } from "../list/source";
import type { JoinSettings, ListSaid } from "./form";
import { LISTS_MOST } from "./many";
import { SIDES, type Side } from "./pairs";
import type { JoinRun } from "./run";

/** One list of a join as its address holds it. */
interface Held {
  /** The name of its file. */
  n: string | null;
  i: string[];
  /** Its counts, one for each identifier. */
  c: number[] | null;
  /** The column beside its own: its title, and its cells. */
  b: { t: string | null; c: string[] } | null;
  /** Where it is read, as the form writes it. */
  f: string;
  /** The genes chosen in its ties. */
  g?: ListSaid["chosen"];
}

/** The lists of an opened address and what is said of them, as they stand in a form. */
export interface SharedJoin {
  organism: string;
  sources: ListSource[];
  settings: JoinSettings;
}

const KEY = "#join=";
export const holdsJoin = (fragment: string) => fragment.startsWith(KEY);

export function packJoin({ organism, asked, more }: Pick<JoinRun, "organism" | "asked" | "more">): Promise<string> {
  const { request, own, besides, chosen: decided } = asked;
  const written = (from: number | string | null | undefined) => String(from ?? "");
  const of = (side: Side): Held => {
    const beside = besides[side];
    const counts = side === "a" ? request.counts_a : request.counts_b;
    return {
      n: own[side].name,
      i: request[side],
      c: Array.isArray(counts) ? counts : null,
      b: beside && { t: beside.title, c: [...beside.cells] },
      f: written(side === "a" ? request.from_release_a : request.from_release_b),
      g: decided?.[side] ?? {},
    };
  };
  return packAddress(KEY, {
    v: 1,
    o: organism,
    t: request.to_release ?? null,
    d: request.to_database ?? null,
    l: [
      ...SIDES.map(of),
      ...more.map(({ own: { name }, run: { list, ask, date, chosen } }): Held => ({
        n: name,
        i: list.identifiers,
        c: null,
        b: null,
        f: date ? INFER : written(ask.from),
        g: chosen,
      })),
    ],
  });
}

/** The join of an address, or null where the address is cut or is none. */
export async function unpackJoin(fragment: string): Promise<SharedJoin | null> {
  const held = await unpackAddress(KEY, fragment);
  if (!isRecord(held) || held["v"] !== 1 || typeof held["o"] !== "string" || !Array.isArray(held["l"])) return null;
  const lists = held["l"].map(oneOf).filter((one) => one !== null);
  if (lists.length < SIDES.length || lists.length > LISTS_MOST || lists.length !== held["l"].length) return null;
  const { t, d } = held;
  return {
    organism: held["o"],
    sources: lists.map(({ source }) => source),
    settings: {
      lists: lists.map(({ said }) => said),
      toRelease: typeof t === "number" ? String(t) : "",
      toDatabase: typeof d === "string" ? d : "",
    },
  };
}

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === "string");

/** A cell that a table of tabs can hold. */
const cell = (text: string) => text.replace(/[\t\r\n"]+/g, " ").trim();

/** A list as it stands in its field: a name a line, or the table of what the address holds of it. */
function oneOf(held: unknown): { source: ListSource; said: ListSaid } | null {
  if (!isRecord(held) || !isTexts(held["i"]) || !held["i"].length || typeof held["f"] !== "string") return null;
  const { n, i: identifiers, c, b, f: written, g } = held;
  const counts = Array.isArray(c) && c.every((one) => typeof one === "number") ? c.map(String) : null;
  const beside = isRecord(b) && isTexts(b["c"]) ? b["c"] : null;
  const title = isRecord(b) && typeof b["t"] === "string" ? b["t"] : "";
  const columns = [
    ["identifier", ...identifiers],
    ...(counts ? [["count", ...counts]] : []),
    ...(beside ? [[title, ...beside]] : []),
  ];
  if (columns.some((column) => column.length !== identifiers.length + 1)) return null;
  const table = columns.length > 1;
  return {
    source: {
      ...NO_LIST,
      name: typeof n === "string" ? n : null,
      text: table
        ? ["identifier", ...identifiers].map((_, row) => columns.map((c) => cell(c[row] ?? "")).join("\t")).join("\n")
        : identifiers.map(cell).join("\n"),
      choice: table
        ? { shape: "table", column: 0, header: true, counts: counts ? 1 : null, numbers: true }
        : { shape: "lines", header: false, numbers: true },
    },
    said: { written, chosen: chosenOf(g) },
  };
}
