// @vitest-environment jsdom
// The result view and the error panel render what the api returned, with every element of the path reachable by
// keyboard and every code by its title in the api's vocabulary, its meaning on focus. The answers are the recorded
// answers of the real api, each test on the first that holds what it shows.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnreachableError } from "../src/api/client";
import { keepPlan } from "../src/lib/useRequest";
import type { ConversionResult, ErrorBody } from "../src/api/types";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { ResultView } from "../src/components/ResultView";
import { databaseLabel } from "../src/lib/databases";
import { evidenceOf, limitationAt } from "../src/lib/evidence";
import { sentenceCase } from "../src/lib/evidenceWords";
import { releaseRanges } from "../src/lib/numbers";
import { placeClassOf, statementRows } from "../src/lib/statements";
import { ABSENT, contentText, prose } from "../src/lib/values";
import { capitalized, meaningOf, readVocabulary, titleOf } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { expand, openTab, resetAddress } from "./disclose";
import { conversions, description, fixture, vocabularyResponse, type Recorded } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const STATEMENTS = [...vocabulary.statements.keys()];

/** A text of IDTrack as the page shows it: its code spans set as code (without their backticks), its absent value as
 *  none. */
function said(text: string): string {
  return prose(text).replace(/`/g, "");
}

/** Text of the page outside the api's answer as sent (which is JSON, as the api wrote it). */
function shownText(): string {
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("pre.raw").forEach((pre) => {
    pre.remove();
  });
  const titles = [...clone.querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? "");
  const labels = [...clone.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label") ?? "");
  return `${clone.textContent} ${titles.join(" ")} ${labels.join(" ")}`;
}

function reset() {
  cleanup();
  resetAddress();
}

afterEach(reset);

interface Answer {
  entry: Recorded;
  result: ConversionResult;
}

const answers: Answer[] = conversions();

/** The first recorded answer that holds what a test shows (none: the recorded answers lack it, and the test fails). */
function first(what: string, holds: (r: ConversionResult) => boolean): Answer {
  const answer = answers.find(({ result }) => holds(result));
  expect(answer, `a recorded answer ${what}`).toBeDefined();
  if (!answer) throw new Error(`no recorded answer ${what}`);
  return answer;
}

/** The first recorded answer of each value `key` gives (null: none). */
function eachOf(key: (r: ConversionResult) => string | null): Answer[] {
  const seen = new Map<string, Answer>();
  for (const answer of answers) {
    const k = key(answer.result);
    if (k !== null && !seen.has(k)) seen.set(k, answer);
  }
  return [...seen.values()];
}

/** The database the recorded request asked for (none: Ensembl's gene ids). */
function requested(entry: Recorded): string | null {
  return (entry.query["to_database"] as string | undefined) ?? null;
}

function show({ entry, result }: Answer, change: Partial<ConversionResult> = {}): ConversionResult {
  const shown = { ...result, ...change };
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView
        result={shown}
        raw={entry.raw}
        description={description(entry.organism)}
        requestedDatabase={requested(entry)}
      />
    </VocabularyContext.Provider>,
  );
  return shown;
}

/** The text an element reads out: without what is drawn for the eye alone. */
function readOut(element: Element | null | undefined): string {
  const clone = element?.cloneNode(true) as Element | undefined;
  clone?.querySelectorAll("[aria-hidden='true']").forEach((e) => {
    e.remove();
  });
  return clone?.textContent ?? "";
}

/** Focus the hint of that text inside `scope`, and give the note it shows. */
function hintOf(scope: string, words: string): string {
  const term = [...document.querySelectorAll<HTMLElement>(`${scope} .hint__term`)].find((t) => t.textContent === words);
  expect(term?.textContent, `${scope}: ${words}`).toBe(words);
  if (term) fireEvent.focus(term);
  return document.querySelector(".hint-note")?.textContent ?? "";
}

const best = (r: ConversionResult) => r.candidates.filter((c) => c.best);
const decidedByStatement = (r: ConversionResult) => r.decided_by !== null && STATEMENTS.includes(r.decided_by);
/** A path the page draws through the releases (one that crosses a release of Ensembl's history). */
const drawnPath = (r: ConversionResult) =>
  (r.path?.steps ?? []).some((s) => s.kind === "history") && best(r).some((c) => c.path.length > 2);

describe("ResultView", () => {
  it("states the best answer, what decided it, and every candidate a fold away", () => {
    const answer = first(
      "decided by a kind of statement among two to ten candidates",
      (r) => decidedByStatement(r) && r.candidates.length > 1 && r.candidates.length <= 10,
    );
    const result = show(answer);
    const top = best(result)[0];
    expect(screen.getAllByText(top?.target ?? "").length).toBeGreaterThan(0);
    openTab(/^Decision/);
    expect(document.querySelector(".decision__sentence")?.textContent).toMatch(
      new RegExp(`^Decided by ${titleOf(vocabulary, "decidedBy", result.decided_by ?? "")}: `),
    );
    // Under the decision, every candidate is one row a press away.
    expect(screen.queryByRole("region", { name: "Every candidate" })).toBeNull();
    expand(/^Every candidate/);
    const table = screen.getByRole("region", { name: "Every candidate" });
    expect(within(table).getAllByRole("row")).toHaveLength(result.candidates.length + 1);
  });

  it("draws every step of the best path at a knot, named, one tab stop whose arrow keys go along the walk", () => {
    const result = show(first("with a path drawn through Ensembl's history", drawnPath));
    const drawing = screen.getByRole("group", { name: /^The path of/ });
    // One tab stop: the drawing itself.
    expect(drawing.getAttribute("tabindex")).toBe("0");
    expect(drawing.querySelectorAll("[tabindex]")).toHaveLength(0);
    // Every step of the best path stands at a knot, each named for a screen reader, in the order of the walk.
    const knots = [...drawing.querySelectorAll(".pd-knot")];
    const steps = knots.flatMap((k) => (k.getAttribute("data-steps") ?? "").split(" ").filter(Boolean)).map(Number);
    const top = best(result)[0];
    expect(steps).toEqual([...(top?.path ?? []), ...(top?.final_path ?? [])].map((_, i) => i));
    for (const k of knots) expect(k.getAttribute("aria-label")?.length).toBeGreaterThan(5);
    // The arrow keys go along the walk: the knot in focus is the drawing's active descendant, its reading a hint.
    act(() => {
      drawing.focus();
    });
    fireEvent.keyDown(drawing, { key: "ArrowRight" });
    expect(drawing.getAttribute("aria-activedescendant")).toBe(knots[0]?.id);
    fireEvent.keyDown(drawing, { key: "ArrowRight" });
    expect(drawing.getAttribute("aria-activedescendant")).toBe(knots[1]?.id);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toBe(knots[1]?.getAttribute("aria-label"));
    fireEvent.keyDown(drawing, { key: "End" });
    expect(drawing.getAttribute("aria-activedescendant")).toBe(knots.at(-1)?.id);
    // Escape hides the hint; the focus stays.
    fireEvent.keyDown(drawing, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("reads the path in words, every step of the best answer", () => {
    const result = show(first("with a path drawn through Ensembl's history", drawnPath));
    fireEvent.click(screen.getByRole("radio", { name: "In words" }));
    const reading = screen.getByText("The path in words").closest(".reading");
    expect(reading).not.toBeNull();
    // One candidate's steps at a time, the best first: one row per step, in order.
    const items = reading?.querySelectorAll(".steps__row") ?? [];
    const top = best(result)[0];
    expect(items.length).toBe((top?.path.length ?? 0) + (top?.final_path.length ?? 0));
  });

  it("says why there is no answer in the words of IDTrack's note that explains the status, and only there", () => {
    const without = eachOf((r) => (!best(r).length && !r.no_target ? r.status : null));
    expect(without.length).toBeGreaterThan(0);
    for (const answer of without) {
      const result = show(answer);
      const note = result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus);
      expect(note, result.status).toBeDefined();
      const headline = document.querySelector(".answer__headline")?.textContent;
      expect(headline, result.status).toBe(`No answer: ${said(note?.text ?? "-")}`);
      // The status by its title; the note the headline says is not said again among the warnings.
      expect(document.querySelector(".answer__status")?.textContent).toContain(
        capitalized(titleOf(vocabulary, "statuses", result.status)),
      );
      const warnings = document.querySelector(".answer__cautions")?.textContent ?? "";
      if (note) expect(warnings).not.toContain(said(note.text));
      reset();
    }
  });

  it("names the database that the best answer has no id in, and shows the gene as reached, not as the answer", () => {
    const answer = first("without an id in the database asked", (r) => r.no_target);
    const result = show(answer);
    const genes = [...new Set(best(result).map((c) => c.gene))];
    const database = databaseLabel(requested(answer.entry) ?? "ensembl_gene");
    const headline = document.querySelector(".answer__headline")?.textContent ?? "";
    expect(headline).toBe(
      `No ${database}${genes.length === 1 ? "" : " for the genes of the best answer"} at release ${String(result.to_release)}`,
    );
    const reached = document.querySelector(".answer__reached")?.textContent ?? "";
    for (const gene of genes) expect(reached).toContain(gene);
    expect(document.querySelector(".answer__targets")).toBeNull();
    // One statement: the headline says the absence once; neither the status's meaning nor the note that explains it
    // stands with the verdict (the note is a fact of the Evidence tab).
    const verdict = document.querySelector(".answer")?.textContent ?? "";
    expect(verdict).not.toContain(said(meaningOf(vocabulary, "statuses", "no_target") ?? "-"));
    const note = result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus);
    expect(note).toBeDefined();
    if (!note) return;
    expect(verdict).not.toContain(said(note.text));
    openTab(/^Evidence/);
    const item = document.querySelector(`.evidence-list__item--${note.tone}`);
    expect(item).not.toBeNull();
    const titles = [...document.querySelectorAll(".evidence-list__item")].map((li) => li.textContent);
    expect(titles.some((t) => t.includes(sentenceCase(titleOf(vocabulary, "notes", note.code))))).toBe(true);
  });

  it("writes no value in a programming language's spelling", () => {
    const shown = [
      ...eachOf((r) => r.status),
      ...eachOf((r) => r.decided_by),
      ...eachOf((r) => (r.no_target ? "no_target" : null)),
      ...eachOf((r) => (r.other_readings.length ? "other readings" : null)),
      ...eachOf((r) => (r.path?.shared_identifiers.length ? "shared identifiers" : null)),
    ];
    expect(shown.length).toBeGreaterThan(3);
    for (const answer of new Set(shown)) {
      show(answer);
      const name = `${answer.entry.organism}/${answer.entry.name}`;
      for (const tab of screen.getAllByRole("tab")) {
        fireEvent.click(tab);
        expect(shownText(), `${name} ${tab.textContent}`).not.toMatch(/\b(None|True|False|null|undefined|NaN)\b/);
        expect(shownText(), `${name} ${tab.textContent}`).not.toMatch(/[^-]\b(true|false)\b/);
      }
      reset();
    }
  });

  it("states what decided the answer by its title, its meaning on focus, and how many origins agree", () => {
    const decided = eachOf((r) => (best(r).length ? r.decided_by : null));
    expect(decided.length).toBeGreaterThan(1);
    for (const answer of decided) {
      const result = show(answer);
      const code = result.decided_by ?? "";
      openTab(/^Decision/);
      const sentence = document.querySelector(".decision__sentence")?.textContent ?? "";
      const title = titleOf(vocabulary, "decidedBy", code);
      if (code === "tie") expect(sentence, code).toMatch(new RegExp(`^A ${title} of \\d+ genes: `));
      else if (code === "same_release")
        expect(sentence, code).toContain(
          `${capitalized(title)}: release ${String(result.to_release)}'s own table gives `,
        );
      else expect(sentence, code).toMatch(new RegExp(`^Decided by ${title}: `));
      for (const gene of result.answer_genes) expect(sentence, code).toContain(gene);
      // What decided, on focus: IDTrack's meaning of it and its code.
      const meaning = meaningOf(vocabulary, "decidedBy", code);
      if (meaning) {
        const note = hintOf(".decision__sentence", code === "same_release" ? capitalized(title) : title);
        expect(note, code).toContain(said(meaning));
        expect(note, code).toContain(code);
      }
      // How many independent origins agree, for and against, each by its title.
      if (result.agreement !== null) {
        expect(sentence, code).toContain(`${capitalized(titleOf(vocabulary, "agreements", result.agreement))}: for `);
        for (const origin of [...result.origins_for, ...result.origins_against])
          expect(sentence, code).toContain(titleOf(vocabulary, "origins", origin));
        expect(sentence.includes("; against "), code).toBe(result.origins_against.length > 0);
      }
      // What Ensembl's record alone gives, where it differs from the answer.
      const record = result.record_answer;
      const differs = record !== null && [...record].sort().join() !== [...result.answer_genes].sort().join();
      expect(sentence.includes("Ensembl's record alone gives"), code).toBe(differs);
      if (differs) for (const gene of record) expect(sentence, code).toContain(gene);
      reset();
    }
  });

  it("writes every warning on the verdict, each code once, and every note on the Evidence tab", () => {
    const noted = [
      ...eachOf((r) => {
        const warnings = r.notes.filter((n) => n.tone === "warning").map((n) => n.code);
        return warnings.length ? [...new Set(warnings)].sort().join() : null;
      }),
      first("with facts only", (r) => r.notes.length > 0 && r.notes.every((n) => n.tone === "fact")),
    ].slice(0, 12);
    for (const answer of noted) {
      const result = show(answer);
      const marks = evidenceOf(result, vocabulary);
      const explains = best(result).length
        ? null
        : result.notes.find((n) => vocabulary.noteFacts.get(n.code)?.explainsStatus)?.code;
      // The verdict: one line per code of a warning (but the one its headline says), its title and IDTrack's sentence,
      // or, for a code of several notes, their count.
      const lines = [...document.querySelectorAll(".answer__cautions .answer__caution")].map((li) => li.textContent);
      const warnings = marks.filter((m) => m.tone === "warning" && m.kind !== explains);
      expect(lines, answer.entry.name).toHaveLength(warnings.length);
      warnings.forEach((mark, i) => {
        const line = lines[i] ?? "";
        expect(line.startsWith(sentenceCase(said(mark.label))), mark.kind).toBe(true);
        if (mark.texts.length === 1) expect(line, mark.kind).toContain(said(mark.texts[0] ?? ""));
        else
          expect(line, mark.kind).toContain(
            mark.genes.length === mark.texts.length
              ? `one note for each of ${String(mark.texts.length)} genes`
              : `${String(mark.texts.length)} notes`,
          );
      });
      // The Evidence tab: every code, the warnings first, each warning's every sentence written out.
      openTab(/^Evidence/);
      const items = [...document.querySelectorAll(".evidence-list > .evidence-list__item")];
      expect(items, answer.entry.name).toHaveLength(marks.length);
      const order = [...marks.filter((m) => m.tone === "warning"), ...marks.filter((m) => m.tone !== "warning")];
      items.forEach((item, i) => {
        const mark = order[i];
        if (!mark) return;
        expect(item.className, mark.kind).toContain(`evidence-list__item--${mark.tone}`);
        expect(item.textContent, mark.kind).toContain(sentenceCase(said(mark.label)));
        if (mark.tone === "warning") for (const text of mark.texts) expect(item.textContent).toContain(said(text));
      });
      reset();
    }
  });

  it("states the absence of an id for the best answer only, where a split leads to other genes", () => {
    // A split as IDTrack states it: the gene read leads to several genes at the target release (`change` split),
    // whether or not the walk crosses a step of Ensembl's history named so.
    const splits = (r: ConversionResult) => r.change === "split";
    const answer = first(
      "without an id in the database asked, whose split leads to other genes",
      (r) => r.no_target && splits(r) && r.candidates.some((c) => !c.best && !best(r).some((b) => b.gene === c.gene)),
    );
    const result = show(answer);
    expect(result.status).toBe("no_target");
    expect(document.querySelector(".answer__targets")).toBeNull();
    const genes = [...new Set(best(result).map((c) => c.gene))];
    const others = [...new Set(result.candidates.filter((c) => !c.best).map((c) => c.gene))].filter(
      (g) => !genes.includes(g),
    );
    const asked = requested(answer.entry) ?? "ensembl_gene";
    const headline = document.querySelector(".answer__headline")?.textContent ?? "";
    expect(headline).toBe(
      `No ${databaseLabel(asked)}${genes.length === 1 ? "" : " for the genes of the best answer"} at release ${String(result.to_release)}`,
    );
    // The best answer is named as such; no sentence says the other genes lack an id.
    const reached = document.querySelector(".answer__reached")?.textContent ?? "";
    for (const gene of genes) expect(reached).toContain(gene);
    for (const gene of others) expect(reached).not.toContain(gene);
    expect(document.body.textContent).not.toMatch(/none has|these genes/);
    // The other genes: not looked up, each a link that converts it to the database at the target release.
    const box = document.querySelector(".answer__others");
    expect(box?.textContent).toContain("not looked up");
    const links = [...(box?.querySelectorAll(".answer__other-genes a") ?? [])];
    expect(links.map((a) => a.textContent.split(" ")[0])).toEqual(others.slice(0, 12));
    for (const [i, link] of links.entries()) {
      const url = new URL(link.getAttribute("href") ?? "", "http://x");
      expect(url.searchParams.get("id")).toBe(others[i]);
      expect(url.searchParams.get("to")).toBe(String(result.to_release));
      expect(url.searchParams.get("db")).toBe(requested(answer.entry));
    }
    // IDTrack's limitation on splits: one link to its section of the documentation, by its title.
    const limitation = document.querySelector<HTMLAnchorElement>(".answer__limitation a");
    const section = limitationAt("a-split-gene-converted-to-an-external-database");
    expect(limitation?.textContent).toContain(section?.title ?? "-");
    expect(limitation?.getAttribute("href")).toBe(section?.href);
    // The id of the other gene that was not looked up is singular where one is.
    expect(box?.textContent).not.toMatch(/its id in [^.]* were/);
  });

  it("finds IDTrack's limitation on splits in the generated list", () => {
    expect(limitationAt("a-split-gene-converted-to-an-external-database")?.title).toMatch(/split gene/);
  });

  it("lists the versions the graph holds for an unknown version", () => {
    const result = show(first("of an unknown version", (r) => r.status === "unknown_version"));
    expect(result.known_versions.length).toBeGreaterThan(0);
    for (const version of result.known_versions) expect(screen.getAllByText(version).length).toBeGreaterThan(0);
  });

  it("keeps the verdict on the surface and each part of the answer behind its tab, one drawn at a time", () => {
    const result = show(
      first(
        "with a path drawn, several candidates and notes",
        (r) => drawnPath(r) && r.candidates.length > 1 && r.notes.length > 0,
      ),
    );
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs[0]).toMatch(/^Path/);
    expect(tabs).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Decision/),
        "Reading",
        expect.stringMatching(/^Evidence/),
        "Record",
      ]),
    );
    // The tabs carry their names alone (the verdict says the path and the candidates); only the chosen panel is drawn.
    expect(screen.getByRole("tab", { name: /^Decision/ }).textContent).toBe("Decision");
    expect(screen.getByRole("tab", { name: /^Path/ }).textContent).toBe("Path");
    expect(result.candidates.length).toBeGreaterThan(1);
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    // The anatomy (read, walked, decided, answered) is the record's, stage by stage.
    openTab("Record");
    expect(document.querySelectorAll(".anatomy__stage")).toHaveLength(4);
    expect(document.querySelector(".answer__facts")).not.toBeNull();
    // No lettered panels: the tabs order the answer.
    expect(document.querySelectorAll(".figure-panel__head .panel-letter")).toHaveLength(0);
  });

  it("shows the api's answer as sent", () => {
    const answer = first("with a best answer", (r) => best(r).length > 0);
    show(answer);
    openTab("Record");
    expand(/^The API's answer, as sent/);
    // Indented for reading, every value's text kept: nothing but the white space between values differs.
    const pre = document.querySelector("pre.raw");
    expect(JSON.parse(pre?.textContent ?? "null")).toEqual(JSON.parse(answer.entry.raw));
    // Nothing in the fold opens again: no switch, no "show the whole" (the citation is a sibling fold of the Record).
    const frame = pre?.closest(".expandable__frame");
    expect(frame).not.toBeNull();
    expect(frame?.querySelectorAll("[aria-pressed], [aria-expanded]")).toHaveLength(0);
  });
});

