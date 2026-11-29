// The hero's one more ask. The home's picture holds no control (its only controls are its two actions), so a failure
// that every other page leaves to a "Try again" (a server's fault, 500 and up without a wait it names, or an answer of
// another form than its document gives) is asked once more by itself after 10 s, on the hero only, and its caption
// says so ("it is asked again in 10 s"); a second failure of the same request keeps "reload the page to ask again". A
// failure the read asks again by itself (lib/useRequest.ts: no server, a wait it names) keeps the read's own plan.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, UnexpectedAnswerError, type AnyRequestError } from "../../api/client";
import { nextAskOf, type NextAsk, type RequestState } from "../useRequest";

/** The wait before the hero asks once more (s). */
export const HERO_RETRY_SECONDS = 10;

/** Whether a failure is one the hero asks once more: a server's fault or an answer of another form. */
export function heroRetries(error: AnyRequestError): boolean {
  return (error instanceof ApiError && error.status >= 500) || error instanceof UnexpectedAnswerError;
}

/** A request of the hero's picture: its endpoint as the caption names it, its state, and how to ask it again. */
export interface HeroPart {
  endpoint: string;
  state: RequestState<unknown>;
  retry: () => void;
}

/** The plan the hero gave each failure it met (what its caption says will happen next), read once a failure. */
const plans = new WeakMap<AnyRequestError, NextAsk>();

/** The plan of each failure of the hero's requests, and the one more ask of each request whose failure the read
 *  leaves to the person, the first time only (`asked` by endpoint, for the hero's life). */
export function useHeroRetry(parts: readonly HeroPart[]): (error: AnyRequestError) => NextAsk {
  const [asked] = useState(() => new Set<string>());
  const planFor = (endpoint: string, error: AnyRequestError): NextAsk => {
    const known = plans.get(error);
    if (known !== undefined) return known;
    const own = nextAskOf(error);
    const plan: NextAsk =
      own === null && heroRetries(error) && !asked.has(endpoint) ? { by: "wait", seconds: HERO_RETRY_SECONDS } : own;
    plans.set(error, plan);
    return plan;
  };
  const due = parts.filter(
    (p) =>
      p.state.state === "failed" &&
      nextAskOf(p.state.error) === null &&
      planFor(p.endpoint, p.state.error)?.by === "wait" &&
      !asked.has(p.endpoint),
  );
  const key = due.map((p) => p.endpoint).join("|");
  const latest = useRef(due);
  useLayoutEffect(() => {
    latest.current = due;
  });
  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(() => {
      for (const part of latest.current) {
        asked.add(part.endpoint);
        part.retry();
      }
    }, HERO_RETRY_SECONDS * 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [key, asked]);
  return (error) => plans.get(error) ?? nextAskOf(error);
}
