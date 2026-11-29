// @vitest-environment jsdom
// Explore's stories: the gallery is a specimen sheet of the answers' threads in miniature (one sketch component), each
// card with its answer's cautions in view and its sketch in a box of one height, a gene that answers nothing drawn to
// its last release, the key exactly the marks the sketches draw; the replay's running product of Ensembl's scores
// builds up to the candidate's score, and its sentences lead with their release.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CaseGallery } from "../src/components/explore/CaseGallery";
import { galleryKey } from "../src/components/explore/caseKey";
import { figureModel, runningProduct } from "../src/lib/explore/figureModel";
import { activeRuns, CASE_SKETCH, lastRelease, shortProduct } from "../src/lib/explore/sketch";
import { storiesOf } from "../src/lib/explore/gallery";
import { evidenceOf } from "../src/lib/evidence";
import { answerWords, KIND_TEXT } from "../src/lib/home/cases";
import { pythonFloat } from "../src/lib/numbers";
import { lineageOf } from "../src/lib/path/lineage";
import { pathKeyOf } from "../src/components/path/key";
import { stepSentence } from "../src/lib/path/steps";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import type { PathStep } from "../src/api/types";
import { conversions, description, showcaseOf, showcaseResponse, vocabularyResponse } from "./fixtures";
import { JourneysFigure, type JourneysDrawn } from "../src/components/explore/JourneysFigure";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { ApiError } from "../src/api/client";
import {
  alikeSets,
  journeyList,
  journeySets,
  journeysCountWords,
  journeysIn,
  mirroredSets,
  rowCountWords,
  type Journey,
} from "../src/lib/home/journeys";
import { stableRuns } from "../src/lib/home/journeyModel";
import { rankedSets } from "../src/lib/home/useJourneys";

afterEach(cleanup);

const recorded = conversions();
const answers = recorded.map((c) => c.result);

