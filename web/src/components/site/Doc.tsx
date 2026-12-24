// The site's own pages (the legal notice, privacy, the licences, the accessibility statement) as one kind of document,
// in the form of every page of text (components/TextFrame.tsx, styles/docs.css): the site's pages and the sections of
// the one in view beside the text; a head of the title, one sentence, the day the text last changed and the page in its
// other language; then, where a page has one, what matters most of it in a few sentences; then its sections. Each page
// is complete in itself and prints as a document.
import { useEffect, type ReactNode } from "react";
import { pageAt, SITE_PAGES } from "../../lib/pages";
import { writtenDate } from "../../lib/site/dates";
import { Heading } from "../docs/PlaceMark";
import { TextFrame, type TextSection } from "../TextFrame";
import { Link, OutLink } from "../ui";
import "../../styles/doc.css";

export type DocSection = TextSection;

type Language = "en" | "de";

/** The site's pages as the list beside a page in `lang` names them: in German those that are also in German, the
 *  others by their English titles, marked so. */
function pagesIn(lang: Language) {
  return SITE_PAGES.map(({ path, title, german }) =>
    lang === "en" ? { path, title } : german ? { path: german.path, title: german.title } : { path, title, lang: "en" },
  );
}

/** The frame of a page of the site's own, without a head of its own (About writes one). */
export function SiteFrame({
  path,
  sections,
  lang = "en",
  children,
}: {
  path: string;
  sections: readonly DocSection[];
  lang?: Language;
  children: ReactNode;
}) {
  const pages = pagesIn(lang);
  return (
    <TextFrame
      label={lang === "de" ? "Seiten über diese Website" : "Pages about this site"}
      pages={pages}
      path={path}
      title={pages.find((page) => page.path === path)?.title ?? ""}
      sections={sections}
      lang={lang === "en" ? undefined : lang}
    >
      {children}
    </TextFrame>
  );
}

/** A document: its head, what matters most of it, and its sections (each a `Section` of `sections`). */
export function Doc({
  path,
  title,
  lede,
  updated,
  summary = null,
  sections,
  lang = "en",
  children,
}: {
  /** The page's address, one of the pages about the site (lib/pages.ts). */
  path: string;
  title: string;
  lede: ReactNode;
  /** The day the page's text last changed (ISO, lib/site/dates.ts `UPDATED`). */
  updated: string;
  /** What matters most of the document, in a few sentences: true on its own, said again in full below. */
  summary?: ReactNode;
  sections: DocSection[];
  lang?: Language;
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
  const other = pageAt(path)?.other;
  return (
    <SiteFrame path={path} sections={sections} lang={lang}>
      <header className="docs-head">
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        <p className="doc__meta">
          {lang === "de" ? "Stand" : "Updated"} <time dateTime={updated}>{writtenDate(updated, lang)}</time>
          {other ? (
            <>
              <span aria-hidden="true"> · </span>
              <Link to={other}>
                <span lang={lang === "de" ? "en" : "de"}>{lang === "de" ? "English" : "Deutsch"}</span>
              </Link>
            </>
          ) : null}
        </p>
      </header>
      {summary ? <div className="docs-section doc__summary">{summary}</div> : null}
      {children}
    </SiteFrame>
  );
}

/** A link of a document's text: to another site, to one of its pages or to a place of the page. */
export function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return /^https?:\/\//.test(href) ? <OutLink href={href}>{children}</OutLink> : <a href={href}>{children}</a>;
}

/** One section of a document, under its heading. */
export function Section({ section, lang, children }: { section: DocSection; lang?: Language; children: ReactNode }) {
  return (
    <section className="docs-section" aria-labelledby={section.id}>
      <Heading level={2} id={section.id} title={section.title} {...(lang ? { lang } : {})} />
      {children}
    </section>
  );
}

/** Facts as a list of terms and values (an address, a register number). */
export function Facts({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="docs-terms">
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
