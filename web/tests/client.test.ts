// The client reads the api's answers and refusals as they are, and tells an unreachable api from a refusal.
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, forgetAnswers, queryString, UnexpectedAnswerError, UnreachableError } from "../src/api/client";
import type { JoinRequest } from "../src/api/types";
import { fixture } from "./fixtures";

function respond(status: number, body: string, headers: Record<string, string> = {}) {
  return vi.fn(() => Promise.resolve(new Response(body, { status, headers })));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("queryString", () => {
  it("leaves out empty values, so the api's defaults hold", () => {
    expect(
      queryString({ identifier: "INS", to_release: null, final_database: "", explain: true, from_release: undefined }),
    ).toBe("?identifier=INS&explain=true");
    expect(queryString({})).toBe("");
  });
});

describe("api", () => {
  it("returns the parsed answer and the bytes as sent", async () => {
    const recorded = fixture("sus_scrofa", "convert_symbol_ins");
    const fetch = respond(200, recorded.raw, { "content-type": "application/json", "x-request-id": "abc" });
    vi.stubGlobal("fetch", fetch);
    const answer = await api.convert("sus_scrofa", { identifier: "INS", explain: true });
    expect(answer.raw).toBe(recorded.raw);
    expect(answer.data).toEqual(JSON.parse(recorded.raw));
    expect(answer.requestId).toBe("abc");
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/organisms/sus_scrofa/convert?identifier=INS&explain=true",
      expect.anything(),
    );
  });

  it("reads a refusal into an ApiError with the api's code, message and request id", async () => {
    const recorded = fixture("sus_scrofa", "error_unknown_release");
    vi.stubGlobal("fetch", respond(400, recorded.raw, { "content-type": "application/json", "x-request-id": "r1" }));
    const error = await api.convert("sus_scrofa", { identifier: "INS", to_release: 999 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const body = (JSON.parse(recorded.raw) as { error: { code: string; message: string } }).error;
    expect((error as ApiError).body.code).toBe("unknown_release");
    expect((error as ApiError).body.message).toBe(body.message);
    expect((error as ApiError).status).toBe(400);
  });

  it("reads Retry-After of a rate limit", async () => {
    const body = JSON.stringify({
      error: {
        code: "rate_limited",
        message: "Too many requests.",
        argument: null,
        allowed: null,
        details: null,
        request_id: "x",
      },
    });
    vi.stubGlobal(
      "fetch",
      respond(429, body, { "content-type": "application/json", "x-request-id": "x", "retry-after": "7" }),
    );
    const error = (await api.health().catch((e: unknown) => e)) as ApiError;
    expect(error.retryAfter).toBe(7);
  });

  it("calls a failed connection unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    await expect(api.health()).rejects.toBeInstanceOf(UnreachableError);
  });

  it("calls a proxy's answer for a down api unreachable", async () => {
    vi.stubGlobal("fetch", respond(502, "<html>Bad Gateway</html>", { "content-type": "text/html" }));
    const error = (await api.health().catch((e: unknown) => e)) as UnreachableError;
    expect(error).toBeInstanceOf(UnreachableError);
    expect(error.status).toBe(502);
  });

  it("tells the site's proxy, which answers a down api in the api's form, by the missing request id", async () => {
    const body = JSON.stringify({ error: { code: "server_busy", message: "Not answering.", request_id: null } });
    const json = { "content-type": "application/json", "retry-after": "5" };
    vi.stubGlobal("fetch", respond(503, body, json));
    const down = (await api.health().catch((e: unknown) => e)) as UnreachableError;
    expect(down).toBeInstanceOf(UnreachableError);
    expect([down.status, down.retryAfter]).toEqual([503, 5]);
    vi.stubGlobal("fetch", respond(503, body, { ...json, "x-request-id": "x" }));
    await expect(api.health()).rejects.toBeInstanceOf(ApiError);
  });

  it("refuses an answer that is not JSON", async () => {
    vi.stubGlobal("fetch", respond(200, "<html></html>", { "content-type": "text/html", "x-request-id": "y" }));
    await expect(api.health()).rejects.toBeInstanceOf(UnexpectedAnswerError);
  });

  it("keeps a TSV export as text", async () => {
    const recorded = fixture("sus_scrofa", "batch_tsv");
    vi.stubGlobal(
      "fetch",
      respond(200, recorded.raw, { "content-type": "text/tab-separated-values; charset=utf-8", "x-request-id": "t" }),
    );
    const answer = await api.joinFile("sus_scrofa", { a: ["INS"], b: ["INS"] } as unknown as JoinRequest, "tsv");
    expect(answer.raw).toBe(recorded.raw);
    expect(answer.data).toBe(recorded.raw);
  });
});

describe("the searches of a page", () => {
  /** A server that answers a question when it is told to: the parts asked so far, and how to answer or fail one. */
  function slowServer() {
    const asked: string[] = [];
    const ends = new Map<string, (answers: boolean) => void>();
    const raw = fixture("sus_scrofa", "convert_symbol_ins").raw;
    vi.stubGlobal("fetch", (url: string) => {
      const part = url.replace(/^.*sus_scrofa\//, "").replace(/\?.*(identifier|name)=/, " ");
      asked.push(part);
      return new Promise<Response>((resolve, reject) => {
        ends.set(part, (answers) => {
          if (answers)
            resolve(new Response(raw, { headers: { "content-type": "application/json", "x-request-id": "s" } }));
          else reject(new TypeError("Failed to fetch"));
        });
      });
    });
    /** Every question that can be sent by now is. */
    const all = () => new Promise((resolve) => setTimeout(resolve, 5));
    const end = async (part: string, answers = true) => {
      ends.get(part)?.(answers);
      await all();
    };
    return { asked, all, end };
  }
  const named = (identifier: string) => ({ identifier, from_release: null, inference: true });

  it("are two at once at most, those of what is read first before those of the further parts", async () => {
    forgetAnswers();
    const { asked, all, end } = slowServer();
    const told: Promise<unknown>[] = [
      api.eachDatabase("sus_scrofa", { ...named("A"), to_release: 116 }),
      api.evidenceCheck("sus_scrofa", { identifier: "A" }),
      api.convert("sus_scrofa", { identifier: "A" }),
      api.convert("sus_scrofa", { identifier: "B" }),
      api.convert("sus_scrofa", { identifier: "C" }),
    ].map((one) => one.catch(() => undefined));
    await all();
    expect(asked).toEqual(["convert A", "convert B"]);
    await end("convert A");
    expect(asked.slice(2)).toEqual(["convert C"]);
    // A question that comes to nothing gives its place up too.
    await end("convert B", false);
    expect(asked[3]).toMatch(/^convert\/each-database/);
    await end("convert C");
    expect(asked[4]).toMatch(/^convert\/evidence-check/);
    await end(asked[3] ?? "");
    await end(asked[4] ?? "");
    await Promise.all(told);
  });

  it("leave the line when nobody waits for them, and let what searches nothing pass", async () => {
    forgetAnswers();
    const { asked, all, end } = slowServer();
    const left = new AbortController();
    const told: Promise<unknown>[] = [
      api.convert("sus_scrofa", { identifier: "D" }),
      api.convert("sus_scrofa", { identifier: "E" }),
      api.convert("sus_scrofa", { identifier: "F" }, { signal: left.signal }),
      api.convert("sus_scrofa", { identifier: "G" }),
      api.health(),
    ].map((one) => one.catch((error: unknown) => (error as Error).name));
    await all();
    expect(asked).toEqual(["convert D", "convert E", "/api/v1/health"]);
    left.abort();
    expect(await told[2]).toBe("AbortError");
    await end("convert D");
    expect(asked[3]).toBe("convert G");
    for (const part of ["convert E", "convert G", "/api/v1/health"]) await end(part);
    await Promise.all(told);
  });
});
