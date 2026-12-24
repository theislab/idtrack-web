// The frame of a page of the documentation: the frame of every page of text (components/TextFrame.tsx) with the
// documentation's pages in its list and the way to the search over them.
import type { ReactNode } from "react";
import { DOCS_ORDER } from "../../docs/order";
import { openPalette, PALETTE_KEYS } from "../../lib/paletteOpen";
import { TextFrame, type TextSection } from "../TextFrame";

/** The search's button over the list: the site's one search, which knows the documentation's sections and words. */
function Search() {
  return (
    <button type="button" className="docs-search" aria-haspopup="dialog" onClick={openPalette}>
      Search <kbd>{PALETTE_KEYS}</kbd>
    </button>
  );
}

export function DocsFrame({
  path,
  title,
  sections,
  section = null,
  children,
}: {
  /** The page's address (docs/order.ts). */
  path: string;
  title: string;
  sections: readonly TextSection[];
  /** The section that is this page, where the sections are pages. */
  section?: string | null;
  children: ReactNode;
}) {
  return (
    <TextFrame
      label="Documentation"
      pages={DOCS_ORDER}
      path={path}
      title={title}
      sections={sections}
      section={section}
      tools={<Search />}
    >
      {children}
    </TextFrame>
  );
}
