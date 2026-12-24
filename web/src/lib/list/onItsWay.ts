// How many lists of this page are being converted, so that a question that waits for the visitor's own share of the server
// can name what uses it. Its own module, so that such a question loads nothing of the lists.
let count = 0;

/** A list begins; what is returned ends it. */
export function listBegins(): () => void {
  count++;
  return () => {
    count--;
  };
}

export const listsOnTheirWay = (): number => count;
