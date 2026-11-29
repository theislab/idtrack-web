// The site's own pages (the legal notice, privacy, licences, accessibility) as one kind of document: a cover (a calm head:
// the title, one sentence, the date the page's text last changed and the page in its other language;
// then the document's summary, a few true sentences under a rule of ink) that fills the first screen and ends on a
// hairline at its foot, then the whole text one scroll below it, in sections in one column of good measure, with a
// short list of them beside the cover and the text on a wide screen (staying in view) and folded into one line at the
// cover's foot on a phone (a native disclosure: it opens
// without script too). Each page is complete in itself and prints as a document (doc.css, "Print"; the entry loads
// it, main.tsx).
import { useEffect, useState, type ReactNode } from "react";
import { FoldChevron } from "../v2/fold";
import { writtenDate } from "../../lib/site/dates";
import { Link } from "../ui";

export interface DocSection {
  id: string;
  title: string;
}

/** The head of a document, in every page's composition (the eyebrow, the title, the lede): then when it was updated,
 *  and the page in its other language. */
export function DocHead({
  title,
  lede,
  updated,
  lang = "en",
  other,
}: {
  title: string;
  lede: ReactNode;
  /** The day the page's text last changed (ISO, lib/site/dates.ts `UPDATED`). */
  updated: string;
  lang?: "en" | "de";
  /** The same page in the other language. */
  other?: { to: string; lang: "en" | "de" };
}) {
  return (
    <header className="page-head doc__head">
      <p className="eyebrow">{lang === "de" ? "Über diese Website" : "About this site"}</p>
      <h1>{title}</h1>
      <p className="lede">{lede}</p>
      <p className="doc__meta">
        {lang === "de" ? "Stand" : "Updated"} <time dateTime={updated}>{writtenDate(updated, lang)}</time>
        {other ? (
          <>
            <span aria-hidden="true"> · </span>
            <Link to={other.to} className="doc__other">
              <span lang={other.lang}>{other.lang === "de" ? "Deutsch" : "English"}</span>
            </Link>
          </>
        ) : null}
      </p>
    </header>
  );
}

/** The section of a document in view: the last whose heading has passed the top third of the window (none while the
 *  cover is in view). */
function useSectionInView(sections: DocSection[]): string | null {
  const [inView, setInView] = useState<string | null>(null);
  const ids = sections.map((s) => s.id).join(" ");
  useEffect(() => {
    const read = () => {
      let current: string | null = null;
      for (const id of ids.split(" ")) {
        const heading = document.getElementById(id);
        if (heading && heading.getBoundingClientRect().top <= window.innerHeight / 3) current = id;
      }
      setInView(current);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [ids]);
  return inView;
}

/** A document: its cover (its head and its summary), its sections (each a `section` whose heading's id is in
 *  `sections`), and the list of them. */
export function Doc({
  head,
  summary,
  sections,
  lang = "en",
  className = "",
  children,
}: {
  head: ReactNode;
  /** What matters most of the document, in a few sentences: true on its own, said again in full below. */
  summary: ReactNode;
  sections: DocSection[];
  lang?: "en" | "de";
  className?: string;
  children: ReactNode;
}) {
  // A page in German declares it on the document (as the server's frame of it does), for its title and every part
  // not marked otherwise; the site's own frame (masthead, footer) is marked English.
  useEffect(() => {
    if (lang === "en") return;
    const root = document.documentElement;
    root.lang = lang;
    return () => {
      root.lang = "en";
    };
  }, [lang]);
  const title = lang === "de" ? "Auf dieser Seite" : "On this page";
  const inView = useSectionInView(sections);
  const list = (
    <ol>
      {sections.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} aria-current={s.id === inView ? "location" : undefined}>
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <div className={`page doc ${className}`} lang={lang === "en" ? undefined : lang}>
      <div className="doc__cover">
        {head}
        <div className="doc__summary">{summary}</div>
        {/* One of the two lists is drawn at any width (doc.css): on a phone the folded line that closes the cover, on
            a screen the list beside the cover and the text (from 1180 px; a row of links under the cover below). */}
        <nav className="doc__contents doc__contents--narrow" aria-label={title}>
          <details>
            <summary className="doc__contents-title">
              <FoldChevron />
              {title}
            </summary>
            {list}
          </details>
        </nav>
      </div>
      <nav className="doc__contents doc__contents--wide" aria-label={title}>
        <p className="doc__contents-title" aria-hidden="true">
          {title}
        </p>
        {list}
      </nav>
      <div className="doc__text">{children}</div>
    </div>
  );
}

/** A link of a document's text: one that leaves the site ends in ↗ (web/DESIGN.md, "What a visitor can do"), kept to
 *  its last word; a link within the site or to a place of the page has none. */
export function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href}>
      {children}
      {/^https?:\/\//.test(href) ? <span aria-hidden="true">{"\u00a0↗"}</span> : null}
    </a>
  );
}

/** One section of a document, under its heading. */
export function Section({ section, children }: { section: DocSection; children: ReactNode }) {
  return (
    <section className="doc__section" aria-labelledby={section.id}>
      <h2 id={section.id}>{section.title}</h2>
      {children}
    </section>
  );
}

/** Facts as a list of terms and values (an address, a register number). */
export function Facts({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="doc__facts">
      {items.map(([term, value], i) => (
        // The facts of one list are fixed: their order is their identity.
        <div key={i}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** An address written as one block, line by line. */
export function Address({ lines }: { lines: ReactNode[] }) {
  return (
    <address className="doc__address">
      {lines.map((line, i) => (
        // The lines of an address are fixed: their order is their identity.
        <span key={i}>{line}</span>
      ))}
    </address>
  );
}

/** A table that may be wider than a phone: a region that scrolls sideways, which a keyboard can reach and scroll. */
export function Wide({ label, children }: { label: string; children: ReactNode }) {
  return (
    // A region that scrolls is a stop of the Tab key, so that a keyboard can scroll it (WCAG 2.1.1).
    <div className="doc__scroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
