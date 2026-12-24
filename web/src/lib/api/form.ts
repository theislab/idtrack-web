// The form of an endpoint in the reference: the request it opens with (the one its answer was recorded for, or the
// address's fields) and the same list as text or as JSON.
import { exampleOrganism, type PlainExample } from "../examples";
import type { Field } from "../openapi";
import type { ReferenceEndpoint } from "./reference";
import { laidOut, parsed, RECORDED, type ApiBody, type ApiRequest } from "./request";

/** The organism a form asks: the address's, else the recorded one, else (a server without it) the first with examples. */
export function organismOf(asked: string | null, held: readonly string[]): string {
  if (asked) return asked;
  return held.length === 0 || held.includes(RECORDED) ? RECORDED : exampleOrganism(held);
}

/** The recorded request put to another organism: a name and a gene of its own, the rest left to the API. */
function inOrganism(endpoint: ReferenceEndpoint, organism: string, plain: PlainExample | null): ApiRequest {
  const { identifier, gene } = plain ?? { identifier: "", gene: "" };
  const own: Record<string, string> = { organism, identifier, name: identifier, gene };
  const recorded = endpoint.request;
  const values = Object.fromEntries(
    endpoint.parameters.flatMap((p) => (p.required ? [[p.name, own[p.name] ?? ""]] : [])),
  );
  const body: ApiBody | null =
    recorded.body?.kind === "list"
      ? { kind: "list", names: [identifier, gene] }
      : recorded.body && { kind: "json", text: JSON.stringify({ a: [identifier], b: [gene] }) };
  return { ...recorded, values, body };
}

/** The request a form opens with. The address's fields stand in it alone; without any, the recorded request does. */
export function openedWith(
  endpoint: ReferenceEndpoint,
  organism: string,
  plain: PlainExample | null,
  address: URLSearchParams,
  carried: ApiBody | null,
): ApiRequest {
  const base =
    organism === RECORDED || !endpoint.parameters.some((p) => p.name === "organism")
      ? endpoint.request
      : inOrganism(endpoint, organism, plain);
  const given = endpoint.parameters.flatMap((p) => {
    const value = p.name === "organism" ? null : address.get(p.name);
    return value ? [[p.name, value] as const] : [];
  });
  const values = given.length || carried ? { ...pathOnly(base), ...Object.fromEntries(given) } : base.values;
  const body = carried ?? base.body;
  return { ...base, values, body: body?.kind === "json" ? { ...body, text: laidOut(body.text) } : body };
}

const pathOnly = (request: ApiRequest) =>
  Object.fromEntries(Object.entries(request.values).filter(([name]) => request.path.includes(`{${name}}`)));

/** The request a form's fields make: a list without its empty lines, a JSON body on one line. */
export function requestOf(form: ApiRequest): ApiRequest {
  const { body } = form;
  if (!body) return form;
  if (body.kind === "list") return { ...form, body: { ...body, names: body.names.filter((name) => name.trim()) } };
  const value = parsed(body.text);
  return value === undefined ? form : { ...form, body: { ...body, text: JSON.stringify(value) } };
}

/** A value of the query as the JSON body holds it, by the field's type. */
function asJsonValue(field: Field, value: string): unknown {
  if (/\bboolean\b/.test(field.type) && /^(?:true|false)$/.test(value)) return value === "true";
  return /\binteger\b/.test(field.type) && /^\d+$/.test(value) ? Number(value) : value;
}

/** A request that sends its list as text, as the same request with a JSON body: the arguments the body takes move into
 *  it. */
export function withJsonBody(request: ApiRequest, fields: readonly Field[]): ApiRequest {
  if (request.body?.kind !== "list") return request;
  const inBody = fields.filter((f) => request.values[f.name] && !request.path.includes(`{${f.name}}`));
  const body = {
    identifiers: request.body.names,
    ...Object.fromEntries(inBody.map((f) => [f.name, asJsonValue(f, request.values[f.name] ?? "")])),
  };
  const values = Object.fromEntries(
    Object.entries(request.values).filter(([name]) => !inBody.some((f) => f.name === name)),
  );
  return { ...request, values, body: { kind: "json", text: JSON.stringify(body) } };
}
