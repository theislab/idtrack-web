// @vitest-environment jsdom
// The verdict as a reader meets it on real answers of the human graph: IDTrack's warnings each on a line of the verdict
// by their titles with IDTrack's sentence and their way on, the facts left to the Evidence tab, whose count says what
// it counts, and "no warning" in plain text; the sentence states Ensembl's events on the path of every answer, one
// candidate or many; the Evidence tab says each note once, in the verdict's order; an answer without a gene says why
// in IDTrack's words. The examples of Convert, their facts and sketches, the citation's forms and the identifiers made
// visible are checked here too.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversionResult, ShowcaseResponse } from "../src/api/types";
import { forgetAnswers } from "../src/api/client";
import { ResultSkeleton } from "../src/components/ResultSkeleton";
import { ResultView } from "../src/components/ResultView";
import { eventCount, eventsPhrase, pathEvents, visibleCharacters } from "../src/lib/answerWords";
import { evidenceCount, meaningAdds, verdictOrder } from "../src/lib/evidenceWords";
import docs from "../src/generated/idtrack_docs.json";
import { outcomeWords, referenceRis, referenceText } from "../src/lib/answerProvenance";
import { evidenceOf } from "../src/lib/evidence";
import { entryOffReference, exampleClaim, examplesOf, placeholderOf } from "../src/lib/home/examples";
import { convolution, journeySteps } from "../src/lib/path/steps";
import { buildModel } from "../src/lib/pathModel";
import { rangeText, readRelease } from "../src/lib/values";
import { capitalized, readVocabulary, titleOf } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { openTab, resetAddress } from "./disclose";
import { description, fixture, recorded, vocabularyResponse, type Recorded } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

/** The recorded conversions of the human graph. */
const human = recorded("homo_sapiens")
  .filter((e) => e.path.endsWith("/convert") && e.status === 200)
  .map((entry) => ({ entry, result: JSON.parse(entry.raw) as ConversionResult }));

/** The answers of the human graph's showcase (its cases, then its journeys) as the api sent them inside it, each as a
 *  recorded conversion of its query. */
const humanShowcase = JSON.parse(fixture("homo_sapiens", "showcase").raw) as ShowcaseResponse;
const showcased = [...humanShowcase.cases, ...humanShowcase.journeys].flatMap(
  ({ query, result }): { entry: Recorded; result: ConversionResult }[] =>
    result
      ? [
          {
            entry: {
              organism: "homo_sapiens",
              name: `showcase ${query.identifier}`,
              method: "GET",
              path: "/organisms/homo_sapiens/convert",
              query: query.to_database ? { to_database: query.to_database } : {},
              status: 200,
              file: "showcase.json",
              raw: JSON.stringify(result),
            },
            result,
          },
        ]
      : [],
);

/** The first recorded conversion of the human graph that holds a property, else the first answer of its showcase. */
function first(test: (result: ConversionResult) => boolean): Recorded {
  const found = [...human, ...showcased].find(({ result }) => test(result));
  if (!found) throw new Error("no recorded answer of the human graph holds the property");
  return found.entry;
}

/** The recorded answers of the human graph served by their address, as the api sent them. */
function serveRecorded() {
  const entries = recorded("homo_sapiens");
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

function show(entry: Recorded) {
  const result = JSON.parse(entry.raw) as ConversionResult;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={result}
        raw={entry.raw}
        description={description("homo_sapiens")}
        requestedDatabase={(entry.query["to_database"] as string | undefined) ?? null}
      />
    </VocabularyContext.Provider>,
  );
  return result;
}

