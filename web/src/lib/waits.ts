// The time of a wait, for what the page says of it (components/Waits.tsx).
import { useEffect, useState } from "react";
import { QUIET_MS } from "./recovery";

/** The whole seconds left until a time (`Date.now()`), counted down; 0 once it is past, or where there is none. */
export function useSecondsTo(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) window.clearInterval(timer);
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

/** Whether a question that was asked at `since` (`Date.now()`; null: none is on its way) has waited so long that the
 *  page says so. */
export function useQuiet(since: number | null): boolean {
  const [past, setPast] = useState<number | null>(null);
  useEffect(() => {
    if (since === null) return;
    const timer = window.setTimeout(setPast, Math.max(0, since + QUIET_MS - Date.now()), since);
    return () => {
      window.clearTimeout(timer);
    };
  }, [since]);
  return since !== null && past === since;
}
