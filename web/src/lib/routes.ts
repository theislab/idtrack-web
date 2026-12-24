// The pages of the app by address: decided from the path alone, before anything is asked of the api, so that an
// address that is no page is said at once. The api's server answers every one of these paths with the app; any
// other path is "No such page".

import { hasOwnAddress, pageAt, pageNamed, PAGES, SECTIONS, tabTitle, type PageName } from "./pages";

/** What an address leads to: a page of the table (lib/pages.ts), those of an organism, a gene and an endpoint with what
 *  they are of; the same page at its own address; or none. `title` is the tab's. */
export type Route =
  | { page: Exclude<PageName, "organism" | "gene" | "endpoint">; title: string }
  | { page: "organism"; title: string; organism: string }
  | { page: "gene"; title: string; organism: string; gene: string }
  | { page: "endpoint"; title: string; slug: string }
  | { page: "redirect"; title: string; to: string }
  | { page: "none"; title: string };

/** The route of a page's own address, or null where the table has none. */
function exactly(path: string): Route | null {
  const found = path.includes(":") ? undefined : pageAt(path);
  if (!found) return null;
  const { page } = found;
  const title = tabTitle(found);
  if (page === "endpoint") return { page, title, slug: path.slice(path.lastIndexOf("/") + 1) };
  return page === "organism" || page === "gene" ? null : { page, title };
}

/** The section whose word an address is, where no page has it ("/explore"): it leads where the word in the masthead does. */
const sectionAt = (path: string) => SECTIONS.find(({ label }) => `/${label.toLowerCase()}` === path);

/** One graph's page, and one gene id's page in a graph. */
const ORGANISM_PAGE = /^\/organisms\/([^/]+)$/;
const GENE_PAGE = /^\/organisms\/([^/]+)\/genes\/([^/]+)$/;

/** The paths of the pages (the server answers each with the page and 200; the sitemap lists them): read by the build
 *  (scripts/prerender.ts loads this module through Vite).
 *  @public */
export const PAGE_PATHS: readonly string[] = PAGES.filter(hasOwnAddress).map(({ path }) => path);

/** The page of a path, read as the server reads it (`api/idtrack_web_api/frontend.py`, `PAGE_ROUTES`): percent-decoded
 *  once, then a page's path with at most one trailing slash (`/batch/` is `/batch`; `/batch//` is no page);
 *  `/organisms/<name>` is one graph's page, `/organisms/<name>/genes/<gene id>` one gene id's page in it (lib/genePage.ts),
 *  and anything else deeper is no page. */
export function routeOf(raw: string): Route {
  let path: string;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return { page: "none", title: "Not found" };
  }
  const exact = exactly(path);
  if (exact) return path === raw ? exact : { page: "redirect", title: exact.title, to: path };
  if (path.length > 1 && path.endsWith("/")) {
    const trimmed = path.slice(0, -1);
    const own = exactly(trimmed);
    if (own || ORGANISM_PAGE.test(trimmed))
      return { page: "redirect", title: own?.title ?? pageNamed("organism")?.title ?? "", to: trimmed };
    const gene = GENE_PAGE.exec(trimmed)?.[2];
    if (gene) return { page: "redirect", title: gene, to: trimmed };
  }
  const section = sectionAt(path.replace(/(?<=.)\/$/, ""));
  if (section) return { page: "redirect", title: section.label, to: section.path };
  const organism = ORGANISM_PAGE.exec(path)?.[1];
  if (organism) return { page: "organism", title: organism, organism };
  const ofGene = GENE_PAGE.exec(path);
  if (ofGene?.[1] && ofGene[2]) return { page: "gene", title: ofGene[2], organism: ofGene[1], gene: ofGene[2] };
  return { page: "none", title: "Not found" };
}
