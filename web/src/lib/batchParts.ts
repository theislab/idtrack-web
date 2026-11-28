// A list longer than one request takes, asked as the API page's recipe asks it (lib/apiRecipes.ts): its different
// identifiers tied into the groups IDTrack answers together, each group whole in one request, requests of at most the
// server's bound sent one after another, and the answers put back in the order of the list.
//
// IDTrack answers an item that is another item of the same batch with `-`, `_` or `.` and a number appended as that
// item's copy (`read_copies`, `idtrack.ids.NUMBERED_SUFFIX`), so a batch's answers depend on its members only through
// such items. Tied so, directly or through a chain (INS, INS-1, INS-1-1), items are one group, as the API's own
// `batch_groups` ties them; every other item is a group of its own. A request of whole groups gives each item the
// answer that one request of the whole list would give it.
import type { BatchResponse, ConversionResult } from "../api/types";

/** IDTrack's numbered suffix: an item, a separator of `-_.` and a number. */
const NUMBERED_SUFFIX = /^(.+)([-_.])([0-9]+)$/;

/** The groups of a list's different identifiers that IDTrack answers together, each in the order of the list, ordered
 *  by their first item. */
export function copyGroups(identifiers: readonly string[]): string[][] {
  const distinct = [...new Set(identifiers)];
  const given = new Set(distinct);
  const root = new Map(distinct.map((id) => [id, id]));
  const find = (id: string): string => {
    let at = id;
    for (let up = root.get(at); up !== undefined && up !== at; up = root.get(at)) at = up;
    return at;
  };
  for (const id of distinct) {
    const found = NUMBERED_SUFFIX.exec(id.trim());
    if (found?.[1] !== undefined && given.has(found[1])) root.set(find(id), find(found[1]));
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

/** The requests of a list: whole groups, each request filled up to `bound` identifiers in the groups' order; or the
 *  first group larger than `bound`, which no request can hold whole. */
export function planParts(
  identifiers: readonly string[],
  bound: number,
): { parts: string[][]; tooLarge: null } | { parts: null; tooLarge: string[] } {
  return packGroups(copyGroups(identifiers), bound);
}

function packGroups(
  groups: readonly string[][],
  bound: number,
): { parts: string[][]; tooLarge: null } | { parts: null; tooLarge: string[] } {
  const parts: string[][] = [];
  let part: string[] = [];
  for (const group of groups) {
    if (group.length > bound) return { parts: null, tooLarge: group };
    if (part.length && part.length + group.length > bound) {
      parts.push(part);
      part = [];
    }
    part.push(...group);
  }
  if (part.length) parts.push(part);
  return { parts, tooLarge: null };
}

/** A part in two, its groups kept whole (the recipe's answer to a request the server asks to be smaller); null where
 *  the part is one group. */
export function halves(part: readonly string[]): string[][] | null {
  const groups = copyGroups(part);
  if (groups.length < 2) return null;
  const packed = packGroups(groups, Math.ceil(part.length / 2));
  return packed.parts && packed.parts.length > 1 ? packed.parts : null;
}

/** The group of one identifier among those sent (itself alone where it is tied to none). */
export function groupOf(identifier: string, identifiers: readonly string[]): string[] {
  return copyGroups(identifiers).find((g) => g.includes(identifier)) ?? [identifier];
}

/** One answer from the answers of the parts, each part's results matched to its identifiers by place (the api answers
 *  in the order given), put in the order of `order` (the different identifiers of the list as they were sent). */
export function mergeParts(
  parts: readonly { identifiers: readonly string[]; answer: BatchResponse }[],
  order: readonly string[],
): BatchResponse {
  const first = parts[0]?.answer;
  if (!first) throw new Error("A list asked in parts has at least one part.");
  const byId = new Map<string, ConversionResult>();
  for (const { identifiers, answer } of parts) {
    if (answer.results.length !== identifiers.length)
      throw new Error(
        `A part of ${String(identifiers.length)} identifiers was answered with ${String(answer.results.length)} results.`,
      );
    identifiers.forEach((id, k) => {
      const result = answer.results[k];
      if (result) byId.set(id, result);
    });
  }
  const results = order.map((id) => {
    const result = byId.get(id);
    if (!result) throw new Error(`No part answered ${id}.`);
    return result;
  });
  return { ...first, count: results.length, results };
}

/** The api's TSV of a list asked in parts: each part asked in turn (whole groups, as the list was), and one table made
 *  of them: the first part's header line, then every row in the order of the list, its `input_index` counted over the
 *  list's different identifiers from 0 (each part counts its own from 0). The request ids are kept in order. */
export async function tsvInParts(
  identifiers: readonly string[],
  bound: number,
  ask: (part: string[]) => Promise<{ raw: string; requestId: string | null }>,
): Promise<{ raw: string; requestIds: (string | null)[] }> {
  const planned = planParts(identifiers, bound);
  if (!planned.parts) throw new Error("A group of copies is larger than one request takes.");
  const place = new Map(identifiers.map((id, i) => [id, i]));
  const rows: { at: number; order: number; cells: string[] }[] = [];
  const requestIds: (string | null)[] = [];
  let header: string | null = null;
  for (const part of planned.parts) {
    const answer = await ask(part);
    requestIds.push(answer.requestId);
    const lines = answer.raw.split("\n").filter((line) => line !== "");
    header ??= lines[0] ?? "";
    for (const line of lines.slice(1)) {
      const cells = line.split("\t");
      const id = part[Number(cells[0])];
      const at = id === undefined ? -1 : (place.get(id) ?? -1);
      if (at < 0) throw new Error(`A row of the api's TSV names no identifier of its request: ${line.slice(0, 80)}`);
      rows.push({ at, order: rows.length, cells: [String(at), ...cells.slice(1)] });
    }
  }
  rows.sort((a, b) => a.at - b.at || a.order - b.order);
  return { raw: `${[header ?? "", ...rows.map((r) => r.cells.join("\t"))].join("\n")}\n`, requestIds };
}
