/** One signal of several: aborted as soon as one of them is, with its reason. The browser's own `AbortSignal.any` is not
 *  used (eslint.config.js refuses it): Safari forgets such a signal after some seconds, and a request that waits on it is
 *  then never given up. A signal whose sources hold it by their listeners is kept. */
export function firstOf(...signals: readonly AbortSignal[]): AbortSignal {
  const either = new AbortController();
  const aborted = signals.find((signal) => signal.aborted);
  if (aborted) {
    either.abort(aborted.reason);
    return either.signal;
  }
  const over = () => {
    for (const signal of signals) signal.removeEventListener("abort", over);
    either.abort(signals.find((signal) => signal.aborted)?.reason);
  };
  for (const signal of signals) signal.addEventListener("abort", over);
  return either.signal;
}
