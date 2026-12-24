// What to do about a part of a list that failed: wait where it passes (lib/recovery.ts); ask for less where it is too
// much; ask again where it failed in itself; and stop only at what the server refuses.
import { ApiError, type AnyRequestError } from "../../api/client";
import { passes } from "../recovery";

export type Failure = "wait" | "smaller" | "again" | "refused";

/** What is too much for one request, or one identifier's search or form, which is found by halving and said on its row. */
const TOO_MUCH = new Set([
  "request_budget_exceeded",
  "response_too_large",
  "payload_too_large",
  "search_budget_exceeded",
  "invalid_identifier",
  "missing_value",
]);

export function failureOf(error: AnyRequestError): Failure {
  if (passes(error)) return "wait";
  if (!(error instanceof ApiError)) return "again";
  if (TOO_MUCH.has(error.body.code)) return "smaller";
  return error.status >= 500 ? "again" : "refused";
}
