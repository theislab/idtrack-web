// @vitest-environment jsdom
// An answer folded to its few controls and its plain words: one menu for Copy, Save and Cite (on a phone Edit in it
// too); a caution's way on made by one function wherever it stands; the Evidence tab's count saying what it counts;
// a tie, no target and no conversion each said once in a sentence about this answer; the Record without the verdict's
// facts again; the answer in every database one fold away; the waiting line that holds its room and counts nothing;
// and the answer's frame, drawn without script, holding the verdict's place.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { forgetAnswers } from "../src/api/client";
import { ResultSkeleton } from "../src/components/ResultSkeleton";
import { ResultView } from "../src/components/ResultView";
import { evidenceCount } from "../src/lib/evidenceWords";
import { WaitingLine } from "../src/pages/ConvertPage";
import { eventCount, noConversionHeadline, threadSentence } from "../src/lib/answerWords";
import { evidenceOf } from "../src/lib/evidence";
import { pathSummary } from "../src/lib/pathLayout";
import { buildModel } from "../src/lib/pathModel";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { frameHtml, FRAMES } from "../src/prerender";
import { openTab, resetAddress } from "./disclose";
import { description, fixture, recorded, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const load = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as ConversionResult;

/** The recorded answers of a graph served by their address, as the api sent them. */
function serveRecorded(organism: string) {
  const entries = recorded(organism);
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
    const entry = entries.find((e) => {
      if (`/api/v1${e.path}` !== url.pathname) return false;
      const query = Object.entries(e.query).map(([k, v]) => [k, String(v)]);
      const asked = [...url.searchParams.entries()];
      return query.length === asked.length && query.every(([k, v]) => url.searchParams.get(k ?? "") === v);
    });
    if (!entry) return Promise.reject(new Error(`no recorded answer for ${url.pathname}${url.search}`));
    return Promise.resolve(
      new Response(entry.raw, { status: entry.status, headers: { "content-type": "application/json" } }),
    );
  });
}

function show(organism: string, name: string, apiUrl: string | null = null) {
  const entry = fixture(organism, name);
  const result = JSON.parse(entry.raw) as ConversionResult;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={result}
        raw={entry.raw}
        description={description(organism)}
        requestedDatabase={(entry.query["final_database"] as string | undefined) ?? null}
        apiUrl={apiUrl}
      />
    </VocabularyContext.Provider>,
  );
  return result;
}

const text = (selector: string) => document.querySelector(selector)?.textContent ?? "";

beforeEach(() => {
  forgetAnswers();
  serveRecorded("homo_sapiens");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetAddress();
});