const text = (selector: string) => document.querySelector(selector)?.textContent ?? "";
/** A text as Prose shows it: an identifier in backticks shows without them. */
const plain = (words: string) => words.replace(/`/g, "");
const codes = (result: ConversionResult) => result.notes.map((n) => n.code);
const warnings = (result: ConversionResult) => evidenceOf(result, vocabulary).filter((m) => m.tone === "warning");
const hasAnswer = (result: ConversionResult) => result.candidates.some((c) => c.best) && !result.no_target;

beforeEach(() => {
  forgetAnswers();
  serveRecorded();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetAddress();
});

describe("a reading at other releases", () => {
  it("that leads to the answer's own gene is a fact: nothing of it on the verdict, its sentence on the Evidence tab", () => {
    const result = show(
      first((r) => codes(r).includes("other_release_same_gene") && !codes(r).includes("other_release")),
    );
    const note = result.notes.find((n) => n.code === "other_release_same_gene");
    expect(note?.tone).toBe("fact");
    expect(screen.queryAllByRole("link", { name: /^Read it at release/ })).toHaveLength(0);
    expect(text(".answer")).not.toContain(plain(note?.text ?? "-").slice(0, 40));
    openTab(/^Evidence/);
    for (const row of document.querySelectorAll(".evidence-list__fact .expandable__summary")) fireEvent.click(row);
    expect(screen.getByRole("tabpanel").textContent).toContain(plain(note?.text ?? "-").slice(0, 40));
  });

  it("that leads to another gene is a warning on the verdict: its title, IDTrack's sentence, the way to read it there", () => {
    const result = show(first((r) => codes(r).includes("other_release") && hasAnswer(r)));
    const mark = evidenceOf(result, vocabulary).find((m) => m.kind === "other_release");
    expect(mark?.tone).toBe("warning");
    const line = [...document.querySelectorAll(".answer__caution")].find((l) =>
      l.textContent.startsWith(capitalized(mark?.label ?? "-")),
    );
    expect(line).toBeDefined();
    if (mark?.texts.length === 1) expect(line?.textContent).toContain(plain(mark.texts[0] ?? "-").slice(0, 40));
    // One way on to that reading, where every release the note names is one at which the string reads otherwise.
    const links = line?.querySelectorAll("a") ?? [];
    if (mark?.readAt === undefined) expect(links).toHaveLength(0);
    else {
      expect(links).toHaveLength(1);
      expect(links[0]?.textContent).toBe(`Read it at release ${String(mark.readAt)} →`);
    }
  });
});

describe("the verdict's sentence", () => {
  it("states Ensembl's events on the path of an answer of one candidate: several by their count and titles", () => {
    const result = show(
      first((r) => {
        if (r.candidates.length !== 1 || !hasAnswer(r) || r.tie) return false;
        return (eventCount(buildModel(r), vocabulary)?.count ?? 0) > 1;
      }),
    );
    const model = buildModel(result);
    const events = pathEvents(model, vocabulary);
    // Every event in Ensembl's direction, the earlier release first, and named by its reason's title.
    for (const event of events) {
      expect(event.words).toBe(titleOf(vocabulary, "stepReasons", event.reason));
      for (const pair of event.releases) {
        const [a, b] = pair.split(" → ").map(Number);
        expect(a).toBeLessThan(b ?? 0);
      }
    }
    const counted = eventCount(model, vocabulary);
    expect(counted).not.toBeNull();
    if (counted) expect(text(".answer__sentence")).toBe(`The only candidate; its path holds ${eventsPhrase(counted)}.`);
  });

  it("states the best of several candidates", () => {
    const result = show(
      first(
        (r) => r.status === "converted" && r.candidates.filter((c) => c.best).length === 1 && r.candidates.length > 1,
      ),
    );
    expect(text(".answer__sentence")).toMatch(new RegExp(`^Best of ${String(result.candidates.length)} candidates`));
  });

  it("says a tie of genes as IDTrack returns it: together, none chosen", () => {
    const result = show(first((r) => r.tie && new Set(r.answer_genes).size > 1 && !r.no_target));
    const genes = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene)).size;
    expect(text(".answer__sentence")).toBe(
      `The evidence cannot rank these ${String(genes)} genes: IDTrack returns ${genes === 2 ? "both" : "all"} together and chooses none.`,
    );
  });
});

describe("the warnings and facts of the verdict", () => {
  it("writes each warning code on its line, by its title and IDTrack's sentence, with nothing on the line that opens", () => {
    const result = show(first((r) => warnings(r).length > 1 && hasAnswer(r)));
    const marks = verdictOrder(warnings(result));
    const lines = [...document.querySelectorAll(".answer__caution")];
    expect(lines.map((l) => l.querySelector(".answer__caution-title")?.textContent)).toEqual(
      marks.map((m) => capitalized(m.label)),
    );
    for (const [i, mark] of marks.entries()) {
      const line = lines[i];
      if (mark.texts.length === 1) expect(line?.textContent).toContain(plain(mark.texts[0] ?? "-").slice(0, 40));
      else expect(line?.textContent).toContain("written out on the Evidence tab");
      expect(line?.querySelector(".hovercard__trigger, [aria-expanded]")).toBeNull();
      for (const control of line?.querySelectorAll("a, button") ?? []) expect(control.tagName).toBe("A");
    }
    // The status line counts them by the tone's title.
    expect(text(".answer__caution-count")).toContain(
      `${String(marks.length)} ${titleOf(vocabulary, "noteTones", "warning")}s`,
    );
  });

  it("says 'no warning' as plain text, and leaves the facts to the Evidence tab, whose count says what it counts", () => {
    const result = show(
      first((r) => r.status === "converted" && warnings(r).length === 0 && r.notes.length > 0 && !r.no_target),
    );
    const marks = evidenceOf(result, vocabulary);
    const count = document.querySelector(".answer__caution-count");
    expect(count?.textContent).toMatch(/no warning$/);
    expect(count?.querySelector("a, button")).toBeNull();
    expect(document.querySelectorAll(".answer__caution")).toHaveLength(0);
    const evidence = screen.getByRole("tab", { name: /^Evidence/ });
    const counted = evidenceCount(marks, vocabulary);
    expect(evidence.textContent).toBe(`Evidence${String(counted.n)} ${counted.words}`);
    fireEvent.click(evidence);
    expect(document.querySelectorAll(".evidence-list__item")).toHaveLength(marks.length);
    // Each folded fact is labelled by its tone's title, in view.
    for (const head of document.querySelectorAll(".evidence-list__fact .evidence-list__head"))
      expect(head.querySelector(".evidence-list__kind")?.textContent).toBe(
        `${capitalized(titleOf(vocabulary, "noteTones", "fact"))} `,
      );
  });

  it("orders the Evidence tab as the verdict does: warnings written out, facts a press away, each note once", () => {
    const result = show(first((r) => warnings(r).length > 0 && r.notes.some((n) => n.tone === "fact")));
    openTab(/^Evidence/);
    // A warning is written out; a fact opens on a press.
    for (const fact of [
      ...document.querySelectorAll<HTMLButtonElement>(".evidence-list__fact > .expandable__summary"),
    ]) {
      expect(fact.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(fact);
    }
    const marks = verdictOrder(evidenceOf(result, vocabulary));
    const items = [...document.querySelectorAll(".evidence-list__item")];
    expect(items).toHaveLength(marks.length);
    for (const [i, mark] of marks.entries()) {
      const item = items[i];
      expect(item?.querySelector(".evidence-list__head")?.textContent).toContain(capitalized(mark.label));
      // Each of IDTrack's sentences of the code, once.
      for (const note of mark.texts) {
        const start = plain(note).slice(0, 40);
        expect(item?.textContent.split(start).length).toBe(2);
      }
      // The code's meaning is shown only where it adds to IDTrack's sentences, as IDTrack's.
      const meaning = item?.querySelector(".evidence__card-meaning")?.textContent ?? null;
      if (meaningAdds(mark)) expect(meaning).toMatch(/^IDTrack: /);
      else expect(meaning).toBeNull();
      // The limitation is one linked line, its title then its lead.
      if (mark.limitation)
        expect(item?.querySelector(".evidence__card-limitation")?.textContent).toContain(
          `Known limitation: ${mark.limitation.title} (IDTrack's documentation, opens in a new tab) ↗`,
        );
      expect(item?.querySelector(".evidence__card-code")?.textContent).toBe(`Read from the API's answer: ${mark.code}`);
    }
  });
});

