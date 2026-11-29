// The site's own pages, as links in the footer's row (components/shell/SiteFooter.tsx), each a single word: the legal
// notice, privacy, the licences and the accessibility statement. On a page in German the legal notice is the
// "Impressum", in German and to its German page, as the law that asks for it names it.
import { routeOf } from "../lib/routes";
import { useLocation } from "../lib/router";
import { Link } from "./ui";

/** Each page: its address, its word in the footer, and its whole name where the word is short of it. */
const SITE_PAGES: { to: string; word: string; name?: string }[] = [
  { to: "/legal", word: "Legal", name: "Legal notice" },
  { to: "/privacy", word: "Privacy" },
  { to: "/licences", word: "Licences" },
  { to: "/accessibility", word: "Accessibility" },
];

export function SitePageLinks() {
  const german = routeOf(useLocation().path).page.endsWith("-de");
  return (
    <>
      {SITE_PAGES.map(({ to, word, name }) =>
        german && to === "/legal" ? (
          <span key={to} lang="de">
            <Link to="/legal/de">
              Impressum
            </Link>
          </span>
        ) : (
          <Link key={to} to={to} {...(name ? { label: name } : {})}>
            {word}
          </Link>
        ),
      )}
    </>
  );
}
