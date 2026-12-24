// About (/about): why IDTrack is made and by whom; what it does; what this server holds; the paper and how to cite; who makes
// it; where its code, its package and its API are, on which terms, and whom to ask. The page describes, and weighs nothing
// against anything. It is drawn whole by the build and stands without the API: what the server alone knows (the releases,
// assemblies and digests of its data) comes with its answer, and is said to be missing where there is none. The people are
// the paper's (lib/site/people.ts), the organisms and the citation IDTrack's documentation's (src/generated/idtrack.json).
import { Fragment } from "react";
import { Reference } from "../components/Cite";
import { Line } from "../components/Line";
import { DocLink, Facts, Section, SiteFrame, type DocSection } from "../components/site/Doc";
import { Held } from "../components/site/Held";
import { Link } from "../components/ui";
import idtrack from "../generated/idtrack.json" with { type: "json" };
import { docsPage, IDTRACK_PACKAGE, IDTRACK_SOURCE, SITE_SOURCE } from "../lib/links";
import { inARow } from "../lib/site/coming";
import { useOrganisms } from "../lib/organisms";
import { DATA_TERMS } from "../lib/site/dataTerms";
import { writtenDate } from "../lib/site/dates";
import { CONTACT, MAKER } from "../lib/site/facts";
import { PEOPLE, PLACES } from "../lib/site/people";
import "../styles/about.css";

const SECTIONS = {
  does: { id: "does", title: "What it does" },
  holds: { id: "holds", title: "What this site holds" },
  cite: { id: "cite", title: "Cite" },
  people: { id: "people", title: "People" },
  use: { id: "use", title: "Use it" },
  thanks: { id: "thanks", title: "With thanks" },
} satisfies Record<string, DocSection>;

/** The version that answers here, the day it was released and the releases it reaches. */
function Signed() {
  const { version, organisms } = useOrganisms();
  const running = version?.idtrack_version ?? idtrack.release.version;
  const released = running === idtrack.release.version ? `, ${writtenDate(idtrack.release.date, "en")}` : "";
  const releases = organisms.flatMap((o) => o.releases);
  return (
    <p className="doc__meta">
      Version {running}
      {released}
      {releases.length > 0 && (
        <Line text={` · Ensembl ${String(Math.min(...releases))} to ${String(Math.max(...releases))}`} />
      )}
    </p>
  );
}

/** The people, each with the places that are theirs. */
function People() {
  return (
    <>
      <ul className="about-people">
        {PEOPLE.map(({ name, at }) => (
          <li key={name}>
            <span className="about-people__name">{name}</span>
            <span className="about-people__places">
              {at.map((place) => (
                <span key={place}>{PLACES[place]}</span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <p>{PEOPLE[0]?.name} leads the development of IDTrack and this site.</p>
    </>
  );
}

/** Where it is had, on which terms, and whom to ask: a line each. */
const USE: Parameters<typeof Facts>[0]["items"] = [
  [
    "Python package",
    <Fragment key="package">
      <DocLink href={IDTRACK_PACKAGE}>PyPI</DocLink>, <DocLink href={docsPage()}>documentation</DocLink>,{" "}
      <DocLink href={docsPage("changes.html")}>changes</DocLink>
    </Fragment>,
  ],
  [
    "API",
    <Fragment key="api">
      Every answer of this site as JSON or a table: <Link to="/docs/api">the guide</Link>
    </Fragment>,
  ],
  [
    "Source",
    <Fragment key="source">
      <DocLink href={IDTRACK_SOURCE}>IDTrack</DocLink>, <DocLink href={SITE_SOURCE}>this site</DocLink>
    </Fragment>,
  ],
  [
    "Licence",
    <Fragment key="licence">
      BSD&nbsp;3&#8209;Clause, commercial use included; the data under the{" "}
      <Link to="/licences">terms of their sources</Link>
    </Fragment>,
  ],
  [
    "Your lists",
    <Fragment key="lists">
      A list you send is written to no log (<Link to="/privacy">Privacy</Link>).
    </Fragment>,
  ],
  [
    "Provider",
    <Fragment key="provider">
      Helmholtz Munich (<Link to="/legal">legal notice</Link>)
    </Fragment>,
  ],
  [
    "Contact",
    <Fragment key="contact">
      An issue of <DocLink href={CONTACT.idtrack}>IDTrack</DocLink> or of{" "}
      <DocLink href={CONTACT.site}>this site</DocLink>; a security problem{" "}
      <DocLink href={CONTACT.security}>privately</DocLink>
    </Fragment>,
  ],
];

export function AboutPage() {
  const [ensembl, ...databases] = Object.keys(DATA_TERMS);
  return (
    <SiteFrame path="/about" sections={Object.values(SECTIONS)}>
      <header className="docs-head">
        <h1>About IDTrack</h1>
        <p className="lede">
          We built IDTrack because gene lists from different years do not match: names change, and IDs are retired. We
          are the {MAKER.lab} and colleagues at the {MAKER.institute} of Helmholtz Munich.
        </p>
        <Signed />
      </header>

      <Section section={SECTIONS.does}>
        <p>
          Until the spring of 2016 Ensembl called one human gene GNB2L1; since release&nbsp;85, of July 2016, it has
          called it RACK1. The gene is the same.
        </p>
        <p>
          IDTrack reads an Ensembl ID, a gene name or an ID of another database as it was meant when it was written. It
          follows the gene through Ensembl’s own record, release by release, and names it at the release and in the
          database you choose, with the path that leads there.
        </p>
        <p>
          It does so for one identifier or for a whole list, which it can date by the names in it, and it joins up to
          eight lists of different years gene by gene.
        </p>
      </Section>

      <Section section={SECTIONS.holds}>
        <Held />
      </Section>

      <Section section={SECTIONS.cite}>
        <div className="about-cite">
          <div>
            <h3>The paper</h3>
            <p className="cite__text cite__text--none">Not published yet. Its reference will be here.</p>
          </div>
          <div>
            <h3>The software</h3>
            <Reference />
          </div>
        </div>
        <p>
          Until the paper is out, please cite the software with the version that answered you, and give this site’s
          address and the day you used it. Every answer and every list has a sentence for your Methods section, under
          Cite.
        </p>
      </Section>

      <Section section={SECTIONS.people}>
        <People />
      </Section>

      <Section section={SECTIONS.use}>
        <Facts items={USE} />
      </Section>

      <Section section={SECTIONS.thanks}>
        <p>
          {ensembl} publishes every release it has made, with the history of its identifiers: all that is here rests on
          that. At each release its genes have the names and IDs of {inARow(databases)}.
        </p>
      </Section>
    </SiteFrame>
  );
}
