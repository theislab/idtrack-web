// IDTrack's reference, one block wherever the site gives it (an answer's Cite, a list's Download and cite, Method's
// Cite IDTrack): the entry as plain text first, for a reader without a reference manager, then as BibTeX and as RIS,
// one under another, each with its own copy button, all three written from the BibTeX entry of IDTrack's documentation
// (lib/answerProvenance.ts). Flat: a drawer holds no switch of views.
import { referenceRis, referenceText } from "../lib/answerProvenance";
import { CopyButton } from "./ui";

export function CiteReference({
  bibtex,
  level = 3,
}: {
  /** The entry in BibTeX, with the version that answered. */
  bibtex: string;
  /** The level of each form's heading: one under the heading of what holds the block (a drawer's title is an h2). */
  level?: 3 | 4;
}) {
  const Heading = level === 3 ? "h3" : "h4";
  const forms: [string, string][] = [
    ["text", referenceText(bibtex)],
    ["BibTeX", bibtex],
    ["RIS", referenceRis(bibtex)],
  ];
  return (
    <div className="cite-reference">
      {forms.map(([name, reference]) => (
        <div key={name} className="cite-reference__form">
          <div className="cite-reference__head">
            <Heading className="cite-reference__name">{name === "text" ? "As text" : `As ${name}`}</Heading>
            <CopyButton text={reference} what={`the citation in ${name}`} />
          </div>
          <pre className="raw raw--cite" role="region" aria-label={`Citation in ${name}`} tabIndex={0}>
            {reference}
          </pre>
        </div>
      ))}
    </div>
  );
}
