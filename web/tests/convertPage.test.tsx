// @vitest-environment jsdom
// The page of a conversion (pages/ConvertPage.tsx): its address is made whole at once, so that kept or sent it asks the
// same question; the line over the answer unfolds the form in its place and folds it again; a slow, a stopped, a
// refused and an impossible question each say so in the page's own terms, with a way on.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAnswers } from "../src/api/client";
import { AnswerView } from "../src/lib/answerPart";
import { plainConversion } from "../src/lib/convertParameters";
import { OrganismsProvider } from "../src/lib/organisms";
import { addRecent } from "../src/lib/recent";
import { NOT_WHOLE_YET } from "../src/lib/recovery";
import { ReleaseDatesProvider } from "../src/lib/releaseDatesContext";
import { keepAsked } from "../src/lib/typedQuestion";
import { ConvertPage } from "../src/pages/ConvertPage";
import { description, fixture } from "./fixtures";

const graph = description("homo_sapiens");
const digest = graph.content_digest?.slice(0, 12) ?? "";
const reply = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

/** A server that says of itself that a search is running. */
const searching = readFileSync(join(import.meta.dirname, "fixtures", "status_answer.json"), "utf8").replace(
  /"searches_running":\s*\d+/g,
  '"searches_running":1',
);
/** How a conversion is answered in the test at hand, and what the server says of itself (null: no word); the addresses
 *  asked. */
let convert: (url: URL, signal?: AbortSignal | null) => Promise<Response>;
let status: string | null = null;
let asked: URL[] = [];
const recordedAnswer = (name: string) => () => Promise.resolve(reply(fixture("homo_sapiens", name).raw));

beforeEach(() => {
  forgetAnswers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  // Nothing asked before in this visit.
  keepAsked("homo_sapiens", plainConversion(""));
  asked = [];
  convert = recordedAnswer("convert_became_renamed");
  status = null;
  vi.stubGlobal("scrollTo", () => undefined);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
    asked.push(url);
    const name = url.pathname.replace("/api/v1/", "");
    if (name === "organisms") return Promise.resolve(reply(JSON.stringify({ organisms: [graph] })));
    if (["version", "vocabulary", "limits", "releases"].includes(name))
      return Promise.resolve(reply(fixture("homo_sapiens", name).raw));
    if (name.endsWith("/convert")) return convert(url, init?.signal);
    if (name === "status" && status !== null) return Promise.resolve(reply(status));
    return new Promise<Response>(() => undefined);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(address: string) {
  window.history.replaceState(null, "", address);
  return render(
    <OrganismsProvider>
      <ReleaseDatesProvider>
        <ConvertPage />
      </ReleaseDatesProvider>
    </OrganismsProvider>,
  );
}
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
const conversionsAsked = () => asked.filter((url) => url.pathname.endsWith("/convert"));
/** The page's first heading once it reads so. */
const said = (sentence: string | RegExp = "GNB2L1 is now RACK1.") =>
  waitFor(
    () => {
      const heading = screen.getByRole("heading", { level: 1 }).textContent;
      if (typeof sentence === "string") expect(heading).toBe(sentence);
      else expect(heading).toMatch(sentence);
    },
    { timeout: 5000 },
  );

describe("the address", () => {
  it("is made whole at once: the target release and the graph, asked once", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    await said();
    expect(address()).toEqual({ organism: "homo_sapiens", id: "GNB2L1", from: "75", to: "116", graph: digest });
    expect(conversionsAsked()).toHaveLength(1);
    expect(conversionsAsked()[0]?.searchParams.get("to_release")).toBe("116");
    expect(document.title).toContain("GNB2L1 is now RACK1");
  });

  it("keeps the graph it was made on, and says that this is another", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75&to=116&graph=0123456789ab");
    await said();
    expect(address()["graph"]).toBe("0123456789ab");
    expect(screen.getByText("This link was made on other data")).toBeTruthy();
  });

  it("keeps a word the page does not know, so that what is said of it stands", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75&release=80");
    await said();
    expect(address()).toMatchObject({ to: "116", graph: digest, release: "80" });
  });

  it("that names no release says so and asks nothing", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&to=soon");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Not a release: soon");
    expect(alert.textContent).toContain("A release is a whole number.");
    expect(conversionsAsked()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Convert without the target release" }));
    await waitFor(() => {
      expect(conversionsAsked()).toHaveLength(1);
    });
    expect(address()["to"]).toBe("116");
  });
});

describe("the line over the answer", () => {
  it("says how it was asked; Edit unfolds the form in its place, and Escape and Cancel fold it", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    await said();
    const line = document.querySelector(".asked");
    expect(line?.textContent).toContain("Written at release 75 (Feb 2014)");
    expect(line?.textContent).toContain("converted to release 116");
    for (const leave of ["Escape", "Cancel"]) {
      fireEvent.click(screen.getByRole("button", { name: /^Edit/ }));
      const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Identifier" });
      expect(document.querySelector(".asked")).toBeNull();
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe("GNB2L1");
      // The answer stays under the form.
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("GNB2L1 is now RACK1.");
      if (leave === "Escape") fireEvent.keyDown(field, { key: "Escape" });
      else fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(document.querySelector(".asked")).not.toBeNull();
    }
    expect(conversionsAsked()).toHaveLength(1);
  });

  it("gives the form back changed: another identifier is another address and another answer", async () => {
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    await said();
    fireEvent.click(screen.getByRole("button", { name: /^Edit/ }));
    convert = recordedAnswer("convert_became_merged");
    fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: " DHRS3 " } });
    fireEvent.click(screen.getByRole("button", { name: "Convert" }));
    await said(/^DHRS3 is still the symbol of ENSG00000162496/);
    expect(address()).toMatchObject({ id: "DHRS3", from: "75", to: "116", graph: digest });
    expect(document.querySelector(".asked")).not.toBeNull();
  });
});