describe("the verdict's actions", () => {
  it("are Edit and one menu, 'This answer', its choices in groups: where to go on, copy, save", () => {
    show("homo_sapiens", "convert_showcase_merge");
    const actions = document.querySelector(".answer__actions");
    // Copy and Cite are no longer two controls: one menu.
    expect(actions?.querySelectorAll("button")).toHaveLength(1);
    const menu = screen.getByRole("button", { name: /^This answer: / });
    // A menu: its words, then ▾.
    expect(menu.textContent).toBe("This answer▾");
    fireEvent.click(menu);
    const groups = [...document.querySelectorAll(".answer__more-group")];
    expect(groups.map((g) => g.querySelector(".answer__more-head")?.textContent)).toEqual(["Go on", "Copy", "Save"]);
    for (const group of groups) expect(group.getAttribute("role")).toBe("group");
    // The answer's ways on stand here once (its identifier is plain text: no menu, no link on it).
    expect(screen.getByRole("link", { name: /^Its names at release/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Open it in Convert at release/ })).toBeTruthy();
    expect(document.querySelector(".answer__target a, .answer__target button")).toBeNull();
    // Nothing in the menu opens again: no fold, menu, switch or drawer; every choice acts or navigates.
    expect(
      document.querySelectorAll(
        ".answer__more-list [aria-expanded], .answer__more-list details, .answer__more-list [aria-haspopup]",
      ),
    ).toHaveLength(0);
    // The raw answer is called the API's answer here as on the Record.
    expect(screen.getByRole("button", { name: /^The API's answer/ })).toBeTruthy();
    // The raw answer is one choice (saved; it is read on the Record tab), and no choice that stays on the site says ↗.
    expect(screen.queryByRole("link", { name: /^The API's answer, opened/ })).toBeNull();
    for (const link of document.querySelectorAll<HTMLAnchorElement>(".answer__more-list a"))
      if (
        new URL(link.href, "http://page.invalid").origin === "http://page.invalid" ||
        link.href.startsWith(location.origin)
      )
        expect(link.textContent).not.toContain("↗");
    expect(screen.queryByRole("button", { name: /^Cite this conversion/ })).toBeNull();
  });
});

describe("a caution's way on", () => {
  it("stands once on the verdict's line and once on Evidence, by one function", () => {
    const result = show("homo_sapiens", "convert_other_release_rnr1");
    const marks = evidenceOf(result, vocabulary).filter((m) => m.tone === "caution");
    const ways = marks.reduce((n, m) => n + (m.readAt !== undefined ? 1 : 0) + (m.ask ? 1 : 0), 0);
    expect(ways).toBeGreaterThan(0);
    const verdictLinks = [...document.querySelectorAll(".answer__cautions a")].map((a) => a.textContent);
    expect(verdictLinks).toHaveLength(ways);
    expect(new Set(verdictLinks).size).toBe(verdictLinks.length);
    openTab(/^Evidence/);
    for (const link of verdictLinks)
      expect([...document.querySelectorAll(".evidence-list a")].filter((a) => a.textContent === link)).toHaveLength(1);
  });
});

describe("the Evidence tab's count", () => {
  it("says what it counts: cautions, then notes, each named", () => {
    const mark = (tone: "caution" | "note") => ({ tone }) as ReturnType<typeof evidenceOf>[number];
    expect(evidenceCount([mark("caution"), mark("note"), mark("note"), mark("note")])).toEqual({
      n: 1,
      words: "caution · 3 notes",
    });
    expect(evidenceCount([mark("note")])).toEqual({ n: 1, words: "note" });
    expect(evidenceCount([mark("caution"), mark("caution")])).toEqual({ n: 2, words: "cautions" });
  });
});

describe("the verdict's sentences", () => {
  it("say a tie of genes in one sentence about this answer, the criteria left to the Decision tab", () => {
    const result = show("homo_sapiens", "convert_showcase_tie");
    const genes = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene)).size;
    expect(text(".answer__sentence")).toBe(
      `These ${String(genes)} genes are equal on every criterion IDTrack applies; ${genes === 2 ? "both" : "all"} are the best answer.`,
    );
    // The tie is said by the status and this sentence: not again over the answer, not by the vocabulary's definition.
    expect(text(".answer__count")).not.toMatch(/tie/);
    expect(document.body.textContent).not.toContain(vocabulary.statuses.get("tie") ?? "-");
  });

  it("say no conversion by a headline true of either direction, and of bridges off", () => {
    expect(noConversionHeadline(48, true)).toBe(
      "No gene at release 48: neither Ensembl's history nor an allowed bridge leads there.",
    );
    expect(noConversionHeadline(48, false)).toBe(
      "No gene at release 48: Ensembl's history leads to none, and bridges are off.",
    );
  });

  it("follow the bridges asked on the page", () => {
    show(
      "homo_sapiens",
      "convert_backward_no_conversion",
      "/api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000237495.3&to_release=48&allow_bridges=false",
    );
    expect(text(".answer__headline")).toContain("bridges are off");
  });

  it("count Ensembl's events one way: the verdict, the Record and the drawing's sentence", () => {
    const result = show("homo_sapiens", "convert_showcase_merge");
    const model = buildModel(result);
    const counted = eventCount(model);
    expect(counted).not.toBeNull();
    expect(text(".answer__sentence")).toContain(`${String(counted?.count)} of ${counted?.kinds ?? "-"}`);
    expect(pathSummary(model)).toContain(`${String(counted?.count)} of ${counted?.kinds ?? "-"}`);
    openTab("Record");
    expect(text(".anatomy")).toContain(`, ${String(counted?.count)} of them ${counted?.kinds ?? "-"}`);
    // The thread in miniature names its events too.
    expect(threadSentence(model)).toMatch(/^The answer's path in miniature, from release 64 to 48: Ensembl's /);
  });
});

describe("the Record", () => {
  it("says where the answer was answered without its id or status again, its dates without parentheses", () => {
    const result = show("homo_sapiens", "convert_showcase_merge");
    openTab("Record");
    const answered = [...document.querySelectorAll(".anatomy__stage")].find((s) =>
      s.textContent.startsWith("Answered"),
    );
    const target = result.candidates.find((c) => c.best)?.target ?? "-";
    expect(answered?.textContent).not.toContain(target);
    expect(answered?.textContent).not.toMatch(/Converted/);
    expect(text(".anatomy")).not.toMatch(/\(\w{3} \d{4}\)/);
    expect(text(".answer__facts")).not.toMatch(/\((human|search|no search|304)/);
  });
});

describe("the Reading tab", () => {
  it("opens the answer in every database on a press, a database a line, each line a link to that conversion", async () => {
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
      if (!url.pathname.endsWith("/convert/each-database")) return Promise.reject(new Error("not recorded"));
      const tp53 = load("homo_sapiens", "convert_tp53");
      const body = {
        organism: "homo_sapiens",
        arguments: {
          identifier: "TP53",
          from_release: null,
          to_release: 115,
          from_database: null,
          allow_bridges: true,
        },
        to_release: 115,
        conversions: [
          {
            database: "HGNC Symbol",
            result: { ...tp53, candidates: tp53.candidates.map((c) => ({ ...c, target: "TP53" })) },
          },
          {
            database: "CCDS",
            result: { ...tp53, candidates: tp53.candidates.map((c) => ({ ...c, target: "CCDS11118" })) },
          },
        ],
      };
      return Promise.resolve(
        new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
      );
    });
    show("homo_sapiens", "convert_tp53");
    openTab("Reading");
    expect(document.querySelector(".every-db")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^In every database at 115/ }));
    await screen.findByText(/CCDS11118/);
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".every-db__line a")];
    expect(links.map((a) => a.textContent)).toEqual(["HGNC Symbol", "CCDS"]);
    expect(new URL(links[1]?.getAttribute("href") ?? "", "http://x").searchParams.get("db")).toBe("CCDS");
    expect(text(".every-db")).toContain("CCDS11118");
  });
});

