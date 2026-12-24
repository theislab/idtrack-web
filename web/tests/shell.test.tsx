// @vitest-environment jsdom
// The shell's rules: every answer is checked against its endpoint's shape; answers are shared and held, and a request
// is cancelled only when no view waits for it; the routes are decided from the path; what was typed is kept; a part
// that fails is stated in its place and can be asked for again; a failed read recovers by itself where waiting helps;
// the masthead shows a wait as its pen, and the organism in view on every page that works in one graph.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { Suspense, type ReactNode } from "react";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, forgetAnswers, heldAnswers, UnexpectedAnswerError, UnreachableError } from "../src/api/client";
import { shapeProblem, type Shape } from "../src/api/shape";
import { RESPONSES, SCHEMAS } from "../src/api/shapes";
import type { ConversionResult } from "../src/api/types";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { Refusal } from "../src/components/refusalPart";
import { Link } from "../src/components/ui";
import { MARK_EDGES, MARK_NODES, MARK_STROKE } from "../src/components/logoPaths";
import { leaving, navigate, PAGE_TURN, setPageCode, useLocation } from "../src/lib/router";
import { NO_VOCABULARY } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { useWidth } from "../src/lib/useWidth";
import { isChunkError, PART_SILENT_MS } from "../src/lib/chunks";
import { draftOver, isText, keepDraftOver, readDraft, writeDraft } from "../src/lib/drafts";
import { lazyPart } from "../src/lib/lazyPart";
import { refusedArguments } from "../src/lib/refusals";
import { routeOf } from "../src/lib/routes";
import { useRequest } from "../src/lib/useRequest";
import { loadStore } from "../src/lib/loadStore";
import { OrganismsProvider, useOrganisms } from "../src/lib/organisms";
import { beginWait, WAIT_SHOWN_MS, waitsInHand } from "../src/lib/pending";
import { PEN_PACE, WET_PX } from "../src/lib/motion";
import { pageNamed } from "../src/lib/pages";
import { MastWait } from "../src/components/shell/Masthead";
import { TurnWait } from "../src/components/shell/TurnWait";
import { QUIET_MS } from "../src/lib/recovery";
import { chipName } from "../src/lib/organismNames";
import { EXIT_MS } from "../src/components/v2/useExit";
import { description, fixture, ORGANISMS, recorded, showing } from "./fixtures";

// The words of a refusal are a part of their own, here already.
beforeAll(() => Refusal.preload());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  forgetAnswers();
});

/** The endpoint of a recorded request, as the document names it. */
function endpointOf(method: string, path: string): string {
  const short = path.replace(/^\/api\/v1/, "").replace(/^\/organisms\/[^/]+/, "/organisms/{organism}");
  return `${method} ${short || "/"}`;
}

describe("the shape of every answer", () => {
  const answers = ORGANISMS.flatMap((organism) =>
    recorded(organism).filter((e) => e.status === 200 && e.file.endsWith(".json")),
  );

  it("is given for every endpoint that the client asks, and for no other", () => {
    const client = readFileSync(join(import.meta.dirname, "..", "src", "api", "client.ts"), "utf8");
    const asked = [...client.matchAll(/"((?:GET|POST) \/[^"]*)"/g)].map(([, endpoint]) => endpoint);
    expect(asked.length).toBeGreaterThan(20);
    expect(Object.keys(RESPONSES).sort()).toEqual([...new Set(asked)].sort());
  });

  it("holds for every answer the api gave when it was recorded", () => {
    expect(answers.length).toBeGreaterThan(100);
    for (const entry of answers) {
      const shape = RESPONSES[endpointOf(entry.method, entry.path)];
      if (!shape) continue;
      expect(shapeProblem(JSON.parse(entry.raw), shape), `${entry.organism}/${entry.name}`).toBeNull();
    }
  });

  it("holds for the answers that a page draws before a visitor has asked", () => {
    const folder = join(import.meta.dirname, "..", "src", "generated", "example_answers");
    const files = readdirSync(folder);
    for (const kind of [".list.json", ".pair.json"]) expect(files.some((file) => file.endsWith(kind))).toBe(true);
    for (const file of files) {
      const drawn = JSON.parse(readFileSync(join(folder, file), "utf8")) as {
        answers?: Record<string, unknown>;
        dating?: unknown;
        results?: unknown[];
        join?: unknown;
      };
      if (drawn.join) {
        // `checked_on` is the record's own, which the page's reader takes with the answer.
        expect(shapeProblem(drawn, { r: "JoinResponse" }), file).toBeNull();
        continue;
      }
      const results = drawn.results ?? Object.values(drawn.answers ?? {});
      expect(results.length, file).toBeGreaterThan(0);
      for (const answer of results) expect(shapeProblem(answer, { r: "ConversionResult" }), file).toBeNull();
      if (drawn.dating) expect(shapeProblem(drawn.dating, { r: "DatingResponse" }), file).toBeNull();
    }
  });

  it("names the first place where an answer departs from it", () => {
    const convert = RESPONSES["GET /organisms/{organism}/convert"] ?? "any";
    const result = JSON.parse(showing("candidates>5", ["sus_scrofa"]).raw) as {
      candidates: Record<string, unknown>[];
    };
    expect(shapeProblem({}, convert)).toBe("the answer has no field query_id");
    const broken = structuredClone(result);
    broken.candidates[1] = { ...broken.candidates[1], display_rank: "high" };
    expect(shapeProblem(broken, convert)).toMatch(/^candidates\[1\]\.display_rank is a string, not an integer/);
    expect(shapeProblem({ organisms: null }, RESPONSES["GET /organisms"] ?? "any")).toBe(
      "organisms is null, not a list",
    );
  });

  it("allows fields the document does not name yet, and any value of a code", () => {
    const shape: Shape = { o: { status: "string" } };
    expect(shapeProblem({ status: "a_new_status", added: [1, 2] }, shape)).toBeNull();
  });

  it("checks a list of fixed length, a map and a nullable field", () => {
    expect(shapeProblem([1, null], { t: ["integer", { u: ["integer", "null"] }] })).toBeNull();
    expect(shapeProblem([1], { t: ["integer", "integer"] })).toBe("the answer has 1 items, not 2");
    expect(shapeProblem({ a: 1, b: "x" }, { m: "integer" })).toBe("b is a string, not an integer");
    expect(shapeProblem(1.5, "integer")).toBe("the answer is a number, not an integer");
    expect(Object.keys(SCHEMAS)).toContain("ConversionResult");
  });
});

