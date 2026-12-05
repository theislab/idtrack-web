// @vitest-environment jsdom
// Explore's journeys and cases, its matrix and the Method figure, on recorded answers of the real api: each model
// keeps every step of the best answer, in order, with the api's values; the journeys are the showcase's in sets of
// equal parameters, and the release-wide events are counted from them; the facts are the sums of what /organisms
// sent; a case's kind is read from its answer, and its card says the answer's own values; the Method figure states
// every code of the api's vocabulary it names, with the api's meaning.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult, DatabasesResponse, ShowcaseResponse } from "../src/api/types";
import { CaseGallery } from "../src/components/explore/CaseGallery";
import { MethodStages } from "../src/components/method/MethodFigure";
import { readMatrix } from "../src/lib/explore/databaseMatrix";
import { runs } from "../src/lib/explore/runs";
import { releaseScale, shortNames } from "../src/components/figure/releases";
import { CASE_KINDS, holdsKind, isRenamedAnswer } from "../src/lib/home/caseKinds";
import { crossesAssembly } from "../src/lib/path/assembly";
import { caseLine, KIND_TEXT } from "../src/lib/home/cases";
import { facts } from "../src/lib/explore/facts";
import { figureModel } from "../src/lib/explore/figureModel";
import { isEnsembl } from "../src/lib/databases";
import { journeyModel, stableRuns } from "../src/lib/home/journeyModel";
import {
  alertsOf,
  alikeSets,
  bridgesOf,
  journeyClauses,
  journeyList,
  journeySets,
  journeysIn,
  shapeOf,
  setReading,
  type JourneySet,
} from "../src/lib/home/journeys";
import { caseHref, caseQueryOf } from "../src/lib/home/links";
import { convolution, journeySteps } from "../src/lib/path/steps";
import {
  apportion,
  chooseJourneys,
  filteredSets,
  rankedSets,
  setDatabases,
  setWords,
} from "../src/lib/home/useJourneys";
import { groupedInteger, releaseRanges } from "../src/lib/numbers";
import { prose, readRelease } from "../src/lib/values";
import {
  FAILED_VOCABULARY,
  meaningOf,
  NO_VOCABULARY,
  readVocabulary,
  titleOf,
  type TermTable,
} from "../src/lib/vocabulary";
import { OrganismsProvider } from "../src/lib/organisms";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import {
  conversions,
  description,
  fixture,
  SHOWCASE_ORGANISMS,
  showcaseOf as recordedShowcase,
  vocabularyResponse,
} from "./fixtures";

afterEach(cleanup);

const answers = conversions().map((c) => c.result);
const withPath = answers.filter((r) => r.path && r.candidates.some((c) => c.best));
// The answers whose request a showcase's query can carry: read at one release given, or at none given (a showcase
// query names one release or none, never a range).
const showcased = withPath.filter((r) => !r.read_at_given || r.read_at_given.first === r.read_at_given.last);
const vocabulary = readVocabulary(vocabularyResponse());

describe("the figure of one answer", () => {
  it("keeps every step of the best answer, in order, and holds each gene where the walk holds it", () => {
    expect(withPath.length).toBeGreaterThan(50);
    for (const result of withPath) {
      const model = figureModel(result);
      const from = readRelease(result);
      if (!model || from === null) continue;
      const steps = journeySteps(result);
      expect(model.steps.map((s) => s.step)).toEqual(steps);
      expect(model.steps.map((s) => s.number)).toEqual(steps.map((_, i) => i + 1));
      for (const s of model.steps) {
        expect(s.lo).toBeLessThanOrEqual(s.hi);
        expect(s.handoff).toBe(crossesAssembly(s.step));
      }
      for (const g of model.genes) {
        expect(g.first).toBeLessThanOrEqual(g.last);
        expect(g.node.kind).toBe("ensembl_gene");
      }
      // Genes on one lane never share a release, and are versions of one stable id: each id has a lane of its own.
      for (const a of model.genes)
        for (const b of model.genes)
          if (a !== b && a.lane === b.lane) {
            expect(a.last < b.first || b.last < a.first).toBe(true);
            expect(a.node.id.replace(/\.\d+$/, "")).toBe(b.node.id.replace(/\.\d+$/, ""));
          }
      expect(model.span[0]).toBeLessThanOrEqual(Math.min(from, result.to_release));
      expect(model.span[1]).toBeGreaterThanOrEqual(Math.max(from, result.to_release));
    }
  });
});

