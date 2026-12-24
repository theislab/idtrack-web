// The one rule by which the site writes IDTrack's own sentences, in the words of the site's own texts: `id` is ID, and
// the database asked for is the target database, with the marks of print. The api answers in the package's words (a note's text, a code's
// meaning), which stay as they are in an answer shown as sent, in a download and in code; a page that shows such a
// sentence as prose passes it through here. The descriptions of the api's document are written by the same rule
// (`api/idtrack_web_api/contract.py`, `prose`).

import { typeset } from "./typeset.ts";

/** `id` or `ids` standing as a word of its own: not a part of a name (`gene_id`, `id_kept`, `.id`, `id=`). */
const ID_WORD = /(?<![\w.`/=&?-])(ids?)(?![\w`/=(]|\.\w)/g;
/** The database the targets are IDs of, by the package's names for it. */
const TARGET_DATABASE = /\bthe (?:database asked(?: for)?|requested database|final database)\b/g;
const CODE_SPAN = /(`[^`]*`)/;

/** A sentence of IDTrack as the pages write it; what stands between backticks is code and stays. */
export function prose(text: string): string {
  const own = text
    .split(CODE_SPAN)
    .map((part) =>
      part.startsWith("`")
        ? part
        : part
            .replace(ID_WORD, (word) => (word === "id" ? "ID" : "IDs"))
            .replace(TARGET_DATABASE, "the target database"),
    )
    .join("");
  return typeset(own);
}

/** The absent value written as "none" and the booleans as "yes" and "no", where a text names them in code (the api's
 *  texts write JSON's `null`, `true`, `false`; IDTrack's own Python's). */
export function spoken(text: string): string {
  return text
    .replace(/`(None|null)`/g, "none")
    .replace(/`(True|true)`/g, "yes")
    .replace(/`(False|false)`/g, "no");
}
