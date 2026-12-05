/** The pages that work in one graph (by their route, lib/routes.ts): they show the organism in view in the masthead,
 *  the one place of the site where another is chosen (on a graph's own page, choosing opens that graph's page). The
 *  site's own pages and an address that leads nowhere work in none: a graph's own address that names no graph of the
 *  server is one (its page lists the graphs; Masthead.tsx, `useChipShown`). */
export const IN_ONE_GRAPH: ReadonlySet<string> = new Set([
  "home",
  "convert",
  "batch",
  "names",
  "organisms",
  "organism",
  "gene",
  "method",
  "developers",
]);
