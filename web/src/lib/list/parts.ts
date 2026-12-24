// The names of a list that IDTrack answers together: it reads an item that is another item of the same request with `-`,
// `_` or `.` and a number appended as that item's copy (`read_copies`, `idtrack.ids.NUMBERED_SUFFIX`), so an answer
// depends on the rest of its request only through such items.
const NUMBERED_SUFFIX = /^(.+)([-_.])([0-9]+)$/;

/** The groups of a list's different identifiers that have to stand in one request: an item and its copies, directly or
 *  through a chain (INS, INS-1, INS-1-1); every other item alone. In the order of the list. */
export function copyGroups(identifiers: readonly string[]): string[][] {
  const root = new Map(identifiers.map((id) => [id, id]));
  const find = (id: string): string => {
    let at = id;
    for (let up = root.get(at); up !== undefined && up !== at; up = root.get(at)) at = up;
    return at;
  };
  const distinct = [...root.keys()];
  for (const id of distinct) {
    const base = NUMBERED_SUFFIX.exec(id.trim())?.[1];
    if (base !== undefined && root.has(base)) root.set(find(id), find(base));
  }
  const groups = new Map<string, string[]>();
  for (const id of distinct) {
    const key = find(id);
    const group = groups.get(key);
    if (group) group.push(id);
    else groups.set(key, [id]);
  }
  return [...groups.values()];
}
