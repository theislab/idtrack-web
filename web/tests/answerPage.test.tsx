// @vitest-environment jsdom
// The page of one answer (components/answer/), drawn for every recorded answer of the api: it opens with the sentence
// that says what became of the gene, it is one flat page whose headings run in order, it hides no note of IDTrack's
// that warns, and the line at its end names the data that gave it. Then its parts one by one: what a reader takes
// along, the ways on from an answer without a gene, the gene in the other databases, a tie's genes.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAnswers } from "../src/api/client";
import type { ConversionResult } from "../src/api/types";
import { lifeOfPage } from "../src/components/answer/ends";
import { coveredBy } from "../src/lib/answer/record";
import { inDrawnOrder } from "../src/lib/answer/returned";
import { textOf } from "../src/lib/answer/said";
import { becameOf, reasonOf, weighedOf } from "../src/lib/answer/words";
import { shortDigest } from "../src/lib/convertParameters";
import { withoutId } from "../src/lib/noTarget";
import { commonName, organismName } from "../src/lib/organismNames";
import { stableId } from "../src/lib/path/steps";
import { spreadsheetDay } from "../src/lib/spreadsheetDay";
import { linesOf, show } from "./answerView";
import { conversions, description, fixture } from "./fixtures";

const HUMAN = description("homo_sapiens");
const json = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** The addresses the page asked, and what each of them is answered with, by a part of its path; the rest never
 *  settles. */
let asked: string[] = [];
let answers: Record<string, () => Response> = {};

beforeEach(() => {
  forgetAnswers();
  asked = [];
  answers = {};
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
    asked.push(url.pathname + url.search);
    const found = Object.entries(answers).find(([path]) => url.pathname.endsWith(path));
    return found ? Promise.resolve(found[1]()) : new Promise<Response>(() => undefined);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(window.navigator, "clipboard");
});

/** An answer with its genes in the order in which its page draws and names them. */
const asSaid = (result: ConversionResult) =>
  inDrawnOrder(result, lifeOfPage(result)?.lanes.map((lane) => lane.gene) ?? []);

const human = (name: string) => show(fixture("homo_sapiens", `convert_${name}`));

const all = conversions();

describe.each(all.map(({ entry }) => [`${entry.organism}/${entry.name}`, entry] as const))("%s", (_, entry) => {
  it("opens with what became of the gene, and holds all of the answer on one page", () => {
    const graph = description(entry.organism);
    const { result, parameters, container } = show(entry, { graph });
    const text = container.textContent;

    // One sentence, the page's only first heading, and the window's title after it.
    const said = textOf(
      becameOf(asSaid(result), {
        organism: commonName(graph.organism) ?? organismName(graph.organism),
        database: parameters.finalDatabase,
        fromDatabase: parameters.fromDatabase,
        inference: parameters.inference,
        latest: Math.max(...graph.releases),
      }),
    );
    expect([...container.querySelectorAll("h1")].map((h) => h.textContent)).toEqual([said]);

    // No way on is offered twice.
    const ways = [...container.querySelectorAll(".answer__ways a")].map((way) => way.getAttribute("href"));
    expect(new Set(ways).size).toBe(ways.length);

    // Flat: no tab, no switch; and nothing that a pointer alone could read.
    expect(container.querySelectorAll('[role="tab"], [role="tablist"], [role="tabpanel"]')).toHaveLength(0);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);

    // The headings go down one step at a time.
    const levels = [...container.querySelectorAll("h1, h2, h3, h4")].map((h) => Number(h.tagName.charAt(1)));
    levels.forEach((level, i) => {
      expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1);
    });

    // The drawing and the lists of what it leaves out hold every ID of the answer, as the api sent it, and no other.
    for (const more of within(container).queryAllByRole("button", { name: /^Show all [\d ]+$/ })) fireEvent.click(more);
    const best = [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
    const given = [...container.querySelectorAll(".answer-end__id, .answer-set__ids > li")]
      .filter((one) => !one.textContent.includes(" no ") && one.querySelector(".mono"))
      .map((one) => one.querySelector(".mono")?.textContent);
    if (result.no_target) expect(text).toMatch(/No |no /);
    else if (lifeOfPage(result)) expect([...new Set(given)].sort()).toEqual(best.sort());

    // The genes have one order, the drawing's where nothing ranks them, and the steps run as it does, from its top.
    const lanes = lifeOfPage(result)?.lanes.map((lane) => lane.gene) ?? [];
    const steps = [...container.querySelectorAll('[aria-label="The steps from gene to gene"] td[data-label="To"]')];
    const arrivals = steps.map((cell) => lanes.indexOf(cell.textContent));
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
    const { answer_genes: genes } = asSaid(result);
    if (result.tie) {
      const drawn = genes.map((gene) => lanes.indexOf(stableId(gene))).filter((place) => place >= 0);
      expect(drawn).toEqual([...drawn].sort((a, b) => a - b));
    } else expect(genes).toEqual(result.answer_genes);

    // Every line of what to weigh is shown: what may mislead above the drawing, another warning beside it.
    const first = container.querySelector(".answer__first")?.textContent ?? "";
    const notes = `${first}${container.querySelector(".answer__notes")?.textContent ?? ""}`;
    for (const line of weighedOf(result, undefined, coveredBy(graph))) {
      expect(text).toContain(line.lead);
      if (line.first) expect(first).toContain(line.lead);
      if (line.tone === "warning") expect(notes).toContain(line.lead);
    }

    // The line that signs it: the data it is of, and the citation.
    expect(container.querySelector("#cite")?.textContent).toContain(shortDigest(graph));

    // A mark is followed by a space, and stands at its word: what was typed aside.
    for (const line of linesOf(container)) {
      const words = line.replaceAll(result.query_id, "…");
      expect(words).not.toMatch(/[,;:.]\p{L}/u);
      expect(words).not.toMatch(/\s[,;.]|\s{2}/);
    }

    // No value in a programming language's spelling, and no dash where a value is missing.
    expect(text.replace(entry.raw, "")).not.toMatch(/\bNone\b|\bTrue\b|\bFalse\b|\bundefined\b|\bNaN\b|\[object/);
    expect(text).not.toMatch(/— →|→ —/);
  });
});

