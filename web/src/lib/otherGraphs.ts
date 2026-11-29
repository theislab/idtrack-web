// An identifier not found in one graph, asked of the server's other graphs: one graph at a time, so that the page's own
// look-up never takes more of the client's concurrent searches than one; a refusal for concurrent searches is asked
// again once, after the wait the server names. A graph that could not be asked (refused again, or any other failure)
// is said to be unasked, never read as one that does not hold the identifier.
import { ApiError } from "../api/client";

/** What the server's other graphs said of an identifier: those that hold it, and those that could not be asked. */
export interface OtherGraphsAnswer {
  holding: string[];
  unasked: string[];
}

/** One look-up of the identifier in a graph: whether that graph holds it (its answer is not `not_found`). */
type Ask = (organism: string, signal: AbortSignal) => Promise<boolean>;

/** A wait of some seconds, ended early by the signal. */
type Wait = (seconds: number, signal: AbortSignal) => Promise<void>;

/** The wait when a refusal names none (the server's own `retry_after` for concurrent searches is a second). */
const DEFAULT_WAIT_S = 1;

const waitFor: Wait = (seconds, signal) =>
  new Promise((resolve) => {
    const timer = window.setTimeout(resolve, seconds * 1000);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Whether an error is the server's refusal for the client's concurrent searches (`rate_limited`, allowance
 *  `concurrent_searches`): the one refusal that asking again after its wait answers. */
function concurrentRefusal(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.status === 429 &&
    error.body.code === "rate_limited" &&
    error.body.allowance === "concurrent_searches"
  );
}

/** Ask each graph in turn whether it holds the identifier. */
export async function askOtherGraphs(
  others: readonly string[],
  ask: Ask,
  signal: AbortSignal,
  wait: Wait = waitFor,
): Promise<OtherGraphsAnswer> {
  const answer: OtherGraphsAnswer = { holding: [], unasked: [] };
  // Read at each use: the signal may abort while a look-up waits.
  const left = () => signal.aborted;
  for (const organism of others) {
    if (left()) break;
    let held: boolean | null = null;
    try {
      held = await ask(organism, signal);
    } catch (error) {
      if (concurrentRefusal(error) && !left()) {
        await wait(error.retryAfter ?? DEFAULT_WAIT_S, signal);
        if (!left()) held = await ask(organism, signal).catch(() => null);
      }
    }
    if (held === null) answer.unasked.push(organism);
    else if (held) answer.holding.push(organism);
  }
  return answer;
}
