// The texts behind the (i)s, written in src/docs/info.md and made by scripts/docs.ts. A key that is not there does not
// compile, and an (i) whose section is gone fails the build. The module holds every text (some 20 KB before
// compression): a panel imports it when the first (i) is pressed (`import("../../lib/docs/info")`), and a page that
// only names a key imports the type.
import texts from "../../generated/docs/info.json";
import type { DocInfo } from "./types";

/** The key of an (i): the place of its text in src/docs/info.md. */
export type InfoKey = keyof typeof texts;

/** An (i)'s text: its title, its paragraphs, the section of the documentation that says more (`to`, an address of the
 *  site) and the words of that link (`more`). */
export function infoText(key: InfoKey): DocInfo {
  return (texts as unknown as Record<InfoKey, DocInfo>)[key];
}
