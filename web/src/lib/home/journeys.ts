// The journeys of the Convert page's first figure, as the server's showcase of the graph holds them
// (`GET /organisms/{organism}/showcase`: each a query as /convert takes it and its answer, computed once when the server
// started). Nothing about their answers is written here: the figure draws what the server returns, and its caption
// counts what it drew. The identifiers are chosen per graph in the api's data (api/idtrack_web_api/showcase_data/);
// consecutive journeys with the same parameters (the release read at, the release asked, the database asked) form one
// set, named in the figure by those parameters.
import type { ConversionResult, ShowcaseResponse } from "../../api/types";
import { titleOf, type Vocabulary } from "../vocabulary";
import { plural } from "../numbers";
import { isEnsembl } from "../databases";
import { journeyModel, stableRuns, type JourneyModel } from "./journeyModel";
import { rangeText } from "../values";

interface JourneyParameters {
  from: number | null;
  to: number | null;
  db: string | null;
}

export interface Journey {
  /** The set it belongs to (its index in the figure's sets). */
  set: number;
  identifier: string;
  result: ConversionResult | null;
  /** The api's refusal of this conversion when the server started, in its own words (else null). */
  error: { code: string; message: string } | null;
  model: JourneyModel | null;
  /** The other journeys of its set drawn as its row: of the same shape (`shapeOf`), so the figure draws one row with
   *  their count (absent: none). */
  alike?: Journey[];
  /** The journey of the same lineage walked the other way in time, drawn as this row (`mirroredSets`; absent: none). */
  mirror?: Journey;
}

export interface JourneySet extends JourneyParameters {
  journeys: Journey[];
}

const sameParameters = (a: JourneyParameters, b: JourneyParameters) =>
  a.from === b.from && a.to === b.to && a.db === b.db;

/** The showcase's journeys in sets of consecutive equal parameters, each with its model when it has a path to draw. */
export function journeySets(showcase: ShowcaseResponse): JourneySet[] {
  const sets: JourneySet[] = [];
  for (const item of showcase.journeys) {
    const q = item.query;
    const parameters = { from: q.from_release ?? null, to: q.to_release ?? null, db: q.to_database ?? null };
    let set = sets[sets.length - 1];
    if (!set || !sameParameters(set, parameters)) {
      set = { ...parameters, journeys: [] };
      sets.push(set);
    }
    set.journeys.push({
      set: sets.length - 1,
      identifier: q.identifier,
      result: item.result ?? null,
      error: item.error ? { code: item.error.code, message: item.error.message } : null,
      model: item.result ? journeyModel(item.result) : null,
    });
  }
  return sets;
}

/** What a journey's row draws, as a key: its releases read and answered, its direction, where it is read and answered
 *  (Ensembl or another database), each step's mark and release (a split or merge apart), and its stable ids' count.
 *  Two journeys of one key draw the same row; null for a journey without a path to draw. */
export function shapeOf(j: Journey): string | null {
  const m = j.model;
  if (!m) return null;
  const r = m.result;
  const external = (d: string | null) => (d !== null && !isEnsembl(d) ? "x" : "e");
  const marks = m.marks.map((mk) => `${mk.kind}@${mk.at}${mk.step.splits || mk.step.merges ? "*" : ""}`).join(",");
  const read = r.from_databases.some((d) => !isEnsembl(d)) ? "x" : "e";
  return `${r.read_at ? rangeText(r.read_at) : ""}>${r.to_release}|${read}${external(r.final_database)}|${stableRuns(m).length}|${marks}`;
}

/** Each set with its journeys of one shape drawn as one row: the first of them (the most convoluted, in the set's
 *  order) holds the others in `alike`. */
export function alikeSets<T extends JourneySet>(sets: readonly T[]): T[] {
  return sets.map((set) => {
    const first = new Map<string, Journey>();
    const journeys: Journey[] = [];
    for (const j of set.journeys) {
      const key = shapeOf(j);
      const held = key === null ? undefined : first.get(key);
      if (held) {
        held.alike = [...(held.alike ?? []), j];
        continue;
      }
      const row = { ...j, alike: [] };
      if (key !== null) first.set(key, row);
      journeys.push(row);
    }
    return { ...set, journeys: journeys.map((j) => (j.alike?.length ? j : { ...j, alike: undefined })) };
  });
}

/** The stable ids a journey's best path passes through, as one key whatever the order (null: no path drawn). */
function lineageKey(j: Journey): string | null {
  const m = j.model;
  return m ? [...new Set(stableRuns(m).map((r) => r.id))].sort().join(",") : null;
}

/** One lineage read from its two ends is one row: where a journey's best path passes through the same stable ids as
 *  an earlier row's, and walks the other way in time (one forward, one back), it is drawn as that row (its `mirror`)
 *  and leaves its own set; a set left empty is left out, each journey's `set` renumbered. Journeys through the same
 *  ids walked the same way stay apart: their shapes differ (or `alikeSets` has joined them). */
