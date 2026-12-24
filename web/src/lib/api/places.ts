// Where an endpoint stands in the API's reference: an address for each, made of its name in the document, which a
// request's own values can stand in (`/docs/api/reference/convert?identifier=SEPT2&from_release=93`).
import type { ApiRequest } from "./request.ts";

export const REFERENCE = "/docs/api/reference";

/** An endpoint's name in an address (`convert_batch` is `convert-batch`). */
export const slugOf = (operation: string) => operation.replaceAll("_", "-");

/** The endpoint of a request in the reference, its fields filled in with the request's values. */
export function referenceHref(request: ApiRequest): string {
  const values = new URLSearchParams(
    Object.entries(request.values).filter(([, value]: [string, string]) => value !== ""),
  ).toString();
  return `${REFERENCE}/${slugOf(request.operation)}${values ? `?${values}` : ""}`;
}
