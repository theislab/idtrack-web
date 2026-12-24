// How a list is read and what comes back, as its form holds it and the address says it: `from`, `to`, `db`, `from_db` and
// `inference`, by the names of the page of one identifier. Where a list is read is found from the list itself
// unless the address says otherwise, so an address without `from` says that, and `from=today` that each name is read as
// it means today, whatever the list.
import { INFER } from "../convertParameters";
import { isRecord } from "../drafts";
import { href } from "../router";
import { askedFrom, readWritten, type GraphReleases } from "../writtenAt";

export interface ListSetting {
  /** `infer`: where the date found from the list says; empty: as today; or a release or a range. */
  written: string;
  to: string;
  database: string;
  source: string;
  inference: boolean;
}

export const BY_ITS_DATE: ListSetting = { written: INFER, to: "", database: "", source: "", inference: true };

const TODAY = "today";
const NAMES = ["from", "to", "db", "from_db", "inference"];

/** The setting an address names, or null where it names none of it. */
export function settingOf(search: URLSearchParams): ListSetting | null {
  if (!NAMES.some((name) => search.has(name))) return null;
  const from = search.get("from");
  return {
    written: from === TODAY ? "" : (from ?? INFER),
    to: search.get("to") ?? "",
    database: search.get("db") ?? "",
    source: search.get("from_db") ?? "",
    inference: search.get("inference") !== "false",
  };
}

/** The address of the form with a setting. */
export function formHref(organism: string, setting: ListSetting): string {
  return href("/batch", {
    organism,
    from: setting.written === INFER ? null : setting.written || TODAY,
    to: setting.to || null,
    db: setting.database || null,
    from_db: setting.source || null,
    inference: setting.inference ? null : false,
  });
}

/** The address of a list converted in this browser. */
export const listHref = (organism: string, id: string) => href("/batch", { organism, list: id });

export const isSetting = (value: unknown): value is ListSetting =>
  isRecord(value) &&
  ["written", "to", "database", "source"].every((name) => typeof value[name] === "string") &&
  typeof value["inference"] === "boolean";

/** A year or a month of the address as the releases current then; what is no release stays, and is said by its choice. */
export const withReleases = (setting: ListSetting, graph: GraphReleases): ListSetting => ({
  ...setting,
  written: askedFrom(setting.written, graph),
});

/** Whether every release of the setting is one of the data's. */
export function isAsked(setting: ListSetting, graph: GraphReleases): boolean {
  const to = readWritten(setting.to, graph).kind;
  return readWritten(setting.written, graph).kind !== "none" && (to === "unknown" || to === "release");
}
