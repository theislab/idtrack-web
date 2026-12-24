// The (i) (web/DESIGN.md, "The (i)"): an explanation, on a press. Its mark is a button of 24 px after a label, a table's
// title or a figure's claim, never in a cell or a column's head; pointing only darkens its ground, and while its panel
// is open its disc is filled. The panel is headed by the label's own words, says the concept in two short paragraphs
// (src/docs/info.md), and ends with one link to the section of the documentation that says it whole. It stands under
// the field it explains and never covers it; on a phone it is a sheet (Surface.tsx).
//
// `terms`: the words a block of the page uses, each with its meaning and its code in the api, under the text: one panel
// for the block in place of a mark at every word. Each leads to its row under "Every code" (/docs/codes). `children`: what holds of this case (what the dating of this list
// found), after the concept.
import { useEffect, useId, useSyncExternalStore, type ReactNode } from "react";
import { familiesIn } from "../../lib/docs/codes";
import type { InfoKey } from "../../lib/docs/info";
import type { DocBlock, DocInfo, DocInline } from "../../lib/docs/types";
import type { InfoTerm } from "../../lib/terms";
import { Link, Prose } from "../ui";
import { CloseButton, Surface } from "./Surface";

// The texts are a file of their own, read once: when a mark is first pointed at or focused, or at the latest pressed.
type Texts = { state: "none" | "reading" | "failed" } | { state: "read"; of: (key: InfoKey) => DocInfo };
let texts: Texts = { state: "none" };
const readers = new Set<() => void>();
function set(next: Texts) {
  texts = next;
  for (const reader of readers) reader();
}
function readTexts() {
  if (texts.state === "read" || texts.state === "reading") return;
  set({ state: "reading" });
  import("../../lib/docs/info").then(
    ({ infoText }) => {
      set({ state: "read", of: infoText });
    },
    () => {
      set({ state: "failed" });
    },
  );
}
function subscribe(reader: () => void) {
  readers.add(reader);
  return () => {
    readers.delete(reader);
  };
}
const textsNow = () => texts;

/** The mark: a circle, a stem and a dot at a glyph's weight (1.5 px), on whole pixels, so that it reads as "i" at every
 *  density. */
function InfoMark() {
  return (
    <svg className="info__mark" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
      <circle className="info__disc" cx="8" cy="8" r="6.75" stroke="currentColor" strokeWidth="1.5" />
      <rect className="info__stem" x="7.25" y="7" width="1.5" height="4.75" />
      <circle className="info__stem" cx="8" cy="4.75" r="1" />
    </svg>
  );
}

const NO_TERMS: readonly InfoTerm[] = [];

export function InfoPanel({
  about,
  name,
  under,
  terms = NO_TERMS,
  children,
}: {
  /** The text (src/docs/info.md). */
  about: InfoKey;
  /** The words it stands after, which head its panel and name its mark ("About: Written at"). */
  name: string;
  /** The id of the field it explains: the panel opens under it. Without one it opens under the mark's own line. */
  under?: string;
  terms?: readonly InfoTerm[];
  children?: ReactNode;
}) {
  const id = useId();
  const now = useSyncExternalStore(subscribe, textsNow, textsNow);
  return (
    <Surface
      className="info-panel"
      holds={now.state}
      rootClassName="info-root"
      labelledBy={`${id}-title`}
      describedBy={`${id}-text`}
      anchor={() => [under ? document.getElementById(under) : null]}
      button={(props) => (
        <button
          type="button"
          {...props}
          className="info"
          aria-haspopup="dialog"
          aria-label={`About: ${name}`}
          onPointerEnter={readTexts}
          onFocus={readTexts}
        >
          <InfoMark />
        </button>
      )}
    >
      {({ close }) => (
        <>
          <div className="info-panel__head">
            <h2 className="info-panel__title" id={`${id}-title`}>
              {name}
            </h2>
            <CloseButton onClick={close} />
          </div>
          <InfoBody now={now} about={about} terms={terms} id={`${id}-text`}>
            {children}
          </InfoBody>
        </>
      )}
    </Surface>
  );
}

/** The panel's text and its one link, once the texts are read. */
function InfoBody({
  now,
  about,
  terms,
  id,
  children,
}: {
  now: Texts;
  about: InfoKey;
  terms: readonly InfoTerm[];
  id: string;
  children: ReactNode;
}) {
  useEffect(readTexts, []);
  const text = now.state === "read" ? now.of(about) : null;
  return (
    <>
      <div className="info-panel__text" id={id}>
        {text ? (
          text.body.map((block, i) => <Block key={i} block={block} />)
        ) : (
          <p role="status">{now.state === "failed" ? "This text could not be loaded." : "Loading the text…"}</p>
        )}
        {children}
        {terms.length ? (
          <dl className="info-panel__terms">
            {terms.map((term) => (
              <div key={term.code}>
                <dt>
                  <Link to={term.to}>{term.word}</Link> <code className="mono">{term.code}</code>
                </dt>
                <dd>
                  <Meaning text={term.meaning} />
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      <p className="info-panel__more">
        <Link to={text?.to ?? "/docs"}>{text?.more ?? "Documentation"}</Link>
      </p>
    </>
  );
}

/** What a code means, a family of codes it names as a link to where these stand. */
function Meaning({ text }: { text: string }) {
  return familiesIn(text).map((part, i) =>
    typeof part === "string" ? (
      <Prose key={i} text={part} />
    ) : (
      <Link key={i} to={part.to}>
        <code className="mono">{part.name}</code>
      </Link>
    ),
  );
}

/** A block of a panel's text: a paragraph, or a short list. */
function Block({ block }: { block: DocBlock }) {
  if (block.kind === "text")
    return (
      <p>
        <Inline content={block.content} />
      </p>
    );
  if (block.kind === "list") {
    const items = block.items.map((item, i) => (
      <li key={i}>
        <Inline content={item} />
      </li>
    ));
    return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
  }
  return null;
}

function Inline({ content }: { content: readonly DocInline[] }) {
  return content.map((run, i) => {
    if (typeof run === "string") return run;
    switch (run.kind) {
      case "code":
        return (
          <code key={i} className="mono">
            {run.text}
          </code>
        );
      case "strong":
      case "em":
        // One emphasis in so short a text: the word the sentence defines.
        return (
          <strong key={i}>
            <Inline content={run.content} />
          </strong>
        );
      case "limit":
        return <span key={i}>{run.recorded}</span>;
      case "link":
        // The text's one link is at the panel's foot.
        return <Inline key={i} content={run.content} />;
    }
  });
}