describe("what else a text could mean", () => {
  it("never lists the answer's own genes, in any recorded answer", () => {
    let listed = 0;
    const some = all.filter(({ result }) => result.other_readings.length);
    for (const { entry } of some) {
      const { result, container } = show(entry);
      const own = result.candidates.filter((c) => c.best).map((c) => stableId(c.gene));
      for (const cell of container.querySelectorAll('[aria-label="What else it could mean"] td[data-label="Gene"]')) {
        listed += 1;
        for (const gene of own) expect(cell.textContent, entry.name).not.toContain(gene);
      }
      cleanup();
    }
    expect(listed).toBeGreaterThan(3);
    // It draws every recorded answer in one test.
  }, 120_000);
});

describe("who had a name", () => {
  it("lists every gene ID that had it, the answer's own first, whatever release was asked", () => {
    let listed = 0;
    // Of a name that very many genes had, the genes are counted and not listed; a record of one gene says nothing more.
    const some = all.filter(({ result }) => (result.had_by?.genes.length ?? 0) > 1 && result.answer_genes.length);
    for (const { entry } of some) {
      const { result, container } = show(entry);
      const table = container.querySelector('[aria-label^="Who had the "]');
      if (!table) {
        cleanup();
        continue;
      }
      for (const more of within(table as HTMLElement).queryAllByRole("button", { name: /^Show all/ }))
        fireEvent.click(more);
      const genes = [...table.querySelectorAll("tbody th")].map((cell) => cell.textContent);
      const own = result.answer_genes.map(stableId);
      const isOwn = genes.map((gene) => own.some((id) => gene.includes(id)));
      expect(isOwn, entry.name).toEqual([...isOwn].sort((a, b) => Number(b) - Number(a)));
      listed += genes.length;
      cleanup();
    }
    expect(listed).toBeGreaterThan(20);
  }, 120_000);
});

describe("a tie", () => {
  it("lists every gene with what it rests on, none before another", () => {
    const { result, container } = human("became_split");
    const genes = [...container.querySelectorAll(".answer-end:not(.answer-end--aside)")];
    expect(genes).toHaveLength(result.answer_genes.length);
    const reasons = genes.map((gene) => gene.querySelector(".answer-end__reason")?.textContent);
    const rests = result.answer_genes.map((gene) => reasonOf(result, gene));
    if (new Set(rests).size > 1) expect([...reasons].sort()).toEqual([...rests].sort());
    else expect(reasons.every((reason) => reason === undefined)).toBe(true);
    expect(container.querySelector(".answer__rests")?.textContent).toMatch(/Nothing here ranks/);
  });

  it("weighs the rows about the genes the answer rests on, not those of another gene the name was read as", () => {
    const { container } = human("became_split");
    const evidence = container.querySelector('[aria-label="What the evidence says"]');
    expect(evidence?.textContent).toContain("names every gene of the tie");
    expect(evidence?.textContent).not.toContain("another gene");
  });
});

