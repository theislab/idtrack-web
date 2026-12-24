// The API's reference made from the OpenAPI document (api/openapi.json, the one the server serves): its endpoints and
// schemas (src/generated/reference.json), the recorded answers of each endpoint (src/generated/recorded/), and the names
// of the endpoints alone, for the routes and the search (src/generated/endpoints.json).
import type { EndpointName, RecordedAnswers, Reference, ReferenceEndpoint } from "../../src/lib/api/reference.ts";
import { slugOf } from "../../src/lib/api/places.ts";
import { typeset } from "../../src/lib/typeset.ts";
import type { ApiRequest } from "../../src/lib/api/request.ts";
import { indentJson, rawValueAt } from "../../src/lib/jsonView.ts";
import { endpoints, fieldsOf, grouped, schemasOf, type Endpoint, type OpenApiDocument } from "../../src/lib/openapi.ts";

type Errors = ReferenceEndpoint["errors"];

/** What an endpoint does, from its summary: the words before its first colon, comma or bracket. */
const titleOf = (summary: string) => typeset((/^[^:,(]+/.exec(summary)?.[0] ?? summary).trim());

const errorsOf = (endpoint: Endpoint): Errors =>
  endpoint.answers.flatMap((a) => (a.codes.length ? [{ status: Number(a.status), codes: a.codes }] : []));

/** The errors all of the endpoints share, and those left to each. */
function shared(all: Errors[]): { common: Errors; own: Errors[] } {
  const everywhere = (code: string) => all.every((errors) => errors.some((e) => e.codes.includes(code)));
  const kept = (errors: Errors, keep: (code: string) => boolean) =>
    errors.map((e) => ({ ...e, codes: e.codes.filter(keep) })).filter((e) => e.codes.length);
  return { common: kept(all[0] ?? [], everywhere), own: all.map((errors) => kept(errors, (c) => !everywhere(c))) };
}

const typed = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** The request an endpoint's answer was recorded for; one that sends a list as its only body field sends it as text. */
function recordedRequest(endpoint: Endpoint, types: readonly string[]): ApiRequest {
  const values = Object.fromEntries(
    endpoint.parameters.flatMap((p) => (p.example === undefined ? [] : [[p.name, typed(p.example)]])),
  );
  const missing = endpoint.parameters.filter((p) => p.required && values[p.name] === undefined);
  if (missing.length) throw new Error(`${endpoint.key} records no value of ${missing.map((p) => p.name).join(", ")}`);
  const sent = endpoint.body?.example as Record<string, unknown> | undefined;
  const names = sent?.["identifiers"];
  const asList = types.includes("text/plain") && Array.isArray(names) && Object.keys(sent ?? {}).length === 1;
  return {
    operation: endpoint.operationId ?? "",
    method: endpoint.method,
    path: endpoint.path,
    values,
    body: asList
      ? { kind: "list", names: names.map(String) }
      : sent
        ? { kind: "json", text: JSON.stringify(sent) }
        : null,
  };
}

/** A JSON text without the white space between its values, each of them as written. */
function compact(raw: string): string {
  const tokens = indentJson(raw);
  if (!tokens) throw new Error("a recorded answer is no JSON");
  return tokens
    .filter((t) => t.kind !== "space")
    .map((t) => (t.kind === "punctuation" ? t.text.trim() : t.text))
    .join("");
}

/** The recorded answers of an endpoint, read from the document's own text so that every number keeps its digits. */
function recordedAnswers(endpoint: Endpoint, raw: string): RecordedAnswers {
  const success = endpoint.answers.find((a) => a.status === "200");
  return {
    answers: (success?.media ?? []).flatMap((m) => {
      if (!m.recorded) return [];
      const place = ["paths", endpoint.path, endpoint.method.toLowerCase(), "responses", "200", "content", m.type];
      const text = rawValueAt(raw, [...place, "example"]);
      if (text === null) throw new Error(`${endpoint.key}: no recorded answer of ${m.type}`);
      const json = m.type === "application/json";
      return [{ type: m.type, text: json ? compact(text) : (JSON.parse(text) as string), from: m.recordedFrom }];
    }),
  };
}

/** The reference, the recorded answers by endpoint and the endpoints' names, from the document's text. */
export function referenceOf(raw: string): {
  reference: Reference;
  recorded: Record<string, RecordedAnswers>;
  names: EndpointName[];
} {
  const document = JSON.parse(raw) as OpenApiDocument;
  const groups = grouped(endpoints(document));
  const list = groups.flatMap((g) => g.endpoints);
  const { common, own } = shared(list.map(errorsOf));
  const all = list.map((e, i): ReferenceEndpoint => {
    const operation = e.operationId ?? "";
    const types = Object.keys(document.paths?.[e.path]?.[e.method.toLowerCase()]?.requestBody?.content ?? {});
    return {
      slug: slugOf(operation),
      operation,
      method: e.method,
      path: e.path,
      group: e.tag,
      title: titleOf(e.summary),
      description: e.description,
      parameters: e.parameters,
      body: e.body ? { types, schema: e.body.schema } : null,
      answers: (e.answers.find((a) => a.status === "200")?.media ?? []).map((m) => ({
        type: m.type,
        schema: m.schema,
        // The columns follow as a table of their own.
        about: m.description.split(" The columns, in order")[0] ?? "",
        columns: m.columns,
      })),
      errors: own[i] ?? [],
      request: recordedRequest(e, types),
    };
  });
  return {
    reference: {
      base: /^\/api\/v\d+/.exec(all[0]?.path ?? "")?.[0] ?? "",
      groups: groups.map((g) => ({ group: g.tag, title: g.title })),
      endpoints: all,
      schemas: Object.fromEntries(schemasOf(document, list).map((name) => [name, fieldsOf(document, name)])),
      common,
    },
    recorded: Object.fromEntries(list.map((e, i) => [all[i]?.slug ?? "", recordedAnswers(e, raw)])),
    names: all.map(({ slug, operation, method, path, title }) => ({ slug, operation, method, path, title })),
  };
}
