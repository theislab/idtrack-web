// The site's own pages, as links in the footer's row (components/shell/SiteFooter.tsx), each a single word: the legal
// notice, privacy, the licences and the accessibility statement. On a page in German the legal notice is the
// "Impressum", in German and to its German page, as the law that asks for it names it.
import { SITE_PAGES } from "../lib/pages";
import { routeOf } from "../lib/routes";
import { useLocation } from "../lib/router";
import { Link } from "./ui";

/** The word of a page whose title is longer than one. */
const WORD: Partial<Record<string, string>> = { "/legal": "Legal" };

export function SitePageLinks() {
  const german = routeOf(useLocation().path).page.endsWith("-de");
  return (
    <>
      {SITE_PAGES.filter(({ section }) => section === "site").map(({ path: to, title, german: other }) => {
        const word = WORD[to];
        return german && to === "/legal" && other ? (
          <span key={to} lang="de">
            <Link to={other.path}>{other.title}</Link>
          </span>
        ) : (
          <Link key={to} to={to} {...(word ? { label: title } : {})}>
            {word ?? title}
          </Link>
        );
      })}
    </>
  );
}
