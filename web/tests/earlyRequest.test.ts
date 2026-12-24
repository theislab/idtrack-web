// @vitest-environment jsdom
// What the page asks before its code has come (index.html, `window.idtrackEarly`) is taken over by the code that asks the
// same address first, so that it is asked once in every browser.
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, forgetAnswers } from "../src/api/client";

const at = "/api/v1/organisms";
const organisms = JSON.stringify({ organisms: [], names: [] });
const answer = () => new Response(organisms, { headers: { "content-type": "application/json" } });

/** A request on its way that the page sent; it is given up as a browser's is. */
function early(): { settle: (result: Response | Error) => void; stop: AbortController } {
  const stop = new AbortController();
  let settle: (result: Response | Error) => void = () => undefined;
  const response = new Promise<Response>((resolve, reject) => {
    settle = (result) => (result instanceof Error ? reject(result) : resolve(result));
    stop.signal.addEventListener("abort", () => reject(new DOMException("given up", "AbortError")));
  });
  response.catch(() => undefined);
  window.idtrackEarly = { [at]: { response, stop } };
  return { settle, stop };
}

afterEach(() => {
  delete window.idtrackEarly;
  forgetAnswers();
  vi.unstubAllGlobals();
});

describe("a request the page sent before its code came", () => {
  it("answers whoever asks its address first, once", async () => {
    const fetch = vi.fn(() => Promise.resolve(answer()));
    vi.stubGlobal("fetch", fetch);
    early().settle(answer());
    expect((await api.organisms()).raw).toBe(organisms);
    expect(fetch).not.toHaveBeenCalled();
    forgetAnswers();
    await api.organisms();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is asked again where it came to nothing", async () => {
    const fetch = vi.fn(() => Promise.resolve(answer()));
    vi.stubGlobal("fetch", fetch);
    early().settle(new TypeError("Load failed"));
    expect((await api.organisms()).raw).toBe(organisms);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is given up by whoever took it over, and not asked again", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { stop } = early();
    const person = new AbortController();
    const asked = api.organisms({ signal: person.signal });
    person.abort();
    await expect(asked).rejects.toThrow();
    await vi.waitFor(() => expect(stop.signal.aborted).toBe(true));
    expect(fetch).not.toHaveBeenCalled();
  });
});
