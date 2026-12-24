// The state of the form of a join (JoinForm.tsx): what stands in its fields, two at least and eight at most, how each is
// read and when it was written, and the choices that say so, kept in the tab.
import { useMemo, useRef, useState } from "react";
import type { GraphDescription } from "../../api/types";
import { isRecord, readDraft, writeDraft } from "../../lib/drafts";
import {
  BY_DATE,
  formBank,
  joinListOf,
  NO_JOIN_SETTINGS,
  targetOf,
  type FormBank,
  type JoinList,
  type JoinSettings,
  type ListSaid,
} from "../../lib/join/form";
import { letterOf, LISTS_MOST } from "../../lib/join/many";
import { SIDES, type Side } from "../../lib/join/pairs";
import { LIST_MAX, type PageReading } from "../../lib/list/file";
import { heldList, holdList, NO_LIST, type ListSource } from "../../lib/list/source";
import { useDatedList } from "../../lib/list/useDatedList";
import type { Dating } from "../../lib/list/useListDate";
import { useLimits } from "../../lib/vocabularyContext";
import type { GraphReleases } from "../../lib/writtenAt";

/** The name under which a list is held, by its place, which is also that of its field. */
export const fieldOf = (at: number) => `join.${letterOf(at).toLowerCase()}`;
/** The two of the form that stands before the page's code has come. */
export const FIELD: Record<Side, string> = { a: fieldOf(0), b: fieldOf(1) };

const isSaid = (value: unknown): value is ListSaid =>
  isRecord(value) && typeof value["written"] === "string" && isRecord(value["chosen"]);
const isJoinSettings = (value: unknown): value is JoinSettings =>
  isRecord(value) &&
  ["toRelease", "toDatabase"].every((k) => typeof value[k] === "string") &&
  Array.isArray(value["lists"]) &&
  value["lists"].length >= SIDES.length &&
  value["lists"].length <= LISTS_MOST &&
  value["lists"].every(isSaid);

/** One of the lists: what was given, how it is read, and where it will stand. */
export interface Given {
  source: ListSource;
  read: PageReading;
  list: JoinList;
  dating: Dating;
  said: ListSaid;
  bank: FormBank;
}

/** What the form holds: its lists in their order, and what is said of each. */
export interface HeldForm {
  sources: readonly ListSource[];
  settings: JoinSettings;
}
const settingsKey = (organism: string) => `join.settings.${organism}`;

export function heldForm(organism: string): HeldForm {
  const settings = readDraft(settingsKey(organism), isJoinSettings) ?? NO_JOIN_SETTINGS;
  return { settings, sources: settings.lists.map((_, at) => heldList(fieldOf(at))) };
}

/** Lay lists into the form: those of an opened address, or what a press in the answer changed of them. */
export function layForm(organism: string, { sources, settings }: HeldForm): void {
  for (let at = 0; at < LISTS_MOST; at++) {
    const source = sources[at] ?? NO_LIST;
    if (heldList(fieldOf(at)) !== source) holdList(source, fieldOf(at));
  }
  writeDraft(settingsKey(organism), settings);
}

/** The form with something else said of one list. */
export const saidAt = (form: HeldForm, at: number, said: Partial<ListSaid>): HeldForm => ({
  ...form,
  settings: {
    ...form.settings,
    lists: form.settings.lists.map((one, i) => (i === at ? { ...one, ...said } : one)),
  },
});

const placed = (form: HeldForm, at: number, source: ListSource): HeldForm => ({
  ...form,
  sources: form.settings.lists.map((_, i) => (i === at ? source : (form.sources[i] ?? NO_LIST))),
});

const EMPTY = { source: NO_LIST, said: BY_DATE };
/** Whether nothing stands in a place yet. */
export const isEmptyAt = ({ sources }: HeldForm, at: number) => (sources[at] ?? NO_LIST).text === "";

/** The form with an empty place more; the same where it has as many as a join takes. */
export const withPlace = (form: HeldForm): HeldForm =>
  form.settings.lists.length < LISTS_MOST
    ? {
        sources: [...form.sources, EMPTY.source],
        settings: { ...form.settings, lists: [...form.settings.lists, EMPTY.said] },
      }
    : form;