function respond(body: string, headers: Record<string, string> = {}, status = 200) {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json", "x-request-id": "rid", ...headers },
  });
}

describe("the client", () => {
  const organisms = JSON.stringify({ organisms: [description("sus_scrofa")] });

  it("refuses an answer of another form as an answer the page cannot read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(respond('{"organisms": null}'))),
    );
    const error = (await api.organisms().catch((e: unknown) => e)) as UnexpectedAnswerError;
    expect(error).toBeInstanceOf(UnexpectedAnswerError);
    expect(error.message).toContain("GET /organisms");
    expect(error.message).toContain("organisms is null, not a list");
    expect(error.requestId).toBe("rid");
  });

  it("asks once for an answer two views need at once, and holds it", async () => {
    const fetch = vi.fn(() => Promise.resolve(respond(organisms)));
    vi.stubGlobal("fetch", fetch);
    const [a, b] = await Promise.all([api.organisms(), api.organisms()]);
    expect(a.raw).toBe(b.raw);
    await api.organisms();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(heldAnswers()).toBe(1);
    await api.organisms({ fresh: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("cancels a shared request only when every view that waited has gone", async () => {
    const signals: AbortSignal[] = [];
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        if (init.signal) signals.push(init.signal);
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }),
    );
    const first = new AbortController();
    const second = new AbortController();
    const a = api.organisms({ signal: first.signal });
    const b = api.organisms({ signal: second.signal });
    first.abort();
    await expect(a).rejects.toThrow();
    expect(signals[0]?.aborted).toBe(false);
    answer(respond(organisms));
    await expect(b).resolves.toMatchObject({ requestId: "rid" });
    const third = new AbortController();
    forgetAnswers();
    const c = api.organisms({ signal: third.signal });
    third.abort();
    await expect(c).rejects.toThrow();
    expect(signals[1]?.aborted).toBe(true);
  });

  it("does not hold a failure, nor a conversion that ended in an error of its own", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respond('{"error":{"code":"internal_error","message":"x","request_id":"r"}}', {}, 500))
      .mockResolvedValue(respond(organisms));
    vi.stubGlobal("fetch", fetch);
    await expect(api.organisms()).rejects.toBeInstanceOf(ApiError);
    await api.organisms();
    expect(fetch).toHaveBeenCalledTimes(2);
    const erred = JSON.parse(
      recorded("sus_scrofa").find((e) => e.path.endsWith("/convert") && e.status === 200)?.raw ?? "{}",
    ) as ConversionResult;
    const fetch2 = vi.fn(() => Promise.resolve(respond(JSON.stringify({ ...erred, status: "error" }))));
    vi.stubGlobal("fetch", fetch2);
    await api.convert("sus_scrofa", { identifier: "X" });
    await api.convert("sus_scrofa", { identifier: "X" });
    expect(fetch2).toHaveBeenCalledTimes(2);
  });

  it("says when the browser is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const error = (await api.health().catch((e: unknown) => e)) as UnreachableError;
    expect(error).toBeInstanceOf(UnreachableError);
    expect(error.offline).toBe(true);
  });

  it("names the arguments a refusal refused, from its argument and its details", () => {
    const error = new ApiError(
      400,
      {
        code: "invalid_request",
        message: "x",
        argument: null,
        allowed: null,
        details: [{ location: ["query", "to_release"], message: "Input should be greater than or equal to 1" }],
        request_id: "r",
      },
      null,
    );
    expect(refusedArguments(error)).toEqual(["to_release"]);
    expect(refusedArguments(new UnreachableError("x"))).toEqual([]);
  });
});

