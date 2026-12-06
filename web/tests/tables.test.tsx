// @vitest-environment jsdom
// The batch's figure and the names' lanes, on the recorded answers of the real api: every count is the answer's own,
// every release of a match is drawn and written, the table sorts, filters and opens to every candidate, and the
// server's time is shown only when its header is sent.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { BatchRequest, BatchResponse, ConversionResult, NamesResponse } from "../src/api/types";
import { BatchResults, type BatchAnswer } from "../src/components/BatchResults";
import { NameMatches } from "../src/components/NameMatches";
import { versionLabels } from "../src/lib/nameThread";
import { batchProvenance, firstNote, methodsSentence, rowTable, tableNotes } from "../src/lib/batchExport";
import {
  batchRows,
  DECIDED_NO_ANSWER,
  DECIDED_UNSTATED,
  decidedKey,
  filterRows,
  isCopy,
  matchPrefixes,
  readAt,
  readAtCounts,
  reachedGenes,
  releaseHow,
  sortRows,
  statusCounts,
} from "../src/lib/batchTable";
import { releaseRanges } from "../src/lib/numbers";
import { groupByGene, nameCounts } from "../src/lib/nameGroups";
import { axisOf, bandsOf, releaseScale, runsOf, tickLabels } from "../src/components/figure/releases";
import { readVocabulary, titleOf } from "../src/lib/vocabulary";
import { OrganismsProvider } from "../src/lib/organisms";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { ORGANISMS, conversions, description, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const order = [...vocabulary.statuses.keys()];

afterEach(cleanup);

function batch(organism: string, name = "batch_json"): ConversionResult[] {
  return (JSON.parse(fixture(organism, name).raw) as BatchResponse).results;
}

function request(results: ConversionResult[]): Required<BatchRequest> {
  return {
    identifiers: results.map((r) => r.query_id),
    from_release: null,
    to_release: null,
    to_database: null,
    from_database: null,
    explain: false,
    inference: true,
    read_copies: true,
  };
}

function answerOf(results: ConversionResult[], serverTiming: string | null): BatchAnswer {
  return {
    results,
    count: results.length,
    request: request(results),
    raw: JSON.stringify({ count: results.length, results }),
    serverTiming,
    requestId: null,
    answeredAt: null,
    source: null,
    pathsRefused: null,
  };
}

/** Text of the page with its titles and labels (where a value's meaning stands on focus). */
function shownText(): string {
  const titles = [...document.querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? "");
  const labels = [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label") ?? "");
  // A file's own bytes shown as they are (pre.raw) are no words of the page, as in the end-to-end checks.
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("pre.raw").forEach((e) => {
    e.remove();
  });
  return `${clone.textContent} ${titles.join(" ")} ${labels.join(" ")}`;
}

describe("the batch's counts", () => {
  for (const organism of ORGANISMS) {
    for (const name of ["batch_json", "batch_json_copies"]) {
      it(`${organism} ${name}: counts in the vocabulary's order that sum to the results`, () => {
        const results = batch(organism, name);
        const counts = statusCounts(results, order);
        expect(counts.reduce((sum, [, n]) => sum + n, 0)).toBe(results.length);
        const known = counts.map(([s]) => s).filter((s) => order.includes(s));
        expect(known).toEqual(order.filter((s) => known.includes(s)));
        for (const [status, n] of counts) expect(results.filter((r) => r.status === status)).toHaveLength(n);
        const { byRelease, none } = readAtCounts(results);
        expect(byRelease.reduce((a, [, n]) => a + n, 0) + none).toBe(results.length);
        expect(none).toBe(results.filter((r) => r.read_at === null || r.graph_id === null).length);
      });
    }
  }

  it("a copy is a result whose match carries idtrack's prefix copy", () => {
    expect(matchPrefixes("copy:synonym:exact")).toEqual(["copy", "synonym"]);
    expect(matchPrefixes("exact")).toEqual([]);
    expect(matchPrefixes(null)).toEqual([]);
    for (const organism of ORGANISMS) {
      const results = batch(organism, "batch_json_copies");
      const copies = results.filter(isCopy);
      expect(copies.length).toBeGreaterThan(0);
      for (const r of copies) expect(r.match?.split(":")).toContain("copy");
    }
  });

  it("a result the graph did not match is read at no release, whatever release the request gave", () => {
    // A release given stands on a result the graph did not find (read_at 67, graph_id null): it was read at none.
    const missing = batch("homo_sapiens").find((r) => r.status === "not_found");
    expect(missing).toBeDefined();
    if (!missing) return;
    const given = { ...missing, read_at: { first: 67, last: 67 }, read_at_given: { first: 67, last: 67 } };
    expect(readAt(given)).toBeNull();
    expect(releaseHow(given)).toBe("none");
    expect(readAtCounts([given])).toEqual({ byRelease: [], none: 1 });
  });

  it("ties, rows without an answer and answers IDTrack names no kind of are each their own key of what decided them", () => {
    const rows = batchRows(
      conversions().map((c) => c.result),
      vocabulary,
    );
    for (const row of rows) {
      const key = decidedKey(row);
      if (row.result.decided_by) expect(key).toBe(row.result.decided_by);
      else if (!row.answers.length && !row.genes.length) expect(key).toBe(DECIDED_NO_ANSWER);
      else expect(key).toBe(DECIDED_UNSTATED);
      // IDTrack names a tie as what decided it where the kind of statement that spoke first names several genes; a tie
      // of the readings of a string or of a range's releases, or of several ids of one gene, keeps the kind that spoke.
      // A tie of genes none of which has an id in the database asked is no answer there (`no_target`, its note says so).
      if (key === "tie")
        expect(
          row.result.status === "tie" ||
            (row.result.status === "no_target" && row.result.notes.some((n) => n.code === "no_id_in_final_database")),
        ).toBe(true);
    }
    expect(rows.some((row) => decidedKey(row) === "tie")).toBe(true);
    expect(rows.some((row) => decidedKey(row) === DECIDED_NO_ANSWER)).toBe(true);
    expect(rows.some((row) => decidedKey(row) === DECIDED_UNSTATED)).toBe(true);
    // A tie IDTrack names as what decided is no answer of an unstated kind: the two never share a chip.
    const tie = rows.find((row) => decidedKey(row) === "tie");
    expect(tie).toBeDefined();
    if (tie) expect(filterRows(rows, { statuses: new Set(), decided: new Set([DECIDED_UNSTATED]) })).not.toContain(tie);
  });
});

describe("the batch's rows", () => {
  const results = batch("homo_sapiens");
  const rows = batchRows(results);

  it("sort keeps ties in input order and puts absent values last both ways", () => {
    for (const descending of [false, true]) {
      const sorted = sortRows(rows, { key: "release", descending }, order);
      const releases = sorted.map((r) => readAt(r.result)?.first ?? null);
      const firstAbsent = releases.indexOf(null);
      if (firstAbsent >= 0) expect(releases.slice(firstAbsent).every((r) => r === null)).toBe(true);
      const present = releases.filter((r): r is number => r !== null);
      expect(present).toEqual([...present].sort((a, b) => (descending ? b - a : a - b)));
      const ties = sorted.filter((r, i) => {
        const before = sorted[i - 1];
        return before !== undefined && readAt(before.result)?.first === readAt(r.result)?.first;
      });
      for (const tie of ties) {
        const before = sorted[sorted.indexOf(tie) - 1];
        expect(before?.index ?? -1).toBeLessThan(tie.index);
      }
    }
    const byStatus = sortRows(rows, { key: "status", descending: false }, order).map((r) => r.result.status);
    expect(byStatus).toEqual([...byStatus].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    expect(sortRows(rows, { key: "order", descending: true }, order).map((r) => r.index)).toEqual(
      rows.map((r) => r.index).reverse(),
    );
  });

  it("filter by status and by text, and the answers are the best candidates' targets", () => {
    const status = results[0]?.status ?? "converted";
    expect(filterRows(rows, { statuses: new Set([status]) }).every((r) => r.result.status === status)).toBe(true);
    expect(filterRows(rows, { statuses: new Set() })).toHaveLength(rows.length);
    const first = results[0]?.query_id ?? "";
    expect(
      filterRows(rows, { statuses: new Set(), text: first.toLowerCase() }).some((r) => r.result.query_id === first),
    ).toBe(true);
    for (const row of rows) {
      const best = row.result.no_target ? [] : row.result.candidates.filter((c) => c.best).map((c) => c.target);
      expect(row.answers).toEqual(best);
    }
  });
});

describe("the names of the genes a batch reaches", () => {
  it("are asked for every gene of a row, the best and every other one reached, not only the few a closed row shows", () => {
    const rows = batchRows(batch("homo_sapiens"));
    const genes = reachedGenes(rows);
    for (const row of rows) for (const gene of [...row.genes, ...row.otherGenes]) expect(genes).toContain(gene);
    expect(new Set(genes).size).toBe(genes.length);
    // A row that leads to seven other genes: all seven are asked (a closed row shows three of them).
    const [first] = rows;
    if (!first) throw new Error("no row");
    const others = Array.from({ length: 7 }, (_, i) => `ENSG0000000000${String(i)}.1`);
    expect(reachedGenes([{ ...first, otherGenes: others }])).toEqual([...new Set([...first.genes, ...others])].sort());
  });
});

describe("the table a batch saves", () => {
  const graph = description("homo_sapiens");
  const results = batch("homo_sapiens");
  // IDTrack's answer to 1-Mar, the form a spreadsheet gives three symbols when it reads them as dates.
  const dated = JSON.parse(fixture("homo_sapiens", "convert_typed_spreadsheet_date").raw) as ConversionResult;
  const all: ConversionResult[] = [...results, dated];
  const rows = batchRows(all, vocabulary);
  const provenance = batchProvenance({
    description: graph,
    version: null,
    request: { ...request(all), from_release: null },
    requestId: "r1",
    serverTiming: null,
    answeredAt: "2026-11-28T00:00:00.000Z",
    count: all.length,
    source: null,
    resolvedTo: 115,
  });

  it("for a spreadsheet: the header on line 1, the notes a file of their own", () => {
    const sheet = rowTable(rows, provenance, null, null, null, { format: "csv", notes: false });
    expect(sheet.split("\n")[0]?.startsWith("index,line,query,read_as,match,read_at,status")).toBe(true);
    expect(sheet).not.toMatch(/^#/m);
    const notes = tableNotes(rows, provenance, null, null);
    const inline = rowTable(rows, provenance, null, null, null, { format: "csv" }).split("\n");
    expect(inline.slice(0, notes.length)).toEqual(notes.map((n) => `# ${n}`));
    expect(inline[notes.length]).toBe(sheet.split("\n")[0]);
  });

  it("carries IDTrack's note of a spreadsheet's date, its code defined in the notes", () => {
    const table = rowTable(rows, provenance, null, null).split("\n");
    const head = table.find((l) => l.startsWith("index\t"))?.split("\t") ?? [];
    const line = table.find((l) => l.split("\t")[head.indexOf("query")] === "1-Mar")?.split("\t") ?? [];
    expect(line[head.indexOf("notes")]).toContain("spreadsheet_date");
    expect(line[head.indexOf("note")]).toContain("is the form a spreadsheet gives");
    expect(tableNotes(rows, provenance, null, null).some((n) => n.startsWith("  spreadsheet_date (warning)"))).toBe(
      true,
    );
  });

  it("writes IDTrack's note codes and its first warning's sentence, each code defined with its tone", () => {
    const table = rowTable(rows, provenance, null, null).split("\n");
    const at = table.findIndex((l) => l.startsWith("index\t"));
    const head = table[at]?.split("\t") ?? [];
    const body = table
      .slice(at + 1)
      .filter(Boolean)
      .map((l) => l.split("\t"));
    expect(body).toHaveLength(rows.length);
    rows.forEach((row, i) => {
      // Every code of the result's notes, each once, in IDTrack's order.
      expect(body[i]?.[head.indexOf("notes")]).toBe([...new Set(row.result.notes.map((n) => n.code))].join(";"));
      // The sentence of its first warning, else of its first fact: IDTrack's column `note`.
      const first = row.result.notes.find((n) => n.tone === "warning") ?? row.result.notes[0];
      expect(body[i]?.[head.indexOf("note")]).toBe(first?.text ?? "");
      expect(firstNote(row)).toBe(first?.text ?? "");
    });
    expect(rows.some((r) => r.result.notes.some((n) => n.tone === "warning"))).toBe(true);
    expect(rows.some((r) => r.result.notes.some((n) => n.tone === "fact"))).toBe(true);
    const notes = tableNotes(rows, provenance, null, null);
    expect(notes.join("\n")).toContain("the codes of notes, each with its tone");
    for (const kind of new Set(rows.flatMap((r) => r.result.notes.map((n) => `${n.code} (${n.tone})`))))
      expect(notes.some((n) => n.startsWith(`  ${kind}:`))).toBe(true);
  });

  it("names the filter of the rows it holds, in its notes and in the methods sentence", () => {
    const shown = rows.slice(0, 2);
    const subset = { of: rows.length, words: "answers with a caution" };
    expect(tableNotes(shown, provenance, null, null, subset)).toContain(
      `rows: 2 of the ${String(rows.length)} rows of the batch, those the page showed under its filter: answers with a caution`,
    );
    const sentence = methodsSentence({
      provenance,
      organismName: "Homo sapiens",
      counts: [["converted", 2]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
      subset: { ...subset, rows: 2 },
    });
    expect(sentence).toContain(
      "were converted, each read where it holds at the target release, else at its latest release (IDTrack's default reading), to Ensembl release",
    );
    expect(sentence).toContain(`The table holds 2 of the ${String(rows.length)} rows: answers with a caution.`);
  });
});

describe("the release axis", () => {
  for (const organism of ORGANISMS) {
    const graph = description(organism);
    const axis = axisOf(graph.releases);

    it(`${organism}: the bands are the runs of serving_assembly, covering every release once`, () => {
      const bands = bandsOf(axis, graph);
      const covered = bands.flatMap((b) => axis.releases.filter((r) => r >= b.first && r <= b.last));
      expect(covered).toEqual(axis.releases);
      for (const band of bands) {
        for (const r of axis.releases.filter((x) => x >= band.first && x <= band.last))
          expect(graph.serving_assembly[String(r)]).toBe(band.assembly);
        expect(band.name).toBe(graph.assemblies.find((a) => a.assembly === band.assembly)?.name);
      }
      const widths = bands.reduce((sum, b) => sum + b.width, 0);
      expect(widths).toBeCloseTo(1, 10);
    });

    it(`${organism}: the labels hold the first and the last release`, () => {
      const labels = tickLabels(axis, 4);
      expect(labels[0]).toBe(axis.releases[0]);
      expect(labels[labels.length - 1]).toBe(axis.releases[axis.releases.length - 1]);
    });
  }

  it("runs fill exactly the releases given, each release one cell", () => {
    const axis = axisOf([50, 51, 52, 53, 54, 55, 56, 57]);
    const runs = runsOf(axis, [57, 51, 52, 54, 54]);
    expect(runs.map((r) => [r.first, r.last])).toEqual([
      [51, 52],
      [54, 54],
      [57, 57],
    ]);
    expect(runs[0]?.left).toBeCloseTo(1 / 8, 12);
    expect(runs[0]?.width).toBeCloseTo(2 / 8, 12);
    expect(runsOf(axis, [99])).toEqual([]);
  });
});

describe("the batch's figure", () => {
  for (const organism of ORGANISMS) {
    it(`${organism}: one row per result, filtered by a status, opened to every candidate`, () => {
      const results = batch(organism);
      render(
        <OrganismsProvider>
          <VocabularyContext.Provider value={vocabulary}>
            <BatchResults description={description(organism)} answer={answerOf(results, null)} />
          </VocabularyContext.Provider>
        </OrganismsProvider>,
      );
      const region = screen.getByRole("region", { name: /^Results: / });
      const rows = () => within(region).getAllByRole("row").slice(1);
      expect(rows()).toHaveLength(results.length);
      results.forEach((r, i) => {
        expect(rows()[i]?.textContent).toContain(r.query_id);
      });
      expect(screen.queryByText("Server time")).toBeNull();
      // The filters are one press away, on the tab row.
      fireEvent.click(screen.getByRole("button", { name: /^Filter and sort/ }));
      const byStatus = screen.getByRole("group", { name: "Show the rows by status" });
      for (const [status, n] of statusCounts(results, order)) {
        // Each chip is named by the status's title in the api's vocabulary.
        const title = titleOf(vocabulary, "statuses", status).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const chip = within(byStatus).getByRole("button", { name: new RegExp(`^${title}`, "i") });
        fireEvent.click(chip);
        expect(rows()).toHaveLength(n);
        fireEvent.click(chip);
      }
      const withCandidates = results.findIndex((r) => r.candidates.length > 0);
      const toggle = within(rows()[withCandidates] ?? document.body).getByRole("button", { expanded: false });
      fireEvent.click(toggle);
      const detail = document.getElementById(`batch-detail-${withCandidates}`);
      expect(detail).not.toBeNull();
      for (const candidate of results[withCandidates]?.candidates ?? [])
        expect(detail?.textContent).toContain(candidate.target);
      const spelling = /\b(None|True|False|null|undefined|NaN)\b/.exec(shownText());
      expect(spelling?.[0]).toBeUndefined();
      // The opened row holds the way to its path; a score is written by the score component, never as a raw float.
      if (results[withCandidates]?.graph_id)
        expect(within(detail ?? document.body).getByRole("link", { name: /^Its whole answer/ })).toBeTruthy();
      expect(detail?.textContent ?? "").not.toMatch(/\d\.\d{8,}/);
    });
  }

  it("has one filter: a count's Show lights its chip in Filter and sort, and the head shows the sort without buttons", () => {
    const results = batch("homo_sapiens");
    render(
      <OrganismsProvider>
        <VocabularyContext.Provider value={vocabulary}>
          <BatchResults description={description("homo_sapiens")} answer={answerOf(results, null)} />
        </VocabularyContext.Provider>
      </OrganismsProvider>,
    );
    // The tabs come before the tools in the reading order.
    const tablist = screen.getByRole("tablist", { name: "The results" });
    const toggle = screen.getByRole("button", { name: /^Filter and sort/ });
    expect(tablist.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const region = screen.getByRole("region", { name: /^Results: / });
    // The head sorts nothing: a head's only control is the hint of what its column holds.
    expect(
      within(region)
        .queryAllByRole("columnheader")
        .some((h) => [...h.querySelectorAll("button")].some((b) => !b.classList.contains("toggletip__term"))),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /^How the list was answered/ }));
    const show = screen.getAllByRole("button", { name: /^Show only these rows: / })[0];
    if (!show) throw new Error("no count to show");
    const label = /^Show only these rows: (.+), \d+$/.exec(show.getAttribute("aria-label") ?? "")?.[1] ?? "";
    fireEvent.click(show);
    expect(toggle.textContent).toContain("a filter is on");
    fireEvent.click(toggle);
    const counted = screen.getByRole("group", { name: "Show the rows by counted" });
    const lit = within(counted)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(lit).toHaveLength(1);
    // The chip lit is the count's (its short name), and pressing it again shows every row.
    expect(label.length).toBeGreaterThan(0);
    fireEvent.click(lit[0] ?? document.body);
    expect(toggle.textContent).not.toContain("a filter is on");
    // Beside each gene is one of the tools.
    expect(screen.getByLabelText("Beside each gene")).toBeTruthy();
  });

  it("says each kind of a row's warnings once, with its count, three kinds at most", () => {
    const results = batch("sus_scrofa");
    render(
      <OrganismsProvider>
        <VocabularyContext.Provider value={vocabulary}>
          <BatchResults description={description("sus_scrofa")} answer={answerOf(results, null)} />
        </VocabularyContext.Provider>
      </OrganismsProvider>,
    );
    let several = 0;
    results.forEach((r, i) => {
      const warnings = r.notes.filter((n) => n.tone === "warning");
      const codes = [...new Set(warnings.map((n) => n.code))];
      const cell = document.querySelector(`tbody[data-row="${String(i)}"] .b-evidence`);
      const items = [...(cell?.querySelectorAll<HTMLElement>(".batch-cautions__item") ?? [])];
      expect(items.map((e) => e.dataset["note"])).toEqual(codes.slice(0, 3));
      items.forEach((item, k) => {
        const code = codes[k] ?? "";
        const count = warnings.filter((n) => n.code === code).length;
        // The title, then " × n" where IDTrack writes the kind for several genes (a tie's note for each of them).
        expect(item.textContent.trim()).toBe(
          `${titleOf(vocabulary, "notes", code)}${count > 1 ? ` × ${String(count)}` : ""}`,
        );
      });
      const more = cell?.querySelector(".batch-cautions__more")?.textContent ?? "";
      expect(more).toBe(codes.length > 3 ? `and ${String(codes.length - 3)} more in the opened row` : "");
      if (warnings.length > codes.length) several++;
    });
    // The list holds a tie, whose note IDTrack writes for each of its genes.
    expect(several).toBeGreaterThan(0);
  });

  it("states the server's time from its header", () => {
    const results = batch("sus_scrofa");
    render(
      <OrganismsProvider>
        <VocabularyContext.Provider value={vocabulary}>
          <BatchResults
            description={description("sus_scrofa")}
            answer={answerOf(results, "app;dur=12.5, queue;dur=0.1, search;dur=11.9")}
          />
        </VocabularyContext.Provider>
      </OrganismsProvider>,
    );
    // The server's times are with the files for programs and the provenance, in the drawer "Download and cite" (the
    // list's menu opens it), flat under their heading.
    fireEvent.click(screen.getByRole("button", { name: /^The list/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Download and cite/ }));
    expect(screen.getByRole("heading", { name: "For programs and provenance" })).toBeTruthy();
    const time = screen.getByRole("img", { name: /^answered in 12\.5 ms on the server/ });
    expect(time.textContent).toBe("12.5\u00a0ms");
    fireEvent.focus(time);
    const card = document.querySelector(".hint-note")?.textContent ?? "";
    expect(card).toContain("app 12.5 · queue 0.1 · search 11.9");
  });
});

describe("the names' lanes", () => {
  for (const organism of ORGANISMS) {
    for (const name of ["genes_named_ins", "genes_named_ins_fold"]) {
      it(`${organism} ${name}: one group per gene id, every version's releases written and drawn`, async () => {
        const matches = (JSON.parse(fixture(organism, name).raw) as NamesResponse).matches;
        const graph = description(organism);
        render(
          <NameMatches
            matches={matches}
            description={graph}
            empty="none"
            first="gene"
            release={null}
            endpoint="GET"
            asked="INS"
          />,
        );
        // The figure is drawn once what the genes are called today is settled (here no server answers: it says so).
        const region = await screen.findByRole("region", { name: "The genes INS names" }, { timeout: 4000 });
        const groups = groupByGene(matches);
        const bodies = region.querySelectorAll("tbody.names-gene");
        expect(bodies).toHaveLength(Math.min(groups.length, 12));
        const counts = nameCounts(matches);
        const summary = document.querySelector(".names-verdict")?.textContent ?? "";
        expect(summary).toContain(counts.genes === 1 ? "names one gene" : `names ${String(counts.genes)} genes`);
        expect(summary).toContain(counts.databases === 1 ? "one database" : `${String(counts.databases)} databases`);
        const axis = axisOf(graph.releases);
        groups.slice(0, 12).forEach((group, g) => {
          const body = bodies[g];
          if (!body) throw new Error(`no group ${String(g)}`);
          expect(body.querySelector(".names-gene__id")?.textContent).toContain(group.gene);
          // A gene's row: its id, its count of versions and its name today.
          expect(body.querySelector(".names-gene__versions")?.textContent).toContain(
            `${String(group.versions.length)} version`,
          );
          // The gene's own thread once at the head of its group: a tick at each change of version, each version's
          // label at most once (art: a version is labelled once, never on another version's tick).
          const thread = body.querySelectorAll("tr.names-lane--thread");
          expect(thread).toHaveLength(1);
          const versionsDrawn = new Set(group.lanes.flatMap((l) => l.parts.map((p) => p.gene)));
          expect(thread[0]?.querySelectorAll(".pd-glyph--version")).toHaveLength(versionsDrawn.size - 1);
          const labels = [...(thread[0]?.querySelectorAll(".names-label") ?? [])].map((t) => t.textContent);
          expect(new Set(labels).size).toBe(labels.length);
          for (const label of labels) expect([...versionsDrawn].some((v) => v.endsWith(label))).toBe(true);
          expect(body.querySelectorAll(".names-label").length).toBeLessThanOrEqual(
            versionsDrawn.size + group.lanes.length,
          );
          const lanes = body.querySelectorAll("tr.names-lane:not(.names-lane--thread)");
          expect(lanes).toHaveLength(group.lanes.length);
          group.lanes.forEach((lane, l) => {
            const row = lanes[l];
            if (!row) throw new Error("no lane");
            // Each lane's tag line is the API's releases for that database, run by run; no tick on it.
            const threads = [...row.querySelectorAll(".names-tag")];
            expect(row.querySelectorAll(".pd-glyph--version")).toHaveLength(0);
            const runs = runsOf(axis, lane.releases);
            expect(
              threads.map((t) => [Number(t.getAttribute("data-first")), Number(t.getAttribute("data-last"))]),
            ).toEqual(runs.map((r) => [r.first, r.last]));
            expect(row.querySelectorAll(".names-tag--synonym").length > 0).toBe(lane.synonym);
            // Each version on the lane is one stretch, its exact releases in its name (its note says them too).
            const stretches = [...row.querySelectorAll(".names-hit")].map((e) => e.getAttribute("aria-label") ?? "");
            expect(stretches).toHaveLength(lane.parts.length);
            lane.parts.forEach((part, k) => {
              expect(stretches[k]).toContain(releaseRanges(part.releases));
              expect(stretches[k]).toContain(part.gene);
            });
          });
        });
        // Every match is one stretch.
        expect(region.querySelectorAll(".names-hit")).toHaveLength(
          groups.slice(0, 12).reduce((n, g) => n + g.lanes.reduce((m, l) => m + l.parts.length, 0), 0),
        );
      });
    }
    it(`${organism} names_of_ins_gene: a row per match, every release written and drawn`, () => {
      const matches = (JSON.parse(fixture(organism, "names_of_ins_gene").raw) as NamesResponse).matches;
      const graph = description(organism);
      render(
        <NameMatches matches={matches} description={graph} empty="none" first="name" release={null} endpoint="GET" />,
      );
      const region = screen.getByRole("region", { name: /^The names of / });
      expect(region.querySelectorAll("tr.names-lane--thread")).toHaveLength(1);
      const rows = [...region.querySelectorAll("tr.names-lane:not(.names-lane--thread)")];
      expect(rows).toHaveLength(Math.min(matches.length, 40));
      const axis = axisOf(graph.releases);
      matches.slice(0, 40).forEach((m, i) => {
        const row = rows[i];
        if (!row) throw new Error(`no row ${String(i)}`);
        expect(row.querySelector(".names-hit")?.getAttribute("aria-label")).toContain(releaseRanges(m.releases));
        expect(row.textContent).toContain(m.name);
        const threads = [...row.querySelectorAll(".names-tag")];
        expect(threads.map((t) => [Number(t.getAttribute("data-first")), Number(t.getAttribute("data-last"))])).toEqual(
          runsOf(axis, m.releases).map((r) => [r.first, r.last]),
        );
        expect(row.querySelectorAll(".names-tag--synonym").length > 0).toBe(m.synonym);
      });
    });
  }

  it("says to a screen reader the attachments, names or genes and databases it draws, singular where one", () => {
    const organism = "homo_sapiens";
    const matches = (JSON.parse(fixture(organism, "names_of_ins_gene").raw) as NamesResponse).matches;
    const graph = description(organism);
    const summaryOf = (ms: typeof matches, first: "name" | "gene") => {
      const view = render(
        <NameMatches matches={ms} description={graph} empty="none" first={first} release={null} endpoint="GET" />,
      );
      const text = [...view.container.querySelectorAll(".visually-hidden")]
        .map((e) => e.textContent)
        .find((t) => / in \d+ databases?/.test(t));
      view.unmount();
      return text ?? "";
    };
    const n = (k: number, word: string) => `${String(k)} ${word}${k === 1 ? "" : "s"}`;
    const names = new Set(matches.map((m) => m.name)).size;
    const databases = new Set(matches.map((m) => m.database)).size;
    expect(summaryOf(matches, "name")).toMatch(
      new RegExp(`^${n(matches.length, "attachment")} of ${n(names, "name")} in ${n(databases, "database")};`),
    );
    const one = matches.slice(0, 1);
    expect(summaryOf(one, "name")).toMatch(/^1 attachment of 1 name in 1 database;/);
    expect(summaryOf(one, "gene")).toMatch(/^1 gene in 1 database, 1 attachment;/);
  });

  it("labels each version once on its own stretch, never on another version's tick or the release asked", () => {
    // The lane of Vega gene under the name INS (human): .3 at 76 alone, .4 at 77 to 78, .5 at 79 to 80, .6 at 81 to 88.
    const graph = description("homo_sapiens");
    const scale = releaseScale(graph.releases, 0, 1023);
    const thread = [
      { version: "ENSG00000254647.3", releases: [76] },
      { version: "ENSG00000254647.4", releases: [77, 78] },
      { version: "ENSG00000254647.5", releases: [79, 80] },
      { version: "ENSG00000254647.6", releases: [81, 82, 83, 84, 85, 86, 87, 88] },
    ];
    const ticks = thread.slice(1).map((v) => scale.x(Math.min(...v.releases)) - scale.step / 2);
    for (const asked of [null, 80]) {
      const labels = versionLabels(thread, scale, asked);
      expect(new Set(labels.map((l) => l.text)).size).toBe(labels.length);
      for (const l of labels) {
        const own = thread.find((v) => v.version.endsWith(l.text));
        if (!own) throw new Error(`no version ${l.text}`);
        // Inside its own stretch, so no tick of another version and not the release asked.
        expect(l.t0).toBeGreaterThanOrEqual(scale.x(Math.min(...own.releases)) - scale.step / 2);
        expect(l.t1).toBeLessThanOrEqual(scale.x(Math.max(...own.releases)) + scale.step / 2);
        for (const tick of ticks) expect(tick > l.t0 + 0.5 && tick < l.t1 - 0.5).toBe(false);
        if (asked !== null) expect(scale.x(asked) > l.t0 - 3 && scale.x(asked) < l.t1 + 3).toBe(false);
      }
      // The one-release .3 has no room for its label: it is dropped, not moved onto the tick of .4.
      expect(labels.map((l) => l.text)).not.toContain(".3");
      expect(labels.map((l) => l.text)).toContain(".6");
    }
  });

  it("counts genes by their id and versions apart, in natural order", () => {
    const m = (gene: string, releases: number[], database = "HGNC Symbol", synonym = false) => ({
      name: "X",
      gene,
      database,
      synonym,
      releases,
    });
    const matches = [
      m("ENSG00000000002.10", [70, 71]),
      m("ENSG00000000002.4", [60, 61]),
      m("ENSG00000000002.11", [72], "HGNC Symbol", true),
      m("ENSG00000000001.1", [50, 51, 52]),
    ];
    expect(nameCounts(matches)).toMatchObject({ genes: 2, versions: 4, attachments: 4, synonyms: 1 });
    const groups = groupByGene(matches);
    expect(groups.map((g) => g.gene)).toEqual(["ENSG00000000001", "ENSG00000000002"]);
    expect(groups[1]?.versions).toEqual(["ENSG00000000002.4", "ENSG00000000002.10", "ENSG00000000002.11"]);
    expect(groups[1]?.lanes.map((l) => [l.synonym, l.parts.map((p) => p.gene)])).toEqual([
      [false, ["ENSG00000000002.4", "ENSG00000000002.10"]],
      [true, ["ENSG00000000002.11"]],
    ]);
  });

  it("says the absence as the page gives it", () => {
    render(
      <NameMatches
        matches={[]}
        description={description("sus_scrofa")}
        empty="Nothing here."
        first="gene"
        release={null}
        endpoint="GET"
      />,
    );
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });
});
