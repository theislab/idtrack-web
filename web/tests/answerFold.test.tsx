// @vitest-environment jsdom
// An answer folded to its few controls and its plain words: one menu for Copy, Save and Cite (on a phone Edit in it
// too); a warning's way on made by one function wherever it stands; the Evidence tab's count saying what it counts;
// a tie, no target and no answer each said once in a sentence about this answer; the Record without the verdict's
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
import { eventCount, eventsPhrase, threadSentence } from "../src/lib/answerWords";
import { evidenceOf } from "../src/lib/evidence";
import { pathSummary } from "../src/lib/pathLayout";
import { buildModel } from "../src/lib/pathModel";
import { geneHref } from "../src/lib/genePage";
import { rangeText } from "../src/lib/values";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { frameHtml, FRAMES } from "../src/prerender";
import { openTab, resetAddress } from "./disclose";
import {
  conversions,
  description,
  fixture,
  recorded,
  showcaseConversions,
  vocabularyResponse,
  type Recorded,
} from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const load = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as ConversionResult;

/** The first recorded conversion of the human graph that holds a property, else the first answer of its showcase. */
function first(test: (result: ConversionResult) => boolean): Recorded {
  const found = [
    ...conversions().filter(({ entry }) => entry.organism === "homo_sapiens"),
    ...showcaseConversions("homo_sapiens"),
  ].find(({ result }) => test(result));
  if (!found) throw new Error("no recorded answer of the human graph holds the property");
  return found.entry;
}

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
  return showEntry(fixture(organism, name), apiUrl);
}

function showEntry(entry: Recorded, apiUrl: string | null = null) {
  const organism = entry.organism;
  const result = JSON.parse(entry.raw) as ConversionResult;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={result}
        raw={entry.raw}
        description={description(organism)}
        requestedDatabase={(entry.query["to_database"] as string | undefined) ?? null}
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
    show("homo_sapiens", "convert_replaced_back");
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
    // The answer's ways on stand here once (its gene id is a link to the gene's page alone: no menu, no other link).
    expect(screen.getByRole("link", { name: /^Its names at release/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Open it in Convert at release/ })).toBeTruthy();
    expect(document.querySelector(".answer__target button")).toBeNull();
    expect(document.querySelectorAll(".answer__target a").length).toBeGreaterThan(0);
    for (const link of document.querySelectorAll(".answer__target a"))
      expect(link.getAttribute("href")).toBe(geneHref("homo_sapiens", link.textContent));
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

describe("a warning's way on", () => {
  it("stands once on the verdict's line and once on Evidence, by one function", () => {
    const result = showEntry(
      first((r) => evidenceOf(r, vocabulary).some((m) => m.tone === "warning" && m.readAt !== undefined)),
    );
    const marks = evidenceOf(result, vocabulary).filter((m) => m.tone === "warning");
    const ways = marks.filter((m) => m.readAt !== undefined).length;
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
  it("says what it counts: warnings, then facts, each named by its tone's title", () => {
    const mark = (tone: "warning" | "fact") => ({ tone }) as ReturnType<typeof evidenceOf>[number];
    expect(evidenceCount([mark("warning"), mark("fact"), mark("fact"), mark("fact")], vocabulary)).toEqual({
      n: 1,
      words: "warning · 3 facts",
    });
    expect(evidenceCount([mark("fact")], vocabulary)).toEqual({ n: 1, words: "fact" });
    expect(evidenceCount([mark("warning"), mark("warning")], vocabulary)).toEqual({ n: 2, words: "warnings" });
  });
});

describe("the verdict's sentences", () => {
  it("say a tie of genes in one sentence about this answer, what decided left to the Decision tab", () => {
    const result = showEntry(first((r) => r.tie && new Set(r.answer_genes).size > 1 && !r.no_target));
    const genes = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene)).size;
    expect(text(".answer__sentence")).toBe(
      `No statement chooses among these ${String(genes)} genes: IDTrack returns ${genes === 2 ? "both" : "all"} together and chooses none.`,
    );
    // The tie is said by the status and this sentence: not again over the answer, not by the vocabulary's meaning.
    expect(text(".answer__count")).not.toMatch(/tie/);
    expect(document.body.textContent).not.toContain(vocabulary.statuses.get("tie") ?? "-");
  });

  it("say no answer by IDTrack's own sentence of why, once: not again among the warnings", () => {
    const result = showEntry(
      first(
        (r) =>
          r.status === "unresolved" &&
          r.notes.filter((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus).length === 1,
      ),
    );
    const note = result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus);
    const said = (note?.text ?? "-").replace(/`/g, "");
    expect(text(".answer__headline")).toBe(`No answer: ${said}`);
    expect(document.querySelector(".answer")?.textContent.split(said.slice(0, 40)).length).toBe(2);
  });

  it("count Ensembl's events one way: the verdict, the Record and the drawing's sentence", () => {
    const result = showEntry(
      first((r) => {
        if (r.candidates.length !== 1 || r.tie || r.no_target) return false;
        return (eventCount(buildModel(r), vocabulary)?.count ?? 0) > 1;
      }),
    );
    const model = buildModel(result);
    const counted = eventCount(model, vocabulary);
    expect(counted).not.toBeNull();
    if (!counted) return;
    expect(text(".answer__sentence")).toContain(eventsPhrase(counted));
    expect(pathSummary(model, vocabulary)).toContain(eventsPhrase(counted));
    openTab("Record");
    expect(text(".anatomy")).toContain(`, ${String(counted.count)} of them Ensembl's events: ${counted.kinds}`);
    // The thread in miniature names its events too, from the release read.
    expect(threadSentence(model, vocabulary)).toMatch(
      new RegExp(
        `^The answer's path in miniature from release ${rangeText(result.read_at ?? { first: 0, last: 0 })} to ${String(result.to_release)}: Ensembl's `,
      ),
    );
  });
});

describe("the Record", () => {
  it("says where the answer was answered without its id or status again, its dates without parentheses", () => {
    const result = showEntry(first((r) => r.status === "converted" && !r.no_target));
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
          to_release: tp53.to_release,
          from_database: null,
          inference: true,
        },
        to_release: tp53.to_release,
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
    const tp53 = show("homo_sapiens", "convert_tp53");
    openTab("Reading");
    expect(document.querySelector(".every-db")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(`^In every database at ${String(tp53.to_release)}`) }),
    );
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