describe("the routes", () => {
  it("are decided from the path alone", () => {
    expect(routeOf("/").page).toBe("home");
    expect(routeOf("/convert").page).toBe("convert");
    expect(routeOf("/docs/api")).toMatchObject({ page: "api" });
    expect(routeOf("/docs/api/reference")).toMatchObject({ page: "api-reference" });
    expect(routeOf("/docs/api/fields")).toMatchObject({ page: "api-fields" });
    expect(routeOf("/docs/api/reference/convert-batch")).toMatchObject({ page: "endpoint", slug: "convert-batch" });
    expect(routeOf("/docs/api/reference/convert_batch").page).toBe("none");
    expect(routeOf("/organisms/sus_scrofa")).toMatchObject({ page: "organism", organism: "sus_scrofa" });
    expect(routeOf("/organisms/")).toMatchObject({ page: "redirect", to: "/organisms" });
    expect(routeOf("/batch/")).toMatchObject({ page: "redirect", to: "/batch" });
    expect(routeOf("/organisms/sus_scrofa/extra").page).toBe("none");
    expect(routeOf("/no-such-page").page).toBe("none");
    expect(routeOf("/organisms/%E0%A4%A").page).toBe("none");
  });
});

describe("what was typed", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("is kept over the same value of the address and dropped for a new one", () => {
    keepDraftOver("t.id", "INS", "BRCA2");
    expect(draftOver("t.id", "INS")).toBe("BRCA2");
    expect(draftOver("t.id", "TP53")).toBe("TP53");
    keepDraftOver("t.id", "INS", "INS");
    expect(draftOver("t.id", "INS")).toBe("INS");
  });

  it("is read only in the form it was kept in", () => {
    writeDraft("t.list", ["not", "text"]);
    expect(readDraft("t.list", isText)).toBeUndefined();
    writeDraft("t.list", "INS\nTP53");
    expect(readDraft("t.list", isText)).toBe("INS\nTP53");
  });
});

describe("a part that fails", () => {
  it("tells code that did not arrive from a fault of the page", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: /assets/x.js"))).toBe(true);
    expect(isChunkError(new Error("Unable to preload CSS for /assets/x.css"))).toBe(true);
    expect(isChunkError(new TypeError("Cannot read properties of undefined"))).toBe(false);
  });

  it("is stated in its place, the rest stays, and it is asked for again", async () => {
    let fail = true;
    let loads = 0;
    const Part = lazyPart(() => {
      loads += 1;
      if (fail) return Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/p.js"));
      return Promise.resolve({ default: () => <p>The part</p> });
    });
    // Code that did not arrive while online reloads the page once (jsdom does not navigate; the guard is then set).
    window.sessionStorage.setItem("idtrack:reloaded-for-code", JSON.stringify({ at: Date.now(), path: "/" }));
    render(
      <div>
        <p>The rest</p>
        <ErrorBoundary part="This page">
          <Suspense fallback={<p>Loading</p>}>
            <Part />
          </Suspense>
        </ErrorBoundary>
      </div>,
    );
    expect(await screen.findByRole("heading", { name: "This page could not be loaded" })).toBeTruthy();
    expect(screen.getByText("The rest")).toBeTruthy();
    expect(loads).toBe(2); // asked for once more at once
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The part")).toBeTruthy();
  });

  it("that fails in its first drawing is asked for again when the server answers", async () => {
    let fail = true;
    let answers: () => void = () => undefined;
    vi.spyOn(loadStore, "onAnswer").mockImplementation((listener) => {
      answers = listener;
      return () => undefined;
    });
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 200 })));
    function Part() {
      if (fail) throw new TypeError("Failed to fetch dynamically imported module: /assets/p.js");
      return <p>The part</p>;
    }
    render(
      <ErrorBoundary part="The answer">
        <Part />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("It is fetched again when the server answers");
    fail = false;
    act(() => {
      answers();
    });
    expect(await screen.findByText("The part")).toBeTruthy();
  });

  it("offers no reload while the browser is offline, which would leave the site for an error of the browser's own", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); // React says what it caught
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const Missing = () => {
      throw new TypeError("Failed to fetch dynamically imported module: /assets/p.js");
    };
    render(
      <ErrorBoundary part="This page">
        <Missing />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("This page is not loaded: the browser is offline");
    expect(screen.queryByRole("button", { name: "Reload the page" })).toBeNull();
    online.mockRestore();
  });

  it("of which nothing is heard is told to be silent, and the page is loaded again when the server answers", async () => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined); // jsdom says that it does not navigate
    let answers: () => void = () => undefined;
    vi.spyOn(loadStore, "onAnswer").mockImplementation((listener) => {
      answers = listener;
      return () => undefined;
    });
    let come: (part: { default: () => ReactNode }) => void = () => undefined;
    // A browser gives every ask for a file that is on its way the same wait.
    const file = new Promise<{ default: () => ReactNode }>((resolve) => {
      come = resolve;
    });
    const Part = lazyPart<() => ReactNode>(() => file);
    const settled = vi.fn();
    void Part.preload().then(settled);
    render(
      <ErrorBoundary part="The answer">
        <Suspense fallback={<p>Loading</p>}>
          <Part />
        </Suspense>
      </ErrorBoundary>,
    );
    await act(() => vi.advanceTimersByTimeAsync(PART_SILENT_MS - 1));
    expect(screen.getByText("Loading")).toBeTruthy();
    expect(settled).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(settled).toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      "Its code has not come. The page is loaded again as soon as the server answers; what you typed is kept.",
    );
    expect(window.sessionStorage.getItem("idtrack:reloaded-for-code")).toBeNull();
    act(() => {
      answers();
    });
    expect(window.sessionStorage.getItem("idtrack:reloaded-for-code")).not.toBeNull();
    // A second reload is not promised so soon after the first; a part that comes after all is drawn.
    act(() => {
      answers();
    });
    expect(screen.getByRole("alert").textContent).toContain("Reload the page to ask for it again");
    await act(async () => {
      come({ default: () => <p>The part</p> });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("The part")).toBeTruthy();
    vi.useRealTimers();
  });

  it("asks for its files once more by themselves before it is asked for again, and is loaded by a reload where they all arrive and it still fails", async () => {
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined); // jsdom says that it does not navigate
    const link = document.head.appendChild(document.createElement("link"));
    link.rel = "modulepreload";
    link.href = "/assets/kept.js";
    let there = false;
    const asked = vi.fn((address: string) =>
      Promise.resolve(new Response(address === "/" ? "<html></html>" : "", { status: there ? 200 : 404 })),
    );
    vi.stubGlobal("fetch", asked);
    const Part = lazyPart<() => ReactNode>(() => Promise.reject(new TypeError("Importing a module script failed.")));
    render(
      <ErrorBoundary part="This page">
        <Suspense fallback={<p>Loading</p>}>
          <Part />
        </Suspense>
      </ErrorBoundary>,
    );
    const again = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByText("Loading");
      return screen.findByRole("button", { name: "Try again" });
    };
    await again();
    expect(asked.mock.calls.map(([address]) => address)).toContain(link.href);
    expect(window.sessionStorage.getItem("idtrack:reloaded-for-code")).toBeNull();
    there = true;
    await again();
    await vi.waitFor(() => {
      expect(window.sessionStorage.getItem("idtrack:reloaded-for-code")).toContain('"said":true');
    });
    link.remove();
    vi.unstubAllGlobals();
  });

  it("states a fault while drawing, and starts again at another address", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Broken(): never {
      throw new TypeError("Cannot read properties of undefined (reading 'map')");
    }
    const { rerender } = render(
      <ErrorBoundary part="The answer" resetKey="a">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("reading 'map'");
    rerender(
      <ErrorBoundary part="The answer" resetKey="b">
        <p>Another answer</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Another answer")).toBeTruthy();
  });
});

