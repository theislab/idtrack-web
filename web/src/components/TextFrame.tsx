// The frame of a page of text, the documentation's and the site's own alike: beside the text, the pages of its kind with
// the sections of the one in view under it; under 1024 px one line in the masthead's shadow says the page and the
// section in view and opens the same list over the page (a native disclosure: it opens without script too).
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useSectionInView } from "../lib/sectionInView";
import { Link } from "./ui";
import { FoldChevron } from "./v2/fold";
import "../styles/docs.css";

/** A section of the page in view, as the list beside the text names it. */
export interface TextSection {
  id: string;
  title: string;
  /** Its own address, where it is a page and not a place of this one. */
  to?: string | undefined;
}

/** A page of the list. */
export interface TextPage {
  path: string;
  title: string;
  /** The title's language, where it is not the page's own. */
  lang?: string | undefined;
}

export function TextFrame({
  label,
  pages,
  path,
  title,
  sections,
  section: page = null,
  tools = null,
  lang,
  children,
}: {
  /** What the list holds, for a screen reader. */
  label: string;
  pages: readonly TextPage[];
  /** The address of the page in view, one of `pages`. */
  path: string;
  title: string;
  sections: readonly TextSection[];
  /** The section that is this page, where the sections are pages. */
  section?: string | null;
  /** What stands over the list (the documentation's search). */
  tools?: ReactNode;
  /** The page's language, where it is not English. */
  lang?: string | undefined;
  children: ReactNode;
}) {
  const reading = useSectionInView(page === null ? sections.map((s) => s.id) : []);
  const inView = page ?? reading;
  const line = useRef<HTMLDetailsElement>(null);
  const close = useCallback((focus: boolean) => {
    const details = line.current;
    if (!details?.open) return;
    details.open = false;
    if (focus) details.querySelector("summary")?.focus();
  }, []);
  // The open list closes with Escape, with a press beside it, as a menu does, and once a place of it is chosen.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    const press = (event: PointerEvent) => {
      if (event.target instanceof Node && !line.current?.contains(event.target)) close(false);
    };
    const chosen = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(".docs-line__list :is(a, button)")) close(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    document.addEventListener("click", chosen);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("click", chosen);
    };
  }, [close]);
  const list = (
    <ul className="docs-list">
      {pages.map((p) => (
        <li key={p.path} lang={p.lang}>
          {/* The page itself, or the one its pages stand under. */}
          <Link to={p.path} current={p.path === path && !sections.some((s) => s.to !== undefined)}>
            {p.title}
          </Link>
          {p.path === path && sections.length > 0 ? (
            <ul>
              {sections.map((s) => (
                <li key={s.id}>
                  {s.to === undefined ? (
                    <a href={`#${s.id}`} aria-current={s.id === inView ? "location" : undefined}>
                      {s.title}
                    </a>
                  ) : (
                    <Link to={s.to} current={s.id === inView}>
                      {s.title}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
  const section = sections.find((s) => s.id === inView);
  return (
    <div className="page docs" lang={lang}>
      {/* One of the two lists is drawn at any width (styles/docs.css). */}
      <nav className="docs-rail" aria-label={label}>
        {tools}
        {list}
      </nav>
      <nav className="docs-line" aria-label={label}>
        <details ref={line}>
          <summary>
            <span className="docs-line__page">{title}</span>
            <FoldChevron />
            {section ? <span className="docs-line__section">{section.title}</span> : null}
          </summary>
          <div className="docs-line__list">
            {tools}
            {list}
          </div>
        </details>
      </nav>
      <article className="docs-text">{children}</article>
    </div>
  );
}
