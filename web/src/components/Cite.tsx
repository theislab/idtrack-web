// How to cite, one block wherever the site gives it (an answer, a list, a join, a page of names or of a gene, About): the
// sentence for a methods section that states what is on the page, and the reference to IDTrack, set as a reference is
// set, with its three copies: as text, for BibTeX and for a reference manager (RIS). All three are written from the one
// entry of IDTrack's documentation, with the version that answered (lib/citation.ts).
import { Fragment, type ReactNode } from "react";
import { useOrganisms } from "../lib/organisms";
import { citationOf, referenceRis, referenceText } from "../lib/citation";
import { CopyButton, Link, OutLink } from "./ui";
import "../styles/cite.css";

/** The reference to IDTrack, the software, with the version that answers here. */
export function Reference() {
  const bibtex = citationOf(useOrganisms().version);
  const text = referenceText(bibtex);
  const [, before = text, url = ""] = /^(.*\s)(https:\/\/\S+)$/.exec(text) ?? [];
  return (
    <div className="cite__item">
      <p className="cite__text">
        {before}
        {url ? <OutLink href={url}>{url}</OutLink> : null}
      </p>
      <p className="cite__copies">
        <CopyButton label="Copy text" text={text} what="of the reference" />
        <CopyButton label="Copy BibTeX" text={bibtex} what="of the reference" />
        <CopyButton label="Copy RIS" text={() => referenceRis(bibtex)} what="of the reference" />
      </p>
    </div>
  );
}

/** A sentence with an address in it, whose line may end before a part of the address and nowhere else in it. */
function Broken({ text }: { text: string }) {
  return text.split(/(?=[?&])|(?<=\/)(?!\/)/).map((part, i) => (
    <Fragment key={i}>
      {i ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}

/** The block: the sentence (none where the page states nothing one can cite, or its answer is an error), what its author
 *  adds, and the reference. */
export function Cite({
  sentence,
  organism = null,
  note = null,
  level = 3,
}: {
  sentence: string | null;
  /** The organism's name in the sentence, set in italics as species are. */
  organism?: string | null;
  note?: ReactNode;
  /** The level of its headings: one under the heading of what holds the block. */
  level?: 3 | 4;
}) {
  const Title = level === 3 ? "h3" : "h4";
  return (
    <div className="cite">
      {sentence ? (
        <section>
          <Title className="cite__title">For your Methods section</Title>
          <p className="cite__text">
            {(organism ? sentence.split(organism) : [sentence]).map((piece, i) => (
              <Fragment key={i}>
                {i ? <i>{organism}</i> : null}
                <Broken text={piece} />
              </Fragment>
            ))}
          </p>
          {note ? <p className="cite__note">{note}</p> : null}
          <p className="cite__copies">
            <CopyButton label="Copy the sentence" text={sentence} what="for a Methods section" />
          </p>
        </section>
      ) : null}
      <section>
        <Title className="cite__title">
          {sentence ? (
            <>
              The reference <span className="mono">[ref]</span>
            </>
          ) : (
            "The reference"
          )}
        </Title>
        <Reference />
        <p className="cite__note">
          The paper is not published yet; its reference will be on <Link to="/about#cite">About</Link>.
        </p>
      </section>
    </div>
  );
}
