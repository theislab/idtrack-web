// @vitest-environment jsdom
// The answer's threads on recorded real answers: the relatives of each split and merge are named by their family
// (`GET …/lineages?id=`) exactly as the api counts them, each with its own active runs; a family that names another
// number of ids leaves the event its counted stubs; the family asked is the one of the first event's earlier id; the
// verdict stands on the paper with its status and its warnings in its name, its database without "(with version)", its
// settings only where they differ from a default; an answer read and answered at one release whose gene's family cannot be read
// keeps the reading at one release.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { forgetAnswers } from "../src/api/client";
import { ResultView } from "../src/components/ResultView";
import { pathKeyOf } from "../src/components/path/key";
import { lightsOf } from "../src/components/figure/legendEntries";
import { answerDatabaseLabel, statusGlyph, warningsWords } from "../src/lib/answerWords";
import { databaseLabel } from "../src/lib/databases";
import { briefPieces, settingPieces, type SettingFacts } from "../src/lib/settingWords";
import { NO_DATES } from "../src/lib/releaseDates";
import { evidenceOf, warningCount } from "../src/lib/evidence";
import { readRelease } from "../src/lib/values";
import { capitalized, readVocabulary, titleOf } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { resetAddress } from "./disclose";
import { description, fixture, recorded, vocabularyResponse } from "./fixtures";

/** The settings line as plain text, as the pages draw its pieces (one piece after another, " · " between). */
const plainSetting = (facts: SettingFacts, brief = false) =>
  settingPieces(facts, brief)
    .map((piece) => piece.map((p) => p.text).join(""))
    .join(" · ");

const vocabulary = readVocabulary(vocabularyResponse());
describe("the verdict's words", () => {
  it("name the database over the answer without what an Ensembl gene id's shape says", () => {
    expect(answerDatabaseLabel("ensembl_gene", databaseLabel)).toBe("Ensembl gene");
    expect(answerDatabaseLabel("HGNC Symbol", databaseLabel)).toBe("HGNC Symbol");
    expect(answerDatabaseLabel("base_ensembl_gene", databaseLabel)).toBe("Ensembl gene (without version)");
    expect(warningsWords(1, vocabulary)).toBe(`1 ${titleOf(vocabulary, "noteTones", "warning")}`);
    expect(warningsWords(2, vocabulary)).toBe(`2 ${titleOf(vocabulary, "noteTones", "warning")}s`);
  });

  it("mark the status by a shape: filled, half, open or a cross", () => {
    expect(statusGlyph("converted", false)).toBe("filled");
    expect(statusGlyph("tie", true)).toBe("filled");
    expect(statusGlyph("tie", false)).toBe("half");
    expect(statusGlyph("no_target", false)).toBe("open");
    expect(statusGlyph("not_found", false)).toBe("open");
    expect(statusGlyph("error", false)).toBe("cross");
  });

  it("say on Convert's settings line the target and only what differs from a default", () => {
    const facts = {
      from: null,
      to: null,
      snapshot: 115,
      releases: Array.from({ length: 68 }, (_, i) => 48 + i),
      dates: NO_DATES,
      finalDatabase: null,
      fromDatabase: null,
      inference: true,
      many: false,
      paths: null,
    };
    const brief = (f: typeof facts) =>
      briefPieces(f)
        .map((piece) => piece.map((p) => p.text).join(""))
        .join(" · ");
    expect(brief(facts)).toBe("to release 115 · Ensembl gene");
    // Every choice that differs from its default is on the line.
    expect(brief({ ...facts, from: 67 as never, inference: false, fromDatabase: "HGNC Symbol" as never })).toBe(
      "from 67 to release 115 · Ensembl gene · read in HGNC Symbol · no inference",
    );
    // Where the identifier is read: a range, or the releases IDTrack infers.
    expect(brief({ ...facts, from: "74-75" as never })).toBe("from 74–75 to release 115 · Ensembl gene");
    expect(brief({ ...facts, from: "infer" as never })).toBe(
      "from the releases inferred to release 115 · Ensembl gene",
    );
    expect(brief({ ...facts, paths: "none" as never })).toBe("to release 115 · Ensembl gene · no path");
    // The whole line (A list's) is unchanged.
    expect(plainSetting({ ...facts, many: true })).toBe(
      "each from its own release to 115 · Ensembl gene · read in any database · inference allowed",
    );
  });
});