describe("the journeys", () => {
  it("draw every step of the best answer and leave Ensembl only for external databases", () => {
    for (const result of withPath) {
      const model = journeyModel(result);
      const from = readRelease(result);
      if (!model || from === null) continue;
      expect(model.marks.map((m) => m.step)).toEqual(journeySteps(result));
      for (const c of model.crossings) for (const d of c.databases) expect(isEnsembl(d)).toBe(false);
      const read = model.crossings.find((c) => c.role === "read");
      expect(read?.databases ?? []).toEqual(result.from_databases.filter((d) => !isEnsembl(d)));
      const answered = model.crossings.find((c) => c.role === "answer");
      if (answered) expect(answered.databases).toEqual([result.final_database]);
      expect(model.lo).toBeLessThanOrEqual(Math.min(from, result.to_release));
      expect(model.hi).toBeGreaterThanOrEqual(Math.max(from, result.to_release));
      for (const m of model.marks) {
        expect(m.at).toBeGreaterThanOrEqual(model.lo);
        expect(m.at).toBeLessThanOrEqual(model.hi);
      }
    }
  });

  it("are the showcase's, in sets of consecutive equal parameters, one row each", () => {
    const showcase = showcaseOf(showcased.slice(0, 30));
    const sets = journeySets(showcase);
    const list = journeyList(sets);
    expect(list.map((j) => j.identifier)).toEqual(showcase.journeys.map((j) => j.query.identifier));
    for (const [i, set] of sets.entries()) {
      for (const j of set.journeys) {
        expect(j.set).toBe(i);
        const q = showcase.journeys.find((x) => x.result === j.result)?.query;
        expect([q?.from_release ?? null, q?.to_release ?? null, q?.to_database ?? null]).toEqual([
          set.from,
          set.to,
          set.db,
        ]);
      }
      if (i > 0) {
        const prev = sets[i - 1];
        expect(prev && [prev.from, prev.to, prev.db]).not.toEqual([set.from, set.to, set.db]);
      }
    }
  });

  it("draw fewer journeys where the room is short: the most convoluted, by the one rule", () => {
    const sets = rankedSets(journeySets(showcaseOf(showcased.slice(0, 40))));
    const all = journeyList(sets);
    const total = (j: (typeof all)[number] | undefined) => convolution(j?.result ?? null).total;
    // Ranked: in each set the most convoluted journey first, the sets by their most convoluted journey.
    for (const [s, set] of sets.entries()) {
      for (const j of set.journeys) expect(j.set).toBe(s);
      for (let k = 1; k < set.journeys.length; k++)
        expect(total(set.journeys[k - 1])).toBeGreaterThanOrEqual(total(set.journeys[k]));
      if (s > 0) expect(total(sets[s - 1]?.journeys[0])).toBeGreaterThanOrEqual(total(set.journeys[0]));
    }
    // As many rows as the room holds, of a prefix of the sets: the first journeys of each, the most convoluted.
    const cost = { head: 0, set: () => 0, row: 1 };
    for (const most of [3, 6, 9, 13, 40]) {
      const chosen = chooseJourneys(sets, Number.MAX_SAFE_INTEGER, cost, most);
      const drawn = journeyList(chosen);
      expect(chosen.length).toBeGreaterThan(0);
      expect(drawn.length).toBeLessThanOrEqual(Math.max(most, chosen.length));
      for (const [s, set] of chosen.entries()) {
        expect(set.journeys.length).toBeGreaterThan(0);
        expect(set.journeys).toEqual(sets[s]?.journeys.slice(0, set.journeys.length));
      }
      if (most >= all.length) expect(drawn.length).toBe(all.length);
    }
  });

  it("keep, by the filter, only the journeys of its kind, read from their answers", () => {
    const sets = rankedSets(journeySets(showcaseOf(showcased)));
    const events = journeyList(filteredSets(sets, "events"));
    expect(events.length).toBeGreaterThan(0);
    for (const j of events) expect(convolution(j.result).splits + convolution(j.result).merges).toBeGreaterThan(0);
    for (const j of journeyList(filteredSets(sets, "bridges")))
      expect(convolution(j.result).bridges).toBeGreaterThan(0);
    for (const j of journeyList(filteredSets(sets, "back"))) expect(j.model?.backward).toBe(true);
    expect(journeyList(filteredSets(sets, "all"))).toHaveLength(journeyList(sets).length);
  });

  it("share the rows among the sets in proportion to their sizes, two at least (all of a smaller set)", () => {
    expect(apportion([10, 4, 3, 4, 2], 12)).toEqual([4, 2, 2, 2, 2]);
    expect(apportion([10, 4, 3, 4, 2], 16)).toEqual([7, 3, 2, 2, 2]);
    expect(apportion([10, 4, 3, 4, 2], 23)).toEqual([10, 4, 3, 4, 2]);
    expect(apportion([20, 1, 1], 4)).toEqual([2, 1, 1]);
    expect(apportion([5, 5], 4)).toEqual([2, 2]);
    for (const rows of [10, 11, 13, 16, 20])
      expect(apportion([10, 4, 3, 4, 2], rows).reduce((t, n) => t + n, 0)).toBe(rows);
  });

  it("name the databases a set's journeys are read in, and the shared identifiers a journey passes through", () => {
    const sets = journeySets(showcaseOf(showcased));
    for (const set of sets) {
      const read = setReading(set);
      for (const d of read.databases) expect(isEnsembl(d)).toBe(false);
      for (const d of read.databases) expect(set.journeys.some((j) => j.result?.from_databases.includes(d))).toBe(true);
      if (read.every)
        for (const j of set.journeys) for (const d of read.databases) expect(j.result?.from_databases).toContain(d);
      for (const j of set.journeys)
        expect(bridgesOf(j).length).toBe(
          j.model?.marks.filter((m) => m.step.reason === "shared_identifier_out").length ?? 0,
        );
    }
  });

  it("draw journeys of one shape as one row with their count, so no two rows of a set are the same", () => {
    const sets = journeySets(showcaseOf(showcased));
    const rows = alikeSets(sets);
    expect(journeysIn(journeyList(rows))).toBe(journeyList(sets).length);
    for (const set of rows) {
      const keys = set.journeys.map(shapeOf).filter((k) => k !== null);
      expect(new Set(keys).size).toBe(keys.length);
      for (const j of set.journeys) for (const a of j.alike ?? []) expect(shapeOf(a)).toBe(shapeOf(j));
    }
    // Two copies of one journey are one row of two.
    const one = sets.find((s) => s.journeys.some((j) => j.model));
    const j = one?.journeys.find((x) => x.model);
    if (!one || !j) return;
    const [row] = alikeSets([{ ...one, journeys: [j, { ...j, identifier: `${j.identifier}-copy` }] }]);
    expect(row?.journeys).toHaveLength(1);
    expect(row?.journeys[0]?.alike?.map((a) => a.identifier)).toEqual([`${j.identifier}-copy`]);
  });

  it("tell every warning of a journey's answer wherever the journey is told", () => {
    const sets = journeySets(showcaseOf(showcased));
    let alerted = 0;
    for (const j of journeyList(sets)) {
      const alerts = (j.result?.notes ?? []).filter((n) => n.tone === "warning");
      expect(alertsOf(j, vocabulary)).toEqual(alerts.map((n) => titleOf(vocabulary, "notes", n.code)));
      for (const a of alertsOf(j, vocabulary)) {
        expect(journeyClauses(j, vocabulary)).toContain(`; ${a}`);
        expect(a).not.toContain("`");
      }
      if (alerts.length) alerted++;
    }
    expect(alerted).toBeGreaterThan(0);
  });

  it("say 'Ensembl ids' only where every journey of a set is read as an Ensembl id", () => {
    // The crab-eating macaque's first set as its showcase gives it: three symbols read in HGNC Symbol and seven ids
    // read in NCBI gene, at 91, answered in NCBI gene at the last release.
    const ncbi = "NCBI gene (formerly Entrezgene)";
    const journey = (identifier: string, from_databases: string[]) => ({
      set: 0,
      identifier,
      result: { from_databases } as unknown as ConversionResult,
      error: null,
      model: null,
    });
    const set: JourneySet = {
      from: 91,
      to: null,
      db: ncbi,
      journeys: [
        ...["HIST1H2AA", "HIST1H2BA", "HIST2H2AB"].map((id) => journey(id, ["HGNC Symbol"])),
        ...[
          "LOC102115783",
          "LOC102116804",
          "LOC102117721",
          "LOC102123903",
          "LOC102126513",
          "LOC102144294",
          "LOC102144483",
        ].map((id) => journey(id, [ncbi])),
      ],
    };
    const reading = setReading(set);
    expect(reading).toEqual({ databases: ["HGNC Symbol", ncbi], every: false, mixed: false });
    expect(setWords(set, 115, reading)).toBe("Ids of 2 other databases at 91 → one of those databases at 115");
    expect(setDatabases(set, 115, reading)).toBe(`HGNC Symbol or ${ncbi} at 91 → ${ncbi} at 115`);
    // Some read as Ensembl ids, some in another database: both named.
    const mixed = setReading({ ...set, journeys: [journey("ENSMFAG00000002621.1", []), ...set.journeys.slice(0, 1)] });
    expect(mixed.mixed).toBe(true);
    expect(setWords({ from: 91, to: null, db: null }, 115, mixed)).toBe(
      "Ensembl ids and ids of another database at 91 → an Ensembl gene at 115",
    );
  });

  it("list a journey's stable ids from the identifier's own, also where its first step leaves it", () => {
    // ENSG00000240318.1, read at 67: its best path steps to ENSG00000264710.1 at 67→68, then to ENSG00000274186.1 at
    // 75→76.
    const result = JSON.parse(fixture("homo_sapiens", "convert_journey_first_id").raw) as ConversionResult;
    const model = journeyModel(result);
    expect(model).not.toBeNull();
    if (!model) return;
    expect(stableRuns(model).map((r) => r.id)).toEqual(["ENSG00000240318", "ENSG00000264710", "ENSG00000274186"]);
    expect(stableRuns(model)[0]?.from).toBeNull();
    // Every journey's runs start from the identifier's own gene where its first step leaves an Ensembl gene.
    for (const r of withPath) {
      const m = journeyModel(r);
      const first = m?.marks[0]?.step;
      if (!m || !first?.source) continue;
      const genes = new Set((r.path?.nodes ?? []).filter((n) => n.kind === "ensembl_gene").map((n) => n.id));
      if (genes.has(first.source)) expect(stableRuns(m)[0]?.id).toBe(first.source.replace(/\.\d+$/, ""));
    }
  });

  it("mark a short assembly name as one, never a bare number", () => {
    const short = shortNames(["Sscrofa9", "Sscrofa10.2", "Sscrofa11.1"]);
    expect(short.get("Sscrofa9")).toBe("S…9");
    expect(short.get("Sscrofa11.1")).toBe("S…11.1");
    expect(shortNames(["Macaca_fascicularis_5.0", "Macaca_fascicularis_6.0"]).get("Macaca_fascicularis_5.0")).toBe(
      "Mf…5.0",
    );
    expect(shortNames(["NCBI36", "GRCh37", "GRCh38"]).get("NCBI36")).toBe("NCBI36");
  });

  it("name each set by the parameters its request sends, in words first, the defaults by the api's rule", () => {
    const reading = (databases: string[]) => ({ databases, every: true, mixed: false });
    expect(setWords({ from: 48, to: null, db: "HGNC Symbol" }, 115, reading(["HGNC Symbol"]))).toBe(
      "Ids of another database at 48 → the same database at 115",
    );
    expect(setWords({ from: 50, to: null, db: "HGNC Symbol" }, 115, reading(["HGNC Symbol", "NCBI gene"]))).toBe(
      "Ids of 2 other databases at 50 → one of those databases at 115",
    );
    expect(setWords({ from: null, to: 48, db: null }, 115, reading([]), true)).toBe(
      "Ensembl ids at the release IDTrack infers → back to an Ensembl gene at 48",
    );
    expect(setWords({ from: 101, to: 48, db: null }, 115)).toBe("Ensembl ids at 101 → back to an Ensembl gene at 48");
    // The databases themselves, in the figure's key.
    expect(setDatabases({ from: 50, to: null, db: "HGNC Symbol" }, 115, reading(["HGNC Symbol", "NCBI gene"]))).toBe(
      "HGNC Symbol and NCBI gene at 50 → HGNC Symbol at 115",
    );
  });
});

