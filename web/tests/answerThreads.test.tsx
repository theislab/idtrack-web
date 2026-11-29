// @vitest-environment jsdom
// The answer's threads on recorded real answers: the relatives of each split and merge are named by their family
// (`GET …/lineages?id=`) exactly as the api counts them, each with its own active runs; a family that names another
// number of ids leaves the event its counted stubs; the family asked is the one of the first event's earlier id; the
// verdict stands on the paper with its status in its name, its database without "(with version)", its settings only
// where they differ from a default; an answer read and answered at one release whose gene's family cannot be read
// keeps the reading at one release.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversionResult, LineagesResponse } from "../src/api/types";
import { forgetAnswers } from "../src/api/client";
import { ResultView } from "../src/components/ResultView";
import { answerDatabaseLabel, cautionsWords, statusGlyph } from "../src/lib/answerWords";
import { databaseLabel } from "../src/lib/databases";
import { buildModel, ensemblPair } from "../src/lib/pathModel";
import { stableId } from "../src/lib/pathReading";
import { eventSteps, familyIds, relativesOf, runsText } from "../src/lib/pathRelatives";
import { briefPieces, settingPieces, type SettingFacts } from "../src/lib/settingWords";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { resetAddress } from "./disclose";
import { description, fixture, recorded, vocabularyResponse } from "./fixtures";

/** The settings line as plain text, as the pages draw its pieces (one piece after another, " · " between). */
const plainSetting = (facts: SettingFacts, brief = false) =>
  settingPieces(facts, brief)
    .map((piece) => piece.map((p) => p.text).join(""))
    .join(" · ");

const vocabulary = readVocabulary(vocabularyResponse());
const answer = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as ConversionResult;
const family = (organism: string, name: string) => JSON.parse(fixture(organism, name).raw) as LineagesResponse;

/** The two answers whose relatives are checked: the human showcase's merge (64 to 48) and a pig showcase answer
 *  walked back through four splits and merges (115 to 56), each with the family the page asks for. */
const CASES = [
  { organism: "homo_sapiens", answer: "convert_showcase_merge", family: "lineage_of_showcase_merge" },
  {
    organism: "sus_scrofa",
    answer: "convert_showcase_split_and_merge_back",
    family: "lineage_of_split_and_merge_back",
  },
];

describe("the relatives of a path's splits and merges", () => {
  for (const c of CASES) {
    it(`are named by their family exactly as the api counts them (${c.organism} ${c.answer})`, () => {
      const model = buildModel(answer(c.organism, c.answer));
      const lineage = family(c.organism, c.family);
      // The page asks for the family of the first event's earlier id: the one recorded.
      expect(familyIds(model)[0]).toBe(fixture(c.organism, c.family).query["id"]);
      const events = eventSteps(model);
      expect(events.length).toBeGreaterThan(0);
      const relatives = relativesOf(model, [lineage]);
      for (const step of events) {
        const found = relatives.get(step.index);
        expect(found, `step ${String(step.index)}`).toBeDefined();
        if (!found) continue;
        expect(found.passed).toHaveLength(step.api.splits);
        expect(found.merged).toHaveLength(step.api.merges);
        // In Ensembl's direction: the earlier id at the event's old release, the later at its new one.
        const { earlier, later } = ensemblPair(step.api, step.direction);
        expect(found.earlier).toBe(stableId(earlier));
        expect(found.later).toBe(stableId(later));
        expect(found.releases).toEqual([step.api.old_release, step.api.new_release]);
        for (const relative of [...found.passed, ...found.merged]) {
          const index = lineage.ids.indexOf(relative.id);
          expect(index).toBeGreaterThanOrEqual(0);
          // Its ends are its active runs as the family gives them, and its versions.
          expect(relative.active).toEqual((lineage.active[index] ?? []).map((run) => [run[0], run[run.length - 1]]));
          expect(relative.versions).toEqual(lineage.versions[index]);
          expect([found.earlier, found.later]).not.toContain(relative.id);
          // An edge of the family joins it to the event at the event's releases.
          const edge = lineage.edges.find(
            ([a, b, r0, r1]) =>
              r0 === step.api.old_release &&
              r1 === step.api.new_release &&
              (relative.side === "passed"
                ? a === lineage.ids.indexOf(found.earlier) && b === index
                : b === lineage.ids.indexOf(found.later) && a === index),
          );
          expect(edge).toBeDefined();
        }
      }
    });
  }

  it("leave an event its counted stubs where the family names another number of ids than the api counts", () => {
    const c = CASES[0];
    if (!c) return;
    const model = buildModel(answer(c.organism, c.answer));
    const lineage = family(c.organism, c.family);
    // The family without the edge of one other id of the first event: that event is not given relatives.
    const first = relativesOf(model, [lineage]).values().next().value;
    const other = first ? [...first.passed, ...first.merged][0] : undefined;
    expect(other).toBeDefined();
    const at = lineage.ids.indexOf(other?.id ?? "");
    const cut = {
      ...lineage,
      edges: lineage.edges.filter(([a, b, r0]) => !((a === at || b === at) && r0 === first?.releases[0])),
    };
    const relatives = relativesOf(model, [cut]);
    expect(relatives.size).toBeLessThan(eventSteps(model).length);
    for (const [index, found] of relatives) {
      const step = model.steps[index];
      expect(found.passed.length).toBe(step?.api.splits);
      expect(found.merged.length).toBe(step?.api.merges);
    }
    // A family that holds none of the path's ids names nothing.
    expect(relativesOf(model, [{ ...lineage, ids: lineage.ids.map((id) => `${id}x`) }]).size).toBe(0);
  });

  it("are written as runs of releases", () => {
    expect(runsText([[61, 61]])).toBe("61");
    expect(runsText([[51, 60]])).toBe("51–60");
    expect(
      runsText([
        [51, 60],
        [65, 115],
      ]),
    ).toBe("51–60 and 65–115");
  });
});

