// The history of an answer (lib/hero/histories.ts), read from the api's explained path by the reading every drawing of
// an answer is made from (lib/life/model.ts). For the script that writes the home's histories, and for the test that
// asks a server for them again; the page reads the file.
import type { ConversionResult } from "../../api/types";
import { lifeOfAnswer, type LifeLane, type LinkKind } from "../life/model";
import type { By, Form, History, Lane } from "./histories";

const BY: Record<LinkKind, By> = {
  recorded: "recorded",
  transcripts: "transcripts",
  place: "inferred",
  shared: "inferred",
};

/** The names of a lane over the path, one at a time: a gene keeps its name as long as a database gives it. Read from
 *  the identifier asked where that is one of them at the start, else back from the last. */
function namesOf(lane: LifeLane, asked: string, from: number, to: number, last: string | null): Lane["names"] {
  const runs = lane.names.filter((n) => !n.synonym && n.named.length);
  const at = (release: number) =>
    runs.filter((n) => n.named.some(([a, b]) => a <= release && release <= b)).map((n) => n.name);
  const releases = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const begins = at(from).some((name) => name.toUpperCase() === asked.toUpperCase());
  let held = begins ? asked : last;
  const each = (begins ? releases : releases.reverse()).map((release): [number, string] | null => {
    const names = at(release);
    held = names.find((name) => name.toUpperCase() === held?.toUpperCase()) ?? names[0] ?? held;
    return held === null ? null : [release, held];
  });
  const inOrder = each.filter((e) => e !== null).sort((a, b) => a[0] - b[0]);
  return inOrder.filter(([, name], i) => i === 0 || name !== inOrder[i - 1]?.[1]);
}

/** The history of an answer to an identifier of a kind; null where the api explained no path. */
export function historyOf(result: ConversionResult, form: Form): History | null {
  const life = lifeOfAnswer(result);
  if (!life?.read) return null;
  const symbols = new Map(result.candidates.map((c) => [c.gene.replace(/\.\d+$/, ""), c.symbol ?? null]));
  const { release } = life.read;
  const lanes = life.lanes
    .filter((lane) => lane.role === "path")
    .map((lane): Lane => {
      const last = lane.active.at(-1)?.[1] ?? release;
      const [from, to] = lane.followed.length
        ? [Math.min(...lane.followed.map((f) => f.from)), Math.max(...lane.followed.map((f) => f.to))]
        : [lane.read ?? release, last];
      const by = lane.followed.some((f) => f.by === "recorded") || !lane.followed.length ? "recorded" : "other";
      const versions = lane.versions
        .flatMap((v) => v.active.map(([a, b]) => [a, b, v.version] as const))
        .filter(([, b]) => b >= from)
        .sort((a, b) => a[0] - b[0])
        .map(([a, , version]) => [Math.max(a, from), version] as const);
      return {
        gene: lane.gene,
        from,
        to,
        by: by === "recorded" ? by : lane.followed.some((f) => f.by === "place") ? "inferred" : "transcripts",
        answer: lane.ends.length > 0,
        versions: versions.filter(([a], i) => a <= to && versions[i + 1]?.[0] !== a),
        names: namesOf(lane, result.query_id.trim(), from, to, symbols.get(lane.gene) ?? null),
      };
    });
  return {
    identifier: result.query_id.trim(),
    form,
    release,
    lanes,
    turns: life.links.map((link) => ({
      from: link.from,
      to: link.to,
      left: link.left,
      entered: link.entered,
      by: BY[link.kind],
      split: link.splits > 0,
      merged: link.merges > 0,
    })),
  };
}
