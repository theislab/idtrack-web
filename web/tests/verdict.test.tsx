// @vitest-environment jsdom
// The verdict as a reader meets it on real answers of the human graph: a reading of the string at other releases that
// leads to the answer's own gene is no other meaning; the sentence states Ensembl's events on the path of every answer,
// one candidate or many; each caution is a sentence that says why, with its way on, and what it rests on written on the
// Evidence tab; the notes are left to the Evidence tab, whose count says what it counts, and "no caution" is plain
// text; the Evidence tab says each fact once, labelled by whose reading it is; a walk back in time to no gene states the gene's first release and its place. The examples of Convert, their
// facts and sketches, the citation's forms and the identifiers made visible are checked here too.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversionResult, ShowcaseResponse } from "../src/api/types";
import { forgetAnswers } from "../src/api/client";
import { ResultSkeleton } from "../src/components/ResultSkeleton";
import { ResultView } from "../src/components/ResultView";
import { pathEvents, visibleCharacters } from "../src/lib/answerWords";
import { meaningAdds, standingClaim, verdictOrder } from "../src/lib/evidenceWords";
import docs from "../src/generated/idtrack_docs.json";
import { outcomeWords, referenceRis, referenceText } from "../src/lib/answerProvenance";
import { evidenceOf } from "../src/lib/evidence";
import { entryOffReference, exampleClaim, examplesOf, placeholderOf } from "../src/lib/home/examples";
import { convolution, journeySteps } from "../src/lib/path/steps";
import { HORIZONTAL_METRICS, layoutPath } from "../src/lib/pathLayout";
import { buildModel } from "../src/lib/pathModel";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { openTab, resetAddress } from "./disclose";
import { description, fixture, recorded, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

const load = (name: string) => JSON.parse(fixture("homo_sapiens", name).raw) as ConversionResult;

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

function show(name: string) {
  const entry = fixture("homo_sapiens", name);
  const result = JSON.parse(entry.raw) as ConversionResult;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={result}
        raw={entry.raw}
        description={description("homo_sapiens")}
        requestedDatabase={(entry.query["final_database"] as string | undefined) ?? null}
      />
    </VocabularyContext.Provider>,
  );
  return result;
}