describe("The Reading tab", () => {
  it("lists the other readings with why each is reported, by its title, and what it answers", () => {
    const result = show(first("with other readings", (r) => r.other_readings.length > 0));
    openTab("Reading");
    const table = screen.getByRole("region", { name: "Other readings of the identifier" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(result.other_readings.length);
    result.other_readings.forEach((reading, i) => {
      const text = rows[i]?.textContent ?? "";
      expect(text).toContain(reading.graph_id);
      expect(text).toContain(titleOf(vocabulary, "readingReasons", reading.reason));
      for (const gene of reading.genes) expect(text).toContain(gene);
      if (reading.releases.length) expect(text).toContain(releaseRanges(reading.releases));
    });
  });

  it("shows no answer for a reading whose search was not followed, rather than saying it answers no gene", () => {
    const answer = first("with other readings", (r) => r.other_readings.length > 0);
    const [another] = answer.result.other_readings;
    if (!another) throw new Error("no other reading");
    const reading = { ...another, reason: "not_followed" as const, genes: [] };
    show(answer, { other_readings: [reading] });
    openTab("Reading");
    const table = screen.getByRole("region", { name: "Other readings of the identifier" });
    const row = within(table).getAllByRole("row")[1];
    expect(row?.textContent ?? "").toContain(titleOf(vocabulary, "readingReasons", "not_followed"));
    expect(row?.querySelector('[data-label="Its answer"]')?.textContent).toBe(ABSENT);
  });

  it("lists every link through a shared identifier the search considered: the taken and the refused each one flat fold", () => {
    const answer = first(
      "with links through a shared identifier taken and refused",
      (r) =>
        (r.path?.shared_identifiers.some((b) => b.taken) ?? false) &&
        (r.path?.shared_identifiers.some((b) => !b.taken) ?? false),
    );
    const result = show(answer);
    const path = result.path;
    if (!path) throw new Error("no path");
    const checks = path.shared_identifiers;
    openTab("Reading");
    const kind = titleOf(vocabulary, "stepKinds", "shared_identifier");
    expand(new RegExp(`^Links through a ${kind} taken`));
    expand(new RegExp(`^Links through a ${kind} refused`));
    // Nothing opens again inside either fold: every link and every id it shares is written.
    for (const region of document.querySelectorAll(".result__bridges"))
      expect(region.querySelectorAll("button[aria-expanded], details")).toHaveLength(0);
    const rowsOf = (name: string) =>
      within(screen.getByRole("region", { name }))
        .getAllByRole("row")
        .filter((row) => row.closest("tbody"));
    const taken = rowsOf("Shared identifiers taken, one row per pair of genes");
    const refused = rowsOf("Shared identifiers refused, one row per pair of genes");
    expect(taken).toHaveLength(checks.filter((b) => b.taken).length);
    expect(refused).toHaveLength(checks.filter((b) => !b.taken).length);
    const label = (id: string) => path.nodes.find((n) => n.id === id)?.label ?? id;
    for (const check of checks) {
      const row = (check.taken ? taken : refused).find((r) => {
        const cells = r.querySelectorAll("td");
        return cells[0]?.textContent === label(check.source) && cells[1]?.textContent.startsWith(label(check.target));
      });
      expect(row, `${check.source} → ${check.target}`).toBeDefined();
      const text = row?.textContent ?? "";
      expect(text).toContain(titleOf(vocabulary, "placeRelations", check.places));
      expect(text).toContain(check.taken ? "yes" : "no");
      for (const [, rule] of check.through) expect(text).toContain(titleOf(vocabulary, "sharedIdentifierRules", rule));
    }
    // The links of the chosen path come first among the taken.
    const chosen = taken.map((r) => r.classList.contains("is-chosen"));
    expect(chosen).toEqual([...chosen].sort((a, b) => Number(b) - Number(a)));
  });

  it("lists the history steps the search did not follow, each with its rule by its title and its meaning on focus", () => {
    // A refused step is rare (IDTrack refuses only a step between the mitochondrial genome and a nuclear sequence):
    // one of a recorded answer's history steps stands in for one, as the api would send it.
    const answer = first("with a history step", (r) => (r.path?.steps ?? []).some((s) => s.kind === "history"));
    const history = answer.result.path?.steps.find((step) => step.kind === "history");
    if (!answer.result.path || !history) throw new Error("no history step");
    const refused = { ...history, reason: "mitochondrial_genome" as const };
    show(answer, { path: { ...answer.result.path, refused: [refused] } });
    openTab("Reading");
    expand(/^Steps not followed/);
    const items = document.querySelectorAll(".result__refused li");
    expect(items).toHaveLength(1);
    const text = items[0]?.textContent ?? "";
    expect(text).toContain(`at releases ${String(history.old_release)} → ${String(history.new_release)}`);
    expect(text).toContain(titleOf(vocabulary, "stepReasons", "mitochondrial_genome"));
    expect(hintOf(".result__refused", "Not followed")).toContain(
      said(meaningOf(vocabulary, "stepReasons", "mitochondrial_genome") ?? "-"),
    );
  });
});

describe("The Decision tab", () => {
  it("makes what decided the one claim; each kind of statement, in IDTrack's order, is one flat fold under it", () => {
    const decided = eachOf((r) => (best(r).length ? r.decided_by : null));
    expect(decided.length).toBeGreaterThan(1);
    for (const answer of decided) {
      const result = show(answer);
      const name = `${answer.entry.name} (${String(result.decided_by)})`;
      openTab(/^Decision/);
      expect(document.querySelector(".decision__sentence"), name).not.toBeNull();
      // No table on the surface: one fold, "Statement by statement", opens it whole and flat.
      expect(document.querySelectorAll(".compare tbody tr"), name).toHaveLength(0);
      expand(/^Statement by statement/);
      const rows = [...document.querySelectorAll(".compare tbody tr.compare__row")];
      const expected = statementRows(result, vocabulary);
      expect(rows, name).toHaveLength(vocabulary.statements.size);
      expected.forEach((row, i) => {
        const tr = rows[i];
        expect(tr?.querySelector("th")?.textContent, name).toBe(titleOf(vocabulary, "statements", row.kind));
        expect(tr?.className, `${name} ${row.kind}`).toContain(`compare__row--${row.standing}`);
        const genes = readOut(tr?.querySelector("td[data-label='Genes it names']"));
        if (row.genes.length) for (const gene of row.genes) expect(genes, `${name} ${row.kind}`).toContain(gene);
        else expect(genes, `${name} ${row.kind}`).toBe(ABSENT);
      });
      // One kind decided where a kind of statement or a tie decided; none where the release's own table did.
      const decidedRows = rows.filter((r) => r.className.includes("compare__row--decided"));
      expect(decidedRows, name).toHaveLength(result.decided_by === "same_release" ? 0 : 1);
      if (decidedByStatement(result))
        expect(decidedRows[0]?.querySelector("th")?.textContent, name).toBe(
          titleOf(vocabulary, "statements", result.decided_by ?? ""),
        );
      // A kind that names only other genes stands exactly where the answer is contested.
      expect(
        rows.some((r) => r.className.includes("compare__row--dissents")),
        name,
      ).toBe(result.agreement === "contested");
      // Nothing opens again inside it.
      const fold = document.querySelector(".decision__compare-fold .expandable__frame");
      expect(fold?.querySelectorAll(".expandable, details, .compare__fold-button"), name).toHaveLength(0);
      expect(document.querySelector(".decision__meanings")?.textContent, name).toContain(
        `Each kind of statement IDTrack reads at release ${String(result.to_release)}`,
      );
      reset();
    }
  });

  it("says once that IDTrack names nothing as decided, with the answer's genes, where it names none", () => {
    const answer = first(
      "with candidates and nothing named as decided",
      (r) => r.decided_by === null && r.candidates.length > 0,
    );
    const result = show(answer);
    openTab(/^Decision/);
    expect(document.querySelector(".decision__sentence")).toBeNull();
    const none = document.querySelector(".decision-none")?.textContent ?? "";
    expect(none).toMatch(/^IDTrack names no kind of statement that decided this answer/);
    for (const gene of result.answer_genes) expect(none).toContain(gene);
  });

  it("lists every candidate flat: its values in their columns, each code by its title, nothing opens again", () => {
    const answer = first(
      "decided by a kind of statement among two to ten candidates",
      (r) => decidedByStatement(r) && r.candidates.length > 1 && r.candidates.length <= 10,
    );
    const result = show(answer);
    openTab(/^Decision/);
    expand(/^Every candidate/);
    const table = document.querySelector("table.table--candidates");
    expect(table).toBeTruthy();
    if (!table) return;
    // Nothing inside the fold of the candidates opens again: no ranking toggle, no fold, no detail row.
    expect(table.querySelectorAll("[aria-expanded], details, .cand__detail")).toHaveLength(0);
    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(result.candidates.length);
    rows.forEach((row, i) => {
      const c = result.candidates[i];
      if (!c) return;
      const cell = (label: string) => readOut(row.querySelector(`td[data-label="${label}"]`));
      expect(cell("Target")).toContain(c.target);
      expect(cell("Entry gene")).toBe(c.entry_gene);
      const through = c.entry_databases.length ? c.entry_databases.map(databaseLabel).join(", ") : ABSENT;
      expect(cell("Read through")).toBe(c.authority ? `${through} authority` : through);
      expect(cell("Route")).toBe(c.route === null ? ABSENT : titleOf(vocabulary, "routes", c.route));
      expect(cell("Links")).toBe(
        c.links.length ? c.links.map((l) => titleOf(vocabulary, "evidenceKinds", l)).join(", ") : ABSENT,
      );
      expect(cell("Content")).toBe(contentText(c.content));
      const place = placeClassOf(result, c.gene, vocabulary);
      expect(cell("Place at the target")).toBe(place === null ? ABSENT : titleOf(vocabulary, "placeClasses", place));
      // The best answer is marked as such, and only it.
      expect(row.querySelector(".tag--best") !== null).toBe(c.best);
    });
  });
});

describe("ErrorPanel", () => {
  it("shows the code, the message, what to change, the accepted values and the request id", () => {
    const body = (JSON.parse(fixture("sus_scrofa", "error_unknown_release").raw) as { error: ErrorBody }).error;
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <ErrorPanel error={new ApiError(400, body, null)} />
      </VocabularyContext.Provider>,
    );
    expect(screen.getByText("unknown_release")).toBeTruthy();
    // The message reads as prose: its code spans are set as code, not shown with their backticks.
    expect(document.querySelector(".notice__prose")?.textContent).toBe(body.message.replace(/`/g, ""));
    expect(document.querySelector(".notice__prose code")?.textContent).toBe("to_release");
    expect(document.querySelector("h2.notice__title")).toBeTruthy();
    expect(document.querySelector(".notice__title")?.textContent).toBe(vocabulary.errors.get("unknown_release")?.title);
    expect(screen.getByText(body.request_id)).toBeTruthy();
    // The accepted releases as one run: its two ends and its count.
    const allowed = (body.allowed ?? []).map(Number);
    expect(allowed.length).toBeGreaterThan(1);
    expect(
      screen.getByText(
        `${String(Math.min(...allowed))} to ${String(Math.max(...allowed))} (${String(allowed.length)} values)`,
        { exact: false },
      ),
    ).toBeTruthy();
  });

  it("lists every problem of an invalid request that its message does not already say", () => {
    const body = (JSON.parse(fixture("sus_scrofa", "error_batch_type").raw) as { error: ErrorBody }).error;
    render(<ErrorPanel error={new ApiError(400, body, null)} />);
    const said = document.querySelector(".notice__prose")?.textContent ?? "";
    for (const detail of body.details ?? []) {
      if (body.message.includes(detail.message)) {
        expect(said).toContain(detail.message);
        expect(screen.queryByText(detail.location.join("."))).toBeNull();
      } else expect(screen.getByText(detail.location.join("."))).toBeTruthy();
    }
    const extra = {
      ...body,
      message: "The request is not valid.",
      details: [{ location: ["body", "identifiers"], message: "Input should be a valid list" }],
    };
    cleanup();
    render(<ErrorPanel error={new ApiError(400, extra, null)} />);
    expect(screen.getByText("body.identifiers")).toBeTruthy();
  });

  it("counts a refusal's wait down on its button, which is pressed only when the wait is over", () => {
    vi.useFakeTimers();
    try {
      const body = {
        code: "rate_limited" as const,
        message: "Too many requests.",
        argument: null,
        allowed: null,
        details: null,
        request_id: "r",
      };
      let tried = 0;
      render(<ErrorPanel error={new ApiError(429, body, 3)} onRetry={() => (tried += 1)} />);
      const button = screen.getByRole("button", { name: /Try again in 3 s/ });
      expect((button as HTMLButtonElement).disabled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(3100);
      });
      const ready = screen.getByRole("button", { name: "Try again" });
      expect((ready as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(ready);
      expect(tried).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says that the browser is offline, apart from a server that does not answer", () => {
    render(<ErrorPanel error={new UnreachableError("offline", null, true)} />);
    expect(screen.getByRole("heading", { name: "The browser is offline" })).toBeTruthy();
  });

  it("tells an unreachable api apart and offers to try again", () => {
    let tried = 0;
    render(<ErrorPanel error={new UnreachableError("down")} onRetry={() => (tried += 1)} />);
    expect(screen.getByText("The API cannot be reached")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(tried).toBe(1);
  });

  it("says what its plan does next: asked again when the browser is back online, where that is its rule", () => {
    const failure = new UnreachableError("down");
    keepPlan(failure, { by: "connection" });
    render(<ErrorPanel error={failure} context="The batch" />);
    expect(screen.getByRole("alert").textContent).toContain(
      "It is asked again when the browser is back online or the tab is shown again.",
    );
  });
});
