// IDTrack's known limitations as the Method page shows them (src/generated/idtrack_docs.json, scripts/idtrack-docs.ts):
// each row is its lead sentence, and opened, its whole section of the documentation.
import docs from "../../generated/idtrack_docs.json";

/** Where a limitation's first paragraph goes on after its lead: the stem the lead is, whether its sentence ends there,
 *  and the rest of the paragraph (null where the paragraph does not open on the lead). */
function afterLead(item: { lead: string; paragraphs: string[] }) {
  const first = item.paragraphs[0] ?? "";
  const stem = item.lead.replace(/[.?!]$/, "");
  if (!first.startsWith(stem)) return null;
  const tail = first.slice(stem.length);
  return { stem, ended: /^[.?!]/.test(tail), after: tail.replace(/^[.?!:;]/, "").trim() };
}

/** A limitation's lead as its row shows it: where the lead is the clause that opens its sentence and the sentence goes
 *  on in its section (after a colon or a semicolon), it ends with "…", as the section goes on from "…". */
export function limitationLead(item: { lead: string; paragraphs: string[] }): string {
  const part = afterLead(item);
  return part && !part.ended && part.after ? `${part.stem}…` : item.lead;
}

/** A limitation's section after its lead: the first paragraph without the lead the row already shows (where the lead
 *  is the clause that opens its sentence, the sentence goes on after "…"), then every other paragraph as the
 *  documentation writes it. */
export function limitationBody(item: { lead: string; paragraphs: string[] }): string[] {
  const part = afterLead(item);
  if (!part) return item.paragraphs;
  const rest = item.paragraphs.slice(1);
  return [...(part.after ? [part.ended ? part.after : `… ${part.after}`] : []), ...rest];
}

/** The limitations whose section opens on what `test` says (its first paragraph), each with its number in the
 *  documentation's list and the address of its section. */
function limitationsOn(test: RegExp): { n: number; anchor: string; href: string }[] {
  const page = docs.limitations.source.replace(/#.*$/, "");
  return docs.limitations.items.flatMap((item, i) =>
    test.test(item.paragraphs[0] ?? "") ? [{ n: i + 1, anchor: item.anchor, href: `${page}#${item.anchor}` }] : [],
  );
}

/** The limitations whose section names a table and one of a set of files (each as written, in any letter case, a
 *  hyphen read as a space): for a truth that is the tables IDTrack reads and the files kept beside it, those that size
 *  where the two differ. */
export function limitationsNaming(
  table: string,
  files: readonly string[],
): { n: number; anchor: string; href: string }[] {
  const plain = (text: string) => text.toLowerCase().replace(/-/g, " ");
  const sections = new Map(
    docs.limitations.items.map((item) => [item.anchor, plain([item.lead, ...item.paragraphs].join(" "))]),
  );
  return limitationsOn(/./).filter((l) => {
    const text = sections.get(l.anchor) ?? "";
    return text.includes(plain(table)) && files.some((f) => text.includes(plain(f)));
  });
}
