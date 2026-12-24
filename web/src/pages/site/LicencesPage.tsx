// The licences page (/licences): the terms in two sentences; then on which terms the site's code, IDTrack, the texts and
// figures, the fonts, the software the browser receives (generated from the production bundle:
// src/generated/licences.json) and the data IDTrack's graphs hold (its documentation's sources, each with its terms as
// it states them) may be reused.
import { inWords } from "../../lib/numbers";
import { Doc, Section, type DocSection, DocLink } from "../../components/site/Doc";
import { UPDATED, writtenDate } from "../../lib/site/dates";
import { Link, Mono } from "../../components/ui";
import docs from "../../generated/idtrack_docs.json" with { type: "json" };
import licences from "../../generated/licences.json" with { type: "json" };
import { IDTRACK_PACKAGE, IDTRACK_SOURCE, SITE_SOURCE } from "../../lib/links";
import { DATA_TERMS, TERMS_READ } from "../../lib/site/dataTerms";

const SECTIONS = {
  code: { id: "code", title: "This site’s code" },
  idtrack: { id: "idtrack", title: "IDTrack" },
  texts: { id: "texts", title: "Texts, figures and names" },
  fonts: { id: "fonts", title: "Fonts" },
  software: { id: "software", title: "Software your browser receives" },
  data: { id: "data", title: "The data" },
} satisfies Record<string, DocSection>;

const fonts = licences.packages.filter((p) => p.font);
const software = licences.packages.filter((p) => !p.font);

/** IDTrack's data sources as its documentation groups them: one description for each group, and each member's own
 *  terms (a group's description is said once, of the group, never of each member). */
const groups = docs.sources.items.map((item) => ({
  what: item.description,
  members: item.resources.map((resource) => ({ ...resource, terms: DATA_TERMS[resource.name] })),
}));

export function LicencesPage() {
  return (
    <Doc
      path="/licences"
      title="Licences"
      lede="The terms on which you may reuse this site and its answers."
      updated={UPDATED.licences}
      summary={
        <>
          <p>
            The site’s code, its texts and figures, and IDTrack itself are under the BSD 3-Clause License; the fonts
            under the SIL Open Font License 1.1.
          </p>
          <p>The other software your browser receives, and the data behind every answer, keep their own terms.</p>
        </>
      }
      sections={Object.values(SECTIONS)}
    >
      <Section section={SECTIONS.code}>
        <p>
          The web app’s code (the API, the pages and their tests, the deployment) is published under the BSD 3-Clause
          License, in its repository <DocLink href={SITE_SOURCE}>github.com/theislab/idtrack-web</DocLink>; the binding
          text is the repository’s <DocLink href={`${SITE_SOURCE}/blob/main/LICENSE`}>LICENSE</DocLink>. Copyright ©
          2025, Theis Lab.
        </p>
      </Section>

      <Section section={SECTIONS.idtrack}>
        <p>
          IDTrack, the Python package that computes every answer of this site, is published under the BSD 3-Clause
          License as well (<DocLink href={`${IDTRACK_SOURCE}/blob/main/LICENSE`}>its LICENSE</DocLink>; source on{" "}
          <DocLink href={IDTRACK_SOURCE}>GitHub</DocLink>, package on <DocLink href={IDTRACK_PACKAGE}>PyPI</DocLink>).
          Copyright © 2025, Theis Lab.
        </p>
      </Section>

      <Section section={SECTIONS.texts}>
        <p>
          The texts of this site, its figures and its logo are part of its repository and published under the same BSD
          3-Clause License. The facts a figure draws are not the site’s to license: they are the data of the sources
          below, under their terms.
        </p>
        <p>
          The licence covers no name or logo as a mark: you may say where something comes from, but not use the names
          IDTrack, Theis Lab or Helmholtz Munich, or their logos, to suggest that they made, approved or support what
          you do. The names of Helmholtz Munich and of the databases below belong to their owners.
        </p>
      </Section>

      <Section section={SECTIONS.fonts}>
        <p>
          The site sets its text in three typefaces, served by the site itself. Each is licensed by its authors under
          the SIL Open Font License 1.1, not by the site; one of them is trimmed to what the site sets and, as the
          licence asks, carries a name of its own. Each licence text, with the copyright notice the font’s file states,
          is published beside the fonts:
        </p>
        <ul>
          {fonts.map((f) => (
            <li key={f.name}>
              {f.servedAs ? `${f.servedAs}, made from ` : ""}
              <DocLink href={f.url}>{f.family}</DocLink>
              {f.copyright ? ` (${f.copyright.split(" (")[0] ?? ""})` : ""}: {f.license},{" "}
              <DocLink href={f.text}>licence text</DocLink>.
            </li>
          ))}
        </ul>
      </Section>

      <Section section={SECTIONS.software}>
        <p>
          Your browser receives parts of {inWords(software.length)} open-source packages besides the site’s own code,
          each under its own licence, which the site cannot change. The list is made from the site’s production bundle
          whenever it is built (nothing in it is kept by hand); each licence text is published beside the site’s files.
        </p>
        <table className="docs-table">
          <caption>The packages in the code your browser receives</caption>
          <thead>
            <tr>
              <th scope="col">Package</th>
              <th scope="col">Version</th>
              <th scope="col">Licence</th>
              <th scope="col">Copyright</th>
            </tr>
          </thead>
          <tbody>
            {software.map((p) => (
              <tr key={p.name}>
                <th scope="row">
                  <DocLink href={p.url}>{p.name}</DocLink>
                </th>
                <td data-head="Version">
                  <Mono>{p.version}</Mono>
                </td>
                <td data-head="Licence">
                  <DocLink href={p.text}>{p.license}</DocLink>
                </td>
                <td data-head="Copyright">
                  {p.copyright
                    .split("\n")
                    .map((line) => line.replace(/^Copyright\s*(\(c\)|©)?\s*/i, ""))
                    .filter(Boolean)
                    .join("; ") || "In its licence text"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section section={SECTIONS.data}>
        <p>
          IDTrack’s data is built from Ensembl’s releases and the other databases Ensembl links its genes to (
          <DocLink href={docs.sources.source}>IDTrack’s data sources</DocLink>). Facts such as which ID followed which,
          or which symbol names a gene, are reused under the terms of their source, as each states them (read on{" "}
          <span className="line__whole">{writtenDate(TERMS_READ, "en")}):</span>
        </p>
        <table className="docs-table">
          <caption>The sources of the data and their terms</caption>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">What it gives</th>
              <th scope="col">Terms, in its own words</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.members.map((m) => m.name).join(" ")}>
                <th scope="row">
                  {g.members.map((m, i) => (
                    <span key={m.name}>
                      {i > 0 ? <span aria-hidden="true"> · </span> : null}
                      {m.url ? <DocLink href={m.url}>{m.name}</DocLink> : m.name}
                    </span>
                  ))}
                </th>
                <td data-head="What it gives">{g.what.replace(" - ", ": ")}</td>
                <td data-head="Terms, in its own words">
                  <ul className="doc__terms">
                    {g.members.map((m) =>
                      m.terms ? (
                        <li key={m.name}>
                          {g.members.length > 1 ? <>{m.name}, </> : null}
                          <strong>{m.terms.rule}</strong>: “{m.terms.quote}” (
                          <DocLink href={m.terms.url}>its terms</DocLink>)
                        </li>
                      ) : null,
                    )}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Where a source asks for credit, give it with the data you reuse; the answers of this site name the database of
          every identifier they give. How to cite IDTrack itself is on <Link to="/about#cite">About</Link>.
        </p>
      </Section>
    </Doc>
  );
}
