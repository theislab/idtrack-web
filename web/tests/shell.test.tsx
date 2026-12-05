// @vitest-environment jsdom
// The shell's rules: every answer is checked against its endpoint's shape; answers are shared and held, and a request
// is cancelled only when no view waits for it; the routes are decided from the path; what was typed is kept; a part
// that fails is stated in its place and can be asked for again; a failed read recovers by itself where waiting helps;
// the masthead shows a wait as its pen, and the organism in view on every page that works in one graph.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { Suspense } from "react";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, forgetAnswers, heldAnswers, UnexpectedAnswerError, UnreachableError } from "../src/api/client";
import { shapeProblem, type Shape } from "../src/api/shape";
import { RESPONSES, SCHEMAS } from "../src/api/shapes";
import type { ConversionResult } from "../src/api/types";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { Link } from "../src/components/ui";
import { MARK_EDGES, MARK_NODES, MARK_STROKE } from "../src/components/logoPaths";
import { light, litProps, useLit } from "../src/lib/lit";
import { CODE_WAIT_MS, navigate, PAGE_TURN, setPageCode, useLocation } from "../src/lib/router";
import { capitalized, NO_VOCABULARY, readVocabulary, titleOf } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { useWidth } from "../src/components/figure/useWidth";
import { decodeFile, linesWithControls, normalizeLines, parseTable } from "../src/lib/batchList";
import { isChunkError } from "../src/lib/chunks";
import { draftOver, isText, keepDraftOver, readDraft, writeDraft } from "../src/lib/drafts";
import { lazyPart } from "../src/lib/lazyPart";
import { batchSentence, conversionSentence, conversionTitle } from "../src/lib/outcomes";
import { refusedArguments } from "../src/lib/refusals";
import { indexed, matchScore, namedIn, ranked } from "../src/lib/palette";
import { routeOf } from "../src/lib/routes";
import { fromShowcase } from "../src/lib/showcase";
import { useRequest } from "../src/lib/useRequest";
import { loadStore } from "../src/lib/loadStore";
import { OrganismsProvider, useOrganisms } from "../src/lib/organisms";
import { beginWait, WAIT_SHOWN_MS, waitsInHand } from "../src/lib/pending";
import { PEN_PACE, WET_PX } from "../src/lib/motion";
import { IN_ONE_GRAPH } from "../src/components/shell/graphPages";
import { MastWait } from "../src/components/shell/Masthead";
import { chipName } from "../src/lib/organismNames";
import { EXIT_MS } from "../src/components/v2/useExit";
import { description, fixture, ORGANISMS, recorded, showing, vocabularyResponse } from "./fixtures";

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

  it("is given for every endpoint of the document that answers JSON", () => {
    const document = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8")) as {
      paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, unknown> }> }>>;
    };
    for (const [path, operations] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        if (!operation.responses["200"]?.content?.["application/json"]) continue;
        expect(RESPONSES[endpointOf(method.toUpperCase(), path)], `${method} ${path}`).toBeDefined();
      }
    }
  });

  it("holds for every answer the api gave when it was recorded", () => {
    expect(answers.length).toBeGreaterThan(100);
    for (const entry of answers) {
      const shape = RESPONSES[endpointOf(entry.method, entry.path)];
      if (!shape) continue;
      expect(shapeProblem(JSON.parse(entry.raw), shape), `${entry.organism}/${entry.name}`).toBeNull();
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
    expect(routeOf("/method")).toMatchObject({ page: "method" });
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

describe("a list of identifiers", () => {
  it("splits at every common line ending, as the field shows it", () => {
    expect(parseTable("INS\rTP53\r\nBRCA2\nPDX1 MYC\u0085EGFR").identifiers).toEqual([
      "INS",
      "TP53",
      "BRCA2",
      "PDX1",
      "MYC",
      "EGFR",
    ]);
    expect(normalizeLines("A\rB\r\nC")).toBe("A\nB\nC");
    expect(linesWithControls(["INS", "TP\u000053", "BRCA2\u0007"])).toEqual([2, 3]);
  });

  it("reads a file by its bytes: UTF-8, UTF-16 with or without a mark, else Windows-1252; refuses a spreadsheet", () => {
    const bytes = (values: number[]) => new Uint8Array(values).buffer;
    expect(decodeFile(new TextEncoder().encode("INS\nCAFÉ").buffer)).toEqual({
      ok: true,
      text: "INS\nCAFÉ",
      encoding: "UTF-8",
    });
    expect(decodeFile(bytes([0x43, 0x41, 0x46, 0xc9]))).toEqual({ ok: true, text: "CAFÉ", encoding: "windows-1252" });
    expect(decodeFile(bytes([0xff, 0xfe, 0x49, 0, 0x4e, 0, 0x53, 0]))).toMatchObject({
      text: "INS",
      encoding: "UTF-16LE",
    });
    expect(decodeFile(bytes([0, 0x49, 0, 0x4e, 0, 0x53, 0, 0x0a]))).toMatchObject({
      text: "INS\n",
      encoding: "UTF-16BE",
    });
    expect(decodeFile(bytes([0x50, 0x4b, 0x03, 0x04, 1, 2]))).toMatchObject({ ok: false });
    expect(decodeFile(bytes([0x49, 0x4e, 0x53, 0, 0x0a]))).toMatchObject({ ok: false });
  });
});

describe("an outcome in one sentence", () => {
  const results = ORGANISMS.flatMap((organism) =>
    recorded(organism)
      .filter((e) => e.path.endsWith("/convert") && e.status === 200)
      .map((e) => JSON.parse(e.raw) as ConversionResult),
  );

  it("is short, whatever the answer's size, and names the query and the status", () => {
    const vocabulary = readVocabulary(vocabularyResponse());
    for (const result of results) {
      const sentence = conversionSentence(result, vocabulary);
      expect(sentence.length).toBeLessThan(400);
      expect(sentence).toContain(result.query_id);
      expect(sentence).toContain(capitalized(titleOf(vocabulary, "statuses", result.status)));
      expect(conversionTitle(result, vocabulary)).toContain(result.query_id);
    }
    expect(batchSentence(results.slice(0, 3), vocabulary)).toMatch(/^The batch of 3 identifiers is answered: /);
  });
});

describe("the showcase", () => {
  it("gives a conversion only for its exact query", () => {
    const result = { query_id: "X" } as ConversionResult;
    const showcase = {
      organism: "o",
      content_digest: null,
      checked_on: null,
      journeys: [
        {
          query: { identifier: "X", from_release: 48, to_release: null, to_database: null, explain: true },
          result,
          error: null,
        },
      ],
      cases: [],
    };
    expect(fromShowcase(showcase, { identifier: "X", from: 48 })).toBe(result);
    expect(fromShowcase(showcase, { identifier: "X" })).toBeNull();
    expect(fromShowcase(null, { identifier: "X", from: 48 })).toBeNull();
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

  it("waits out the wait a refusal names once, never sooner; refused again, it waits for the person", async () => {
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
    // Refused again: not asked again and again of a busy server.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("found no server: is asked again on a backoff of 5, 10, 20, 40, then 60 s, while the browser is online", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const load = vi.fn().mockImplementation(() => Promise.reject(new UnreachableError("down")));
    render(<Reader load={load} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const times: number[] = [];
    let at = 0;
    for (const wait of [5, 10, 20, 40, 60, 60]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(wait * 1000 - 200);
      });
      times.push(load.mock.calls.length);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      at += wait;
      times.push(load.mock.calls.length);
    }
    // Before each wait ends, no ask; just after it, one more.
    expect(times).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7]);
    expect(at).toBe(195);
    vi.useRealTimers();
  });

  it("found no server: is asked again at once when the server answers the load monitor again", async () => {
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
  it("is named in the chip by one rule: its common name; on a phone a name of one word, else the short binomial", () => {
    expect(chipName("homo_sapiens", false)).toBe("Human");
    expect(chipName("macaca_mulatta", false)).toBe("Rhesus macaque");
    expect(chipName("homo_sapiens", true)).toBe("Human");
    expect(chipName("sus_scrofa", true)).toBe("Pig");
    expect(chipName("macaca_mulatta", true)).toBe("M. mulatta");
    expect(chipName("macaca_fascicularis", true)).toBe("M. fascicularis");
    // An organism without a common name: its binomial, short on a phone.
    expect(chipName("oryzias_latipes", false)).toBe("Oryzias latipes");
    expect(chipName("oryzias_latipes", true)).toBe("O. latipes");
    // The chip's name is never cut with an ellipsis.
    const css = readFileSync(join(import.meta.dirname, "..", "src", "styles", "masthead.css"), "utf8");
    expect(css).not.toMatch(/\.org-chip__name \{[^}]*ellipsis/);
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
    window.history.replaceState(null, "", "/");
    render(<Link to="/method#method-evidence">How it is measured</Link>);
    fireEvent.click(screen.getByRole("link", { name: "How it is measured" }));
    expect(window.location.pathname + window.location.hash).toBe("/method#method-evidence");
    expect(scrolled).not.toHaveBeenCalled();
    render(<Link to="/batch">Batch</Link>);
    fireEvent.click(screen.getByRole("link", { name: "Batch" }));
    expect(scrolled).toHaveBeenCalledWith({ top: 0 });
  });
});

describe("the palette's words", () => {
  const organisms = [
    { organism: "homo_sapiens", aliases: ["human"] },
    { organism: "mus_musculus", aliases: ["mouse"] },
    { organism: "macaca_mulatta", aliases: [] },
    { organism: "macaca_fascicularis", aliases: [] },
  ];

  it("names an organism by a whole word of its names, only beside other words", () => {
    const named = (q: string) => namedIn(q, organisms);
    expect(named("accuracy mouse")).toEqual({ organisms: ["mus_musculus"], rest: "accuracy" });
    expect(named("Accuracy Mus musculus").organisms).toEqual(["mus_musculus"]);
    // A word two organisms share names both; a word's start names none.
    expect(named("graphs macaque")).toEqual({ organisms: ["macaca_mulatta", "macaca_fascicularis"], rest: "graphs" });
    expect(named("accuracy mou").organisms).toEqual([]);
    // The organism's name alone finds the organism's own entries, not every page in it.
    expect(named("mouse").organisms).toEqual([]);
    expect(named("crab-eating macaque").organisms).toEqual([]);
  });

  it("matches word by word, from an index built once that ranks as the words do", () => {
    const entries = [
      { id: "a", group: "Views", label: "Accuracy for one organism", words: "benchmarks mouse mus musculus" },
      { id: "t", group: "Views", label: "What each family is judged against", words: "truth families" },
    ];
    const index = indexed(entries);
    const [accuracy, truth] = index;
    expect(accuracy?.known).toContain("musculus");
    for (const q of ["accuracy mouse", "truth", "judged fam", "mus acc"])
      expect(ranked(index, [], q).map((e) => e.id)).toEqual(ranked(entries, [], q).map((e) => e.id));
    if (!accuracy || !truth) throw new Error("the index lost an entry");
    expect(matchScore(accuracy, "accuracy mouse")).toBe(1);
    expect(matchScore(truth, "truth")).toBe(1);
    expect(matchScore(accuracy, "accuracy pig")).toBe(0);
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
    for (const path of [
      "/",
      "/convert",
      "/batch",
      "/names",
      "/organisms",
      "/organisms/homo_sapiens",
      "/method",
      "/developers",
    ])
      expect(IN_ONE_GRAPH.has(routeOf(path).page), path).toBe(true);
    for (const path of [
      "/legal",
      "/legal/de",
      "/privacy",
      "/privacy/de",
      "/licences",
      "/accessibility",
      "/no/such/page",
    ])
      expect(IN_ONE_GRAPH.has(routeOf(path).page), path).toBe(false);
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

  it("chosen, keeps the page's view and place, and drops what belongs to one graph", async () => {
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
    at("/method?organism=sus_scrofa&stage=walk&accuracy=all#cite");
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
    expect(url.pathname).toBe("/method");
    expect(Object.fromEntries(url.searchParams)).toEqual({ stage: "walk", accuracy: "all", organism: "homo_sapiens" });
    expect(url.hash).toBe("#cite");
    // An identifier is asked of the other graph, with Ensembl's releases the other graph holds; a database it lacks
    // (at the release the question reads, as the api's final-databases says) is not carried.
    at("/convert?organism=sus_scrofa&id=TP53&from=60&to=70&db=uniprot&tab=path");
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
      tab: "path",
      organism: "homo_sapiens",
    });
    // On a graph's own page, the other graph's page, on the same tab and at the same place.
    at("/organisms/sus_scrofa?tab=history#history");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(view.getByRole("button"));
    url = new URL(window.location.href);
    expect(url.pathname + url.search).toBe("/organisms/homo_sapiens?tab=history");
    expect(url.hash).toBe("#history");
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
    window.history.replaceState(null, "", "/method");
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
      window.history.replaceState(null, "", "/method");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    // No view drew the new page before the old one was pictured.
    expect(log[0]).toBe("start:/organisms");
    expect(log.filter((l) => l.endsWith(":/method") && !l.startsWith("start"))).toEqual([]);
    browser.run();
    expect(log).toContain("pictured:/organisms");
    expect(log.filter((l) => /^[abc]:\/method$/.test(l)).sort()).toEqual(["a:/method", "b:/method", "c:/method"]);
    listen.mockRestore();
  });

  it("pictures the page it leads to, never its stand-in: it waits briefly for the page's code, else turns at once", async () => {
    window.history.replaceState(null, "", "/");
    const log: string[] = [];
    const browser = transitions(log);
    render(<Shown log={log} name="a" />);
    // The code arrives within the wait: the transition starts once it is in hand, and pictures the page.
    let arrive: () => void = () => undefined;
    setPageCode((path) =>
      path === "/method"
        ? new Promise<void>((resolve) => {
            arrive = resolve;
          })
        : null,
    );
    act(() => {
      navigate("/method");
    });
    expect(log.filter((l) => l.startsWith("start"))).toEqual([]);
    expect(window.location.pathname).toBe("/");
    await act(async () => {
      arrive();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(log.filter((l) => l.startsWith("start"))).toEqual(["start:/"]);
    browser.run();
    expect(window.location.pathname).toBe("/method");
    // The code takes longer than the wait: the page changes at once, with no transition.
    log.length = 0;
    vi.useFakeTimers();
    try {
      setPageCode((path) => (path === "/organisms" ? new Promise<void>(() => undefined) : null));
      act(() => {
        navigate("/organisms");
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CODE_WAIT_MS + 1);
      });
      expect(log.filter((l) => l.startsWith("start"))).toEqual([]);
      expect(window.location.pathname).toBe("/organisms");
      expect(log).toContain("a:/organisms");
    } finally {
      vi.useRealTimers();
      setPageCode(() => null);
    }
  });

  it("closes the cards and puts out the identifier lit before the old page is pictured", () => {
    window.history.replaceState(null, "", "/convert");
    const log: string[] = [];
    const browser = transitions(log);
    const turns = vi.fn();
    window.addEventListener(PAGE_TURN, turns);
    const view = render(
      <span data-testid="mark" {...litProps("ENSG00000141510.20", false)}>
        ENSG00000141510
      </span>,
    );
    act(() => {
      light("ENSG00000141510.20", view.getByTestId("mark"));
    });
    act(() => {
      navigate("/convert?id=TP53", { transition: true });
    });
    expect(turns).toHaveBeenCalledTimes(1);
    expect(log[0]).toBe("start:");
    browser.run();
    let lit: boolean | null = null;
    function Probe() {
      lit = useLit("ENSG00000141510");
      return null;
    }
    render(<Probe />);
    expect(lit).toBe(false);
    // A view kept in place (a tab: `replace`) keeps what is pointed at.
    act(() => {
      light("ENSG00000141510");
    });
    act(() => {
      navigate("/convert?id=TP53&tab=path", { replace: true });
    });
    expect(turns).toHaveBeenCalledTimes(1);
    expect(lit).toBe(true);
    window.removeEventListener(PAGE_TURN, turns);
  });

  it("puts out the light of an element that leaves the page while it holds it", async () => {
    function Mark({ shown }: { shown: boolean }) {
      return shown ? <span data-testid="mark">ENSG00000258606</span> : <em>gone</em>;
    }
    let lit: boolean | null = null;
    function Probe() {
      lit = useLit("ENSG00000258606");
      return null;
    }
    const view = render(
      <>
        <Mark shown />
        <Probe />
      </>,
    );
    act(() => {
      light("ENSG00000258606", view.getByTestId("mark"));
    });
    expect(lit).toBe(true);
    view.rerender(
      <>
        <Mark shown={false} />
        <Probe />
      </>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(lit).toBe(false);
  });

  it("fades the old page out in 120 ms under the new one, and lets no unpaired name stand as a ghost", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "src", "styles", "app.css"), "utf8");
    const rule = (selector: string) => {
      const at = css.indexOf(selector);
      expect(at, selector).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf("}", at));
    };
    expect(rule(":root.page-turning::view-transition-old(root)")).toMatch(/v2-fade-out var\(--dur-1\)/);
    expect(rule(":root.page-turning::view-transition-new(root)")).toMatch(/arrive var\(--dur-2\)/);
    for (const name of ["release-rule", "path", "field"]) {
      expect(css).toContain(`:root.page-turning::view-transition-old(${name}):only-child`);
      expect(css).toContain(`:root.page-turning::view-transition-new(${name}):only-child`);
    }
    expect(rule(":root.page-turning .mast")).toMatch(/view-transition-name: masthead/);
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
