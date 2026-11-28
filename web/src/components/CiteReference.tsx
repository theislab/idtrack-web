// IDTrack's reference, one block wherever the site gives it (an answer's Cite, a list's Download and cite, Method's
// Cite IDTrack): the entry as plain text first, for a reader without a reference manager, then as BibTeX and as RIS,
// each with its copy, all three written from the BibTeX entry of IDTrack's documentation (lib/answerProvenance.ts).
import { useState } from "react";
import { referenceRis, referenceText } from "../lib/answerProvenance";
import { CopyButton } from "./ui";
import { Segmented } from "./v2/Segmented";

type Form = "text" | "bibtex" | "ris";

const FORM_NAMES: Record<Form, string> = { text: "text", bibtex: "BibTeX", ris: "RIS" };

export function CiteReference({
  bibtex,
}: {
  /** The entry in BibTeX, with the version that answered. */
  bibtex: string;
}) {
  const [form, setForm] = useState<Form>("text");
  const reference = form === "text" ? referenceText(bibtex) : form === "ris" ? referenceRis(bibtex) : bibtex;
  const name = FORM_NAMES[form];
  return (
    <div className="cite-reference">
      <div className="cite-reference__head">
        <Segmented
          label="The reference as"
          value={form}
          onChange={setForm}
          options={[
            { value: "text", label: "Text" },
            { value: "bibtex", label: "BibTeX" },
            { value: "ris", label: "RIS" },
          ]}
        />
        <CopyButton text={reference} what={`the citation in ${name}`} />
      </div>
      <pre className="raw raw--cite" role="region" aria-label={`Citation in ${name}`} tabIndex={0}>
        {reference}
      </pre>
    </div>
  );
}
