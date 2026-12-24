// The words of a page's address (the names before `=`): which of them the page reads stands in its row of lib/pages.ts
// (`reads`), and one it does not know is said on the page (components/shell/UnknownWords.tsx), because `/convert?q=TAZ`
// would else look like a page that was asked nothing.

/** The words that other sites and campaigns add to any link to count its visits: asked of no page. */
const OF_THE_SENDER = /^utm_|clid$/;

/** The words of an address that a page does not know, each once, as they stand there. `open-<row>` is `open` of one of a
 *  page's drawings (components/life/useOpening.ts), written here without its import, which the home would carry. */
export function unknownWords(search: URLSearchParams, reads: readonly string[]): string[] {
  const known = (word: string) => reads.includes(word.replace(/^open-.*/, "open")) || OF_THE_SENDER.test(word);
  return [...new Set(search.keys())].filter((word) => word !== "" && !known(word));
}
