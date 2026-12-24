// The answers the server writes into the page it sends are held from the start: the views that ask them first are
// answered without a request of the api, with the text as the api sent it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, firstAnswersReady, forgetAnswers, holdPreloaded, PRELOAD_ID, preloaded } from "../src/api/client";

const limits = JSON.stringify({ batch_max: 1000 });

function page(texts: Record<string, unknown>): Pick<Document, "getElementById"> {
  const block = { textContent: JSON.stringify(texts) } as HTMLElement;
  return { getElementById: (id: string) => (id === PRELOAD_ID ? block : null) };
}

afterEach(() => {
  forgetAnswers();
  vi.unstubAllGlobals();
});

describe("answers written into the page", () => {
  it("are held and answered without a request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const organisms = JSON.stringify({ organisms: [], names: [] });
    expect(holdPreloaded(page({ "/api/v1/organisms": organisms }))).toBe(1);
    const answer = await api.organisms();
    expect(answer.raw).toBe(organisms);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("are read at once, before any answer has settled, by the views that need them in their first render", () => {
    const organisms = JSON.stringify({ organisms: [], names: [] });
    expect(preloaded("/organisms")).toBeNull();
    holdPreloaded(page({ "/api/v1/organisms": organisms }));
    expect(preloaded("/organisms")).toMatchObject({ raw: organisms, data: { organisms: [], names: [] } });
    expect(preloaded("/version")).toBeNull();
  });

  it("are asked where the page says they are served beside it, once, and the first drawing waits for them", async () => {
    const organisms = JSON.stringify({ organisms: [], names: [] });
    const at = "/assets/organisms-0a1b.json";
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url === at
          ? new Response(organisms, { headers: { "content-type": "application/json" } })
          : new Response("", { status: 404 }),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    holdPreloaded(page({ "/api/v1/organisms": { at } }));
    await firstAnswersReady();
    expect((await api.organisms()).raw).toBe(organisms);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([at]);
  });

  it("are asked of the api where that address is gone, as after a new version of the site", async () => {
    const organisms = JSON.stringify({ organisms: [], names: [] });
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url === "/api/v1/organisms"
          ? new Response(organisms, { headers: { "content-type": "application/json" } })
          : new Response(JSON.stringify({ error: { code: "not_found", message: "gone" } }), {
              status: 404,
              headers: { "content-type": "application/json" },
            }),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    holdPreloaded(page({ "/api/v1/organisms": { at: "/assets/organisms-0a1b.json" } }));
    await firstAnswersReady();
    expect((await api.organisms()).raw).toBe(organisms);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("do not hold the first drawing for ever", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    holdPreloaded(page({ "/api/v1/organisms": { at: "/assets/organisms-0a1b.json" } }));
    let ready = false;
    void firstAnswersReady().then(() => (ready = true));
    await vi.advanceTimersByTimeAsync(2900);
    expect(ready).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(ready).toBe(true);
    vi.useRealTimers();
  });

  it("leave an answer of another form, or another address, to be asked", () => {
    expect(holdPreloaded(page({ "/api/v1/organisms": JSON.stringify({ nothing: 1 }), "/elsewhere": limits }))).toBe(0);
    expect(holdPreloaded(null)).toBe(0);
  });
});
