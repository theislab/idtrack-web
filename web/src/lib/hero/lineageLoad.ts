// The lineages of a graph laid out, for the home's picture and the History tab's field alike: the api client asks
// `GET /organisms/{organism}/lineages` (its checks of the answer's form, its refusals stated, its answers shared for
// the page session), and a worker made for each load (./lineageWorker.ts, ended when it answers) reads the text the api sent and lays it out
// (./lineageLayout.ts), sending the layout back with its typed arrays moved, not copied, so that a slow phone's thread
// stays free. The worker's address passes through the page's one Trusted Types policy of its own (`idtrack-worker`,
// the server's Content-Security-Policy), made once for the page. Where the browser runs no worker, or the worker
// fails to load, to lay them out or to answer within its bound (`workerBound`), the layout is made here, by the same
// function: every wait for a layout ends.
import { api, type Answer } from "../../api/client";
import type { LineagesResponse } from "../../api/types";
import lineageWorkerUrl from "./lineageWorker.ts?worker&url";
import { layoutLineages, stableName, withFamilies, type LayoutAsk, type LineageLayout } from "./lineageLayout";

const WORKER_URL = new URL(lineageWorkerUrl, window.location.href).href;
let workerPolicy: TrustedTypePolicy | undefined;

/** The address of the page's worker, as the Worker constructor takes it under the page's Trusted Types. */
function workerScript(): string | URL {
  const types = window.trustedTypes;
  if (!types) return WORKER_URL;
  workerPolicy ??= types.createPolicy("idtrack-worker", {
    createScriptURL: (url: string) => {
      if (url !== WORKER_URL) throw new TypeError("Not the page's worker.");
      return url;
    },
  });
  // A TrustedScriptURL, which the Worker constructor takes where the policy enforces it (TypeScript's DOM types do
  // not name it among the constructor's arguments yet).
  return workerPolicy.createScriptURL(WORKER_URL) as unknown as string;
}

/** How long the worker is given to answer (ms): 8 s for an answer of up to a million characters, and as much again
 *  for each million more (a slow phone lays out a million characters in about a second). */
export function workerBound(characters: number): number {
  return 8000 * Math.max(1, characters / 1_000_000);
}

/** The layout of an answer made by the worker, or null where it could not make it (no worker, or the worker failed
 *  to load, to lay it out, or to answer within `workerBound`, when it is stopped). An answer no longer wanted makes no
 *  worker. */
function inWorker(
  answer: Answer<LineagesResponse>,
  more: readonly Answer<LineagesResponse>[],
  eras: readonly number[],
  signal: AbortSignal,
) {
  return new Promise<LineageLayout | null>((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    let worker: Worker;
    try {
      worker = new Worker(workerScript(), { type: "module" });
    } catch {
      resolve(null);
      return;
    }
    let timer = 0;
    const done = (layout: LineageLayout | null) => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.terminate();
      resolve(layout);
    };
    const stop = (event?: Event) => {
      event?.preventDefault();
      done(null);
    };
    signal.addEventListener("abort", stop);
    const characters = answer.raw.length + more.reduce((sum, m) => sum + m.raw.length, 0);
    timer = window.setTimeout(() => {
      done(null);
    }, workerBound(characters));
    worker.addEventListener("message", (event: MessageEvent<{ layout?: LineageLayout; ids?: string }>) => {
      const { layout, ids } = event.data;
      done(layout ? { ...layout, ids: ids ? ids.split("\n") : [] } : null);
    });
    worker.addEventListener("error", stop);
    worker.addEventListener("messageerror", stop);
    const ask: LayoutAsk = {
      raw: answer.raw,
      eras: [...eras],
      ...(more.length ? { more: more.map((m) => m.raw) } : {}),
    };
    worker.postMessage(ask);
  });
}

/** The families of ids the sample does not hold, each asked of `GET .../lineages?id=` (an id the graph does not
 *  hold, or a refusal, adds nothing). */
async function familiesOf(
  organism: string,
  ids: readonly string[],
  held: readonly string[],
  signal: AbortSignal,
): Promise<Answer<LineagesResponse>[]> {
  const known = new Set(held.map(stableName));
  const asked = [...new Set(ids.map(stableName))].filter((id) => id && !known.has(id));
  const answers = await Promise.all(
    asked.map((id) =>
      api.lineageOf(organism, id, { signal }).then(
        (a) => a,
        () => null,
      ),
    ),
  );
  return answers.filter((a): a is Answer<LineagesResponse> => a !== null);
}

/** The lineages of a graph laid out, as an answer of a request (lib/useRequest.ts): read by the api client, laid out
 *  by the worker, else here. `more`: ids whose whole families are drawn too (the threads this browser followed),
 *  asked of `GET .../lineages?id=` where the sample does not hold them. */
export async function loadLineageLayout(
  organism: string,
  limit: number,
  eras: readonly number[],
  signal: AbortSignal,
  fresh: boolean,
  more: readonly string[] = [],
): Promise<Answer<LineageLayout>> {
  const answer = await api.lineages(organism, limit, { signal, fresh });
  const added = more.length ? await familiesOf(organism, more, answer.data.ids, signal) : [];
  const laid = await inWorker(answer, added, eras, signal);
  if (signal.aborted) throw new DOMException("The layout was not wanted any more.", "AbortError");
  const body = added.length
    ? withFamilies(
        answer.data,
        added.map((a) => a.data),
      )
    : answer.data;
  return { ...answer, raw: "", data: laid ?? layoutLineages(body, eras) };
}
