// What keeps the home's picture away, in the words of its caption: what answered, and what happens next, as it is
// planned (lib/recovery.ts). Its own module, so that the home's first code holds it without the picture's.
import { ApiError, UnreachableError, type AnyRequestError } from "../../api/client";
import { againWords, nextAskOf } from "../recovery";

/** What keeps the picture away, and what happens next. */
export function failureSentence(error: AnyRequestError): string {
  const what =
    error instanceof ApiError
      ? `the server answered ${String(error.status)} (${error.body.code})`
      : error instanceof UnreachableError
        ? error.offline
          ? "the browser is offline"
          : "no server answered"
        : "the server’s answer could not be read";
  const next = nextAskOf(error);
  return `The picture is not drawn: ${what}. ${next ? `It is ${againWords(next)}` : "Reload the page to ask again"}.`;
}
