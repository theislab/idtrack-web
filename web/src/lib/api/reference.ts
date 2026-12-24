// The API's reference as data: what scripts/docs.ts makes of the OpenAPI document (api/openapi.json) and the pages draw
// (/docs/api/reference, /docs/api/fields). Each schema stands once, by its name, and a page writes it out where a field first holds it.
import type { Field, Parameter } from "../openapi.ts";
import type { ApiRequest } from "./request.ts";

/** One form of an answer. */
export interface ReferenceAnswer {
  type: string;
  /** The schema of a JSON answer. */
  schema: string | null;
  /** What a table's cells hold, and its columns. */
  about: string;
  columns: { name: string; description: string }[];
}

export interface ReferenceEndpoint {
  slug: string;
  operation: string;
  method: string;
  path: string;
  /** The group it stands in. */
  group: string;
  /** What it does, in a few words. */
  title: string;
  description: string;
  parameters: Parameter[];
  /** What it takes as a body: the media types and the fields of the JSON one. */
  body: { types: string[]; schema: string | null } | null;
  answers: ReferenceAnswer[];
  /** Its own errors, those every endpoint can answer left out. */
  errors: { status: number; codes: string[] }[];
  /** The request whose answer is recorded. */
  request: ApiRequest;
}

export interface Reference {
  /** The base every address begins with. */
  base: string;
  groups: { group: string; title: string }[];
  endpoints: ReferenceEndpoint[];
  /** The fields of each schema, by its name. */
  schemas: Record<string, Field[]>;
  /** The errors every endpoint can answer. */
  common: { status: number; codes: string[] }[];
}

/** The recorded answers of an endpoint, each as its text was written, its white space aside. */
export interface RecordedAnswers {
  answers: { type: string; text: string; from: string }[];
}

/** An endpoint as the lists of the site name it (src/generated/endpoints.json). */
export interface EndpointName {
  slug: string;
  operation: string;
  method: string;
  path: string;
  title: string;
}

/** A path without the base every address begins with. */
export const shortPath = (path: string) => path.replace(/^\/api\/v\d+/, "") || "/";
