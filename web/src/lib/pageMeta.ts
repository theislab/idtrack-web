// What each page says of itself to a search engine and to a link's preview, written into its frame at build time
// (src/prerender.tsx): its title, one sentence, its canonical address, its other language, the cards of its link (Open
// Graph, Twitter) with the site's card image. The server writes the site's address and the page's canonical path into
// the two slots (api/idtrack_web_api/frontend.py).
import idtrack from "../generated/idtrack.json" with { type: "json" };
import reference from "../generated/reference.json" with { type: "json" };
import { pageAt, type Page } from "./pages";
import { documentTitle } from "./title";

/** Where the server writes its own address (frontend.py, ORIGIN_SLOT). */
const ORIGIN = "%ORIGIN%";

/** The slots the server fills (frontend.py, ORIGIN_SLOT, PATH_SLOT, in an answer's frame ASKED_SLOT: the identifier
 *  asked for, and in a form that asks from its frame ORGANISM_SLOT: the organism of the address). */
export const PATH_SLOT = "%PATH%";
export const ASKED_SLOT = "%ASKED%";
export const ORGANISM_SLOT = "%ORGANISM%";
const PATH = PATH_SLOT;

/** The card image of every page (made from the logo by scripts/icons.ts), and its size. */
const CARD = {
  path: "/social-card.png",
  width: 1200,
  height: 630,
  alt: "IDTrack: gene identifiers through Ensembl’s history",
};

/** What a frame says of itself: a page's row of the table, or one of the two states of no page of it. */
type PageMeta = Pick<Page, "description" | "noindex" | "lang" | "other"> & { thing?: Record<string, unknown> };

/** What a page is about, in schema.org's words, by its path: here and not in its row, since no visitor's page reads it. */
const THINGS: Record<string, Record<string, unknown>> = {
  "/": {
    "@type": "WebApplication",
    name: "IDTrack",
    url: `${ORIGIN}/`,
    applicationCategory: "ScienceApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
  },
  "/about": {
    "@type": "SoftwareSourceCode",
    name: "IDTrack",
    codeRepository: "https://github.com/theislab/idtrack",
    programmingLanguage: "Python",
    version: idtrack.release.version,
    dateModified: idtrack.release.date,
  },
};

/** An answer on Convert, and an address that leads nowhere: kept out of indexes. */
const STATES: Record<string, PageMeta> = {
  answer: {
    description:
      "A gene identifier converted by IDTrack, with what decided the answer, every candidate and the path that led to it.",
    noindex: true,
  },
  none: { description: "No page of IDTrack’s web app has this address.", noindex: true },
};

/** The first sentence of an endpoint's document, by the last part of its page's address. */
const FIRST_SENTENCES = new Map(
  reference.endpoints.map(({ slug, description }) => [
    slug,
    (/^.*?[.](?=\s|$)/s.exec(description)?.[0] ?? description).replaceAll("`", "").replaceAll("'", "’"),
  ]),
);

/** What the frame of a page says, by the page's path in the table, or by the name of a state. */
export function metaOf(frame: string): PageMeta | undefined {
  const row = STATES[frame] ?? pageAt(frame);
  const own = row && "page" in row && row.page === "endpoint" ? FIRST_SENTENCES.get(frame.replace(/^.*\//, "")) : null;
  const page = row && own ? { ...row, description: own } : row;
  const thing = THINGS[frame];
  return page && thing ? { ...page, thing } : page;
}

function attribute(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function text(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** The tags of a page's head: its title (as the app writes it), description, canonical address and other language
 *  (not for a page that does not exist), robots, and the cards of its link. */
export function metaHead(title: string, meta: PageMeta, canonical = true): string {
  const full = documentTitle(title);
  const url = `${ORIGIN}${PATH}`;
  const tags = [`<title>${text(full)}</title>`, `<meta name="description" content="${attribute(meta.description)}">`];
  if (canonical) tags.push(`<link rel="canonical" href="${url}">`);
  if (meta.other) {
    const [en, de] = meta.lang === "de" ? [meta.other, null] : [null, meta.other];
    tags.push(
      `<link rel="alternate" hreflang="en" href="${en ? ORIGIN + en : url}">`,
      `<link rel="alternate" hreflang="de" href="${de ? ORIGIN + de : url}">`,
      // The English page for a reader of any other language.
      `<link rel="alternate" hreflang="x-default" href="${en ? ORIGIN + en : url}">`,
    );
  }
  if (meta.noindex) tags.push('<meta name="robots" content="noindex">');
  tags.push(
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="IDTrack">',
    `<meta property="og:locale" content="${meta.lang === "de" ? "de_DE" : "en_GB"}">`,
    `<meta property="og:title" content="${attribute(full)}">`,
    `<meta property="og:description" content="${attribute(meta.description)}">`,
    ...(canonical ? [`<meta property="og:url" content="${url}">`] : []),
    `<meta property="og:image" content="${ORIGIN}${CARD.path}">`,
    `<meta property="og:image:width" content="${String(CARD.width)}">`,
    `<meta property="og:image:height" content="${String(CARD.height)}">`,
    `<meta property="og:image:alt" content="${attribute(CARD.alt)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${attribute(full)}">`,
    `<meta name="twitter:description" content="${attribute(meta.description)}">`,
    `<meta name="twitter:image" content="${ORIGIN}${CARD.path}">`,
    `<meta name="twitter:image:alt" content="${attribute(CARD.alt)}">`,
  );
  // "<" is written as an escape, so that no value closes the element.
  if (meta.thing) {
    const thing = JSON.stringify({ "@context": "https://schema.org", ...meta.thing }).replaceAll("<", "\\u003c");
    tags.push(`<script type="application/ld+json">${thing}</script>`);
  }
  return tags.join("");
}
