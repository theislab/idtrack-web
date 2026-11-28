// IDTrack's known limitations as the Method page shows them (src/generated/idtrack_docs.json, scripts/idtrack-docs.ts):
// each row is its lead sentence, and opened, its whole section of the documentation.
import docs from "../../generated/idtrack_docs.json";

/** A limitation's section after its lead: the first paragraph without the lead the row already shows (a lead that is
 *  the start of its sentence continues with "…"), then every other paragraph as the documentation writes it. */
export function limitationBody(item: { lead: string; paragraphs: string[] }): string[] {
  const [first = "", ...rest] = item.paragraphs;
  const continued = item.lead.endsWith(" …");
  const lead = continued ? item.lead.slice(0, -2) : item.lead;
  if (!first.startsWith(lead)) return item.paragraphs;
  const after = first.slice(lead.length).trim();
  return [...(after ? [continued ? `… ${after}` : after] : []), ...rest];
}

/** The limitations whose section opens on bridges (its first paragraph names one): those that size what a bridge's
 *  answer risks, each with its number in the documentation's list and the address of its section. */
export function bridgeLimitations(): { n: number; anchor: string; href: string }[] {
  const page = docs.limitations.source.replace(/#.*$/, "");
  return docs.limitations.items.flatMap((item, i) =>
    /\bbridge/i.test(item.paragraphs[0] ?? "")
      ? [{ n: i + 1, anchor: item.anchor, href: `${page}#${item.anchor}` }]
      : [],
  );
}