describe("the verdict's words", () => {
  it("name the database over the answer without what an Ensembl gene id's shape says", () => {
    expect(answerDatabaseLabel("ensembl_gene", databaseLabel)).toBe("Ensembl gene");
    expect(answerDatabaseLabel("HGNC Symbol", databaseLabel)).toBe("HGNC Symbol");
    expect(answerDatabaseLabel("base_ensembl_gene", databaseLabel)).toBe("Ensembl gene (without version)");
    expect(cautionsWords(1)).toBe("one caution");
    expect(cautionsWords(2)).toBe("2 cautions");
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
      finalDatabase: null,
      fromDatabase: null,
      allowBridges: true,
      many: false,
      paths: null,
    };
    const brief = (f: typeof facts) =>
      briefPieces(f)
        .map((piece) => piece.map((p) => p.text).join(""))
        .join(" · ");
    expect(brief(facts)).toBe("to release 115 · Ensembl gene");
    // Every choice that differs from its default is on the line.
    expect(brief({ ...facts, from: 67 as never, allowBridges: false, fromDatabase: "HGNC Symbol" as never })).toBe(
      "from 67 to release 115 · Ensembl gene · read in HGNC Symbol · no bridges",
    );
    expect(brief({ ...facts, paths: "none" as never })).toBe("to release 115 · Ensembl gene · no path");
    // The whole line (A list's) is unchanged.
    expect(plainSetting({ ...facts, many: true })).toBe(
      "each from its own release to 115 · Ensembl gene · read in any database · bridges allowed",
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

  it("names the status and its cautions in its heading, and draws the answer's thread in the arrow's place", () => {
    const entry = fixture("homo_sapiens", "convert_showcase_merge");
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
    const verdict = screen.getByRole("region", { name: /^The answer: Converted, one caution$/ });
    expect(verdict.classList.contains("figure-panel")).toBe(false);
    // The thread in miniature: one lane per stable gene id of the best path; its releases under it.
    expect(verdict.querySelectorAll(".answer__thread .sketch__lane").length).toBeGreaterThan(1);
    expect(
      verdict.querySelector(".answer__arrow-text")?.textContent.replace(/Read at release |, answered at release /g, ""),
    ).toBe("64 → 48");
    expect(verdict.querySelector(".answer__label")?.textContent).toBe("Query");
    expect([...verdict.querySelectorAll(".answer__label")].map((l) => l.textContent)).toContain(
      "Answer · Ensembl gene",
    );
    expect(verdict.querySelector(".answer__status")?.textContent).toBe("Converted");
    expect(verdict.querySelector(".answer__caution-count")?.textContent).toMatch(/one caution$/);
  });
});
