// What the api's codes mean, as the api serves them (`/vocabulary`): IDTrack's own tables, each code with IDTrack's
// meaning and title (statuses, routes, changes, what decided an answer, agreements and origins, kinds of statement and
// of evidence, places, notes with their tones, steps of a path, match steps and prefixes, other readings, the rules of
// shared identifiers, the columns of a table, the classes of its reports), and the api's tables of its own codes
// (errors, allowances, kinds of database). Nothing here writes a meaning or a title: a code the api does not give is
// shown as the code spaced, and the page says so. Every word a page shows for a code of IDTrack is its title, read
// here by one function (`titleOf`).
import type { VocabularyResponse } from "../api/types";

/** A code of one of the api's tables: its meaning (null: none given) and its title (a few words for a page). */
export interface Term {
  meaning: string | null;
  title: string;
}

/** The tables of codes the api serves, each a map from code to its term, in the api's order. */
export type TermTable =
  | "statuses"
  | "routes"
  | "changes"
  | "decidedBy"
  | "agreements"
  | "origins"
  | "assemblyRelations"
  | "statements"
  | "evidenceKinds"
  | "placeClasses"
  | "notes"
  | "noteTones"
  | "stepKinds"
  | "stepReasons"
  | "candidateFields"
  | "matchSteps"
  | "matchPrefixes"
  | "readingReasons"
  | "placeRelations"
  | "sharedIdentifierRules"
  | "standardColumns"
  | "joinMethods"
  | "methodOutcomes"
  | "listKinds"
  | "databaseKinds"
  | "allowances";

/** Where the api's vocabulary stands: still being read (the page says nothing yet), read, or not read (the page says
 *  so: every code is shown as itself, spaced). */
type VocabularyState = "loading" | "done" | "failed";

export interface Vocabulary extends Record<TermTable, Map<string, Term>> {
  /** Whether the api's `/vocabulary` is read: only "failed" is said as a failure; while it is read, nothing is said. */
  state: VocabularyState;
  /** The statuses whose best candidates answer in the database asked (the api's reading). */
  answeringStatuses: Set<string>;
  /** Each note code: its tone, whether it says why a result has no target or answers another question, and the
   *  addresses of the sections of IDTrack's limitations it falls under. */
  noteFacts: Map<string, { tone: string; explainsStatus: boolean; limitations: string[] }>;
  /** Each kind of evidence, the strongest first: its statement, origin, the route it gives and the step that shows it. */
  evidenceFacts: Map<string, { statement: string; origin: string; route: string; step: string | null }>;
  /** The rules of a link through a shared identifier that take it (the others refuse it). */
  takenRules: Set<string>;
  /** The classes of the rows of each of IDTrack's reports (`join`, `crosswalk`, ...). */
  reportClasses: Map<string, Map<string, Term>>;
  /** Each error code: its status, its words, whether a retry can succeed, whether its refusal sends `Retry-After`,
   *  and how a client goes on after it (`retry`, the API's words). */
  errors: Map<
    string,
    { status: number; title: string; meaning: string; retryable: boolean; retryAfter: boolean; retry: string }
  >;
}

const TABLES: Record<TermTable, keyof VocabularyResponse> = {
  statuses: "statuses",
  routes: "routes",
  changes: "changes",
  decidedBy: "decided_by",
  agreements: "agreements",
  origins: "origins",
  assemblyRelations: "assembly_relations",
  statements: "statements",
  evidenceKinds: "evidence_kinds",
  placeClasses: "place_classes",
  notes: "notes",
  noteTones: "note_tones",
  stepKinds: "step_kinds",
  stepReasons: "step_reasons",
  candidateFields: "candidate_fields",
  matchSteps: "match_steps",
  matchPrefixes: "match_prefixes",
  readingReasons: "reading_reasons",
  placeRelations: "place_relations",
  sharedIdentifierRules: "shared_identifier_rules",
  standardColumns: "standard_columns",
  joinMethods: "join_methods",
  methodOutcomes: "method_outcomes",
  listKinds: "list_kinds",
  databaseKinds: "database_kinds",
  allowances: "allowances",
};

