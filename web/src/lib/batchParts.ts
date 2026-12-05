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

/** IDTrack's table of one request (`format=tsv`), in its parts: the provenance's `#` lines before the header (only
 *  there: a row whose identifier begins with `#` is a row), the header line, and the rows, one per identifier in the
 *  request's order. */
export function tsvParts(raw: string): { provenance: string[]; header: string; rows: string[] } {
  const lines = raw.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  let at = 0;
  while (at < lines.length && lines[at]?.startsWith("#")) at += 1;
  return { provenance: lines.slice(0, at), header: lines[at] ?? "", rows: lines.slice(at + 1) };
}

/** IDTrack's table of a list asked in parts, made one table: each part asked in turn (whole groups, as the list was),
 *  then the first part's provenance lines and header, and each identifier's row in the order of the list. A part's
 *  rows are its identifiers' rows in its own order (IDTrack writes one row per identifier, in the order given), so row
 *  k of a part is the row of the part's identifier k: found by its place, not by its `query` cell, which IDTrack's
 *  writer quotes where the identifier holds a quote. The request ids are kept in order. */
export async function tsvInParts(
  identifiers: readonly string[],
  bound: number,
  ask: (part: string[]) => Promise<{ raw: string; requestId: string | null }>,
): Promise<{ raw: string; requestIds: (string | null)[] }> {
  const planned = planParts(identifiers, bound);
  if (!planned.parts) throw new Error("A group of copies is larger than one request takes.");
  const rowOf = new Map<string, string>();
  const requestIds: (string | null)[] = [];
  let head: string[] | null = null;
  for (const part of planned.parts) {
    const answer = await ask(part);
    requestIds.push(answer.requestId);
    const table = tsvParts(answer.raw);
    if (table.rows.length !== part.length)
      throw new Error(
        `A part of ${String(part.length)} identifiers was answered with a table of ${String(table.rows.length)} rows.`,
      );
    head ??= [...table.provenance, table.header];
    part.forEach((id, k) => rowOf.set(id, table.rows[k] ?? ""));
  }
  const rows = identifiers.map((id) => {
    const row = rowOf.get(id);
    if (row === undefined) throw new Error(`No part answered ${id}.`);
    return row;
  });
  return { raw: `${[...(head ?? []), ...rows].join("\n")}\n`, requestIds };
}
