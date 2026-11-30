// @vitest-environment jsdom
// The result view and the error panel render what the api returned, with every element of the path reachable by
// keyboard and its exact values on focus.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnreachableError } from "../src/api/client";
import { keepPlan } from "../src/lib/useRequest";
import type { ConversionResult, ErrorBody } from "../src/api/types";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { ResultView } from "../src/components/ResultView";
import { pythonFloat } from "../src/lib/numbers";
import { limitationAt } from "../src/lib/evidence";
import { criterionValue, prose } from "../src/lib/values";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { expand, openCandidates, openTab, resetAddress } from "./disclose";
import { conversions as recordedConversions, description, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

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

afterEach(() => {
  cleanup();
  resetAddress();
});

/** The text an element reads out: without what is drawn for the eye alone (a value cut after six digits). */
function readOut(element: Element | null | undefined): string {
  const clone = element?.cloneNode(true) as Element | undefined;
  clone?.querySelectorAll("[aria-hidden='true']").forEach((e) => {
    e.remove();
  });
  return clone?.textContent ?? "";
}

function show(organism: string, name: string) {
  const recorded = fixture(organism, name);
  const result = JSON.parse(recorded.raw) as ConversionResult;
  const database = (recorded.query["final_database"] as string | undefined) ?? null;
  render(
    <VocabularyContext.Provider value={vocabulary}>
      <ResultView result={result} raw={recorded.raw} description={description(organism)} requestedDatabase={database} />
    </VocabularyContext.Provider>,
  );
  return result;
}

describe("ResultView", () => {
  it("states the best answer, the deciding criterion and every candidate", () => {
    const result = show("sus_scrofa", "convert_refseq_peptide_long");
    const best = result.candidates.find((c) => c.best);
    expect(best).toBeDefined();
    expect(screen.getAllByText(best?.target ?? "").length).toBeGreaterThan(0);
    openTab(/^Decision/);
    expect(document.querySelector(".decision__sentence")?.textContent).toMatch(/, decided by /);
    // Under the comparison, every candidate is one row a press away.
    expect(screen.queryByRole("region", { name: "Candidates, ranked" })).toBeNull();
    openCandidates();
    const table = screen.getByRole("region", { name: "Candidates, ranked" });
    expect(within(table).getAllByRole("row")).toHaveLength(result.candidates.length + 1);
    // Each candidate's score as the api wrote it, beside the steps without a score that the criterion compares first.
    const rows = within(table).getAllByRole("row").slice(1);
    result.candidates.forEach((candidate, i) => {
      const text = rows[i]?.textContent ?? "";
      // History steps, cross-reference steps and unscored steps each in a column of its own, then the exact score.
      expect(text).toContain(pythonFloat(candidate.score));
      const cells = [...(rows[i]?.querySelectorAll("td") ?? [])].map((td) => td.getAttribute("data-label"));
      expect(cells).toEqual(expect.arrayContaining(["History steps", "Cross-reference steps", "Unscored steps"]));
    });
  });

  it("draws every step of the best path at a knot, named, one tab stop whose arrow keys go along the walk", () => {
    const result = show("sus_scrofa", "convert_handoff_long");
    const drawing = screen.getByRole("group", { name: /^The path of/ });
    // One tab stop: the drawing itself.
    expect(drawing.getAttribute("tabindex")).toBe("0");
    expect(drawing.querySelectorAll("[tabindex]")).toHaveLength(0);
    // Every step of the best path stands at a knot, each named for a screen reader, in the order of the walk.
    const knots = [...drawing.querySelectorAll(".pd-knot")];
    const steps = knots.flatMap((k) => (k.getAttribute("data-steps") ?? "").split(" ").filter(Boolean)).map(Number);
    const best = result.candidates.find((c) => c.best);
    expect(steps).toEqual([...(best?.path ?? []), ...(best?.final_path ?? [])].map((_, i) => i));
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

  it("reads the path in words, every candidate and step", () => {
    const result = show("homo_sapiens", "convert_tp53");
    fireEvent.click(screen.getByRole("radio", { name: "In words" }));
    const reading = screen.getByText("The path in words").closest(".reading");
    expect(reading).not.toBeNull();
    // One candidate's steps at a time, the best first: one row per step, in order.
    const items = reading?.querySelectorAll(".steps__row") ?? [];
    const best = result.candidates.find((c) => c.best);
    expect(items.length).toBe((best?.path.length ?? 0) + (best?.final_path.length ?? 0));
  });

  it("says why there is no answer in idtrack's words, the code quietly", () => {
    const result = show("sus_scrofa", "convert_not_found");
    expect(result.reason).toBe("not_in_graph");
    const headline = document.querySelector(".answer__headline");
    const meaning = vocabulary.reasons.get("not_in_graph") ?? "-";
    expect(headline?.textContent).toBe(`No answer: ${meaning.replace(/^The identifier/, "the identifier")}`);
    // The code in words, its meaning and the code itself on a press.
    expect(document.querySelector(".answer__codes .term")?.textContent).toBe("not in graph");
  });

  it("names the database that the best answer has no id in, and shows the gene as reached, not as the answer", () => {
    const result = show("sus_scrofa", "convert_reason_no_id_in_final_database");
    expect(result.no_target).toBe(true);
    const headline = document.querySelector(".answer__headline")?.textContent ?? "";
    expect(headline).toBe(`No HGNC Symbol at release ${result.to_release}`);
    const reached = document.querySelector(".answer__reached")?.textContent ?? "";
    for (const c of result.candidates) expect(reached).toContain(c.gene);
    expect(document.querySelector(".answer__targets")).toBeNull();
    // One statement: the headline says the absence once; neither the status nor a sentence repeats the reason or the
    // vocabulary's definition (the reason stands on the Reading tab, its meaning on pointing at it).
    expect(document.body.textContent).not.toContain(vocabulary.reasons.get("no_id_in_final_database") ?? "-");
    expect(document.body.textContent).not.toContain(vocabulary.statuses.get("no_target") ?? "-");
    expect(document.querySelector(".answer__codes .hint__term")).toBeNull();
    openTab("Reading");
    // A hint: its meaning shows on the keyboard's focus (or pointing), never on a press alone.
    const term = [...document.querySelectorAll<HTMLElement>(".readouts .hint__term")].find(
      (t) => t.textContent === "no id in the target database",
    );
    expect(term?.textContent).toBe("no id in the target database");
    if (term) fireEvent.focus(term);
    expect(document.querySelector(".hint-note")?.textContent).toContain(
      prose(vocabulary.reasons.get("no_id_in_final_database") ?? "-").replace(/`/g, ""),
    );
  });

  it.each([
    ["sus_scrofa", "convert_refseq_peptide_long"],
    ["sus_scrofa", "convert_decided_by_annotation"],
    ["sus_scrofa", "convert_reason_no_id_in_final_database"],
    ["homo_sapiens", "convert_tp53"],
    ["homo_sapiens", "convert_kind_identity_long"],
  ])("%s/%s: no value is written in a programming language's spelling", (organism, name) => {
    show(organism, name);
    expect(shownText()).not.toMatch(/\b(None|True|False|null|undefined|NaN)\b/);
    expect(shownText()).not.toMatch(/[^-]\b(true|false)\b/);
  });

  it("states the deciding criterion with idtrack's text and the pair's values, a tuple by its named parts", () => {
    const result = show("sus_scrofa", "convert_decided_by_annotation");
    expect(result.decided_by).toBe("annotation");
    openTab(/^Decision/);
    // The criterion's meaning and how it ranks are on the criterion named in the decision's sentence (a hint).
    const key = [...document.querySelectorAll<HTMLElement>(".decision__sentence .hint__term")].find(
      (t) => t.textContent === "annotation",
    );
    expect(key?.textContent).toBe("annotation");
    if (key) fireEvent.focus(key);
    const decision = `${document.querySelector(".decision")?.textContent ?? ""} ${document.querySelector(".hint-note")?.textContent ?? ""}`;
    const meaning = vocabulary.criteria.find((c) => c.code === "annotation")?.meaning ?? "-";
    expect(decision).toContain(prose(meaning).replace(/`/g, ""));
    const runnerUp = result.candidates.find((c) => !c.best)?.annotation;
    expect(runnerUp).toBeTruthy();
    const [ids, transcripts, translations] = (runnerUp ?? []).map((v) => String(-v));
    expect(decision).toContain(`external ids ${ids}, transcripts ${transcripts}, translations ${translations}`);
    expect(document.querySelector(".decision__fallback")).toBeNull();
    expect(document.querySelector(".hint-note .term__rule")?.textContent.trim()).toBe(
      "annotation: more external ids, then transcripts, then translations rank first.",
    );
  });

  it("names every reason, and what the reasons add to an answer with targets", () => {
    const entry = recordedConversions().find(
      ({ result }) => result.candidates.some((c) => c.best) && result.reasons.length && !result.no_target,
    );
    expect(entry).toBeDefined();
    if (!entry) return;
    show(entry.entry.organism, entry.entry.name);
    // A reason the evidence marks say is one of them; any other is a note in idtrack's words, its code beside.
    const notes = document.querySelector(".answer__notes")?.textContent ?? "";
    const evidence = document.querySelector(".answer__cautions")?.textContent ?? "";
    for (const code of entry.result.reasons) {
      if (code === "read_at_another_release") {
        // Its line on the verdict: the release given is not held, and the release it was read at.
        const line = entry.result.cautions.find((c) => c.code === code)?.line ?? "-";
        expect(evidence).toContain(line.replace(/`/g, ""));
        expect(evidence).toContain(`it was read at ${entry.result.from_release}, where it does`);
      } else expect(notes).toContain((vocabulary.reasons.get(code) ?? code).replace(/`/g, ""));
    }
  });

  it("lists the other readings with why each is reported and what it answers", () => {
    const result = show("homo_sapiens", "convert_other_release_rnr1");
    expect(result.other_readings.length).toBeGreaterThan(0);
    openTab("Reading");
    const table = screen.getByRole("region", { name: "Other readings of the identifier" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(result.other_readings.length);
    result.other_readings.forEach((reading, i) => {
      const text = rows[i]?.textContent ?? "";
      expect(text).toContain(reading.reason.replace(/_/g, " "));
      for (const gene of reading.genes) expect(text).toContain(gene);
      for (const release of reading.releases) expect(text).toContain(String(release));
    });
  });

  it("lists every bridge the search considered, flat: the allowed and the refused each one fold, nothing more to press", () => {
    const entry = recordedConversions().find(
      ({ result }) => result.path?.bridges.some((b) => b.taken) && result.path.bridges.some((b) => !b.taken),
    );
    expect(entry).toBeDefined();
    if (!entry?.result.path) return;
    const bridges = entry.result.path.bridges;
    show(entry.entry.organism, entry.entry.name);
    openTab("Reading");
    expand(/^Bridges allowed/);
    expand(/^Bridges refused/);
    // Nothing opens again inside either fold: every bridge and every id it shares is written.
    for (const region of document.querySelectorAll(".result__bridges"))
      expect(region.querySelectorAll("button[aria-expanded], details")).toHaveLength(0);
    const rows = [
      ...within(screen.getByRole("region", { name: "Bridges allowed, one row per pair of genes" })).getAllByRole("row"),
      ...within(screen.getByRole("region", { name: "Bridges refused, one row per pair of genes" })).getAllByRole("row"),
    ].filter((row) => row.closest("tbody"));
    expect(rows).toHaveLength(bridges.length);
    const label = (id: string) => entry.result.path?.nodes.find((n) => n.id === id)?.label ?? id;
    for (const bridge of bridges) {
      const row = rows.find((r) => {
        const cells = r.querySelectorAll("td");
        return cells[0]?.textContent === label(bridge.source) && cells[1]?.textContent.startsWith(label(bridge.target));
      });
      expect(row).toBeDefined();
      const text = row?.textContent ?? "";
      expect(text).toContain(bridge.places.replace(/_/g, " "));
      expect(text).toContain(bridge.taken ? "yes" : "no");
      for (const [, rule] of bridge.through) expect(text).toContain(rule.replace(/_/g, " "));
    }
    // The taken come first, in the natural order of their ids, the chosen path's first.
    const taken = rows.slice(0, bridges.filter((b) => b.taken).length);
    expect(taken.every((r) => r.textContent.includes("yes"))).toBe(true);
  });

  it("lists the history steps the search did not follow, each with its rule", () => {
    // No recorded answer refuses a step (idtrack refuses only a step between the mitochondrial genome and a nuclear
    // sequence): one of a recorded answer's history steps stands in for one, as the api would send it.
    const recorded = fixture("homo_sapiens", "convert_handoff");
    const result = JSON.parse(recorded.raw) as ConversionResult;
    const history = result.path?.steps.find((step) => step.kind === "history");
    expect(history).toBeDefined();
    if (!result.path || !history) return;
    const refused = { ...history, reason: "mitochondrial_genome" as const };
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <ResultView
          result={{ ...result, path: { ...result.path, refused: [refused] } }}
          raw={recorded.raw}
          description={description("homo_sapiens")}
          requestedDatabase={null}
        />
      </VocabularyContext.Provider>,
    );
    openTab("Reading");
    expand(/^Steps not followed/);
    const items = document.querySelectorAll(".result__refused li");
    expect(items).toHaveLength(1);
    const text = items[0]?.textContent ?? "";
    expect(text).toContain(`${history.old_release ?? ""} → ${history.new_release ?? ""}`);
    expect(text).toContain("Refused: mitochondrial genome");
    expect(text).toContain(prose(vocabulary.stepReasons.get("mitochondrial_genome") ?? "-").replace(/`/g, ""));
  });

  it.each([
    ["sus_scrofa", "convert_split_no_target"],
    ["homo_sapiens", "convert_split_no_target"],
  ])("%s/%s: a split whose best answer has no id states the absence for the best answer only", (organism, name) => {
    const result = show(organism, name);
    expect(result.status).toBe("no_target");
    expect(document.querySelector(".answer__targets")).toBeNull();
    const best = result.candidates.filter((c) => c.best).map((c) => c.gene);
    const others = result.candidates.filter((c) => !c.best).map((c) => c.gene);
    expect(others.length).toBeGreaterThan(0);
    const database = String(fixture(organism, name).query["final_database"]);
    const headline = document.querySelector(".answer__headline")?.textContent ?? "";
    expect(headline).toBe(
      `No ${database}${best.length === 1 ? "" : " for the genes of the best answer"} at release ${result.to_release}`,
    );
    // The best answer is named as such; no sentence says the other genes lack an id.
    const reached = document.querySelector(".answer__reached")?.textContent ?? "";
    for (const gene of best) expect(reached).toContain(gene);
    for (const gene of others) expect(reached).not.toContain(gene);
    expect(document.body.textContent).not.toMatch(/none has|these genes/);
    // The other genes: not looked up, each a link that converts it to the database at the target release.
    const box = document.querySelector(".answer__others");
    expect(box?.textContent).toContain("not looked up");
    const links = [...(box?.querySelectorAll(".answer__other-genes a") ?? [])];
    expect(links.map((a) => a.textContent.split(" ")[0])).toEqual(others);
    for (const [i, link] of links.entries()) {
      const url = new URL(link.getAttribute("href") ?? "", "http://x");
      expect(url.searchParams.get("id")).toBe(others[i]);
      expect(url.searchParams.get("to")).toBe(String(result.to_release));
      expect(url.searchParams.get("db")).toBe(database);
    }
    // idtrack's limitation on splits: one link to its section of the documentation, by its title.
    const limitation = document.querySelector<HTMLAnchorElement>(".answer__limitation a");
    const section = limitationAt("a-split-gene-converted-to-an-external-database");
    expect(limitation?.textContent).toContain(section?.title ?? "-");
    expect(limitation?.getAttribute("href")).toBe(section?.href);
    // The id of the other gene that was not looked up is singular where one is.
    expect(box?.textContent).not.toMatch(/its id in [^.]* were/);
  });

  it("finds idtrack's limitation on splits in the generated list", () => {
    expect(limitationAt("a-split-gene-converted-to-an-external-database")?.title).toMatch(/split gene/);
  });

  it("lists the versions the graph holds for an unknown version", () => {
    const result = show("sus_scrofa", "convert_unknown_version");
    for (const version of result.known_versions) expect(screen.getAllByText(version).length).toBeGreaterThan(0);
  });

  it("compares the best answer and the runner-up criterion by criterion, in idtrack's order", () => {
    const result = show("sus_scrofa", "convert_decided_by_annotation");
    const best = result.candidates.find((c) => c.best);
    const runner = result.candidates.find((c) => !c.best);
    if (!best || !runner) throw new Error("no pair");
    openTab(/^Decision/);
    // One fold opens the comparison, flat: each criterion stands in its row in idtrack's order, nothing folds in it.
    fireEvent.click(screen.getByRole("button", { name: /^Criterion by criterion/ }));
    expect(document.querySelectorAll(".decision__compare .expandable, .decision__compare details")).toHaveLength(0);
    const rows = [...document.querySelectorAll(".compare tbody tr.compare__row")];
    expect(rows).toHaveLength(vocabulary.criteria.length);
    const at = vocabulary.criteria.findIndex((c) => c.code === result.decided_by);
    vocabulary.criteria.forEach((criterion, i) => {
      const row = rows[i];
      const cells = [...(row?.querySelectorAll("td") ?? [])].map((td) => readOut(td));
      expect(row?.querySelector("th")?.textContent).toContain(criterion.code.replace(/_/g, " "));
      expect(cells[1]).toBe(criterionValue(criterion, best).text);
      expect(cells[2]).toBe(criterionValue(criterion, runner).text);
      const state = cells[3] ?? "";
      if (i < at) expect(state).toBe("equal");
      else if (i === at) expect(state).toContain("decides");
      else expect(state).toBe("not compared");
    });
  });

  it("keeps the verdict on the surface and each part of the answer behind its tab, one drawn at a time", () => {
    const result = show("homo_sapiens", "convert_handoff_long");
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs[0]).toMatch(/^Path/);
    expect(tabs).toEqual(expect.arrayContaining([expect.stringMatching(/^Decision/), "Reading", "Record"]));
    // The tabs carry their names alone (the verdict says the path and the candidates); only the chosen panel is drawn.
    expect(screen.getByRole("tab", { name: /^Decision/ }).textContent).toBe("Decision");
    expect(screen.getByRole("tab", { name: /^Path/ }).textContent).toBe("Path");
    expect(result.candidates.length).toBeGreaterThan(1);
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    // The anatomy (read, walked, ranked, answered) is the record's, stage by stage.
    openTab("Record");
    expect(document.querySelectorAll(".anatomy__stage")).toHaveLength(4);
    expect(document.querySelector(".answer__facts")).not.toBeNull();
    // No lettered panels: the tabs order the answer.
    expect(document.querySelectorAll(".figure-panel__head .panel-letter")).toHaveLength(0);
  });

  it("shows the api's answer as sent", () => {
    const recorded = fixture("sus_scrofa", "convert_symbol_ins");
    show("sus_scrofa", "convert_symbol_ins");
    openTab("Record");
    expand(/^The API's answer, as sent/);
    // Indented for reading, every value's text kept: nothing but the white space between values differs.
    const pre = document.querySelector("pre.raw");
    expect(JSON.parse(pre?.textContent ?? "null")).toEqual(JSON.parse(recorded.raw));
    // Nothing in the fold opens again: no switch, no "show the whole" (the citation is a sibling fold of the Record).
    const frame = pre?.closest(".expandable__frame");
    expect(frame).not.toBeNull();
    expect(frame?.querySelectorAll("[aria-pressed], [aria-expanded]")).toHaveLength(0);
  });
});

describe("The Decision tab", () => {
  it("makes the deciding criterion the one claim, with its two values; the comparison is one flat fold under it", () => {
    for (const name of [
      "convert_decided_by_annotation",
      "convert_decided_by_own_version",
      "convert_decided_by_score",
    ]) {
      const result = show("sus_scrofa", name);
      openTab(/^Decision/);
      // The sentence names the pair, the criterion and the two values it compared.
      const sentence = document.querySelector(".decision__sentence")?.textContent ?? "";
      const best = result.candidates.find((c) => c.best);
      const runner = result.candidates.find((c) => !c.best);
      const criterion = vocabulary.criteria.find((c) => c.code === result.decided_by);
      if (!best || !runner || !criterion) throw new Error("no decision");
      expect(sentence, name).toContain(` against `);
      expect(readOut(document.querySelector(".decision__sentence")), name).toContain(
        criterionValue(criterion, best).text,
      );
      // No table on the surface: one fold, "Criterion by criterion", opens it whole and flat.
      expect(document.querySelectorAll(".compare tbody tr"), name).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: /^Criterion by criterion/ }));
      const rows = [...document.querySelectorAll(".compare tbody tr.compare__row")];
      expect(rows, name).toHaveLength(vocabulary.criteria.length);
      expect(
        rows.filter((r) => r.className.includes("compare__row--decides")),
        name,
      ).toHaveLength(1);
      // Nothing opens again inside it: what the comparison and the runner-up are is said in it, flat.
      const fold = document.querySelector(".decision__compare-fold .expandable__frame");
      expect(fold?.querySelectorAll(".expandable, details, .compare__fold-button"), name).toHaveLength(0);
      expect(document.querySelector(".decision__meanings")?.textContent).toContain(
        "The runner-up is the first candidate",
      );
      cleanup();
    }
  });

  it("cuts a criterion's value after six significant digits, the whole value read out and a press away", () => {
    const result = show("sus_scrofa", "convert_decided_by_score");
    const best = result.candidates.find((c) => c.best);
    if (!best) throw new Error("no best");
    openTab(/^Decision/);
    fireEvent.click(screen.getByRole("button", { name: /^Criterion by criterion/ }));
    const cell = document.querySelector(".compare__row--decides td[data-label='Best answer']");
    expect(cell).not.toBeNull();
    const exact = criterionValue({ code: "score", meaning: null, fields: [] }, best).text;
    const shown = cell?.querySelector("[aria-hidden='true']")?.textContent ?? cell?.textContent ?? "";
    if (/\d\.\d{7,}/.test(exact)) {
      expect(shown).toContain("…");
      expect(cell?.querySelector(".visually-hidden")?.textContent).toContain(exact);
    }
  });

  it("lists every candidate flat: its values in their columns, the deciding criterion's marked, nothing opens again", () => {
    const result = show("sus_scrofa", "convert_refseq_peptide_long");
    openTab(/^Decision/);
    openCandidates();
    const table = document.querySelector("table.table--candidates");
    expect(table).toBeTruthy();
    if (!table) return;
    // Nothing inside the fold of the candidates opens again: no ranking toggle, no fold, no detail row.
    expect(table.querySelectorAll("[aria-expanded], details, .cand__detail")).toHaveLength(0);
    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((row, i) => {
      const c = result.candidates[i];
      if (!c) return;
      const cell = (label: string) => row.querySelector(`td[data-label="${label}"]`)?.textContent ?? "";
      expect(cell("Entry gene")).toBe(c.entry_gene);
      expect(cell("History steps")).toBe(String(c.history_steps));
      expect(cell("Unscored steps")).toBe(String(c.unscored_steps));
    });
    // The deciding criterion's column holds each candidate's value of it, in the words of the comparison.
    const decider = vocabulary.criteria.find((c) => c.code === result.decided_by);
    if (decider && result.decided_by !== "score") {
      const cells = [...table.querySelectorAll("tbody td.is-decided")].map((td) => readOut(td));
      expect(cells.slice(0, 3)).toEqual(result.candidates.slice(0, 3).map((c) => criterionValue(decider, c).text));
    }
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
    expect(screen.getByText(/56 to 115 \(60 values\)/)).toBeTruthy();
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
