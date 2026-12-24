// A page of the documentation (/docs and the pages under it but the API's reference), drawn from what the build made of its text
// (src/docs/, scripts/docs.ts): its frame, its head with the drawing of what it speaks of, its sections. DESIGN.md, "The documentation".
import type { DocPage } from "../lib/docs/types";
import { ApiAddress } from "../components/api/Address";
import { Blocks } from "../components/docs/Blocks";
import { DocsFrame } from "../components/docs/Frame";
import { Heading } from "../components/docs/PlaceMark";
import { Run } from "../components/docs/Text";
import "../styles/list-plate.css";

export function DocsPage({ text }: { text: DocPage }) {
  return (
    <DocsFrame path={text.path} title={text.title} sections={text.sections}>
      <header className="docs-head">
        <h1>{text.title}</h1>
        <p className="lede">
          <Run content={text.lede} />
        </p>
        {text.page === "api" ? <ApiAddress /> : null}
      </header>
      {text.figure ? (
        <div className="docs-figure">
          <Blocks blocks={[text.figure]} />
        </div>
      ) : null}
      {text.sections.map((section) => (
        <section key={section.id} className="docs-section" aria-labelledby={section.id}>
          <Heading level={2} id={section.id} title={section.title} />
          <Blocks blocks={section.blocks} />
        </section>
      ))}
    </DocsFrame>
  );
}
