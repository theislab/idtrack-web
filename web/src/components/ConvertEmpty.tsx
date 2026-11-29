// The Convert page before a conversion (`/convert`): its title and one sentence in the pages' one head (`page-head`,
// `lede`), and the form (the identifier, examples
// from the graph's showcase, the organism, the releases and the database folded in one line that says them, Convert).
// The journeys of the graph are Explore's first figure (components/explore/Journeys.tsx).
import { useId, type ReactNode } from "react";
import "../styles/home.css";

export function ConvertEmpty({ form }: { form: ReactNode }) {
  const id = useId();
  return (
    <div className="convert-landing">
      <header className="page-head">
        <h1 id={`${id}-title`}>Convert an identifier</h1>
        <p className="lede">Any gene id, symbol or accession, from any release.</p>
      </header>
      {form}
    </div>
  );
}
