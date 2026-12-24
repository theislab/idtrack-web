// The § beside every place of a page of text that has an address (a heading, a row of a table, a term): seen when its
// line is pointed at or it has the focus, always on a touch screen. A press copies the address and says so in place; the
// page does not move. A modified press is the link it is.
import { useEffect, useRef, useState } from "react";
import { announce } from "../../lib/announce";
import { copyText, mayCopy } from "../../lib/clipboard";

type Language = "en" | "de";

/** The mark's words, in the languages of the site's pages of text. */
const WORDS = {
  en: {
    label: (name: string) => `Copy the address of “${name}”`,
    copied: "Copied",
    said: "Address copied.",
    failed: "The address could not be copied; it is in the address bar.",
  },
  de: {
    label: (name: string) => `Adresse von „${name}“ kopieren`,
    copied: "Kopiert",
    said: "Adresse kopiert.",
    failed: "Die Adresse ließ sich nicht kopieren; sie steht in der Adresszeile.",
  },
} satisfies Record<Language, unknown>;

/** How long "Copied" stands in the mark's place (ms). */
const SAID_MS = 1600;

export function PlaceMark({ id, name, lang = "en" }: { id: string; name: string; lang?: Language }) {
  const words = WORDS[lang];
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <a
      href={`#${id}`}
      className="docs-mark"
      aria-label={words.label(name)}
      data-copied={copied ? "" : undefined}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        // Without a clipboard (a page that is not secure) the link goes to its place, and the address bar holds it.
        if (!mayCopy()) return;
        event.preventDefault();
        const address = new URL(`#${id}`, window.location.href);
        window.history.replaceState(window.history.state, "", address.hash);
        copyText(address.href).then(
          () => {
            setCopied(true);
            announce(words.said);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => {
              setCopied(false);
            }, SAID_MS);
          },
          () => {
            announce(words.failed);
          },
        );
      }}
    >
      {copied ? words.copied : "§"}
    </a>
  );
}

/** A heading of a page of text with the mark that copies its address. */
export function Heading({ level, id, title, lang }: { level: 2 | 3; id: string; title: string; lang?: Language }) {
  const H = `h${level}` as const;
  return (
    <div className={`docs-heading docs-heading--${H}`}>
      <H id={id}>{title}</H>
      <PlaceMark id={id} name={title} {...(lang ? { lang } : {})} />
    </div>
  );
}
