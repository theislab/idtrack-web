// The settings under *More settings* in the words of the form's own sentence (components/form/ReadingRow.tsx), which the
// line over an answer says too (components/answer/AskedLine.tsx).
import { databaseLabel } from "./databases";

/** What of the settings under *More settings* is not the default. */
export function moreWords(source: string | null, inference: boolean): string[] {
  return [...(source ? [`from ${databaseLabel(source)}`] : []), ...(inference ? [] : ["inferred links off"])];
}