/** The recorded answers of a graph served by their address, as the api sent them. */
function serveRecorded(organism: string) {
  const entries = recorded(organism);
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
    const entry = entries.find((e) => {
      if (`/api/v1${e.path}` !== url.pathname) return false;
      const query = Object.entries(e.query).map(([k, v]) => [k, String(v)]);
      return (
        query.length === [...url.searchParams.keys()].length &&
        query.every(([k, v]) => url.searchParams.get(k ?? "") === v)
      );
    });
    if (!entry) return Promise.reject(new Error(`no recorded answer for ${url.pathname}${url.search}`));
    return Promise.resolve(
      new Response(entry.raw, { status: entry.status, headers: { "content-type": "application/json" } }),
    );
  });
}

describe("the verdict on the paper", () => {
  beforeEach(() => {
    forgetAnswers();
    serveRecorded("homo_sapiens");
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetAddress();
  });

  it("names the status and its warnings in its heading, and draws the answer's thread in the arrow's place", () => {
    const entry = fixture("homo_sapiens", "convert_replaced_back");
    const result = JSON.parse(entry.raw) as ConversionResult;
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <ResultView
          result={result}
          raw={entry.raw}
          description={description("homo_sapiens")}
          requestedDatabase={null}
        />
      </VocabularyContext.Provider>,
    );
    const warnings = warningCount(evidenceOf(result, vocabulary));
    const status = capitalized(titleOf(vocabulary, "statuses", result.status));
    expect(result.status).toBe("converted");
    const verdict = screen.getByRole("region", {
      name: `The answer: ${status}${warnings ? `, ${warningsWords(warnings, vocabulary)}` : ""}`,
    });
    const read = String(readRelease(result));
    const to = String(result.to_release);
    expect(result.to_release).toBeLessThan(readRelease(result) ?? 0);
    expect(verdict.classList.contains("figure-panel")).toBe(false);
    // The thread in miniature: the best path's walk and its knots; its releases under it.
    expect(verdict.querySelectorAll(".answer__thread .pd-knot").length).toBeGreaterThan(2);
    // Each end's release under its end, in the order of time: the walk back ends at the left.
    expect([...verdict.querySelectorAll(".answer__arrow-end")].map((e) => e.textContent)).toEqual([to, read]);
    expect(verdict.querySelector(".answer__arrow-text .visually-hidden")?.textContent).toBe(
      `Read at release ${read}, answered at release ${to}`,
    );
    // It names its knots for a screen reader, and nothing on it is a control.
    expect(verdict.querySelector(".answer__arrow .visually-hidden")?.textContent).toMatch(
      new RegExp(`^The answer's path in miniature from release ${read} to ${to}: Ensembl's .* to ENSG`),
    );
    // Nothing on it is a control and it has no Key of its own: the full figure's Key, on the same screen, names every
    // mark it draws, so one press never opens two legends.
    expect(verdict.querySelectorAll(".answer__arrow a, .answer__arrow button, .answer__arrow [tabindex]")).toHaveLength(
      0,
    );
    expect(verdict.querySelectorAll(".plate__key, .plate__legend")).toHaveLength(0);
    const drawn = new Set(
      [...verdict.querySelectorAll(".answer__thread [data-glyph]")].map((e) => e.getAttribute("data-glyph")),
    );
    expect(drawn.size).toBeGreaterThan(1);
    const named = new Set([...pathKeyOf([result], "full"), ...pathKeyOf([result], "mini")].map((e) => lightsOf(e)));
    // (The Key on the page is the full figure's, `PathView`, which names the miniature's marks after its own.)
    for (const glyph of drawn) expect([...named], glyph ?? "").toContain(glyph);
    expect(verdict.querySelector(".answer__label")?.textContent).toBe("Query");
    expect([...verdict.querySelectorAll(".answer__label")].map((l) => l.textContent)).toContain(
      "Answer · Ensembl gene",
    );
    expect(verdict.querySelector(".answer__status")?.textContent).toBe(status);
    expect(verdict.querySelector(".answer__caution-count")?.textContent).toMatch(
      warnings ? new RegExp(`${warningsWords(warnings, vocabulary)}$`) : /no warning$/,
    );
  });
});
