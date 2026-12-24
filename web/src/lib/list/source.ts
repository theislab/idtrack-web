// The list a person has given and not sent yet, or sent and may change: its text, where it came from, and how they said
// it is to be read. Held for the visit, and in the tab's session where it is short, so that it stands after another page,
// Back and a reload. Another page hands a list over with `giveList`.
import { isRecord, isText, readDraft, writeDraft } from "../drafts";
import type { OpenedFile } from "./file";
import type { ListChoice } from "./read";

export interface ListSource {
  text: string;
  choice: ListChoice;
  /** Its file's or example's name; null for a list pasted or typed. */
  name: string | null;
  /** The file it was read from, with the texts of its sheets; it then stands as a card, not as a text. */
  file: OpenedFile | null;
  /** A paste too long for a field that is edited: it stands as a card too. */
  card: boolean;
}

export const NO_LIST: ListSource = { text: "", choice: {}, name: null, file: null, card: false };
/** A paste of more characters than this stands as a card: a field of so many lines answers to no key in time. */
export const CARD_FROM = 200_000;

/** The list of an opened file: the sheet chosen in it. */
export const sourceOfFile = (file: OpenedFile): ListSource => ({
  ...NO_LIST,
  text: file.sheets[file.sheet]?.text ?? "",
  name: file.name,
  file,
  card: true,
});

/** The field of the page of lists; the two of a join have names of their own. */
const KEY = "list";
const held = new Map<string, ListSource>();
let send = false;

const isKept = (value: unknown): value is { text: string; choice: ListChoice; name: string | null } =>
  isRecord(value) &&
  isText(value["text"]) &&
  isRecord(value["choice"]) &&
  (value["name"] === null || isText(value["name"]));

export function heldList(field = KEY): ListSource {
  const now = held.get(field);
  if (now) return now;
  const kept = readDraft(field, isKept);
  return kept ? { ...NO_LIST, text: kept.text, choice: kept.choice, name: kept.name } : NO_LIST;
}

export function holdList(source: ListSource, field = KEY): void {
  held.set(field, source);
  const { text, choice, name } = source;
  writeDraft(field, text !== "" && text.length <= CARD_FROM ? { text, choice, name } : undefined);
}

/** The lines of a pasted text, without empty ones. */
export const linesOf = (text: string): string[] =>
  text
    .split(/[\r\n\u2028\u0085]+/)
    .map((line) => line.trim())
    .filter(Boolean);

/** Hand a list to the page of lists, which converts it on arrival. */
export function giveList(source: ListSource): void {
  holdList(source);
  send = true;
}

/** Whether the list held was handed over to be converted. Asking changes nothing: a page may be drawn, dropped and drawn
 *  again before it stands. */
export const wasSent = () => send;

/** The page of lists stands and has taken up what was handed over: it is not sent a second time. */
export function takeUpSent(): void {
  send = false;
}
