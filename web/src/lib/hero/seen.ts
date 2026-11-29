// The last release this browser saw of each graph on the home (`localStorage` `idtrack-seen`: one release number an
// organism; listed on the privacy page, lib/site/storage.ts), so that the first visit after a graph has grown by a
// release says so, once: in the caption, in the place of the visit's journey. Read and noted once a page load (each
// drawing of the home in that page load says the same), never sent anywhere.

const KEY = "idtrack-seen";

/** The releases kept, by organism (nothing where storage is off or holds something else). */
function readSeen(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number" && Number.isInteger(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

/** What this page load found kept, by organism, before it noted its own. */
const before = new Map<string, number | null>();

/** The release last seen of `organism` before this page load (null: none kept, or a value that is none of the graph's
 *  `releases`, which says nothing the data hold), the graph's last release noted for the next one. */
export function seenBefore(organism: string, releases: readonly number[]): number | null {
  const known = before.get(organism);
  if (known !== undefined) return known;
  const last = releases.at(-1) ?? null;
  const seen = readSeen();
  const value = seen[organism];
  const kept = value !== undefined && releases.includes(value) ? value : null;
  before.set(organism, kept);
  if (last !== null && value !== last)
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...seen, [organism]: last }));
    } catch {
      // Storage may be off: nothing is kept, and nothing is said next time.
    }
  return kept;
}

/** The releases a graph has grown by since the release last seen (empty where it has not: none seen, or none new). */
export function grownSince(seen: number | null, releases: readonly number[]): number[] {
  return seen === null ? [] : releases.filter((r) => r > seen);
}
