// @vitest-environment jsdom
// Explore's stories: the gallery is a specimen sheet of the answers' threads in miniature (one sketch component), each
// card with its answer's cautions in view and its sketch in a box of one height, a gene that answers nothing drawn to
// its last release, the key exactly the marks the sketches draw; the replay's running product of Ensembl's scores
// builds up to the candidate's score, and its sentences lead with their release.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CaseGallery } from "../src/components/explore/CaseGallery";
import { galleryKey } from "../src/components/explore/caseKey";
import { figureHeight, figureModel, PRODUCT_ROOM, runningProduct } from "../src/lib/explore/figureModel";
import { activeRuns, CASE_SKETCH, lastRelease, shortProduct } from "../src/lib/explore/sketch";
import { storiesOf } from "../src/lib/explore/gallery";
import { evidenceOf } from "../src/lib/evidence";
import { KIND_TEXT } from "../src/lib/home/cases";
import { pythonFloat } from "../src/lib/numbers";
import { lineageOf } from "../src/lib/path/lineage";
import { pathKeyOf } from "../src/components/path/key";
import { stepSentence } from "../src/lib/path/steps";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import type { PathStep } from "../src/api/types";
import { conversions, description, showcaseResponse, vocabularyResponse } from "./fixtures";

afterEach(cleanup);

const recorded = conversions();
const answers = recorded.map((c) => c.result);

describe("the gallery of cases", () => {
  const showcase = showcaseResponse();
  const told = storiesOf(showcase);
  const vocabulary = readVocabulary(vocabularyResponse());
  // The cases a sketch draws (a gene that answers nothing asks for its life first: it is drawn by its own test).
  const drawn = told.cases.filter((c) => c.result && lineageOf(c.result));

  it("draws every case's answer as its thread in miniature, each in a box of one height, its cautions in view", () => {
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
      // One sketch, the answer's own: a knot for each mark of its lineage, in the order of the walk.
      const sketches = card.querySelectorAll("svg.sketch");
      expect(sketches).toHaveLength(1);
      const sketch = sketches[0];
      expect(sketch?.getAttribute("height")).toBe(String(CASE_SKETCH.HEIGHT));
      expect([...(sketch?.querySelectorAll(".pd-knot") ?? [])].map((k) => k.getAttribute("data-knot"))).toEqual(
        model?.knots.map((k) => k.key),
      );
      // Every caution of its answer stands on the card, none folded, by its one sentence that says why.
      const cautions = evidenceOf(result, vocabulary).filter((m) => m.tone === "caution");
      const shown = [...card.querySelectorAll(".case__evidence li")].map((li) => li.textContent.trim());
      expect(shown).toHaveLength(cautions.length);
      for (const c of cautions) expect(shown.some((t) => t.includes(c.line.replace(/`/g, "")))).toBe(true);
    });
    // The sheet is one plate: one figure, one signature line, the request it was drawn from.
    expect(document.querySelectorAll("figure.plate")).toHaveLength(1);
    expect(document.querySelector(".plate__request")?.textContent).toBe("GET /api/v1/organisms/homo_sapiens/showcase");
  });

  it("has a key of exactly the marks its sketches draw", () => {
    const results = drawn.flatMap((c) => (c.result ? [c.result] : []));
    const keys = galleryKey(results, false).map((e) => e.key);
    expect(keys).toEqual(pathKeyOf(results, "mini").map((e) => e.key));
    expect(keys).toContain("read");
    expect(keys.includes("ended")).toBe(false);
    expect(new Set(galleryKey(results, true).map((e) => e.key))).toContain("ended");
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

  it("has room of its own under the score track", () => {
    expect(figureHeight(2, true) - figureHeight(2)).toBe(PRODUCT_ROOM);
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