const text = (selector: string) => document.querySelector(selector)?.textContent ?? "";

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
  it("that leads to the answer's own gene is the api's note, not a caution: no other meaning on the verdict", () => {
    const result = show("convert_other_release_same_gene");
    const codes = result.cautions.map((c) => c.code);
    // The recorded answer: C17orf44 read at 67; at its other releases it is read as the same gene.
    expect(codes).toContain("other_release_same_gene");
    expect(codes).not.toContain("other_release");
    const verdict = text(".answer");
    expect(verdict).not.toContain("named another gene");
    expect(screen.queryAllByRole("link", { name: /^Read it at release/ })).toHaveLength(0);
    openTab(/^Evidence/);
    expect(screen.getByRole("tabpanel").textContent).toMatch(/the same gene at releases/i);
  });

  it("that leads to another gene is the api's caution on the verdict, with the way to read it there", () => {
    const result = show("convert_other_release_rnr1");
    const caution = result.cautions.find((c) => c.code === "other_release");
    expect(caution?.read_at).not.toBeNull();
    // Its line: another gene may be meant (an alert), then the api's one sentence of what and why.
    expect(caution?.alert).toBe(true);
    const line = [...document.querySelectorAll(".answer__caution")].find((l) =>
      l.textContent.toLowerCase().includes((caution?.line ?? "-").replace(/`/g, "").toLowerCase().slice(1)),
    );
    expect(line?.textContent).toMatch(/^Another gene may be the one meant: at releases/);
    expect(line?.querySelector("a")?.textContent).toBe(`Read it at release ${caution?.read_at ?? ""} →`);
    // One way on to that reading: the link stands once on the caution's line.
    expect(line?.querySelectorAll("a")).toHaveLength(1);
  });
});

describe("the verdict's sentence", () => {
  it("states Ensembl's events on the path of an answer of one candidate: several by kind and count (the drawing spans them)", () => {
    const result = show("convert_showcase_merge");
    expect(result.candidates).toHaveLength(1);
    const events = pathEvents(buildModel(result));
    expect(events.map((e) => e.reason)).toEqual(expect.arrayContaining(["split", "merge", "split_and_merge"]));
    // Every event in Ensembl's direction, the earlier release first.
    const releases = events.flatMap((e) => e.releases.map((r) => r.split(" → ").map(Number)));
    for (const [a, b] of releases) expect(a).toBeLessThan(b ?? 0);
    const count = releases.length;
    expect(text(".answer__sentence")).toBe(
      `The only candidate; its path holds ${count} of Ensembl's splits and merges.`,
    );
  });

  it("states the events of the best of several candidates too", () => {
    const result = show("convert_showcase_split");
    expect(result.candidates.length).toBeGreaterThan(1);
    expect(text(".answer__sentence")).toMatch(/^Best of 16 candidates; its path holds Ensembl's/);
  });
});

describe("the cautions and notes of the verdict", () => {
  it("writes each caution as a sentence, the bridge as IDTrack's inference, with what it rests on a press away", () => {
    const result = show("convert_showcase_bridge");
    const marks = evidenceOf(result, vocabulary).filter((m) => m.tone === "caution");
    const lines = [...document.querySelectorAll(".answer__caution")];
    expect(lines).toHaveLength(marks.length);
    // Another gene first, then the other cautions.
    expect(lines[0]?.textContent).toMatch(/^Another gene may be the one meant: /);
    const bridge = lines.find((l) => l.textContent.startsWith("Through 1 bridge"));
    expect(bridge?.textContent).toMatch(/^Through 1 bridge: that is IDTrack's inference, not Ensembl's record\./);
    // Each line is its sentence and its way on: no (i), no card, nothing that opens on the line; what it rests on is
    // written out on the Evidence tab.
    for (const line of lines) {
      expect(line.querySelector(".answer__caution-why, .hovercard__trigger, [aria-expanded]")).toBeNull();
      for (const control of line.querySelectorAll("a, button")) expect(control.tagName).toBe("A");
    }
    openTab(/^Evidence/);
    expect(text(".evidence-list")).toContain("Answers that only a bridge reaches");
  });

  it("says 'no caution' as plain text, and leaves the notes to the Evidence tab, whose count says what it counts", () => {
    const result = show("convert_showcase_split");
    const marks = evidenceOf(result, vocabulary);
    expect(marks.filter((m) => m.tone === "caution")).toHaveLength(0);
    const count = document.querySelector(".answer__caution-count");
    expect(count?.textContent).toMatch(/no caution$/);
    expect(count?.querySelector("a, button")).toBeNull();
    // The notes are not on the verdict: the Evidence tab counts them, and says each one.
    const notes = marks.filter((m) => m.tone === "note");
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) expect(text(".answer")).not.toContain(note.label.replace(/`/g, ""));
    const evidence = screen.getByRole("tab", { name: /^Evidence/ });
    expect(evidence.textContent).toBe(`Evidence${String(notes.length)} note${notes.length === 1 ? "" : "s"}`);
    fireEvent.click(evidence);
    expect(document.querySelectorAll(".evidence-list__item")).toHaveLength(marks.length);
    // Each folded note is labelled as a note, in view.
    for (const head of document.querySelectorAll(".evidence-list__note .evidence-list__head"))
      expect(head.querySelector(".evidence-list__kind")?.textContent).toBe("Note ");
  });

  it("orders and titles the Evidence tab as the verdict does, each fact said once, labelled by whose reading", () => {
    const result = show("convert_showcase_bridge");
    openTab(/^Evidence/);
    // A caution is written out; a note opens on a press.
    for (const note of [
      ...document.querySelectorAll<HTMLButtonElement>(".evidence-list__note > .expandable__summary"),
    ]) {
      expect(note.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(note);
    }
    const marks = verdictOrder(evidenceOf(result, vocabulary));
    const heads = [...document.querySelectorAll(".evidence-list__head")].map((h) => h.textContent);
    expect(heads[0]).toMatch(/Another gene may be the one meant: /);
    expect(heads).toHaveLength(marks.length);
    for (const [i, mark] of marks.entries()) {
      const item = document.querySelectorAll(".evidence-list__item")[i];
      // The class's meaning is shown only where it adds to the answer's own sentence, folded, as this site's reading.
      const meaning = item?.querySelector(".evidence__card-meaning")?.textContent ?? null;
      if (meaningAdds(mark)) expect(meaning).toMatch(/^This site's reading: /);
      else expect(meaning).toBeNull();
      // The limitation is one linked line, its title alone.
      if (mark.limitation)
        expect(item?.querySelector(".evidence__card-limitation")?.textContent).toBe(
          `Known limitation: ${mark.limitation.title} (IDTrack's documentation, opens in a new tab) ↗`,
        );
    }
    // The bridge decided (its gap), not a split: no split's rule is said of this answer.
    expect(marks.some((m) => m.kind === "split_ranked")).toBe(false);
  });

  it("says the split's rule once, walked back as the genes that merged", () => {
    show("convert_showcase_split");
    openTab(/^Evidence/);
    // A note is a row each, opened in place (a caution is written out); every row is opened here.
    for (const row of document.querySelectorAll(".evidence-list__note .expandable__summary")) fireEvent.click(row);
    // The split's rule is said once on its card; the limitation's title beside it is a link.
    const split = [...document.querySelectorAll(".evidence-list__item")].find((i) =>
      i.textContent.includes("the genes that merged"),
    );
    const said = (split?.querySelector(".evidence__card")?.textContent ?? "").replace(
      split?.querySelector(".evidence__card-limitation")?.textContent ?? "",
      "",
    );
    expect((said.match(/ranked by Ensembl's scores/g) ?? []).length).toBe(1);
  });

  it("reads a class's standing claim only where the answer's own text closes with it", () => {
    const marks = evidenceOf(load("convert_showcase_bridge"), vocabulary);
    const bridge = marks.find((m) => m.kind === "bridge");
    expect(bridge && standingClaim(bridge)).toBe("That is IDTrack's inference, not Ensembl's record.");
    for (const mark of marks.filter((m) => m.kind !== "bridge")) expect(standingClaim(mark)).toBeNull();
  });
});

describe("an answer without a gene, walked back in time", () => {
  it("states the gene's first release (the end the walk meets) and where it lies", async () => {
    const result = show("convert_backward_no_conversion");
    expect(result.to_release).toBeLessThan(result.from_release ?? 0);
    const words = await screen.findByText(/its first release is/);
    expect(words.closest("p, li")?.textContent).toMatch(
      /ENSG00000237495\.3 is a gene active at releases 58–61 on GRCh37, on HSCHR6_MHC_MCF, outside the reference sequence; its first release is 58/,
    );
    expect(document.body.textContent).not.toContain("its last release is");
    // The headline is true of a walk back in time; the reason stands once (the status), the Reading tab not again.
    expect(text(".answer__headline")).toBe(
      `No gene at release ${String(result.to_release)}: neither Ensembl's history nor an allowed bridge leads there.`,
    );
    expect(document.querySelectorAll(".answer__codes .term")).toHaveLength(1);
    expect(document.querySelector(".readouts")?.textContent ?? "").not.toContain("no path to");
    // The release read is marked as IDTrack's inference on the arrow, without a parenthesis.
    expect(text(".answer__arrow-text")).toContain("61, inferred");
  });
});

describe("the citation", () => {
  it("gives the reference as text and RIS from the BibTeX entry's own fields", () => {
    const bibtex = docs.citation.bibtex;
    expect(referenceText(bibtex)).toBe(
      "Inecik, K. (2026). IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping (version 0.1.2) [Software]. https://github.com/theislab/idtrack",
    );
    expect(referenceRis(bibtex)).toBe(
      "TY  - COMP\nAU  - Inecik, Kemal\nTI  - IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping\nPY  - 2026\nET  - 0.1.2\nUR  - https://github.com/theislab/idtrack\nER  - \n",
    );
  });

  it("states what IDTrack answered in the methods sentence: a bridge, a tie, the rank", () => {
    expect(outcomeWords(load("convert_showcase_merge"), "Ensembl gene")).toBe(
      "IDTrack answered ENSG00000183483.1 through 1 bridge",
    );
    expect(outcomeWords(load("convert_showcase_tie"), "Ensembl gene")).toMatch(/^IDTrack answered a tie of 3 genes \(/);
    expect(outcomeWords(load("convert_showcase_split"), "Ensembl gene")).toBe(
      "IDTrack answered ENSG00000211620.1, ranked first of 16 candidates",
    );
    expect(outcomeWords(load("convert_backward_no_conversion"), "Ensembl gene")).toBe(
      "IDTrack gave no answer (status no_conversion)",
    );
  });
});

describe("an identifier as typed", () => {
  it("shows the characters a Unicode normalisation removes by their code points", () => {
    expect(visibleCharacters("‮TP53")).toBe("⟨U+202E⟩TP53");
    expect(visibleCharacters("TP​53")).toBe("TP⟨U+200B⟩53");
    expect(visibleCharacters("TP53")).toBe("TP53");
  });
});

/** A showcase of the recorded showcase answers, each a case of the kind it shows. */
function showcase(): ShowcaseResponse {
  const cases = (
    [
      ["split", "convert_showcase_split"],
      ["tie", "convert_showcase_tie"],
      ["bridge", "convert_showcase_bridge"],
      ["merge", "convert_showcase_merge"],
    ] as const
  ).map(([kind, name]) => {
    const entry = fixture("homo_sapiens", name);
    const q = entry.query;
    return {
      kind,
      query: {
        identifier: String(q["identifier"]),
        from_release: q["from_release"] === undefined ? null : Number(q["from_release"]),
        to_release: q["to_release"] === undefined ? null : Number(q["to_release"]),
        final_database: null,
        explain: true,
      },
      result: JSON.parse(entry.raw) as ConversionResult,
    };
  });
  return {
    organism: "homo_sapiens",
    content_digest: null,
    checked_on: null,
    journeys: [],
    cases,
  } as unknown as ShowcaseResponse;
}

/** The claims of three recorded cases, as written for a reader (read by hand against their answers' steps). */
const CLAIMS: Record<string, string> = {
  convert_showcase_merge:
    "Six gene ids: four splits and merges, back in time, across an assembly change, through a bridge",
  convert_showcase_split: "Two gene ids: one split and merge, back in time, across an assembly change",
  convert_showcase_tie:
    "Two gene ids: one split and merge, back in time, across two assembly changes, a tie of three genes",
};

describe("the examples of Convert", () => {
  it("are the most convoluted cases by the stated measure, one of each kind, with their facts", () => {
    const examples = examplesOf(showcase(), "homo_sapiens");
    expect(examples).toHaveLength(3);
    expect(new Set(examples.map((e) => e.kind)).size).toBe(3);
    // Ranked by the measure, the most convoluted first, whatever the showcase's order.
    const turns = examples.map((e) => e.turns);
    expect([...turns].sort((a, b) => b - a)).toEqual(turns);
    // The most convoluted of the recorded cases leads (the split and the merge measure 11 each: the first in the
    // showcase's order), and the least convoluted kind is left out where three deeper ones stand.
    const all = showcase().cases.flatMap((c) => (c.result ? [convolution(c.result).total] : []));
    const top = showcase().cases.find((c) => c.result && convolution(c.result).total === Math.max(...all));
    expect(examples[0]?.kind).toBe(top?.kind);
    expect(examples[0]?.turns).toBe(11);
    expect(examples[0]?.turns).toBe(Math.max(...all));
    expect(Math.min(...turns)).toBeGreaterThanOrEqual([...all].sort((a, b) => b - a)[2] ?? 0);
    expect(placeholderOf(examples)).toBe(`e.g. ${examples[0]?.query.identifier ?? ""}`);
    expect(placeholderOf([])).toBe("a gene id, symbol or accession");
  });

  it("say what each path holds in one claim, counted from the answer's own steps, with what a reader should know", () => {
    const claims = Object.fromEntries(
      ["convert_showcase_merge", "convert_showcase_split", "convert_showcase_tie"].map((n) => [
        n,
        exampleClaim(load(n)),
      ]),
    );
    expect(claims).toEqual(CLAIMS);
    // Counted by the answer's steps (journeySteps): each split and merge, split, merge and replacement once.
    const merge = load("convert_showcase_merge");
    const events = journeySteps(merge).filter((s) =>
      ["split_and_merge", "split", "merge", "replaced"].includes(s.reason),
    ).length;
    const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    const said = [
      ...exampleClaim(merge).matchAll(
        /\b(one|two|three|four|five|six|seven|eight|nine|ten) (split|merge|replacement)/g,
      ),
    ]
      .map((m) => words.indexOf(m[1] ?? ""))
      .reduce((a, b) => a + b, 0);
    expect(said).toBe(events);
    for (const claim of Object.values(claims)) {
      expect(claim.split(/\s+/).length).toBeLessThanOrEqual(20);
      expect(claim).not.toMatch(/\d/);
    }
    for (const e of examplesOf(showcase(), "homo_sapiens")) expect(e.claim).toBe(exampleClaim(e.result));
  });

  it("say where the entry gene lies off the reference sequence, read from the path's own places", () => {
    for (const name of ["convert_showcase_merge", "convert_showcase_split", "convert_showcase_tie"]) {
      const result = load(name);
      const entry = result.candidates.find((c) => c.best)?.entry_gene;
      const node = result.path?.nodes.find((n) => n.id === entry);
      const read = result.from_release ?? -1;
      const off = node?.places.find((p) => !p.reference && p.releases.some(([a, b]) => a <= read && read <= b));
      expect(entryOffReference(result)).toEqual(off ? { assembly: off.assembly, region: off.region } : null);
    }
    // The served showcase's first example enters on a patch of GRCh37: the card names it, read from the path's places.
    const served = JSON.parse(fixture("homo_sapiens", "showcase").raw) as ShowcaseResponse;
    const [first] = examplesOf(served, "homo_sapiens");
    expect(first?.claim).toBe("Four gene ids: two splits and merges and one replacement, across an assembly change");
    expect(first?.offReference).toEqual({ assembly: 37, region: "HG1287_PATCH" });
    // Six of the twelve cases enter off the reference sequence (patches and a haplotype), the others on it.
    const off = served.cases.filter((c) => c.result && entryOffReference(c.result));
    expect(off.length).toBe(6);
  });
});

describe("the drawing of a path", () => {
  it("gives each stable id of the best path a lane of its own, in the order the walk meets them", () => {
    const result = load("convert_showcase_merge");
    const model = buildModel(result);
    const layout = layoutPath(model, {
      scale: (r) => r * 10,
      answerT: 2000,
      metrics: HORIZONTAL_METRICS,
      limit: 10,
    });
    const stable = (id: string) => id.replace(/\.\d+$/, "");
    const bestGenes = [...layout.nodes.values()].filter((p) => p.node.role === "gene" && p.best);
    const ids = new Set(bestGenes.map((p) => stable(p.node.label)));
    expect(ids.size).toBeGreaterThanOrEqual(5);
    expect(new Set(bestGenes.map((p) => p.lane)).size).toBe(ids.size);
    for (const id of ids)
      expect(new Set(bestGenes.filter((p) => stable(p.node.label) === id).map((p) => p.lane)).size).toBe(1);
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
