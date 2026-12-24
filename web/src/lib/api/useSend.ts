// A request sent by a press: what came of it, the wait shown as the site shows every wait, and the request before it
// cancelled by the next one and when the page is left.
import { useCallback, useEffect, useRef, useState } from "react";
import { isAbort, send, type Exchange } from "../../api/client";
import { announce } from "../announce";
import { beginWait } from "../pending";
import { sentBody, urlOf, type ApiRequest } from "./request";

export type Sent =
  | { state: "idle" | "sending" }
  | { state: "answered"; exchange: Exchange; request: ApiRequest }
  | { state: "failed"; message: string };

export function useSend(): { sent: Sent; press: (request: ApiRequest) => void } {
  const [sent, setSent] = useState<Sent>({ state: "idle" });
  const last = useRef<{ controller: AbortController; done: () => void } | null>(null);
  const cancel = useCallback(() => {
    last.current?.controller.abort();
    last.current?.done();
    last.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const press = useCallback(
    (request: ApiRequest) => {
      cancel();
      const out = { controller: new AbortController(), done: beginWait() };
      last.current = out;
      setSent({ state: "sending" });
      const settle = (next: Sent, said: string) => {
        if (last.current !== out) return;
        out.done();
        last.current = null;
        setSent(next);
        announce(said);
      };
      send(request.method, urlOf("", request), sentBody(request), out.controller.signal).then(
        (exchange) => {
          settle(
            { state: "answered", exchange, request },
            `Answered ${String(exchange.status)} ${exchange.statusText}.`,
          );
        },
        (error: unknown) => {
          if (isAbort(error)) return;
          const message = error instanceof Error ? error.message : String(error);
          settle({ state: "failed", message }, "No answer.");
        },
      );
    },
    [cancel],
  );
  return { sent, press };
}