describe("the copies of a gene", () => {
  it("are counted under its ID, in a line that leads to their IDs, and not under IDs of another database", () => {
    const { container } = human("typed_separator");
    const line = screen.getByRole("link", { name: "7 copies on haplotypes, patches or Y" });
    expect(line.closest(".answer-end")?.textContent).toMatch(/^ENSG00000206503/);
    const named = container.querySelector(line.getAttribute("href") ?? "");
    expect(named?.textContent).toMatch(/^Set apart: .*, copies on patches, haplotypes, alternative loci or Y/);
    cleanup();
    human("became_many_ids");
    expect(screen.queryByRole("link", { name: /cop(y|ies) on/ })).toBeNull();
  });
});

describe("what a reader takes along", () => {
  const press = async (button: HTMLElement) => {
    fireEvent.click(button);
    await act(async () => {
      await Promise.resolve();
    });
  };

  it("is copied by a press that says so, and says so where the browser refuses it", async () => {
    const written: string[] = [];
    let refuse = false;
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (refuse) return Promise.reject(new Error("refused"));
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    const { container } = human("became_renamed");
    fireEvent.click(screen.getByRole("button", { name: /^Copy or save/ }));
    const acts = within(await screen.findByRole("dialog"));
    const line = acts.getByRole("button", { name: /^Copy as one line/ });
    await press(line);
    expect(written[0]).toContain("GNB2L1 (Ensembl 75) → RACK1 (ENSG00000204628");
    expect(line.querySelector('[role="status"]')?.textContent).toBe("Copied");
    await press(acts.getByRole("button", { name: /^Copy the link/ }));
    const address = new URL(written[1] ?? "");
    expect(Object.fromEntries(address.searchParams)).toMatchObject({ id: "GNB2L1", from: "75", to: "116" });
    expect(HUMAN.content_digest?.startsWith(address.searchParams.get("graph") ?? "?")).toBe(true);
    // The gene's ID, by the mark beside it.
    const mark = container.querySelector<HTMLElement>(".answer-end__id .copy-mark");
    if (!mark) throw new Error("no mark");
    await press(mark);
    expect(written[2]).toMatch(/^ENSG00000204628\.\d+$/);
    refuse = true;
    await press(line);
    expect(line.querySelector('[role="status"]')?.textContent).toBe("Did not work");
  });

  it("is cited in a sentence that names the release, the version and the address, with IDTrack's reference", async () => {
    answers = { "/version": () => json(fixture("homo_sapiens", "version").raw) };
    const { container } = human("became_renamed");
    fireEvent.click(screen.getByRole("button", { name: "Cite" }));
    const cite = container.querySelector(".cite");
    await waitFor(() => {
      expect(cite?.querySelectorAll(".cite__text")).toHaveLength(2);
      expect(cite?.textContent).toMatch(/With IDTrack \d+\.\d+/);
    });
    const [sentence, reference] = [...(cite?.querySelectorAll(".cite__text") ?? [])].map((q) => q.textContent);
    expect(cite?.querySelector(".cite__text i")?.textContent).toBe("Homo sapiens");
    expect(sentence).toMatch(/^With IDTrack \S+ \[ref\], we read GNB2L1 \(Homo sapiens\) at Ensembl release 75/);
    expect(sentence).toMatch(
      /traced it to release 116.*, where it corresponds to the gene RACK1, ENSG00000204628\.\d+ \(/,
    );
    expect(sentence).toContain("/convert?");
    expect(reference).toMatch(/^Inecik, K\..*\[Software\]/);
    const names = [...(cite?.querySelectorAll("button") ?? [])].map((b) => b.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("an answer without a gene", () => {
  it("offers the names one letter away that the data hold, each a conversion with the same settings", async () => {
    answers = {
      "/names-near": () =>
        json({
          organism: "homo_sapiens",
          arguments: { name: "x" },
          copy_of: null,
          names: [{ name: "TP53", last_release: 116 }],
        }),
    };
    human("not_found");
    const way = await screen.findByRole("link", { name: "TP53" });
    expect(new URL(way.getAttribute("href") ?? "", "http://page.test").searchParams.get("id")).toBe("TP53");
    expect(document.querySelector(".answer-end")).toBeNull();
    expect(screen.queryByRole("heading", { name: "In other databases" })).toBeNull();
  });

  it("offers the name that a numbered copy was made of, as a list reads it", async () => {
    answers = {
      "/names-near": () => json({ organism: "homo_sapiens", arguments: { name: "x" }, copy_of: "TP53", names: [] }),
    };
    human("not_found");
    const way = await screen.findByRole("link", { name: "Convert TP53" });
    expect(new URL(way.getAttribute("href") ?? "", "http://page.test").searchParams.get("id")).toBe("TP53");
    expect(document.body.textContent).toContain("A tool that makes repeated names unique adds a number");
    expect(document.body.textContent).not.toContain("differ by one letter");
  });

  it("of an ID whose version is not known, offers the ID without it and the versions held", () => {
    const entry = conversions().find(({ result }) => result.status === "unknown_version")?.entry;
    if (!entry) throw new Error("no recorded unknown version");
    const { result, container } = show(entry);
    const ways = [...container.querySelectorAll<HTMLAnchorElement>(".ways a")].map((a) =>
      new URL(a.href, "http://page.test").searchParams.get("id"),
    );
    expect(ways[0]).toBe(result.query_id.replace(/\.\d+$/, ""));
    expect(ways.slice(1)).toEqual([...result.known_versions].reverse().slice(0, 8));
  });

  it("reads a number as NCBI's in the database of NCBI's numbers, and leads to NCBI's record where that has no gene", () => {
    const number = conversions().find(({ entry }) => entry.name === "convert_number_other_scheme")?.entry;
    const none = conversions().find(({ entry }) => entry.name === "convert_became_no_gene")?.entry;
    if (!number || !none) throw new Error("no recorded number");
    show(number);
    const way = screen.getByRole("link", { name: "Read 1898 as an NCBI gene ID" });
    const asks = new URL(way.getAttribute("href") ?? "", "http://page.test").searchParams;
    expect([...asks.values()]).toContain(none.query["from_database"]);
    cleanup();
    show(none);
    expect(screen.queryByRole("link", { name: /as an NCBI gene ID/ })).toBeNull();
    expect(screen.getByRole("link", { name: "NCBI’s record of 1898" }).getAttribute("href")).toBe(
      "https://www.ncbi.nlm.nih.gov/gene/1898",
    );
    expect(screen.getByRole("link", { name: "Look in every database" })).toBeTruthy();
  });

  it("reads the number in a name that NCBI made of it, where the name leaves the gene open", () => {
    human("became_number_of_another");
    const way = screen.getByRole("link", { name: "Read 389458 as an NCBI gene ID" });
    const asks = new URL(way.getAttribute("href") ?? "", "http://page.test").searchParams;
    const none = conversions().find(({ entry }) => entry.name === "convert_became_no_gene")?.entry;
    expect([asks.get("id"), asks.get("from")]).toEqual(["389458", null]);
    expect([...asks.values()]).toContain(none?.query["from_database"]);
    cleanup();
    human("became_number_kept");
    expect(screen.queryByRole("link", { name: /as an NCBI gene ID/ })).toBeNull();
  });

  it("offers the other gene of a name, and the gene that a transcript is in today", () => {
    human("became_two_of_one_name");
    const other = screen.getByRole("link", { name: "Convert ENSG00000258947 (TUBB3)" });
    const asks = new URL(other.getAttribute("href") ?? "", "http://page.test").searchParams;
    expect([asks.get("id"), asks.get("from")]).toEqual(["ENSG00000258947", null]);
    cleanup();
    human("became_transcript_moved");
    const today = screen.getByRole("link", { name: "Read it at release 116" });
    expect(new URL(today.getAttribute("href") ?? "", "http://page.test").searchParams.get("from")).toBe("116");
  });

  it("says of a number that a spreadsheet keeps a day as it, and offers the names that day stands for", async () => {
    const day = fixture("homo_sapiens", "convert_typed_spreadsheet_date");
    answers = { "/convert": () => json(day.raw) };
    const not = fixture("homo_sapiens", "convert_not_found");
    show({ ...not, raw: not.raw.replaceAll("NOT_A_GENE", "43525") });
    const names = [
      ...new Set((JSON.parse(day.raw) as ConversionResult).other_readings.map((o) => `Convert ${o.graph_id}`)),
    ];
    await waitFor(() => {
      expect([...document.querySelectorAll(".ways a")].map((a) => a.textContent)).toEqual(names);
    });
    expect(document.querySelector(".ways__lead")?.textContent).toMatch(/made 1 March 2019 of a gene’s name .+ 43525/);
    expect(asked.some((url) => url.includes("identifier=1-Mar"))).toBe(true);
  });

  it("in the database asked, offers its Ensembl gene ID", () => {
    const entry = conversions().find(({ result }) => withoutId(result))?.entry;
    if (!entry) throw new Error("no recorded answer without a target");
    show(entry);
    const way = screen.getByRole("link", { name: "Convert to its Ensembl gene ID" });
    expect(new URL(way.getAttribute("href") ?? "", "http://page.test").searchParams.has("db")).toBe(false);
  });

  it("in the database asked, stands at the end of its line as what it is", () => {
    let seen = 0;
    for (const { entry, result } of conversions()) {
      if (!withoutId(result)) continue;
      const { container } = show(entry);
      expect(container.querySelector(".answer__status .status-mark--open"), entry.name).not.toBeNull();
      for (const head of container.querySelectorAll(".rule__aside")) {
        seen += 1;
        expect(head.textContent, entry.name).toBe("Ensembl gene ID");
      }
      cleanup();
    }
    expect(seen).toBeGreaterThan(5);
  });
});

describe("the day a spreadsheet keeps as a number", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("is told for five digits that are a day of this century, and not after today", () => {
    expect(spreadsheetDay("43525", now)).toEqual({ shown: "1-Mar", words: "1 March 2019" });
    expect(spreadsheetDay("36526", now)?.words).toBe("1 January 2000");
    for (const text of ["36525", "46175", "7157", "435250", "1-Mar", "43525.0"])
      expect(spreadsheetDay(text, now), text).toBeNull();
  });
});

describe("the gene in the other databases", () => {
  const found = (database: string, target: string | null, base: ConversionResult) => ({
    database,
    result: {
      ...base,
      no_target: target === null,
      answers_requested_database: target !== null,
      candidates: target === null ? [] : base.candidates.map((c) => ({ ...c, target })),
    },
  });

  it("is listed once asked: each ID, each database a way to its conversion, those without an ID named", async () => {
    const base = JSON.parse(fixture("homo_sapiens", "convert_became_renamed").raw) as ConversionResult;
    answers = {
      "/each-database": () =>
        json({
          organism: "homo_sapiens",
          arguments: {
            identifier: base.query_id,
            from_release: 75,
            to_release: 116,
            from_database: null,
            inference: true,
            evidence: false,
          },
          to_release: 116,
          conversions: [found("HGNC Symbol", "RACK1", base), found("miRBase", null, base)],
        }),
    };
    human("became_renamed");
    const way = await screen.findByRole("link", { name: "HGNC Symbol" });
    const list = way.closest(".databases");
    const address = new URL(way.getAttribute("href") ?? "", "http://page.test");
    expect(address.searchParams.get("db")).toBe("HGNC Symbol");
    expect(address.searchParams.get("from")).toBe("75");
    expect(list?.textContent).toContain("RACK1");
    fireEvent.click(screen.getByRole("button", { name: "No ID in 1 database" }));
    expect(document.querySelector(".databases__none")?.textContent).toContain("miRBase");
    // Asked once, of the release the answer is at.
    const requests = asked.filter((a) => a.includes("/each-database"));
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain("to_release=116");
  });

  it("says when it could not be asked, and asks again on a press", async () => {
    let n = 0;
    answers = {
      "/each-database": () => {
        n += 1;
        return json({ error: { code: "busy", message: "busy" } }, 503);
      },
      // It answers the rest: a question on its way holds one of the page's places.
      "/evidence-check": () => json({ rows: 1, problems: [] }),
      "/genes-around": () => json({ error: { code: "internal_error", message: "failed" } }, 500),
    };
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
    human("became_renamed");
    const again = await screen.findByRole("button", { name: "Ask again" }, { timeout: 60_000 });
    const before = n;
    fireEvent.click(again);
    await waitFor(() => {
      expect(n).toBeGreaterThan(before);
    });
  }, 70_000);
});

it("shows an identifier's format characters in its sentence, and keeps them out of the window's title", () => {
  const recordedOne = fixture("homo_sapiens", "convert_not_found");
  const result = { ...(JSON.parse(recordedOne.raw) as ConversionResult), query_id: "TP53\u202e" };
  show({ ...recordedOne, raw: JSON.stringify(result) });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("TP53⟨U+202E⟩ is not in the human data.");
  expect(document.title).not.toMatch(/\p{Cf}/u);
});