describe("the kinds of the cases", () => {
  it("are read from the answer's own fields", () => {
    for (const result of answers) {
      expect(holdsKind("tie", result)).toBe(result.status === "tie" && result.tie);
      const reasons = new Set(journeySteps(result).map((s) => s.reason));
      expect(holdsKind("merge", result)).toBe(reasons.has("merge") && result.candidates.some((c) => c.best));
      expect(holdsKind("handoff", result)).toBe(journeySteps(result).some(crossesAssembly));
      expect(holdsKind("bridge", result)).toBe(
        reasons.has("shared_identifier_out") && reasons.has("shared_identifier_in"),
      );
      expect(holdsKind("renamed", result)).toBe(reasons.has("final") && isRenamedAnswer(result));
      expect(holdsKind("retired", result)).toBe(
        result.status === "unresolved" && result.notes.some((n) => n.code === "no_path_to_target"),
      );
      expect(holdsKind("refused", result)).toBe(
        (result.path?.refused ?? []).some((s) => s.reason === "mitochondrial_genome"),
      );
    }
  });

  it("show another meaning only where another gene than the best answer's is meant", () => {
    const result = answers.find((r) => r.candidates.some((c) => c.best));
    if (!result) throw new Error("no answer with a best candidate");
    const best = result.candidates.find((c) => c.best)?.gene ?? "";
    const reading = { reason: "other_release" as const, releases: [48, 49], graph_id: "X", match: "exact" };
    const same: ConversionResult = { ...result, other_readings: [{ ...reading, genes: [best] }] };
    expect(holdsKind("other_release", same)).toBe(false); // the same gene under its former name: no other meaning
    const other = {
      ...result,
      other_readings: [{ ...reading, genes: [best, "ENSG00000211459.2"] }],
    } as ConversionResult;
    expect(holdsKind("other_release", other)).toBe(true);
    expect(caseLine("other_release", other, String)).toBe("It names 1 other gene at other releases.");
  });

  it("tell every step of their line in Ensembl's direction, whichever way the walk went", () => {
    // ENSSSCG00000030921 read at 115 and walked back to 56: its step runs from ENSSSCG00000030921.1 to
    // ENSSSCG00000015070.2, and Ensembl recorded the earlier id replaced by the later at 68→69.
    const pig = JSON.parse(fixture("sus_scrofa", "convert_replaced_back").raw) as ConversionResult;
    expect(pig.to_release).toBeLessThan(readRelease(pig) ?? 0);
    expect(caseLine("replaced", pig, String)).toBe("ENSSSCG00000015070 replaced by ENSSSCG00000030921 at 68→69.");
    // The mouse graph's replacement is walked forward (67 to 116), as Ensembl recorded it.
    const mouse = recordedShowcase("mus_musculus").cases.find((c) => c.kind === "replaced");
    if (!mouse?.result) throw new Error("no replacement in the mouse showcase");
    expect(caseLine("replaced", mouse.result, String)).toBe(
      "ENSMUSG00000063709 replaced by ENSMUSG00000096788 at 67→68.",
    );
    // On every graph, and every recorded conversion with a replacement: the id named first is the event's earlier id,
    // the walk's target where it walked back.
    let seen = 0;
    let back = 0;
    const replaced = [
      ...SHOWCASE_ORGANISMS.flatMap((organism) =>
        recordedShowcase(organism).cases.flatMap((c) => (c.kind === "replaced" && c.result ? [c.result] : [])),
      ),
      ...answers.filter((r) => holdsKind("replaced", r)),
    ];
    for (const result of replaced) {
      const step = journeySteps(result).find((s) => s.kind === "history" && s.reason === "replaced");
      if (!step?.source) continue;
      const from = readRelease(result);
      const backward = from !== null && result.to_release < from;
      const [earlier, later] = backward ? [step.target, step.source] : [step.source, step.target];
      expect(caseLine("replaced", result, String)).toBe(
        `${earlier.replace(/\.\d+$/, "")} replaced by ${later.replace(/\.\d+$/, "")} at ${String(step.old_release)}→${String(step.new_release)}.`,
      );
      seen += 1;
      if (backward) back += 1;
    }
    expect(seen).toBeGreaterThanOrEqual(3);
    expect(back).toBeGreaterThanOrEqual(2);
  });

  it("each have a title, a concept and the page of idtrack's documentation that states it", () => {
    for (const kind of CASE_KINDS) {
      const text = KIND_TEXT[kind];
      expect(text.title.length).toBeGreaterThan(3);
      // The concept says more than its title (no "a split." for a split).
      expect(text.concept.length).toBeGreaterThan(60);
      expect(text.concept.toLowerCase()).not.toBe(`${text.title.toLowerCase()}.`);
      expect(text.href).toMatch(/^[a-z_]+\.html(#[a-z-]+)?$/);
    }
  });

  it("open the address of their query", () => {
    const query = caseQueryOf("homo_sapiens", {
      identifier: "SEPT9",
      from_release: 50,
      to_release: null,
      to_database: "HGNC Symbol",
      explain: true,
    });
    const url = new URL(caseHref(query), "http://local");
    expect(url.searchParams.get("organism")).toBe("homo_sapiens");
    expect(url.searchParams.get("id")).toBe("SEPT9");
    expect(url.searchParams.get("from")).toBe("50");
    expect(url.searchParams.get("db")).toBe("HGNC Symbol");
    expect(url.searchParams.get("to")).toBeNull();
  });

  it("are a link to their answer, the kind's concept in the sheet's More, the walk's particulars the answer's", async () => {
    const tie = answers.find((r) => holdsKind("tie", r) && r.path);
    expect(tie).toBeDefined();
    if (!tie) return;
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <CaseGallery
          graph={description(organismOf(tie))}
          cases={[{ kind: "tie", query: queryOf(tie), result: tie, error: null }]}
        />
      </VocabularyContext.Provider>,
    );
    // The cards are drawn once what changes their sketches has come (here: requests that fail at once).
    expect(await screen.findByRole("link", { name: /A tie, not a guess/ }, { timeout: 4000 })).toBeTruthy();
    const card = document.querySelector(".case");
    // On its surface: the kind, a link; the identifier and its releases; nothing on it opens anything.
    expect(card?.querySelector(".case__line")?.textContent).toContain(tie.query_id);
    expect(card?.textContent).not.toContain(KIND_TEXT.tie.concept);
    expect(card?.querySelectorAll("button")).toHaveLength(0);
    // The concept stands in the sheet's More, with its documentation.
    fireEvent.click(screen.getByRole("button", { name: "More about this figure" }));
    expect(document.querySelector(".cases__kinds")?.textContent).toContain(KIND_TEXT.tie.concept);
    // The small figure is the answer's path at row scale, named by what it draws.
    await waitFor(() => {
      expect(document.querySelector(".case__drawing[role=img]")?.getAttribute("aria-label")).toContain(tie.query_id);
    });
    expect(document.querySelector(".case__drawing svg.sketch")).not.toBeNull();
  });

  it("state every kind's concept, with its documentation's link, in at most 60 words", () => {
    for (const [kind, text] of Object.entries(KIND_TEXT))
      expect(`${text.concept} IDTrack's documentation`.split(/\s+/).length, kind).toBeLessThanOrEqual(60);
  });
});

/** A showcase of recorded answers, each as a journey with the query that gives its parameters. */
function showcaseOf(results: readonly ConversionResult[]): ShowcaseResponse {
  return {
    organism: "homo_sapiens",
    content_digest: null,
    checked_on: null,
    journeys: results.map((r) => ({ query: queryOf(r), result: r, error: null })),
    cases: [],
  };
}

/** The query of a recorded answer, as a showcase writes it: the release given (one, or none), the target release and
 *  the database answered in. */
function queryOf(r: ConversionResult) {
  return {
    identifier: r.query_id,
    from_release: r.read_at_given?.first ?? null,
    to_release: r.to_release,
    to_database: r.final_database,
    explain: true,
  };
}

function organismOf(r: ConversionResult): string {
  return conversions().find((c) => JSON.stringify(c.result) === JSON.stringify(r))?.entry.organism ?? "homo_sapiens";
}

describe("the facts of the server", () => {
  it("are the sums of the counts /organisms sent", () => {
    const graphs = ["homo_sapiens", "sus_scrofa"].map(description);
    const shown = new Map(facts(graphs).map((f) => [f.key, f.value]));
    for (const key of ["nodes", "history_edges", "cross_reference_edges"]) {
      const total = graphs.reduce((t, g) => t + (g.counts[key] ?? 0), 0);
      expect(shown.get(key)).toBe(groupedInteger(total));
    }
    expect(shown.get("graphs")).toBe("2");
    expect(shown.get("assemblies")).toBe(String(graphs.reduce((t, g) => t + g.assemblies.length, 0)));
    expect(shown.get("databases")).toBe(String(new Set(graphs.flatMap((g) => g.external_databases)).size));
    const releases = [...new Set(graphs.flatMap((g) => g.releases))].sort((a, b) => a - b);
    expect(shown.get("releases")).toBe(releaseRanges(releases));
  });
});

describe("Explore", () => {
  // What each database holds (`kind` and the rest of a row of GET /organisms/{organism}/databases).
  const accession = {
    kind: "accession" as const,
    versioned: null,
    authority: false,
    labels: null,
    labels_of: [],
    former_names: [],
  };
  const ensembl = {
    kind: "ensembl" as const,
    versioned: true,
    authority: false,
    labels: null,
    labels_of: [],
    former_names: [],
  };
  it("lists the databases of some releases first, then those of every release (Ensembl's own first)", () => {
    const data: DatabasesResponse = {
      organism: "sus_scrofa",
      releases: [56, 57],
      databases: [
        { name: "EntrezGene", form: "gene", releases: [56], ...accession },
        { name: "base_ensembl_gene", form: null, releases: [56, 57], ...ensembl, versioned: false },
        { name: "ensembl_gene", form: null, releases: [56, 57], ...ensembl },
      ],
      by_assembly: {},
      symbol_databases: ["VGNC Symbol", "HGNC Symbol"],
    };
    expect(readMatrix(data).databases.map((d) => d.name)).toEqual(["EntrezGene", "ensembl_gene", "base_ensembl_gene"]);
    expect(readMatrix(data).partial).toBe(1);
    expect(readMatrix(data).source).toBe("/api/v1/organisms/sus_scrofa/databases");
  });

  it("draws releases as runs and as equal columns", () => {
    expect(runs([60, 56, 57, 58])).toEqual([
      [56, 58],
      [60, 60],
    ]);
    const scale = releaseScale(
      Array.from({ length: 68 }, (_, i) => 48 + i),
      0,
      680,
    );
    expect(scale.step).toBe(10);
    expect(scale.x(47.5)).toBe(0);
    expect(scale.x(115.5)).toBe(680);
  });
});

describe("the Method figure", () => {
  it("states every code it names by its title, with the api's meaning, the kinds of statement in the api's order", () => {
    render(
      <OrganismsProvider>
        <VocabularyContext.Provider value={vocabulary}>
          <MethodStages />
        </VocabularyContext.Provider>
      </OrganismsProvider>,
    );
    // One act at a time: each act's tab chosen in turn, every folded row under it opened, the words gathered.
    let text = "";
    let order: (string | null)[] = [];
    for (const knot of document.querySelectorAll<HTMLElement>('.acts [role="tab"]')) {
      fireEvent.click(knot);
      for (const row of document.querySelectorAll<HTMLElement>('.act__rows button[aria-expanded="false"]'))
        if (row.classList.contains("expandable__summary")) fireEvent.click(row);
      text += document.body.textContent;
      for (const list of document.querySelectorAll(".method-termlist"))
        if (list.querySelector("h4")?.textContent === "The kinds of statement, in the order they speak")
          order = [...list.querySelectorAll("dt code")].map((e) => e.textContent);
    }
    const plain = (t: string) => prose(t).replace(/`/g, "");
    const said = (table: TermTable, code: string) => {
      expect(text).toContain(code);
      expect(text).toContain(table === "statuses" ? code : titleOf(vocabulary, table, code));
      const meaning = meaningOf(vocabulary, table, code);
      if (meaning) expect(text).toContain(plain(meaning));
    };
    const tables: TermTable[] = [
      "matchSteps",
      "matchPrefixes",
      "readingReasons",
      "placeRelations",
      "sharedIdentifierRules",
      "statements",
      "decidedBy",
      "agreements",
      "statuses",
    ];
    for (const table of tables) {
      expect(vocabulary[table].size, table).toBeGreaterThan(0);
      for (const code of vocabulary[table].keys()) said(table, code);
    }
    for (const code of [
      "new_version",
      "replaced",
      "self_loop",
      "split",
      "merge",
      "split_and_merge",
      "shared_identifier_out",
      "shared_identifier_in",
      "final",
      "final_other_release",
      "identity",
      "mitochondrial_genome",
    ]) {
      expect(meaningOf(vocabulary, "stepReasons", code)).toBeTruthy();
      said("stepReasons", code);
    }
    expect(order).toEqual([...vocabulary.statements.keys()]);
  });

  it("says so when the vocabulary could not be read", () => {
    render(
      <OrganismsProvider>
        <VocabularyContext.Provider value={FAILED_VOCABULARY}>
          <MethodStages />
        </VocabularyContext.Provider>
      </OrganismsProvider>,
    );
    // The notice is one status among the page's (the play's readout is another).
    expect(screen.getAllByRole("status").some((s) => s.textContent.includes("could not be read"))).toBe(true);
  });

  it("says nothing of a failure while the vocabulary is still being read, nor once it is read", () => {
    for (const value of [NO_VOCABULARY, vocabulary]) {
      render(
        <OrganismsProvider>
          <VocabularyContext.Provider value={value}>
            <MethodStages />
          </VocabularyContext.Provider>
        </OrganismsProvider>,
      );
      expect(document.body.textContent).not.toContain("could not be read");
      cleanup();
    }
  });
});