describe("a conversion on its way", () => {
  it("says so after a moment, and after a longer one can be stopped and asked again", async () => {
    // The page's clock stands still but where the test moves it.
    vi.useFakeTimers();
    convert = () => new Promise<Response>(() => undefined);
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    while (!conversionsAsked().length) await act(() => vi.advanceTimersByTimeAsync(0));
    // What was asked stands where its sentence will.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("GNB2L1: converting");
    expect(screen.queryByText("Converting…")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(screen.getByText("Converting…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(screen.getByText("This takes longer than usual.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/^The conversion was cancelled\./)).toBeTruthy();
    vi.useRealTimers();
    convert = recordedAnswer("convert_became_renamed");
    fireEvent.click(screen.getByRole("button", { name: "Convert it again" }));
    await said();
  });

  it("that finds no server keeps its notice and the focus while it asks again by itself, then gives it the answer", async () => {
    vi.useFakeTimers();
    convert = () => Promise.reject(new TypeError("Failed to fetch"));
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    const alert = () => screen.getByRole("alert");
    /** What of the notice is spoken: all but what is said to be left unspoken as it changes. */
    const spoken = () => {
      const copy = alert().cloneNode(true) as HTMLElement;
      for (const quiet of copy.querySelectorAll('[aria-live="off"]')) quiet.remove();
      return copy.textContent;
    };
    while (!screen.queryByRole("alert")) await act(() => vi.advanceTimersByTimeAsync(0));
    const [notice, words] = [alert(), spoken()];
    const again = screen.getByRole("button", { name: "Try again" });
    again.focus();
    for (const [asked, wait, next] of [
      [2, 5, 10],
      [3, 10, 20],
    ] as const) {
      expect(alert().textContent).toContain(`asked again in ${String(wait)} s`);
      await act(() => vi.advanceTimersByTimeAsync(wait * 1000));
      expect(conversionsAsked()).toHaveLength(asked);
      expect(alert().textContent).toContain(`asked again in ${String(next)} s`);
      expect(alert()).toBe(notice);
      expect(spoken()).toBe(words);
      expect(document.activeElement).toBe(again);
    }
    convert = recordedAnswer("convert_became_renamed");
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    vi.useRealTimers();
    await said();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    });
  });

  it("says why it may take long only where the server is known to search, and else that no answer has come yet", async () => {
    vi.useFakeTimers();
    // Later than the test before asked the server for its state, which it is asked every two seconds at most.
    vi.setSystemTime(Date.now() + 60_000);
    convert = () => new Promise<Response>(() => undefined);
    status = searching;
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75");
    while (!conversionsAsked().length) await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(2200));
    expect(screen.getByText("This takes longer than usual: many genes may carry this name.")).toBeTruthy();
    // Where the page's own code is what is missing, it says that, whatever else the server is searching for.
    const ready = vi.spyOn(AnswerView, "ready").mockReturnValue(false);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.getByText(NOT_WHOLE_YET)).toBeTruthy();
    ready.mockRestore();
    cleanup();
    status = null;
    convert = (_, signal) =>
      new Promise<Response>((_answer, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    const before = conversionsAsked().length;
    open("/convert?organism=homo_sapiens&id=RACK1&from=75");
    while (conversionsAsked().length === before) await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(8100));
    expect(screen.getByText(/^No answer has come yet\. If none comes, it is asked again by itself\.$/)).toBeTruthy();
    // It is: the server takes 35 s at most, and its answer some on the way.
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(conversionsAsked()).toHaveLength(before + 2);
  });

  it("that the API refuses says why, with the form open and the way without what was refused", async () => {
    convert = (url) =>
      url.searchParams.get("to_release") === "999"
        ? Promise.resolve(reply(fixture("homo_sapiens", "error_unknown_release").raw, 404))
        : recordedAnswer("convert_became_renamed")();
    open("/convert?organism=homo_sapiens&id=GNB2L1&from=75&to=999");
    const alert = await screen.findByRole("alert");
    expect(alert.querySelector(".notice__title")).toBeTruthy();
    // What is accepted is said once, beside the choice.
    expect(alert.textContent).not.toContain("Accepted for");
    expect(document.querySelector(".field__error")?.textContent).toMatch(
      /^999 is no release of this data\. This site has human data from release \d+ to \d+\.$/,
    );
    expect(screen.getByRole("textbox", { name: "Identifier" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Convert without the target release" }));
    await said();
    expect(address()["to"]).toBe("116");
  });
});

describe("the page before a question", () => {
  it("asks for an identifier, and keeps the conversions opened here a press away", async () => {
    addRecent({ organism: "homo_sapiens", identifier: "GNB2L1", from: "75", to: "116", db: null });
    open("/convert?organism=homo_sapiens");
    const recent = await screen.findByRole("link", { name: /^GNB2L1 ?at 75$/ });
    expect(recent.getAttribute("href")).toContain("from=75");
    fireEvent.click(screen.getByRole("button", { name: "Convert" }));
    expect(screen.getByText("Enter an identifier to convert.")).toBeTruthy();
    expect(conversionsAsked()).toHaveLength(0);
  });

  it("has its field before the organisms are known, and keeps what is typed there", async () => {
    open("/convert?organism=homo_sapiens");
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Identifier" });
    // Asked from here by the browser alone, it stays in the organism of the address.
    expect([...new FormData(field.form ?? undefined).entries()]).toEqual([
      ["organism", "homo_sapiens"],
      ["id", ""],
    ]);
    fireEvent.change(field, { target: { value: "GNB2L1" } });
    await screen.findByRole("button", { name: /^More settings/ });
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Identifier" }).value).toBe("GNB2L1");
  });
});
