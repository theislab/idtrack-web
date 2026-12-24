// What a list is asked with, of the setting of its form (./setting.ts) and the date found from it; and a run's, the way back.
import { INFER } from "../convertParameters";
import { rangeArgument, rangeOfArgument, type ListDate } from "./date";
import type { ListAsk } from "./run";
import type { ListSetting } from "./setting";

export const targetOf = ({ to }: ListSetting) => (/^\d+$/.test(to.trim()) ? Number(to) : null);

/** What is asked of every name: with `infer`, the releases the list's date says to read it at. */
export function askOf(setting: ListSetting, date: ListDate | null): ListAsk {
  const range = rangeOfArgument(setting.written === INFER ? date?.readAt : setting.written);
  return {
    from: range ? rangeArgument(range) : null,
    to: targetOf(setting),
    database: setting.database || null,
    source: setting.source || null,
    inference: setting.inference,
  };
}

/** The setting a run was asked with, for its form. */
export function settingOfRun({ ask, date }: { ask: ListAsk; date: ListDate | null }): ListSetting {
  return {
    written: date ? INFER : String(ask.from ?? ""),
    to: String(ask.to ?? ""),
    database: ask.database ?? "",
    source: ask.source ?? "",
    inference: ask.inference,
  };
}