describe("a read that failed", () => {
  function Reader({ load }: { load: (signal: AbortSignal, fresh: boolean) => Promise<never> | Promise<unknown> }) {
    const state = useRequest("k", load as never);
    return <p>{state.state}</p>;
  }

  it("is asked again by itself when the browser is back online", async () => {
    const load = vi.fn().mockRejectedValueOnce(new UnreachableError("down")).mockResolvedValue({ data: 1, raw: "1" });
    render(<Reader load={load} />);
    expect(await screen.findByText("failed")).toBeTruthy();
    // The failure's effects (the listeners that wait for the connection) are in place before the browser is online
    // again; under a loaded machine the answer may then take longer than a second to be drawn.
    await act(async () => {
      await Promise.resolve();
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await Promise.resolve();
    });
    expect(await screen.findByText("done", undefined, { timeout: 5000 })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith(expect.anything(), true);
  });

  it("waits out the wait a refusal names, never sooner; refused again, a longer one each time", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const limited = () =>
      new ApiError(
        429,
        { code: "rate_limited", message: "x", argument: null, allowed: null, details: null, request_id: "r" },
        2,
      );
    const load = vi.fn().mockImplementation(() => Promise.reject(limited()));
    render(<Reader load={load} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(load).toHaveBeenCalledTimes(2);
    // Refused again: a busy server is given more time than it named, and more again (5 s, then 10 s).
    for (const [ms, times] of [
      [4500, 2],
      [700, 3],
      [9500, 3],
      [700, 4],
    ] as const) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
      expect(load).toHaveBeenCalledTimes(times);
    }
    vi.useRealTimers();
  });

  it("found no server: is asked again on a backoff of 5, 10, 20, 40, then 60 s, while the browser is online", async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockImplementation(() => Promise.reject(new UnreachableError("down")));
    render(<Reader load={load} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const times: number[] = [];
    let at = 0;
    for (const wait of [5, 10, 20, 40, 60, 60]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(wait * 1000 - 100);
      });
      times.push(load.mock.calls.length);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      at += wait;
      times.push(load.mock.calls.length);
    }
    // Before each wait ends, no ask; just after it, one more.
    expect(times).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7]);
    expect(at).toBe(195);
    vi.useRealTimers();
  });

  it("found no server: is asked again at once when the server answers /status again", async () => {
    let answered: (() => void) | null = null;
    const spy = vi.spyOn(loadStore, "onAnswer").mockImplementation((listener) => {
      answered = listener;
      return () => {
        answered = null;
      };
    });
    const load = vi.fn().mockRejectedValueOnce(new UnreachableError("down")).mockResolvedValue({ data: 1, raw: "1" });
    render(<Reader load={load} />);
    expect(await screen.findByText("failed")).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(answered).not.toBeNull();
    await act(async () => {
      answered?.();
      await Promise.resolve();
    });
    expect(await screen.findByText("done", undefined, { timeout: 5000 })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    expect(answered).toBeNull();
    spy.mockRestore();
  });
});

