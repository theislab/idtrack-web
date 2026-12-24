// A list's file opened, and a long text read, off the page's thread, so that typing never waits for either.
import { openBytes, type ListAsk, type ListTold } from "./open";
import { readList } from "./read";
import { FileProblem } from "./zip";

async function answer(ask: ListAsk): Promise<ListTold> {
  try {
    if (ask.ask === "open") return { told: "opened", opened: await openBytes(new Uint8Array(ask.bytes)) };
    const reading = readList(ask.text, ask.choice);
    const total = reading.identifiers.length;
    // A list past the page's bound is said to be, and not sent across whole.
    if (total > ask.most)
      return {
        told: "read",
        total,
        reading: {
          ...reading,
          identifiers: reading.identifiers.slice(0, ask.most),
          rows: reading.rows.slice(0, ask.most),
          lines: [],
        },
      };
    return { told: "read", reading, total };
  } catch (error) {
    return error instanceof FileProblem ? { told: "refused", problem: error.message } : { told: "failed" };
  }
}

self.addEventListener("message", (event: MessageEvent<ListAsk>) => {
  void answer(event.data).then((told) => {
    self.postMessage(told);
  });
});
