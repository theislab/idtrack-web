// @vitest-environment jsdom
// "Server load": the card says how the server does and how long an answer takes now, and nothing else; a reading that is
// not current shows no number; the masthead's words stay while the card they opened stands.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, UnreachableError } from "../src/api/client";
import type { StatusResponse } from "../src/api/types";
import { ServerBusy, ServerLoadButton } from "../src/components/ServerLoad";
import { CLOSED_INTERVAL_MS, OPEN_INTERVAL_MS } from "../src/lib/load";
import { loadStore } from "../src/lib/loadStore";

const RAW = readFileSync(join(import.meta.dirname, "fixtures", "status_answer.json"), "utf8");
let status: StatusResponse;
let failing: Error | null;
/** The page has one store, so each test begins an hour after the one before it. */
let hour = 0;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 0, 1, (hour += 1)) });
  status = JSON.parse(RAW) as StatusResponse;
  Object.assign(status.requests.latency, { count: 40, p50_ms: 2.1, p95_ms: 118.4 });
  failing = null;
  vi.spyOn(api, "status").mockImplementation(() =>
    failing
      ? Promise.reject(failing)
      : Promise.resolve({ data: structuredClone(status), raw: RAW, requestId: null, serverTiming: null }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const later = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const card = () => screen.getByRole("dialog", { name: "Server load" });
const words = () =>
  [...card().querySelectorAll(".info-panel__text p")].map((p) => p.textContent.replace(/\u00a0/g, " "));

describe("the card", () => {
  it("says the state, how long an answer takes, and where every measurement is", async () => {
    render(<ServerLoadButton className="">Server load</ServerLoadButton>);
    const button = screen.getByRole("button", { name: "Server load" });
    expect(api.status).not.toHaveBeenCalled(); // nothing shows it
    fireEvent.click(button);
    await later(CLOSED_INTERVAL_MS);
    expect(words()).toEqual([
      "OK. No work waits.",
      "Half of the last 40 requests were answered within 3 ms, 95 in 100 within 119 ms.",
    ]);
    expect(card().querySelector("a")?.getAttribute("href")).toBe("/api/v1/status");
    expect(loadStore.getSnapshot().open).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(loadStore.getSnapshot().open).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("shows no number of a server that does not answer, and says when it asks again", async () => {
    render(<ServerLoadButton className="">Server load</ServerLoadButton>);
    fireEvent.click(screen.getByRole("button", { name: "Server load" }));
    await later(CLOSED_INTERVAL_MS);
    failing = new UnreachableError("The API cannot be reached.");
    await later(OPEN_INTERVAL_MS);
    const [state, asked, ...more] = words();
    expect(more).toEqual([]);
    expect(state).toBe("Unreachable. No answer from /status.");
    expect(asked).toMatch(/^Asked at [\d:]{8} · the last answer at [\d:]{8} · asks again at [\d:]{8}$/);
  });
});

describe('"Server busy"', () => {
  it("comes with the second answer that finds no worker free, and leaves once its card is closed", async () => {
    render(<ServerBusy className="" />);
    expect(screen.queryByRole("button")).toBeNull();
    status.requests.searches_queued = 3;
    await later(CLOSED_INTERVAL_MS + OPEN_INTERVAL_MS);
    fireEvent.click(screen.getByRole("button", { name: /^Server busy/ }));
    expect(words()[0]).toBe("Saturated. Work waits for a free worker.");
    // The server is well again while the card stands: the card says so, and stays with its button.
    status.requests.searches_queued = 0;
    await later(OPEN_INTERVAL_MS);
    expect(words()[0]).toBe("OK. No work waits.");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await later(OPEN_INTERVAL_MS);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
