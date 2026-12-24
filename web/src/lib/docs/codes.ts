// Where a code of the api's vocabulary stands in the documentation: "Every code" (src/docs/codes.md) has a section for
// each family and a row for each code; the codes a request is refused with stand in the API's reference. One rule names
// both places, for the tables that are made (scripts/docs/tables.ts) and for every link to a code.
import { REFERENCE } from "../api/places.ts";

const CODES = "/docs/codes";

/** What one code of a family is called: the first part of its row's place (`#note-contested`). */
const CALLED = {
  statuses: "status",
  routes: "route",
  changes: "change",
  decided_by: "decided-by",
  agreements: "agreement",
  origins: "origin",
  assembly_relations: "assemblies",
  statements: "statement",
  evidence_kinds: "evidence",
  place_classes: "place",
  notes: "note",
  note_tones: "tone",
  step_kinds: "step",
  step_reasons: "step-reason",
  candidate_fields: "candidate",
  match_steps: "match",
  match_prefixes: "match-prefix",
  reading_reasons: "reading",
  place_relations: "places",
  shared_identifier_rules: "shared-identifier",
  report_classes: "class",
  join_methods: "way",
  method_outcomes: "outcome",
  list_kinds: "file",
  release_date_sources: "dates",
  errors: "error",
  database_kinds: "database",
  identifier_kinds: "identifier",
  name_kinds: "name",
  certainties: "certainty",
  claims: "claim",
  text_forms: "form",
  allowances: "allowance",
  standard_columns: "batch-column",
} as const;

/** A family of codes, by its name in `GET /api/v1/vocabulary`. */
export type Family = keyof typeof CALLED;

export const isFamily = (name: string): name is Family => Object.hasOwn(CALLED, name);

/** The families of the codes a request is refused with. */
const REFUSALS: ReadonlySet<Family> = new Set(["errors", "allowances"]);

const spelt = (name: string) => name.replaceAll("_", "-");
const pageOf = (family: Family) => (REFUSALS.has(family) ? REFERENCE : CODES);

/** The place of a code's row on its page. `report`: the kind of report, for a class of its rows (`join`). */
export const rowOf = (family: Family, code: string, report?: string) =>
  [report, CALLED[family], spelt(code)].filter((part) => part !== undefined).join("-");

/** The address of a code: its row. */
export const codeHref = (family: Family, code: string, report?: string) =>
  `${pageOf(family)}#${rowOf(family, code, report)}`;

/** The address of a family: the section its codes stand in. `report`: the kind of report, for the classes of its rows. */
export const familyHref = (family: Family, report?: string) =>
  `${pageOf(family)}#${[spelt(family), report].filter((part) => part !== undefined).join("-")}`;

/** A family where a sentence of the api or of IDTrack names it: as the vocabulary does (`routes`,
 *  `report_classes.join`), with its address. */
export interface NamedFamily {
  family: Family;
  name: string;
  to: string;
}

/** The api names a family by its place in the vocabulary ("a key of `routes` of `GET /api/v1/vocabulary`"), IDTrack by
 *  the package's own table (`ROUTES`, `REPORT_CLASSES['join']`). A link says where a family stands, so the words that say
 *  it to a program go with the name. */
const TABLES = new Map<string, Family>([
  ...(Object.keys(CALLED) as Family[]).map((family) => [family.toUpperCase(), family] as const),
  ["NOTE_CODES", "notes"],
]);
const NAMED = new RegExp(
  "`([a-z_]+)(?:\\.([a-z]+))?` of `GET /api/v1/vocabulary`" +
    `|\`?(?:idtrack\\.report\\.)?\\b(${[...TABLES.keys()].join("|")})\\b(?:\\['([a-z]+)'\\])?\`?`,
  "g",
);

/** A sentence cut at the families it names. */
export function familiesIn(text: string): (string | NamedFamily)[] {
  const parts: (string | NamedFamily)[] = [];
  let from = 0;
  for (const found of text.matchAll(NAMED)) {
    const [written, key, kind, table, kindOfTable] = found;
    const family = key === undefined ? TABLES.get(table ?? "") : isFamily(key) ? key : undefined;
    if (family === undefined) continue;
    const report = kind ?? kindOfTable;
    parts.push(text.slice(from, found.index), {
      family,
      name: report === undefined ? family : `${family}.${report}`,
      to: familyHref(family, report),
    });
    from = found.index + written.length;
  }
  parts.push(text.slice(from));
  return parts.filter((part) => part !== "");
}
