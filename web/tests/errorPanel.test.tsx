// @vitest-environment jsdom
// The error panel states what the api returned: the code, the message, what to change, and the wait it names.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError, UnreachableError } from "../src/api/client";
import type { ErrorBody } from "../src/api/types";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { Refusal } from "../src/components/refusalPart";
import { listBegins } from "../src/lib/list/onItsWay";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { fixture, vocabularyResponse } from "./fixtures";

// The words of a refusal are a part of their own, here already.
beforeAll(() => Refusal.preload());

const vocabulary = readVocabulary(vocabularyResponse());

afterEach(cleanup);

describe("ErrorPanel", () => {
  it("shows the code, the message, what to change, the accepted values and the request id", () => {
    const body = (JSON.parse(fixture("sus_scrofa", "error_unknown_release").raw) as { error: ErrorBody }).error;
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <ErrorPanel error={new ApiError(400, body, null)} />
      </VocabularyContext.Provider>,
    );
    expect(screen.getByText("unknown_release")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "The API’s message" }));
    // The message reads as prose: its code spans are set as code, not shown with their backticks.
    expect(document.querySelector(".fold__body")?.textContent).toBe(body.message.replace(/`/g, ""));
    expect(document.querySelector(".fold__body code")?.textContent).toBe("to_release");
    expect(document.querySelector("h2.notice__title")).toBeTruthy();
    expect(document.querySelector(".notice__title")?.textContent).toBe(vocabulary.errors.get("unknown_release")?.title);
    expect(screen.getByText(body.request_id)).toBeTruthy();
    // The accepted releases as one run: its two ends and its count.
    const allowed = (body.allowed ?? []).map(Number);
    expect(allowed.length).toBeGreaterThan(1);
    expect(
      screen.getByText(
        `${String(Math.min(...allowed))} to ${String(Math.max(...allowed))} (${String(allowed.length)} values)`,
        { exact: false },
      ),
    ).toBeTruthy();
  });

  it("lists every problem of an invalid request that its message does not already say", () => {
    const body = (JSON.parse(fixture("sus_scrofa", "error_batch_type").raw) as { error: ErrorBody }).error;
    render(<ErrorPanel error={new ApiError(400, body, null)} />);
    const said = document.querySelector(".notice__prose")?.textContent ?? "";
    for (const detail of body.details ?? []) {
      if (body.message.includes(detail.message)) {
        expect(said).toContain(detail.message);
        expect(screen.queryByText(detail.location.join("."))).toBeNull();
      } else expect(screen.getByText(detail.location.join("."))).toBeTruthy();
    }
    const extra = {
      ...body,
      message: "The request is not valid.",
      details: [{ location: ["body", "identifiers"], message: "Input should be a valid list" }],
    };
    cleanup();
    render(<ErrorPanel error={new ApiError(400, extra, null)} />);
    expect(screen.getByText("body.identifiers")).toBeTruthy();
  });

  it("says a missing value in the words of the form, with the api's message a press away", () => {
    const body = {
      code: "missing_value" as const,
      message: "`identifier`='nan' stands for a missing value, not an identifier.",
      argument: "identifier",
      allowed: null,
      details: null,
      request_id: "r",
    };
    render(<ErrorPanel error={new ApiError(400, body, null)} />);
    expect(document.querySelector(".notice__prose")?.textContent).toMatch(
      /^A table writes a missing value like this\./,
    );
    fireEvent.click(screen.getByRole("button", { name: "The API’s message" }));
    expect(document.querySelector(".fold__body")?.textContent).toBe(
      "identifier=‘nan’ stands for a missing value, not an identifier.",
    );
  });

  it("counts a refusal's wait down on its button, which is pressed only when the wait is over", () => {
    vi.useFakeTimers();
    try {
      const body = {
        code: "rate_limited" as const,
        message: "Too many requests.",
        argument: null,
        allowed: null,
        details: null,
        request_id: "r",
      };
      let tried = 0;
      render(<ErrorPanel error={new ApiError(429, body, 3)} onRetry={() => (tried += 1)} />);
      const button = screen.getByRole("button", { name: /Try again in 3 s/ });
      expect((button as HTMLButtonElement).disabled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(3100);
      });
      const ready = screen.getByRole("button", { name: "Try again" });
      expect((ready as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(ready);
      expect(tried).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says of a busy server how long to wait, and keeps the words of its queue for who asks", () => {
    const message = "The search waited 15.2 s, more than the 15 s a search may wait (`queue_seconds`).";
    const body = {
      code: "server_busy" as const,
      message,
      argument: null,
      allowed: null,
      details: null,
      request_id: "r",
    };
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <ErrorPanel error={new ApiError(503, body, 5)} context="The list" />
      </VocabularyContext.Provider>,
    );
    const wait = screen.getByText(/^It can be asked again in 5 s\.$/);
    expect(wait.closest("p")?.textContent).toBe("The server refused the list. It can be asked again in 5 s.");
    // It counts down, so it is not spoken anew.
    expect(wait.getAttribute("aria-live")).toBe("off");
    expect(screen.queryByText(/queue_seconds/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "The API’s message" }));
    expect(screen.getByText("queue_seconds")).toBeTruthy();
  });

  it("says a wait for the visitor's own share quietly, and names the list that uses it", () => {
    const body = {
      code: "rate_limited" as const,
      message: "This client's balance of search time is used up.",
      argument: null,
      allowed: null,
      details: null,
      allowance: "search_seconds" as const,
      request_id: "r7",
    };
    const said = () => {
      cleanup();
      render(<ErrorPanel error={new ApiError(429, body, 5)} context="The conversion" onRetry={() => undefined} />);
      return document.querySelector(".notice__prose")?.textContent;
    };
    expect(said()).toBe("Your share of the server’s search time is used up. This can be asked again in 5 s.");
    const [first, second] = [listBegins(), listBegins()];
    expect(said()).toBe("Your lists are using your share of the server; this can be asked again in 5 s.");
    second();
    expect(said()).toBe("Your list is using your share of the server; this can be asked again in 5 s.");
    first();
    // It is no failure: neither an alert nor a heading, and what the api calls it is for who asks.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText("r7")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "The API’s message" }));
    expect(screen.getByText("r7").closest("p")?.textContent).toBe("rate_limited · status 429 · request r7");
  });

  it("says that the browser is offline, apart from a server that does not answer", () => {
    render(<ErrorPanel error={new UnreachableError("offline", null, true)} />);
    expect(screen.getByRole("heading", { name: "This browser is offline" })).toBeTruthy();
  });

  it("tells an unreachable api apart and offers to try again", () => {
    let tried = 0;
    render(<ErrorPanel error={new UnreachableError("down")} onRetry={() => (tried += 1)} />);
    expect(screen.getByText("The server does not answer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(tried).toBe(1);
  });
});