describe("a change of the server's graphs", () => {
  it("names an organism by one rule: its common name; in a narrow row a name of one word, else the short binomial", () => {
    expect(chipName("homo_sapiens", false)).toBe("Human");
    expect(chipName("macaca_mulatta", false)).toBe("Rhesus macaque");
    expect(chipName("homo_sapiens", true)).toBe("Human");
    expect(chipName("sus_scrofa", true)).toBe("Pig");
    expect(chipName("macaca_mulatta", true)).toBe("M. mulatta");
    expect(chipName("macaca_fascicularis", true)).toBe("M. fascicularis");
    // An organism without a common name: its binomial, short in a narrow row.
    expect(chipName("oryzias_latipes", false)).toBe("Oryzias latipes");
    expect(chipName("oryzias_latipes", true)).toBe("O. latipes");
    // No name of the masthead is cut with an ellipsis.
    const css = readFileSync(join(import.meta.dirname, "..", "src", "styles", "masthead.css"), "utf8");
    expect(css).not.toMatch(/ellipsis/);
  });

  function respond(body: string) {
    return new Response(body, { status: 200, headers: { "content-type": "application/json", "x-request-id": "rid" } });
  }

  function Shown() {
    const { version, organisms } = useOrganisms();
    return (
      <p>
        digest {organisms[0]?.content_digest ?? "-"}; version digest {version?.graphs[0]?.content_digest ?? "-"}
      </p>
    );
  }

  it("reads every fact of the graphs anew (/version too), asking /organisms once", async () => {
    const pig = description("sus_scrofa");
    const version = JSON.parse(fixture("sus_scrofa", "version").raw) as { graphs: { content_digest: string }[] };
    let graphs = 1;
    const digest = () => `${"a".repeat(63)}${String(graphs)}`;
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const path = url.replace("/api/v1", "").split("?")[0] ?? "";
        asked.push(path);
        if (path === "/organisms")
          return Promise.resolve(respond(JSON.stringify({ organisms: [{ ...pig, content_digest: digest() }] })));
        if (path === "/version")
          return Promise.resolve(
            respond(
              JSON.stringify({ ...version, graphs: version.graphs.map((g) => ({ ...g, content_digest: digest() })) }),
            ),
          );
        return Promise.resolve(respond(fixture("sus_scrofa", path.slice(1)).raw));
      }),
    );
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const view = render(
      <OrganismsProvider>
        <Shown />
      </OrganismsProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain(`version digest ${"a".repeat(63)}1`);
    // The server is given other graphs; the tab is shown again two minutes later.
    graphs = 2;
    now += 120_000;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(asked.filter((p) => p === "/organisms")).toHaveLength(2);
    expect(view.container.textContent).toContain(`version digest ${"a".repeat(63)}2`);
  });
});

describe("a figure's width", () => {
  it("is measured on the element it draws in, whenever that element appears or is replaced", () => {
    const observed: Element[] = [];
    let report: ((entries: { target: Element; contentRect: { width: number } }[]) => void) | null = null;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: typeof report) {
          report = callback;
        }
        observe(element: Element) {
          observed.push(element);
        }
        unobserve(element: Element) {
          observed.splice(observed.indexOf(element), 1);
        }
        disconnect() {
          observed.length = 0;
        }
      },
    );
    function Figure({ shown, kind }: { shown: boolean; kind: string }) {
      const { ref, width } = useWidth<HTMLDivElement>(0);
      if (!shown) return <p>nothing yet</p>;
      return (
        <div ref={ref} data-kind={kind}>
          width {width}
        </div>
      );
    }
    const view = render(<Figure shown={false} kind="a" />);
    expect(observed).toHaveLength(0);
    view.rerender(<Figure shown kind="a" />);
    expect(observed).toHaveLength(1);
    const [frame] = observed;
    if (!frame) throw new Error("no element observed");
    act(() => {
      report?.([{ target: frame, contentRect: { width: 640 } }]);
    });
    expect(view.container.textContent).toBe("width 640");
    view.rerender(<Figure shown={false} kind="a" />);
    expect(observed).toHaveLength(0);
  });
});

describe("a statement of a failure", () => {
  it("names what failed, whatever the code, and heads the page where it is the whole page", () => {
    const error = new ApiError(
      500,
      {
        code: "internal_error",
        message: "Simulated failure.",
        argument: null,
        allowed: null,
        details: null,
        request_id: "abc",
      },
      null,
    );
    const { container } = render(
      <VocabularyContext
        value={{
          ...NO_VOCABULARY,
          errors: new Map([
            ["internal_error", { code: "internal_error", title: "A fault of the server.", retryable: true } as never],
          ]),
        }}
      >
        <ErrorPanel error={error} context="The list of organisms" level={1} />
      </VocabularyContext>,
    );
    expect(container.querySelector("h1")?.textContent).toBe("A fault of the server.");
    expect(container.textContent).toContain("The server refused the list of organisms: Simulated failure.");
  });
});