describe("the gallery of cases", () => {
  const showcase = showcaseResponse();
  const told = storiesOf(showcase);
  const vocabulary = readVocabulary(vocabularyResponse());
  // The cases a sketch draws (a gene that answers nothing asks for its life first: it is drawn by its own test).
  const drawn = told.cases.filter((c) => c.result && lineageOf(c.result));

  it("draws every case's answer by the path drawing at row scale, each in a box of one height, its cautions in view", () => {
    expect(drawn.length).toBeGreaterThan(5);
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <CaseGallery graph={description("homo_sapiens")} cases={drawn} />
      </VocabularyContext.Provider>,
    );
    const cards = [...document.querySelectorAll(".case")];
    expect(cards).toHaveLength(drawn.length);
    cards.forEach((card, i) => {
      const result = drawn[i]?.result;
      if (!result) throw new Error("no answer");
      const model = lineageOf(result);
      // One drawing, the answer's own at row scale, in the box every card gives it: a knot for each mark of its
      // lineage, in the order of the walk.
      const sketches = card.querySelectorAll("svg.sketch");
      expect(sketches).toHaveLength(1);
      const sketch = sketches[0];
      expect(sketch?.getAttribute("data-scale")).toBe("row");
      expect(card.querySelector<HTMLElement>(".case__drawing")?.style.height).toBe(`${String(CASE_SKETCH.HEIGHT)}px`);
      expect([...(sketch?.querySelectorAll(".pd-knot") ?? [])].map((k) => k.getAttribute("data-knot"))).toEqual(
        model?.knots.map((k) => k.key),
      );
      // Every caution of its answer stands on the card, none folded, by its one sentence that says why.
      const cautions = evidenceOf(result, vocabulary).filter((m) => m.tone === "caution");
      const shown = [...card.querySelectorAll(".case__cautions li")].map((li) => li.textContent.trim());
      expect(shown).toHaveLength(cautions.length);
      for (const c of cautions) expect(shown.some((t) => t.includes(c.line.replace(/`/g, "")))).toBe(true);
    });
    // The sheet is one plate: one figure, one signature line, the request it was drawn from.
    expect(document.querySelectorAll("figure.plate")).toHaveLength(1);
    expect(document.querySelector(".plate__request")?.textContent).toBe("GET /api/v1/organisms/homo_sapiens/showcase");
  });

  it("has a key of exactly the marks its sketches draw", () => {
    const results = drawn.flatMap((c) => (c.result ? [c.result] : []));
    const keys = galleryKey(results, false, []).map((e) => e.key);
    expect(keys).toEqual(pathKeyOf(results, "row").map((e) => e.key));
    expect(keys).toContain("read");
    expect(keys.includes("ended")).toBe(false);
    expect(new Set(galleryKey(results, true, []).map((e) => e.key))).toContain("ended");
  });

  it("draws a gene that answers nothing as its life, to its last release, and an empty answer", () => {
    const ended = told.cases.find((c) => c.result && !lineageOf(c.result));
    expect(ended?.kind).toBe("retired");
    expect(lastRelease([[68, 75]])).toBe(75);
    expect(
      lastRelease([
        [50, 60],
        [62, 70],
      ]),
    ).toBe(70);
    expect(lastRelease([[80, null]])).toBeNull();
    expect(lastRelease([])).toBeNull();
    expect(activeRuns([[80, null]], 115)).toEqual([[80, 115]]);
  });

  it("refers to no other figure: the key draws its own marks", () => {
    for (const text of Object.values(KIND_TEXT)) expect(text.concept).not.toMatch(/figure [a-z]\b/);
  });
});

describe("the replay's running product", () => {
  it("builds up step by step to the candidate's score, shortened, never more exact than the page's arithmetic", () => {
    let checked = 0;
    for (const result of answers) {
      const model = figureModel(result);
      if (!model) continue;
      const products = runningProduct(model.steps);
      const values = [...products.values()];
      if (!values.length) continue;
      // It never rises: every score is at most 1.
      for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThanOrEqual(values[i - 1] ?? 1);
      const last = values[values.length - 1] ?? 1;
      expect(Math.abs(last - model.answer.score)).toBeLessThanOrEqual(1e-12 * Math.max(1, model.answer.score));
      // The shortened product agrees with the engine's score as far as it is written.
      expect(shortProduct(pythonFloat(last))).toBe(shortProduct(pythonFloat(model.answer.score)));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("is cut, never rounded, and marked where it is cut", () => {
    expect(shortProduct("0.7909885957885995")).toBe("0.790988…");
    expect(shortProduct("0.99")).toBe("0.99");
    expect(shortProduct("1.0")).toBe("1.0");
    expect(shortProduct("0.1999999")).toBe("0.199999…");
  });
});

describe("the replay's sentences", () => {
  it("lead with the release and a colon, the sentence after it in lower case but for a name", () => {
    let checked = 0;
    for (const result of answers)
      for (const step of result.path?.steps ?? []) {
        const sentence = stepSentence(step);
        const lead = /^At releases? [\d→]+: (.)/.exec(sentence);
        if (step.release === null && (step.old_release === null || step.new_release === null)) {
          expect(sentence.charAt(0)).toBe(sentence.charAt(0).toUpperCase());
          continue;
        }
        expect(lead, sentence).not.toBeNull();
        const first = lead?.[1] ?? "";
        // Only a name (Ensembl, IDTrack) keeps its capital after the colon.
        if (first !== first.toLowerCase()) expect(sentence).toMatch(/: (Ensembl|IDTrack)/);
        checked++;
      }
    expect(checked).toBeGreaterThan(100);
    // Every lead form of the sentences that begin with a common word.
    const step = (reason: string) =>
      ({ ...answers[0]?.path?.steps[0], reason, release: 48, old_release: null, new_release: null }) as PathStep;
    expect(stepSentence(step("entry"))).toBe("At release 48: the identifier is read as the gene it names.");
    expect(stepSentence(step("final"))).toBe("At release 48: the gene's id in the database asked.");
    expect(stepSentence(step("identity"))).toBe("At release 48: the gene is its own answer.");
    expect(stepSentence(step("bridge_far"))).toMatch(/^At release 48: the walk enters/);
    expect(stepSentence({ ...step("entry"), release: null })).toBe("The identifier is read as the gene it names.");
  });
});

describe("the journeys' figure", () => {
  const graph = description("homo_sapiens");
  const sets = rankedSets(journeySets(showcaseResponse()));
  const vocabulary = readVocabulary(vocabularyResponse());

  it("says the count its caption says: the journeys drawn of those held, and the rows they take", () => {
    for (const fit of [260, 420, 640]) {
      let drawn: JourneysDrawn | null = null;
      render(
        <VocabularyContext.Provider value={vocabulary}>
          <JourneysFigure
            graph={graph}
            sets={sets}
            fit={fit}
            held={{ all: journeyList(sets).length, filtered: false }}
            onDrawn={(d) => {
              drawn = d;
            }}
          />
        </VocabularyContext.Provider>,
      );
      const told = drawn as JourneysDrawn | null;
      if (!told) throw new Error("nothing drawn");
      // The caption's count, built as Journeys.tsx builds it from what the figure told it.
      const caption = journeysCountWords({
        all: journeyList(sets).length,
        kept: journeyList(sets).length,
        drawn: told.drawn < told.of ? told.drawn : null,
        rows: told.rows,
        filtered: false,
      });
      const label = document.querySelector(".journeys__plot")?.getAttribute("aria-label") ?? "";
      expect(label.startsWith(`${caption} journeys of the Homo sapiens graph`)).toBe(true);
      const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
      expect(numbers(label).slice(0, numbers(caption).length)).toEqual(numbers(caption));
      // Where rows hold more than one journey, the label says how many rows they take, as many as it draws.
      const rows = document.querySelectorAll(".journeys__plot .jr-row").length;
      expect(told.rows).toBe(rows);
      if (rows < (told.drawn < told.of ? told.drawn : told.of)) expect(label).toContain(`, in ${String(rows)} rows`);
      cleanup();
    }
  });

  it("draws one lineage read from its two ends as one row, said both ways", () => {
    const rows = journeyList(mirroredSets(alikeSets(sets)));
    const key = (j: Journey) => (j.model ? [...new Set(stableRuns(j.model).map((r) => r.id))].sort().join(",") : null);
    // No two rows walk the same stable ids the opposite ways in time.
    for (const a of rows)
      for (const b of rows)
        if (a !== b && a.model && b.model && key(a) === key(b)) expect(a.model.backward).toBe(b.model.backward);
    const joined = rows.filter((j) => j.mirror);
    expect(joined.length).toBeGreaterThan(0);
    for (const j of joined) {
      expect(j.mirror?.model?.backward).toBe(!j.model?.backward);
      expect(rowCountWords(j)).toContain("read both ways");
    }
    // Every journey is still counted, once.
    expect(journeysIn(rows)).toBe(journeyList(sets).length);
  });
});

describe("a card of the gallery", () => {
  it("says a tie or an answer without a target where its kind does not", () => {
    const macaque = showcaseOf("macaca_fascicularis").cases;
    const asked = macaque.find((c) => c.kind === "new_version");
    const version = asked?.result;
    if (!version) throw new Error("no new version case");
    expect(version.status).toBe("no_target");
    expect(answerWords("new_version", version, asked.query.final_database ?? null)).toBe(
      "No VGNC Symbol at 115; 2 genes tie.",
    );
    const handoff = macaque.find((c) => c.kind === "handoff")?.result;
    if (!handoff) throw new Error("no handoff case");
    expect(answerWords("handoff", handoff, null)).toMatch(/^\d+ (genes|ids) tie\.$/);
    // A tie's own card and a converted answer say nothing more.
    expect(answerWords("tie", handoff, null)).toBeNull();
    const converted = showcaseResponse().cases.find((c) => c.result?.status === "converted")?.result;
    if (!converted) throw new Error("no converted case");
    expect(answerWords("split", converted, null)).toBeNull();
  });

  it("names the kinds a graph's showcase holds no case of", () => {
    const told = storiesOf(showcaseOf("macaca_fascicularis"));
    for (const kind of told.lacking) expect(told.cases.some((c) => c.kind === kind)).toBe(false);
    expect(told.lacking).toEqual(expect.arrayContaining(["replaced", "bridge", "other_release", "retired"]));
    render(
      <VocabularyContext.Provider value={readVocabulary(vocabularyResponse())}>
        <CaseGallery
          graph={description("homo_sapiens")}
          cases={told.cases.filter((c) => c.result && lineageOf(c.result))}
          lacking={told.lacking}
        />
      </VocabularyContext.Provider>,
    );
    expect(document.querySelector(".cases__lacking")?.textContent).toContain(KIND_TEXT.replaced.title);
  });
});

describe("a refusal of the server", () => {
  it("has the server as its subject, whatever the number of what it refused", () => {
    const error = new ApiError(
      500,
      { code: "internal_error", message: "x", argument: null, allowed: null, details: null, request_id: "r" },
      null,
    );
    render(<ErrorPanel error={error} context="The names" level={2} />);
    expect(document.body.textContent).toContain("The server refused the names.");
    expect(document.body.textContent).not.toContain("was refused");
  });
});
