// What a page of the site shows, as the request of the API that answers the same: a conversion, a list, two lists, a name,
// a gene. Each is made from what the page itself asked, so that the code a reader takes along gives the answer in view.
// The names and paths of the endpoints are the document's (tests/apiCode.test.ts holds them to it).
import type { BatchRequest, JoinRequest } from "../../api/types";
import { asksFrom, type ConvertParameters } from "../convertParameters";
import type { ApiRequest } from "./request";

/** A request of a page, its lists given and whatever else the page knows. */
type Asked<Request, Lists extends keyof Request> = Pick<Request, Lists> & Partial<Request>;

type Values = Record<string, string | number | null | undefined>;

/** The values given, as an address writes them, in the order given; what is not given is left to the API's default. */
function typed(values: Values): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).flatMap(([name, value]) =>
      value === null || value === undefined || value === "" ? [] : [[name, String(value)]],
    ),
  );
}

const get = (operation: string, path: string, values: Values): ApiRequest => ({
  operation,
  method: "GET",
  path: `/api/v1/organisms/{organism}${path}`,
  values: typed(values),
  body: null,
});

/** One identifier converted, as the page of an answer holds it; null where the address asks nothing. */
export function conversionCall(organism: string, asked: ConvertParameters): ApiRequest | null {
  if (!asked.identifier || !asksFrom(asked.fromRelease) || typeof asked.toRelease === "string") return null;
  return get("convert", "/convert", {
    organism,
    identifier: asked.identifier,
    from_release: asked.fromRelease,
    to_release: asked.toRelease,
    to_database: asked.finalDatabase,
    from_database: asked.fromDatabase,
    inference: asked.inference ? null : "false",
  });
}

/** A list converted: sent as text, one name a line, and answered as a table with a row for each. */
export function listCall(organism: string, asked: Asked<BatchRequest, "identifiers">): ApiRequest {
  return {
    operation: "convert_batch",
    method: "POST",
    path: "/api/v1/organisms/{organism}/convert/batch",
    values: typed({
      organism,
      from_release: asked.from_release,
      to_release: asked.to_release,
      to_database: asked.to_database,
      from_database: asked.from_database,
      inference: asked.inference === false ? "false" : null,
      read_copies: asked.read_copies === false ? "false" : null,
      list_releases: asked.list_releases,
    }),
    body: { kind: "list", names: asked.identifiers },
  };
}

/** Two lists joined. */
export function joinCall(organism: string, asked: Asked<JoinRequest, "a" | "b">): ApiRequest {
  // What the request leaves out or sends as null is the API's default, but a list's release: null says "as today".
  const { a, b, from_release_a, from_release_b, counts_a, counts_b, to_release, to_database } = asked;
  const body = {
    a,
    b,
    ...(from_release_a === undefined ? {} : { from_release_a }),
    ...(from_release_b === undefined ? {} : { from_release_b }),
    ...(counts_a ? { counts_a } : {}),
    ...(counts_b ? { counts_b } : {}),
    ...(to_release === null || to_release === undefined ? {} : { to_release }),
    ...(to_database ? { to_database } : {}),
  };
  return {
    operation: "join",
    method: "POST",
    path: "/api/v1/organisms/{organism}/join",
    values: { organism },
    body: { kind: "json", text: JSON.stringify(body) },
  };
}