export function mirroredSets<T extends JourneySet>(sets: readonly T[]): T[] {
  const rows = new Map<string, Journey>();
  const kept = sets.map((set) => ({
    ...set,
    journeys: set.journeys.filter((j) => {
      const key = lineageKey(j);
      if (key === null || !j.model) return true;
      const way = j.model.backward ? "back" : "forward";
      const other = rows.get(`${key}|${way === "back" ? "forward" : "back"}`);
      if (other && !other.mirror) {
        other.mirror = j;
        return false;
      }
      if (!rows.has(`${key}|${way}`)) rows.set(`${key}|${way}`, j);
      return true;
    }),
  }));
  return kept
    .filter((set) => set.journeys.length > 0)
    .map((set, s) => ({ ...set, journeys: set.journeys.map((j) => ({ ...j, set: s })) }));
}

/** How many journeys the rows stand for (each row its journey, those of its shape, its mirror and those of the
 *  mirror's shape). */
export function journeysIn(list: readonly Journey[]): number {
  return list.reduce((t, j) => t + 1 + (j.alike?.length ?? 0) + (j.mirror ? 1 + (j.mirror.alike?.length ?? 0) : 0), 0);
}

/** What a row stands for beside its own journey, in words: where it holds journeys of its shape or of its mirror's
 *  shape, every journey it stands for ("4 journeys": its own, its mirror and those of their shapes), and one lineage
 *  read from its two ends ("read both ways"). */
export function rowCountWords(j: Journey): string | null {
  const alike = (j.alike?.length ?? 0) + (j.mirror?.alike?.length ?? 0);
  const parts = [...(alike ? [`${String(journeysIn([j]))} journeys`] : []), ...(j.mirror ? ["read both ways"] : [])];
  return parts.length ? parts.join(" · ") : null;
}

/** How many journeys a figure draws, of how many: the one count its caption and its accessible name both say. */
export interface JourneysCount {
  /** Every journey the showcase holds. */
  all: number;
  /** Those the filter keeps (all, unfiltered). */
  kept: number;
  /** Those drawn, where fewer than kept (else null). */
  drawn: number | null;
  /** The rows they take (journeys of one shape, and one lineage read both ways, share a row). */
  rows: number;
  filtered: boolean;
}

/** The count's words, before "journeys of the … graph": "14 of the 32", "5 of the 10 kept", "The 32", "The 10 kept of
 *  the 32". */
export function journeysCountWords(c: JourneysCount): string {
  if (c.drawn !== null) return `${String(c.drawn)} of the ${c.filtered ? `${String(c.kept)} kept` : String(c.all)}`;
  return c.filtered ? `The ${String(c.kept)} kept of the ${String(c.all)}` : `The ${String(c.all)}`;
}

/** The rows the journeys drawn take, where fewer than the journeys (", in 12 rows"), else nothing. */
export function journeysRowsWords(c: JourneysCount): string {
  const journeys = c.drawn ?? c.kept;
  return c.rows < journeys ? `, in ${plural(c.rows, "row")}` : "";
}

/** Every journey of the figure, in the order of its rows. */
export function journeyList(sets: readonly JourneySet[]): Journey[] {
  return sets.flatMap((s) => s.journeys);
}

/** How a set's journeys are read: the external databases any of them is read in (in the order the answers give
 *  them), whether every journey is read in each of those (`every`), and whether some are read as Ensembl ids while
 *  others are read in an external database (`mixed`). The set's words name them by this (`setWords`): "Ensembl ids"
 *  only where every journey is read as an Ensembl id. */
export interface SetReading {
  databases: string[];
  every: boolean;
  mixed: boolean;
}

export function setReading(set: JourneySet): SetReading {
  const read = set.journeys
    .flatMap((j) => [j, ...(j.alike ?? [])])
    .flatMap((j) => (j.result ? [j.result.from_databases.filter((d) => !isEnsembl(d))] : []));
  const databases = [...new Set(read.flat())];
  return {
    databases,
    every: read.every((r) => databases.every((d) => r.includes(d))),
    mixed: databases.length > 0 && read.some((r) => r.length === 0),
  };
}

/** The bridges a journey's best answer passes through: each id two genes carry, with its databases. */
export function bridgesOf(j: Journey): { id: string; databases: string[] }[] {
  return (j.model?.marks ?? [])
    .filter((m) => m.step.reason === "shared_identifier_out")
    .map((m) => ({ id: m.step.target, databases: m.step.databases.filter((d) => !isEnsembl(d)) }));
}

/** The warnings of a journey's answer (IDTrack's notes of tone `warning`), by their titles. */
export function alertsOf(j: Journey, vocabulary: Vocabulary): string[] {
  return (j.result?.notes ?? []).filter((n) => n.tone === "warning").map((n) => titleOf(vocabulary, "notes", n.code));
}

/** What a journey's words add after its steps: every warning of its answer by its title, each as a clause, the one of
 *  a shared identifier with the ids the best answer passes through ("; <title> (ENSG…)"), so that a warning stands
 *  wherever the journey is told. */
export function journeyClauses(j: Journey, vocabulary: Vocabulary): string {
  const ids = bridgesOf(j).map((b) => b.id);
  return (j.result?.notes ?? [])
    .filter((n) => n.tone === "warning")
    .map((n) => {
      const title = titleOf(vocabulary, "notes", n.code);
      return `; ${n.code === "shared_identifier" && ids.length ? `${title} (${ids.join(", ")})` : title}`;
    })
    .join("");
}
