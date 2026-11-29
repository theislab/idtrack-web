// IDTrack's known limitations as the Method page shows them (src/generated/idtrack_docs.json, scripts/idtrack-docs.ts):
// each row is its lead sentence, and opened, its whole section of the documentation.
import docs from "../../generated/idtrack_docs.json";

/** A limitation's section after its lead: the first paragraph without the lead the row already shows (where the lead
 *  is the clause that opens its sentence, the sentence goes on after "…"), then every other paragraph as the
 *  documentation writes it. */
export function limitationBody(item: { lead: string; paragraphs: string[] }): string[] {
  const [first = "", ...rest] = item.paragraphs;
  const stem = item.lead.replace(/[.?!]$/, "");
  if (!first.startsWith(stem)) return item.paragraphs;
  const tail = first.slice(stem.length);
  const ended = /^[.?!]/.test(tail);
  const after = tail.replace(/^[.?!:;]/, "").trim();
  return [...(after ? [ended ? after : `… ${after}`] : []), ...rest];
}

/** The limitations whose section opens on what `test` says (its first paragraph), each with its number in the
 *  documentation's list and the address of its section. */
function limitationsOn(test: RegExp): { n: number; anchor: string; href: string }[] {
  const page = docs.limitations.source.replace(/#.*$/, "");
  return docs.limitations.items.flatMap((item, i) =>
    test.test(item.paragraphs[0] ?? "") ? [{ n: i + 1, anchor: item.anchor, href: `${page}#${item.anchor}` }] : [],
  );
}

/** The limitations whose section opens on bridges: those that size what a bridge's answer risks. */
export const bridgeLimitations = () => limitationsOn(/\bbridge/i);

/** The limitations whose lead names both of two things (each phrase as written, in any letter case): for a truth that
 *  is the tables IDTrack reads and a file kept beside it, those that size where the two differ. */
export function limitationsNaming(a: string, b: string): { n: number; anchor: string; href: string }[] {
  const leads = new Map(docs.limitations.items.map((item) => [item.anchor, item.lead.toLowerCase()]));
  return limitationsOn(/./).filter((l) => {
    const lead = leads.get(l.anchor) ?? "";
    return lead.includes(a.toLowerCase()) && lead.includes(b.toLowerCase());
  });
}