describe("the waiting line", () => {
  it("holds the status row's room from the start, says a long wait after two seconds, and counts nothing", () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    const cancel = vi.fn();
    render(
      <ResultSkeleton
        description={description("homo_sapiens")}
        identifier="ENSG00000258574"
        status={(bar) => <WaitingLine identifier="ENSG00000258574" onCancel={cancel} before={bar} />}
      />,
    );
    const row = document.querySelector(".skeleton-panel__status");
    expect(row?.querySelector(".skeleton")).not.toBeNull();
    expect(row?.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(row?.textContent).toBe("Converting ENSG00000258574 takes longer than usual. Cancel");
    const said = row?.textContent;
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // No number counts up: the line is the same five seconds later.
    expect(row?.textContent).toBe(said);
    expect(row?.textContent).not.toMatch(/\d+ s\b/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe("the answer's frame", () => {
  it("draws the verdict's skeleton without script, in the verdict's own classes", () => {
    const frame = FRAMES["answer"];
    if (!frame) throw new Error("no answer frame");
    // The build draws a frame at its address.
    window.history.replaceState(null, "", frame.address);
    const html = frameHtml(frame);
    for (const part of [
      "result-area",
      "answer-panel",
      "answer__head",
      "answer__lead",
      "answer__to",
      "skeleton-panel__status",
    ])
      expect(html, part).toContain(part);
    // No identifier is written into it (the frame is drawn before an address is read).
    expect(html).not.toContain(">_<");
  });
});
