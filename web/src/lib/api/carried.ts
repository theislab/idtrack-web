// The body of the request a reader last chose to change (components/api/ChangeRequest.tsx), kept while the site is open:
// an address has no room for a list, and the reference's form is to hold the list the reader came with.
import { referenceHref } from "./places";
import type { ApiBody, ApiRequest } from "./request";

let carried: { to: string; body: ApiBody } | null = null;

export function carryBody(request: ApiRequest): void {
  carried = request.body && { to: referenceHref(request), body: request.body };
}

/** The body carried to an address of the reference, or null: any other address of the same endpoint opens with its own. */
export function carriedBody(address: string): ApiBody | null {
  return carried?.to === address ? carried.body : null;
}
