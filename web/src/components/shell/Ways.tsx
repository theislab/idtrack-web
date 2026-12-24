// The ways of working at the head of a page (DESIGN.md, "The six ways of working"): Convert and Explore hold three each.
// The way in use is the page's title, in a box that is open to what stands below it, and the two others of its section
// are keys at their places beside it, each with its name, its line and its drawing. Over an answer all three are keys
// folded to their names. The masthead's panel and a phone's sheet show the same keys (components/ways/WaysPanel.tsx).
import type { ReactNode } from "react";
import { WayKey } from "../ways/WayKey";
import { pageNamed, sectionOf, waysOf, type PageName } from "../../lib/pages";
import { useWays } from "../../lib/ways/useWays";

/** The keys over an answer, folded to their names: the answer's own sentence is the title there. */
export function Ways({ page }: { page: PageName }) {
  const { to } = useWays();
  const { section, ways } = waysAt(page);
  return (
    <div className="ways-head ways-head--over">
      <nav className="way-keys way-keys--names" aria-label={section?.label}>
        {ways.map((way) => (
          <WayKey key={way.path} way={way} to={to(way)} current={way.page === page} />
        ))}
      </nav>
    </div>
  );
}

/** The head of a way's own page: the way in use is the page's title, open to what stands below it, and the two others of
 *  its section are keys at their places beside it. */
export function WaysHead({
  page,
  title,
  children,
}: {
  page: PageName;
  /** The title, where it says more than the way's name. */
  title?: ReactNode;
  /** The line under the title, in the place of the way's own. */
  children?: ReactNode;
}) {
  const { to } = useWays();
  const { section, ways } = waysAt(page);
  const at = ways.findIndex((way) => way.page === page);
  const own = ways[at];
  if (!section || !own) return null;
  return (
    <header className="ways-head ways-head--title" data-at={at + 1}>
      <div className="ways-title">
        <h1>{title ?? own.name}</h1>
        {children ?? <p className="lede">{own.way.line}</p>}
      </div>
      <nav className="way-keys" aria-label={section.label}>
        {ways
          .filter((way) => way !== own)
          .map((way) => (
            <WayKey key={way.path} way={way} to={to(way)} current={false} line={way.way.line} />
          ))}
      </nav>
    </header>
  );
}

/** The section of a page and its ways of working, in their order. */
function waysAt(page: PageName) {
  const row = pageNamed(page);
  const section = row && sectionOf(row);
  return { section, ways: section ? waysOf(section) : [] };
}
