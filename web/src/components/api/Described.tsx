// A text of the API's document, whole: its sentences as paragraphs, and the rules of an argument or an endpoint as the
// list the document writes them in (a line that begins with "- "), its links as links. Code spans keep the spelling the
// contract takes; a family of codes the text names leads to where these stand (/docs/codes).
import { Fragment } from "react";
import { familiesIn } from "../../lib/docs/codes";
import { partsOfText } from "../../lib/openapi";
import { typeset } from "../../lib/typeset";
import { CodeWords, DocsLink } from "../docs/Text";
import { Link, Mono } from "../ui";

/** Words of the document with their code, as the contract spells it. */
export function Words({ text }: { text: string }) {
  return typeset(text)
    .split("`")
    .map((part, i) => <Fragment key={i}>{i % 2 ? <CodeWords text={part} /> : part}</Fragment>);
}

/** A sentence of the document with its links (`[words](address)`, or a family of codes). */
function Sentence({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\]\([^)\s]+\))/).map((piece, i) => {
    const [, words, to] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(piece) ?? [];
    return words && to ? (
      <DocsLink key={i} to={to}>
        {words}
      </DocsLink>
    ) : (
      <Fragment key={i}>
        {familiesIn(piece).map((part, j) =>
          typeof part === "string" ? (
            <Words key={j} text={part} />
          ) : (
            <Link key={j} to={part.to}>
              <Mono>{part.name}</Mono>
            </Link>
          ),
        )}
      </Fragment>
    );
  });
}

export function Described({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`described ${className}`.trim()}>
      {partsOfText(text).map((part, i) =>
        part.kind === "list" ? (
          <ul key={i} className="described__list">
            {part.items.map((item) => (
              <li key={item}>
                <Sentence text={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Sentence text={part.text} />
          </p>
        ),
      )}
    </div>
  );
}
