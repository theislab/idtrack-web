// The fields of the API's reference in the order its pages draw them: an answer's schemas as a tree, each written out
// where the page first meets it, and the parameters, required first.
import type { Field, Parameter } from "../openapi";
import type { Reference, ReferenceEndpoint } from "./reference";

/** A place on the page where a schema's fields stand, and the name it goes by there. */
interface Place {
  id: string;
  name: string;
}

/** A schema's fields where they are written out, or the place where the page wrote them before. */
export type SchemaNode = { id: string; nodes: FieldNode[] } | { at: Place };

/** A field with the schemas it holds. */
export interface FieldNode {
  field: Field;
  held: SchemaNode[];
}

/** For each endpoint, the fields of each form of its answer (null for one that is no JSON). */
export type AnswerTrees = ReadonlyMap<string, (SchemaNode | null)[]>;

/** The fields of the answers of some endpoints, in the order a page draws them: each schema is written out where the
 *  page first meets it, and every other field that holds it leads there. */
export function answerTrees(reference: Reference, endpoints: readonly ReferenceEndpoint[]): AnswerTrees {
  const places = new Map<string, Place>();
  const nodeOf = (schema: string, name: string): SchemaNode => {
    const at = places.get(schema);
    if (at) return { at };
    const id = `schema-${schema}`;
    places.set(schema, { id, name });
    const nodes = (reference.schemas[schema] ?? []).map((field) => ({
      field,
      held: field.refs.filter((ref) => reference.schemas[ref]?.length).map((ref) => nodeOf(ref, field.name)),
    }));
    return { id, nodes };
  };
  return new Map(
    endpoints.map((e) => [e.slug, e.answers.map((a) => (a.schema === null ? null : nodeOf(a.schema, e.title)))]),
  );
}

/** The parameters in the order a request needs them. */
export const inOrder = (parameters: readonly Parameter[]): Parameter[] => [
  ...parameters.filter((p) => p.required),
  ...parameters.filter((p) => !p.required),
];

/** The fields a JSON body has beside the parameters of the same names. */
export function bodyFields(reference: Reference, endpoint: ReferenceEndpoint): Field[] {
  const names = new Set(endpoint.parameters.map((p) => p.name));
  return (reference.schemas[endpoint.body?.schema ?? ""] ?? []).filter((f) => !names.has(f.name));
}

/** Where the page of every endpoint said the rules of a parameter before: the endpoint that did, and the rules it did not
 *  say, which are this one's own. */
export interface SaidBefore {
  slug: string;
  title: string;
  own: string;
}

/** The parameters of the endpoints, in the page's order, whose rules one of the same name before them said, by endpoint
 *  and name (`convert-batch to_release`). A rule is a paragraph or an item of the parameter's text. */
export function saidBefore(reference: Reference): ReadonlyMap<string, SaidBefore> {
  const said = new Map<string, { slug: string; title: string; rules: Set<string> }>();
  const before = new Map<string, SaidBefore>();
  for (const e of reference.endpoints)
    for (const { name, description } of [...inOrder(e.parameters), ...bodyFields(reference, e)]) {
      const [, ...rules] = rulesOf(description);
      if (!rules.length) continue;
      const first = said.get(name);
      if (!first) {
        said.set(name, { slug: e.slug, title: e.title, rules: new Set(rules) });
        continue;
      }
      const own = rules.filter((rule) => !first.rules.has(rule));
      if (own.length < rules.length)
        before.set(`${e.slug} ${name}`, { slug: first.slug, title: first.title, own: own.join("\n") });
    }
  return before;
}

/** The sentences and the rules of a text of the document: its lines. */
const rulesOf = (text: string) => text.split(/\n+/);
