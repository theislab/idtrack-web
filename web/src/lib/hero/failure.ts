// What keeps the home's picture away, in the words of its caption's line: the endpoint that failed, what answered,
// and what happens next, as the read's own plan says it (lib/useRequest.ts: the one recovery rule of every read).
// Its own module, so that the home's first chunk holds it without the pictures' code.
import { ApiError, TimeoutError, UnreachableError, type AnyRequestError } from "../../api/client";
import { nextAskOf, nextAskWords, type NextAsk } from "../useRequest";

/** What failed, in the caption's words: the endpoint, what answered (the api, a gateway, nothing), and what happens
 *  next (`plan`: the read's own, by default). */
export function failureWords(endpoint: string, error: AnyRequestError, plan: NextAsk = nextAskOf(error)): string {
  const next = nextAskWords(plan);
  if (error instanceof ApiError) return `${endpoint} answered ${String(error.status)} ${error.body.code}; ${next}.`;
  if (error instanceof UnreachableError) {
    if (error.offline) return `the browser is offline; ${endpoint} ${next.replace(/^it /, "")}.`;
    if (error.status !== null) return `${endpoint}: a gateway answered ${String(error.status)}; ${next}.`;
    return `${endpoint}: no answer; ${next}.`;
  }
  if (error instanceof TimeoutError) return `${endpoint} did not answer in time; reload the page to ask again.`;
  return `the answer of ${endpoint} is not of the form its document gives; reload the page to ask again.`;
}
