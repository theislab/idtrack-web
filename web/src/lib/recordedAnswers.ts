// The recorded answers of the site's examples (lib/examples.ts): what a page draws before a visitor has asked, each as
// the server sent it when the example was checked (scripts/check_examples.py --record). Up to three files per organism, one
// of its identifiers, one of its first list and one of its two lists joined, loaded when a page draws them, and given for
// the graph they were recorded on only.
import { useEffect, useState } from "react";
import type {
  ConversionResult,
  DatingResponse,
  GenesNamedResponse,
  GraphDescription,
  JoinResponse,
} from "../api/types";
import { isCheckedGraph } from "./examples";

/** What is recorded of an organism: its examples of one identifier by their keys, and the answer of its first name. */
export interface Recorded {
  answers: Record<string, ConversionResult>;
  name: GenesNamedResponse;
}

/** What is recorded of an organism's first list: its dating, with the releases of each name, and its answers. */
export interface RecordedList {
  dating: DatingResponse;
  results: ConversionResult[];
}

type Files<T> = Record<string, () => Promise<T & { checked_on: string }>>;
const RECORDED = import.meta.glob<Recorded & { checked_on: string }>(
  ["../generated/example_answers/*.json", "!../generated/example_answers/*.*.json"],
  { import: "default" },
);
const LISTS = import.meta.glob<RecordedList & { checked_on: string }>("../generated/example_answers/*.list.json", {
  import: "default",
});

const PAIRS = import.meta.glob<JoinResponse & { checked_on: string }>("../generated/example_answers/*.pair.json", {
  import: "default",
});

type Graph = Pick<GraphDescription, "organism" | "content_digest">;

async function recordedIn<T>(files: Files<T>, file: string, graph: Graph): Promise<T | null> {
  const load = files[`../generated/example_answers/${file}.json`];
  if (!load || !isCheckedGraph(graph)) return null;
  const recorded = await load();
  return recorded.checked_on === graph.content_digest ? recorded : null;
}

/** What is recorded of a graph's examples (null: nothing is of this graph). */
export const recordedAnswers = (graph: Graph) => recordedIn(RECORDED, graph.organism, graph);
const recordedList = (graph: Graph) => recordedIn(LISTS, `${graph.organism}.list`, graph);
const recordedPair = (graph: Graph) => recordedIn(PAIRS, `${graph.organism}.pair`, graph);

/** What is recorded of the graph in view, once loaded: null while it loads, and where nothing is (`waiting` tells the
 *  two apart). A null graph loads nothing. */
function useRecorded<T>(
  graph: GraphDescription | null,
  load: (graph: Graph) => Promise<T | null>,
): { recorded: T | null; waiting: boolean } {
  const [loaded, setLoaded] = useState<{ of: string; recorded: T | null } | null>(null);
  const digest = graph?.content_digest ?? null;
  const organism = graph?.organism ?? null;
  useEffect(() => {
    if (digest === null || organism === null) return;
    let current = true;
    const keep = (recorded: T | null) => {
      if (current) setLoaded({ of: digest, recorded });
    };
    load({ organism, content_digest: digest }).then(keep, () => {
      keep(null);
    });
    return () => {
      current = false;
    };
  }, [organism, digest, load]);
  if (digest === null) return { recorded: null, waiting: false };
  return loaded?.of === digest ? { recorded: loaded.recorded, waiting: false } : { recorded: null, waiting: true };
}

/** The recorded answers of the examples of one identifier. */
export function useRecordedAnswers(graph: GraphDescription | null) {
  const { recorded, waiting } = useRecorded(graph, recordedAnswers);
  return { answers: recorded?.answers ?? null, waiting };
}

/** The recorded answer of the first example of a name. */
export function useRecordedName(graph: GraphDescription | null) {
  const { recorded, waiting } = useRecorded(graph, recordedAnswers);
  return { recorded: recorded?.name ?? null, waiting };
}

/** The recorded dating and answers of the first list (null: while they load, and where nothing is of this graph). */
export const useRecordedList = (graph: GraphDescription | null) => useRecorded(graph, recordedList).recorded;

/** The recorded join of the two lists (`waiting`: it loads). */
export const useRecordedPair = (graph: GraphDescription | null) => useRecorded(graph, recordedPair);