describe("a link to a place on a page", () => {
  it("keeps the place in the address and does not send the reader to the page's top", () => {
    const scrolled = vi.fn();
    vi.stubGlobal("scrollTo", scrolled);
    vi.stubGlobal("scrollY", 900);
    window.history.replaceState(null, "", "/");
    render(<Link to="/docs/api#limits">The limits</Link>);
    fireEvent.click(screen.getByRole("link", { name: "The limits" }));
    expect(window.location.pathname + window.location.hash).toBe("/docs/api#limits");
    expect(scrolled).not.toHaveBeenCalled();
    render(<Link to="/batch">Batch</Link>);
    fireEvent.click(screen.getByRole("link", { name: "Batch" }));
    expect(scrolled).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });
});

describe("the masthead's wait", () => {
  const pen = (view: ReturnType<typeof render>) => view.container.querySelector(".mast__wait-pen");
  const state = (view: ReturnType<typeof render>) =>
    view.container.querySelector(".mast__wait")?.getAttribute("data-wait");

  it("shows the pen only while the page waits, never for a wait under 150 ms, and fades with the answer", () => {
    vi.useFakeTimers();
    const view = render(<MastWait />);
    expect(state(view)).toBe("off");
    // A quick answer: nothing is drawn.
    const quick = beginWait();
    act(() => {
      vi.advanceTimersByTime(WAIT_SHOWN_MS - 1);
    });
    expect(pen(view)).toBeNull();
    act(() => {
      quick();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(state(view)).toBe("off");
    expect(pen(view)).toBeNull();
    // A slow one: the pen from 150 ms, for as long as it lasts, its pass timed at the pen's pace over the column (and
    // its reach past the column's edges).
    const slow = beginWait();
    act(() => {
      vi.advanceTimersByTime(WAIT_SHOWN_MS);
    });
    expect(state(view)).toBe("on");
    const drawn = pen(view) as HTMLElement | null;
    expect(drawn).not.toBeNull();
    const column = view.container.querySelector(".mast__wait-track")?.clientWidth ?? 0;
    expect(drawn?.style.animationDuration).toBe(`${String(Math.round(((column + 7 + WET_PX) / PEN_PACE) * 1000))}ms`);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(state(view)).toBe("on");
    // The answer: it fades (160 ms), then nothing of it is drawn.
    act(() => {
      slow();
    });
    expect(state(view)).toBe("leaving");
    act(() => {
      vi.advanceTimersByTime(EXIT_MS);
    });
    expect(state(view)).toBe("off");
    expect(pen(view)).toBeNull();
    expect(waitsInHand()).toBe(0);
  });

  it("is not for a part that says its own wait in its place", async () => {
    let answer: (value: { data: number; seconds: null }) => void = () => undefined;
    const ask = () => new Promise<{ data: number; seconds: null }>((resolve) => (answer = resolve));
    function Part({ aside }: { aside: boolean }) {
      return <p>{useRequest(`aside ${String(aside)}`, ask as never, { aside }).state}</p>;
    }
    for (const aside of [true, false]) {
      const view = render(<Part aside={aside} />);
      expect(view.container.textContent).toBe("loading");
      expect(waitsInHand()).toBe(aside ? 0 : 1);
      await act(async () => {
        answer({ data: 1, seconds: null });
        await Promise.resolve();
      });
      expect(waitsInHand()).toBe(0);
      view.unmount();
    }
  });

  it("loops in the masthead's stylesheet alone, and is a still rule of ink under reduced motion", () => {
    const sheet = readFileSync(join(import.meta.dirname, "..", "src", "styles", "masthead.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    expect(sheet).toMatch(/\.mast__wait-pen \{[^}]*animation-iteration-count: infinite;/);
    // The pass moves the light by a transform alone, and the hairline of the column is ink while reduced motion holds.
    expect(/@keyframes mast-wait-pass \{([\s\S]*?)\n\}/.exec(sheet)?.[1]).toMatch(
      /^\s*(from|to) \{\s*transform: [^;]+;\s*\}/m,
    );
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(sheet)?.[1] ?? "";
    expect(reduced).toMatch(/\.mast__wait-pen \{\s*display: none;/);
    expect(reduced).toMatch(/\.mast__wait-track \{\s*background: var\(--ink-1\);/);
  });
});

describe("the organism in view", () => {
  it("is shown in the masthead on every page that works in one graph, and on no document nor the 404", () => {
    for (const path of ["/", "/convert", "/batch", "/names", "/organisms", "/organisms/homo_sapiens"])
      expect(pageNamed(routeOf(path).page)?.graph, path).toBe(true);
    for (const path of [
      "/legal",
      "/legal/de",
      "/privacy",
      "/privacy/de",
      "/licences",
      "/accessibility",
      "/no/such/page",
    ])
      expect(pageNamed(routeOf(path).page)?.graph, path).toBeUndefined();
  });

  function respond(body: string) {
    return new Response(body, { status: 200, headers: { "content-type": "application/json", "x-request-id": "rid" } });
  }

  function Chooser({ organism }: { organism: string }) {
    const { choose, current } = useOrganisms();
    return (
      <button
        type="button"
        onClick={() => {
          choose(organism);
        }}
      >
        {current?.organism ?? "none"}
      </button>
    );
  }

  it("chosen, keeps the page's place and its question, and drops what belongs to one graph", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const path = url.replace("/api/v1", "").split("?")[0] ?? "";
        if (path === "/organisms")
          return Promise.resolve(
            respond(JSON.stringify({ organisms: [description("sus_scrofa"), description("homo_sapiens")] })),
          );
        return Promise.resolve(respond(fixture("sus_scrofa", path.slice(1)).raw));
      }),
    );
    const at = (address: string) => {
      window.history.replaceState(null, "", address);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    at("/organisms?organism=sus_scrofa#explore-organisms");
    const view = render(
      <OrganismsProvider>
        <Chooser organism="homo_sapiens" />
      </OrganismsProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(view.getByRole("button"));
    let url = new URL(window.location.href);
    expect(url.pathname).toBe("/organisms");
    expect(Object.fromEntries(url.searchParams)).toEqual({ organism: "homo_sapiens" });
    expect(url.hash).toBe("#explore-organisms");
    // An identifier is asked of the other graph, with Ensembl's releases the other graph holds; a database it lacks
    // (at the release the question reads, as the api's final-databases says) is not carried.
    at("/convert?organism=sus_scrofa&id=TP53&from=60&to=70&db=uniprot");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(view.getByRole("button"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    url = new URL(window.location.href);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      id: "TP53",
      from: "60",
      to: "70",
      organism: "homo_sapiens",
    });
    // On a graph's own page, the other graph's page at the same place.
    at("/organisms/sus_scrofa#databases");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(view.getByRole("button"));
    url = new URL(window.location.href);
    expect(url.pathname + url.search).toBe("/organisms/homo_sapiens");
    expect(url.hash).toBe("#databases");
    at("/");
  });
});

describe("a change of page", () => {
  /** A view of the address that writes, when it is drawn, which page it shows. */
  function Shown({ log, name }: { log: string[]; name: string }) {
    const { path } = useLocation();
    log.push(`${name}:${path}`);
    return <p>{path}</p>;
  }

  /** A browser with the View Transitions API: the update runs a frame later, as a browser pictures the old page
   *  first; what was drawn when it was asked and when its update ran is written down. */
  function transitions(log: string[]) {
    const started: (() => void)[] = [];
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    Reflect.set(document, "startViewTransition", (update: () => void) => {
      log.push(`start:${document.querySelector("p")?.textContent ?? ""}`);
      started.push(() => {
        log.push(`pictured:${document.querySelector("p")?.textContent ?? ""}`);
        update();
      });
      return { finished: Promise.resolve() };
    });
    return {
      run: () => {
        for (const update of started.splice(0)) act(update);
      },
    };
  }

  afterEach(() => {
    Reflect.deleteProperty(document, "startViewTransition");
    window.history.replaceState(null, "", "/");
  });

  it("on Back and Forward is one transition over every view, which pictures the old page", () => {
    window.history.replaceState(null, "", "/names");
    const log: string[] = [];
    const browser = transitions(log);
    const listen = vi.spyOn(window, "addEventListener");
    render(
      <>
        <Shown log={log} name="a" />
        <Shown log={log} name="b" />
        <Shown log={log} name="c" />
      </>,
    );
    // One listener of the browser's history for every view.
    expect(listen.mock.calls.filter(([type]) => type === "popstate")).toHaveLength(1);
    act(() => {
      navigate("/organisms");
    });
    browser.run();
    log.length = 0;
    act(() => {
      window.history.back();
      // jsdom changes the address and then sends popstate; the address is set here as Back sets it.
      window.history.replaceState(null, "", "/names");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    // No view drew the new page before the old one was pictured.
    expect(log[0]).toBe("start:/organisms");
    expect(log.filter((l) => l.endsWith(":/names") && !l.startsWith("start"))).toEqual([]);
    browser.run();
    expect(log).toContain("pictured:/organisms");
    expect(log.filter((l) => /^[abc]:\/names$/.test(l)).sort()).toEqual(["a:/names", "b:/names", "c:/names"]);
    listen.mockRestore();
  });

  /** A page's code on its way: what is asked for, and its arrival. */
  function codeOnItsWay(path: string) {
    let come: () => void = () => undefined;
    setPageCode((asked) => (asked === path ? new Promise<void>((resolve) => (come = resolve)) : null));
    return () =>
      act(async () => {
        come();
        await Promise.resolve();
        await Promise.resolve();
      });
  }

  it("keeps the page in view until the next one's code is in hand, however long that takes", async () => {
    window.history.replaceState(null, "", "/");
    const log: string[] = [];
    const browser = transitions(log);
    render(
      <>
        <Shown log={log} name="a" />
        <TurnWait />
      </>,
    );
    const arrive = codeOnItsWay("/names");
    vi.useFakeTimers();
    try {
      act(() => {
        navigate("/names");
      });
      expect(waitsInHand()).toBe(1);
      expect(screen.queryByRole("status")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(QUIET_MS + 1);
      });
      expect(screen.getByText("/")).toBeTruthy();
      expect(window.location.pathname).toBe("/");
      expect(screen.getByRole("status").textContent).toBe("The page you asked for is still on its way.");
      expect(log.filter((l) => l.startsWith("start"))).toEqual([]);
      await arrive();
      expect(log.filter((l) => l.startsWith("start"))).toEqual(["start:/"]);
      browser.run();
      expect(window.location.pathname).toBe("/names");
      expect(screen.getByText("/names")).toBeTruthy();
      expect(screen.queryByRole("status")).toBeNull();
      expect(waitsInHand()).toBe(0);
    } finally {
      vi.useRealTimers();
      setPageCode(() => null);
    }
  });

  it("keeps the page in view on Back too, and where nothing moves", async () => {
    window.history.replaceState(null, "", "/names");
    const log: string[] = [];
    // No view transition: reduced motion, or a browser without them.
    const { rerender } = render(<Shown log={log} name="a" />);
    act(() => {
      navigate("/organisms");
    });
    const arrive = codeOnItsWay("/names");
    try {
      act(() => {
        window.history.replaceState(null, "", "/names");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      log.length = 0;
      rerender(<Shown log={log} name="b" />);
      // The browser is at the other address already; the page in view is still the one it was.
      expect(log).toEqual(["b:/organisms"]);
      expect(leaving()).toBe(true);
      await arrive();
      expect(log.at(-1)).toBe("b:/names");
      expect(leaving()).toBe(false);
      // Forward and back again before the page has turned: the reader is where they were.
      const late = codeOnItsWay("/organisms");
      act(() => {
        window.history.replaceState(null, "", "/organisms");
        window.dispatchEvent(new PopStateEvent("popstate"));
        window.history.replaceState(null, "", "/names");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(leaving()).toBe(false);
      await late();
      expect(screen.getByText("/names")).toBeTruthy();
    } finally {
      setPageCode(() => null);
    }
  });

  it("lets a page that is being left change the address no more by itself, but a later press", async () => {
    window.history.replaceState(null, "", "/batch");
    const log: string[] = [];
    const browser = transitions(log);
    render(<Shown log={log} name="a" />);
    const arrivals: (() => void)[] = [];
    setPageCode(() => new Promise<void>((resolve) => arrivals.push(resolve)));
    const arrive = () =>
      act(async () => {
        for (const resolve of arrivals.splice(0)) resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
    try {
      expect(leaving()).toBe(false);
      act(() => {
        navigate("/names");
      });
      expect(leaving()).toBe(true);
      act(() => {
        navigate("/batch?from=93", { replace: true });
      });
      expect(window.location.search).toBe("");
      await arrive();
      browser.run();
      expect(window.location.pathname).toBe("/names");
      expect(leaving()).toBe(false);
      // A press on the page that is left is the visitor's later word: they stay.
      act(() => {
        navigate("/organisms");
      });
      act(() => {
        navigate("/names?name=NOV");
      });
      expect(leaving()).toBe(false);
      await arrive();
      expect(window.location.pathname + window.location.search).toBe("/names?name=NOV");
    } finally {
      setPageCode(() => null);
    }
  });

  it("closes the cards before the old page is pictured, and leaves them where the page is kept in place", () => {
    window.history.replaceState(null, "", "/convert");
    const log: string[] = [];
    const browser = transitions(log);
    const turns = vi.fn();
    window.addEventListener(PAGE_TURN, turns);
    act(() => {
      navigate("/convert?id=TP53", { transition: true });
    });
    expect(turns).toHaveBeenCalledTimes(1);
    expect(log[0]).toBe("start:");
    browser.run();
    act(() => {
      navigate("/convert?id=TP53&from=60", { replace: true });
    });
    expect(turns).toHaveBeenCalledTimes(1);
    window.removeEventListener(PAGE_TURN, turns);
  });

  it("is one crossfade of the whole window: no part is named, so none is carried over the new page", () => {
    const src = join(import.meta.dirname, "..", "src");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(css|tsx?)$/.test(f));
    const naming = files.filter((f) => readFileSync(join(src, f), "utf8").includes("view-transition-name"));
    expect(naming).toEqual([]);
    const css = readFileSync(join(src, "styles", "app.css"), "utf8");
    const at = css.indexOf(":root.page-turning::view-transition-old(root)");
    // Both pictures by the browser's own fades, which add up, and over one length: what stands on both stands still.
    expect(css.slice(at, css.indexOf("}", at))).toMatch(
      /old\(root\),\s*:root\.page-turning::view-transition-new\(root\) \{\s*animation-duration: var\(--dur-1\);\s*animation-timing-function: var\(--ease-out\);\s*$/,
    );
  });
});

describe("the site's icons", () => {
  it("are the masthead's mark: the favicon its own nodes and bonds, the manifest's icons the mark at every size", () => {
    const web = join(import.meta.dirname, "..");
    const favicon = readFileSync(join(web, "public", "favicon.svg"), "utf8");
    const circles = [...favicon.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="(\d+)"\/>/g)].map((m) =>
      [m[1], m[2], m[3]].map(Number),
    );
    expect(circles).toEqual(MARK_NODES.map((n) => [...n]));
    expect(favicon).toContain(`d="${MARK_EDGES}"`);
    // Only the edges are heavier than the mark's, as far as 16 px needs.
    const stroke = Number(/stroke-width="(\d+)"/.exec(favicon)?.[1]);
    expect(stroke).toBeGreaterThan(MARK_STROKE);
    expect(stroke).toBeLessThanOrEqual(MARK_STROKE * 3);
    const manifest = JSON.parse(readFileSync(join(web, "public", "site.webmanifest"), "utf8")) as {
      icons: { src: string }[];
    };
    expect(manifest.icons.map((i) => i.src).every((src) => src.endsWith(".png"))).toBe(true);
  });
});