/** The form without one list: those after it move up, and two places stay. */
export function without({ sources, settings }: HeldForm, at: number): HeldForm {
  const rest = { sources: sources.filter((_, i) => i !== at), lists: settings.lists.filter((_, i) => i !== at) };
  const left = { sources: rest.sources, settings: { ...settings, lists: rest.lists } };
  return rest.lists.length < SIDES.length ? withPlace(left) : left;
}

/** The form with several lists laid into its empty places in their order, and into new ones after them; and those for
 *  which there was no room. */
export function filled(form: HeldForm, lists: readonly ListSource[]): { form: HeldForm; left: ListSource[] } {
  let next = form;
  const left: ListSource[] = [];
  for (const source of lists) {
    let at = next.settings.lists.findIndex((_, i) => isEmptyAt(next, i));
    if (at === -1) {
      const wider = withPlace(next);
      if (wider === next) {
        left.push(source);
        continue;
      }
      at = next.settings.lists.length;
      next = wider;
    }
    next = placed(saidAt(next, at, BY_DATE), at, source);
  }
  return { form: next, left };
}

export function useJoinLists(
  { organism, snapshot_release }: GraphDescription,
  graph: GraphReleases,
  /** Told of every change of a list or of the setting. */
  onChange: () => void,
) {
  const [form, setForm] = useState(() => heldForm(organism));
  // A file that opens is laid beside what was given meanwhile.
  const now = useRef(form);
  const change = (next: (form: HeldForm) => HeldForm) => {
    now.current = next(now.current);
    layForm(organism, now.current);
    setForm(now.current);
    onChange();
  };
  const { settings, sources } = form;
  const place = {
    target: targetOf(settings.toRelease) ?? graph.last,
    last: snapshot_release,
    dates: graph.dates,
  };
  const at = (i: number) => [sources[i] ?? NO_LIST, settings.lists[i] ?? BY_DATE] as const;
  // As many as a join takes: an empty place reads and asks nothing.
  const places = [
    useGiven(organism, ...at(0), place),
    useGiven(organism, ...at(1), place),
    useGiven(organism, ...at(2), place),
    useGiven(organism, ...at(3), place),
    useGiven(organism, ...at(4), place),
    useGiven(organism, ...at(5), place),
    useGiven(organism, ...at(6), place),
    useGiven(organism, ...at(7), place),
  ];
  return {
    settings,
    given: places.slice(0, settings.lists.length),
    change,
    /** What is asked of all lists. */
    set: (asked: Partial<Pick<JoinSettings, "toRelease" | "toDatabase">>) => {
      change((held) => ({ ...held, settings: { ...held.settings, ...asked } }));
    },
    /** A list in its place; the genes chosen in the ties of the one before it go with that. */
    hold: (i: number, source: ListSource, said?: ListSaid) => {
      change((held) => {
        const other = heldText(held, i) !== source.text;
        return placed(saidAt(held, i, said ?? (other ? { chosen: {} } : {})), i, source);
      });
    },
  };
}

const heldText = ({ sources }: HeldForm, at: number) => sources[at]?.text ?? "";

/** A list as it stands in its field: read, dated, and with the place it is read at. */
function useGiven(organism: string, source: ListSource, said: ListSaid, place: Parameters<typeof formBank>[1]): Given {
  const limits = useLimits();
  const { written } = said;
  const { read, dating } = useDatedList(
    organism,
    source,
    {
      most: limits?.dating_max ?? 1000,
      to: place.target,
      last: place.last,
      // A join asks the date of a list of any length.
      least: 1,
    },
    ({ waiting, total, reading }) => !waiting && reading.question === null && total <= LIST_MAX,
  );
  const { reading } = read;
  const list = useMemo(() => joinListOf(reading, source.choice, source.name), [reading, source.choice, source.name]);
  const asks = reading.question !== null;
  const bank = formBank({ written, dating, empty: source.text === "" || asks }, place);
  return { source, read, list, dating, said, bank };
}