describe("an answer without a gene", () => {
  it("says why in IDTrack's words: the note that explains its status", () => {
    const result = show(
      first((r) => r.status === "unresolved" && r.notes.some((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus)),
    );
    const note = result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus);
    expect(text(".answer__headline")).toBe(`No answer: ${plain(note?.text ?? "-")}`);
    // Where it was read stands on the arrow.
    if (result.read_at) expect(text(".answer__arrow-text")).toContain(rangeText(result.read_at));
  });
});

describe("the citation", () => {
  it("gives the reference as text and RIS from the BibTeX entry's own fields", () => {
    const bibtex = docs.citation.bibtex;
    expect(referenceText(bibtex)).toBe(
      "Inecik, K. (2026). IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping (version 0.2.0) [Software]. https://github.com/theislab/idtrack",
    );
    expect(referenceRis(bibtex)).toBe(
      "TY  - COMP\nAU  - Inecik, Kemal\nTI  - IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping\nPY  - 2026\nET  - 0.2.0\nUR  - https://github.com/theislab/idtrack\nER  - \n",
    );
  });

  it("states what IDTrack answered in the methods sentence: the targets, a tie, the route and what decided", () => {
    for (const { result } of human) {
      const words = outcomeWords(result, "Ensembl gene", vocabulary);
      const bests = result.candidates.filter((c) => c.best);
      const genes = new Set(bests.map((c) => c.gene));
      if (!bests.length)
        expect(words).toBe(`IDTrack gave no answer (status ${titleOf(vocabulary, "statuses", result.status)})`);
      else if (result.no_target) expect(words).toMatch(/^IDTrack's answer, .*, has no id in Ensembl gene$/);
      else if (result.tie && genes.size > 1)
        expect(words).toMatch(new RegExp(`^IDTrack answered a tie of ${String(genes.size)} genes \\(`));
      else expect(words.startsWith(`IDTrack answered ${bests[0]?.target ?? "-"}`)).toBe(true);
      if (bests.length && !result.no_target && result.route)
        expect(words).toContain(`route ${titleOf(vocabulary, "routes", result.route)}`);
      if (bests.length && !result.no_target && result.decided_by && result.decided_by !== "tie")
        expect(words).toContain(`decided by ${titleOf(vocabulary, "decidedBy", result.decided_by)}`);
    }
  });
});

describe("an identifier as typed", () => {
  it("shows the characters a Unicode normalisation removes by their code points", () => {
    expect(visibleCharacters("‮TP53")).toBe("⟨U+202E⟩TP53");
    expect(visibleCharacters("TP​53")).toBe("TP⟨U+200B⟩53");
    expect(visibleCharacters("TP53")).toBe("TP53");
  });
});

/** The served showcase of the human graph, as recorded. */
const showcase = () => JSON.parse(fixture("homo_sapiens", "showcase").raw) as ShowcaseResponse;

/** The words of the counts a claim says ("one split", "two merges"). */
const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

describe("the examples of Convert", () => {
  it("are the most convoluted cases by the stated measure, one of each kind, with their facts", () => {
    const examples = examplesOf(showcase(), "homo_sapiens");
    expect(examples).toHaveLength(3);
    expect(new Set(examples.map((e) => e.kind)).size).toBe(3);
    // Ranked by the measure, the most convoluted first, whatever the showcase's order.
    const turns = examples.map((e) => e.turns);
    expect([...turns].sort((a, b) => b - a)).toEqual(turns);
    // The most convoluted of the recorded cases leads (among equals the first in the showcase's order), and a less
    // convoluted kind is left out where three deeper ones stand.
    const all = showcase().cases.flatMap((c) => (c.result ? [convolution(c.result).total] : []));
    const top = showcase().cases.find((c) => c.result && convolution(c.result).total === Math.max(...all));
    expect(examples[0]?.kind).toBe(top?.kind);
    expect(examples[0]?.turns).toBe(Math.max(...all));
    expect(Math.min(...turns)).toBeGreaterThanOrEqual([...all].sort((a, b) => b - a)[2] ?? 0);
    expect(placeholderOf(examples)).toBe(`e.g. ${examples[0]?.query.identifier ?? ""}`);
    expect(placeholderOf([])).toBe("a gene id, symbol or accession");
  });

  it("say what each path holds in one claim, counted from the answer's own steps, with what a reader should know", () => {
    const cases = showcase().cases.flatMap((c) => (c.result ? [c.result] : []));
    expect(cases.length).toBeGreaterThan(0);
    for (const result of cases) {
      const claim = exampleClaim(result);
      // Counted by the answer's steps (journeySteps): each split and merge, split, merge and replacement once.
      const events = journeySteps(result).filter((s) =>
        ["split_and_merge", "split", "merge", "replaced"].includes(s.reason),
      ).length;
      const said = [
        ...claim.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten) (split|merge|replacement)/g),
      ]
        .map((m) => COUNT_WORDS.indexOf(m[1] ?? ""))
        .reduce((a, b) => a + b, 0);
      if (events <= 10) expect(said, claim).toBe(events);
      expect(claim.split(/\s+/).length).toBeLessThanOrEqual(20);
      expect(claim).not.toMatch(/\d/);
    }
    for (const e of examplesOf(showcase(), "homo_sapiens")) expect(e.claim).toBe(exampleClaim(e.result));
  });

  it("say where the entry gene lies off the reference sequence, read from the path's own places", () => {
    const cases = showcase().cases.flatMap((c) => (c.result ? [c.result] : []));
    for (const result of cases) {
      const entry = result.candidates.find((c) => c.best)?.entry_gene;
      const node = result.path?.nodes.find((n) => n.id === entry);
      const read = readRelease(result) ?? -1;
      const off = node?.places.find((p) => !p.reference && p.releases.some(([a, b]) => a <= read && read <= b));
      expect(entryOffReference(result)).toEqual(off ? { assembly: off.assembly, region: off.region } : null);
    }
    // The card of each example names where its entry gene lies, as read from the path's places.
    for (const e of examplesOf(showcase(), "homo_sapiens")) expect(e.offReference).toEqual(entryOffReference(e.result));
  });
});

describe("the waiting verdict", () => {
  afterEach(() => {
    cleanup();
  });

  it("holds Edit where the answer holds it: at the right end of the verdict's line, beside the query's flow", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    render(
      <ResultSkeleton
        description={description("homo_sapiens")}
        identifier="ENSG00000258574"
        edit={
          <button type="button" className="answer__edit">
            Edit
          </button>
        }
      />,
    );
    const edit = screen.getByRole("button", { name: "Edit" });
    expect(edit.parentElement?.className).toBe("answer__actions");
    expect(edit.parentElement?.parentElement?.className).toBe("answer__head");
    // The room of the menu "This answer" is held after it, unseen and out of the reading order.
    const room = edit.parentElement?.querySelector(".answer__actions-room");
    expect(room?.getAttribute("aria-hidden")).toBe("true");
    expect(room?.textContent).toBe("This answer▾");
    expect(edit.closest(".answer__from")).toBeNull();
    vi.unstubAllGlobals();
  });
});