const emptyTables = () =>
  Object.fromEntries(Object.keys(TABLES).map((t) => [t, new Map<string, Term>()])) as Record<
    TermTable,
    Map<string, Term>
  >;

/** The vocabulary while the api's answer is still being read: every table empty, nothing said of a failure. */
export const NO_VOCABULARY: Vocabulary = {
  state: "loading",
  ...emptyTables(),
  answeringStatuses: new Set(),
  noteFacts: new Map(),
  evidenceFacts: new Map(),
  takenRules: new Set(),
  reportClasses: new Map(),
  errors: new Map(),
};

/** The vocabulary when the api did not give it: every table empty, and the page says that the codes stand alone. */
export const FAILED_VOCABULARY: Vocabulary = { ...NO_VOCABULARY, state: "failed" };

interface Entry {
  code: string;
  meaning: string | null;
  title: string;
}
const terms = (list: readonly Entry[]) =>
  new Map<string, Term>(list.map((t) => [t.code, { meaning: t.meaning, title: t.title }]));

export function readVocabulary(data: VocabularyResponse): Vocabulary {
  // A table the answer does not hold (an answer recorded before the api served it) is read as empty: its codes are
  // shown spaced, as every code is where the vocabulary is not read.
  const tables = Object.fromEntries(
    Object.entries(TABLES).map(([table, key]) => [table, terms((data[key] as readonly Entry[] | undefined) ?? [])]),
  ) as Record<TermTable, Map<string, Term>>;
  return {
    state: "done",
    ...tables,
    answeringStatuses: new Set(data.statuses.filter((t) => t.answers_requested_database).map((t) => t.code)),
    noteFacts: new Map(
      data.notes.map((t) => [t.code, { tone: t.tone, explainsStatus: t.explains_status, limitations: t.limitations }]),
    ),
    evidenceFacts: new Map(
      data.evidence_kinds.map((t) => [
        t.code,
        { statement: t.statement, origin: t.origin, route: t.route, step: t.step },
      ]),
    ),
    takenRules: new Set(data.shared_identifier_rules.filter((t) => t.taken).map((t) => t.code)),
    reportClasses: new Map(Object.entries(data.report_classes).map(([report, list]) => [report, terms(list)])),
    errors: new Map(
      data.errors.map((t) => [
        t.code,
        {
          status: t.status,
          title: t.title,
          meaning: t.meaning,
          retryable: t.retryable,
          retryAfter: t.retry_after,
          retry: t.retry,
        },
      ]),
    ),
  };
}

/** A code spaced (`new_version` -> `new version`): what a code reads as where its table gives no title. */
export function spaced(code: string): string {
  return code.replace(/_/g, " ");
}

/** The words a page shows for a code of one of the api's tables: its title there, or the code spaced where the table
 *  does not hold it (the api's vocabulary not read, or a code it does not know). The one place a title is read. */
export function titleOf(vocabulary: Vocabulary, table: TermTable, code: string): string {
  return vocabulary[table].get(code)?.title ?? spaced(code);
}

/** The meaning of a code of one of the api's tables, or null where the table does not give one. */
export function meaningOf(vocabulary: Vocabulary, table: TermTable, code: string): string | null {
  return vocabulary[table].get(code)?.meaning ?? null;
}

/** A title as the first words of a line (`no target` -> `No target`). */
export function capitalized(title: string): string {
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** One part of a match (`unicode:synonym:exact` -> its prefixes, then its step), each with the api's meaning. */
export interface MatchPart {
  code: string;
  role: "prefix" | "step";
  meaning: string | null;
}

/** A match read into its parts as idtrack writes it: the prefixes that apply, each followed by `:`, then the step. */
export function matchParts(vocabulary: Vocabulary, match: string): MatchPart[] {
  const parts = match.split(":");
  const step = parts.pop() ?? "";
  return [
    ...parts.map((code) => ({ code, role: "prefix" as const, meaning: meaningOf(vocabulary, "matchPrefixes", code) })),
    { code: step, role: "step" as const, meaning: meaningOf(vocabulary, "matchSteps", step) },
  ];
}
