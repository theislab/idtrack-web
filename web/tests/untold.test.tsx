// @vitest-environment jsdom
// An answer that lacks a part of what the api adds to IDTrack's own (`not_added`): every recorded answer, with each part
// put away in turn, and all of them. Such an answer looks like one that has nothing to say, so no sentence of it may say
// a "no" that the whole answer does not say, nor what only the missing part could prove; and its page says what could
// not be told, and asks again.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, forgetAnswers } from "../src/api/client";
import type { ConversionResult } from "../src/api/types";
import { methodsWords } from "../src/lib/answer/methods";
import { coveredBy } from "../src/lib/answer/record";
import { textOf } from "../src/lib/answer/said";
import { notebookLine } from "../src/lib/answer/take";
import { isUnchecked, isUntold, untoldWords, type Part } from "../src/lib/answer/untold";
import { adviceOf, becameOf, howOf, statusOf, sureOf, weighedOf, type AnswerSetting } from "../src/lib/answer/words";
import { answeredOf, isNoted, isToDecide } from "../src/lib/list/outcome";
import { happened, nowOf } from "../src/lib/list/words";
import { toldStatus } from "../src/lib/noTarget";
import { show } from "./answerView";
import { conversions, description, fixture, releasesResponse, type Recorded } from "./fixtures";
import { datesOf, nameOfAnswerHeldTo, recordOfAnswer } from "./told";
import { PARTS, without } from "./untold";

const DATES = datesOf(releasesResponse());
const RUN = { chosen: {}, ask: { from: null, to: null, database: null, source: null, inference: true }, to: 116 };
const settingOf = ({ organism, query }: Recorded): AnswerSetting => ({
  database: typeof query["to_database"] === "string" ? query["to_database"] : null,
  latest: Math.max(...description(organism).releases),
});

/** What an answer, and its row in a list, say. */
function saidOf(entry: Recorded, result: ConversionResult): string[] {
  const setting = settingOf(entry);
  const covered = coveredBy(description(entry.organism));
  const row = answeredOf(result, covered);
  const now = nowOf(row, RUN);
  return [
    statusOf(result, setting),
    ...[becameOf, howOf, adviceOf].map((words) => textOf(words(result, setting) ?? [])),
    textOf(sureOf(result) ?? []),
    ...weighedOf(result, DATES, covered).map(({ lead, text }) => `${lead}. ${textOf(text)}`),
    happened(row, RUN),
    "words" in now ? now.words : (now.note ?? ""),
  ].filter(Boolean);
}

/** The clauses of some sentences, with every gene alike, and gene IDs as genes: a gene whose symbol is not told is the
 *  same gene, and genes whose symbols are not told are counted as gene IDs. */
const clausesOf = (said: readonly string[]): string[] =>
  said
    .flatMap((words) => words.split(/[.;:] | · |, but not at /))
    .map((clause) =>
      clause
        .replace(/\S+ \(ENS\w+\)|\bENS\w+\d(\.\d+)?/g, "#")
        .replace(/gene IDs?\b/g, (ids) => ids.replace(" ID", ""))
        .replace(/\.$/, "")
        .toLowerCase(),
    );

/** What can be untrue of an answer that lacks a part: a "no" of any kind; and that a gene has the symbol now, that it
 *  lies outside the reference sequence or is the copy on Y, and that the answer stands. */
const A_CLAIM =
  /\b(no|not|none|never|only|alone|without|nothing|neither)\b|\bis now (?!#)|outside the reference|on y\b|^converted$/;

/** Such clauses that an answer without some parts can say, by what is left of it: what could not be told, and what
 *  IDTrack's own answer says, of which the whole answer says more. */
const canSay = (result: ConversionResult): RegExp[] => [
  /could not be told|^how sure is not known$|^(its name is|the names are) not known$|^(a fault of the server kept|the answer itself is whole)/,
  /^ensembl links .* to no gene of release \d+$|^idtrack found no inferred link either$/,
  /^the gene of \S+ has no .* id at release \d+$/,
  /^no later release (links|gives) \S+ to a gene, so it was read there$/,
  /^hgnc:11998 is not in the( human)? data$|^not found$/,
  /^keep them all, or choose by something you know and this data does not$|^never take the first$/,
  ...(isUntold(result, "symbols") ? [] : [/(no|without an) official symbol$/]),
  ...(isUntold(result, "y_copies") ? [] : [/outside the reference sequence$/]),
];

const everyAnswer = conversions().map(({ entry, result }) => ({
  entry,
  result,
  whole: new Set(clausesOf(saidOf(entry, result))),
}));
const CASES: [string, readonly Part[]][] = [...PARTS.map((part): [string, Part[]] => [part, [part]]), ["all", PARTS]];

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  forgetAnswers();
});

describe.each(CASES)("an answer without %s", (name, parts) => {
  it("says no “no” that the whole answer does not, and claims nothing that is not proven", () => {
    const wrong = everyAnswer.flatMap(({ entry, result, whole }) => {
      const partial = without(result, parts);
      const can = canSay(partial);
      return clausesOf(saidOf(entry, partial))
        .filter((clause) => A_CLAIM.test(clause) && !whole.has(clause) && !can.some((own) => own.test(clause)))
        .map((clause) => `${entry.organism}/${entry.name}: ${clause}`);
    });
    expect(wrong).toEqual([]);
  });

  it("says of its name what the whole answer knows of it", () => {
    let claims = 0;
    const wrong = everyAnswer.flatMap(({ entry, result }) => {
      const record = recordOfAnswer(result);
      if (!record.length) return [];
      const covered = coveredBy(description(entry.organism));
      const held = { record, symbols: result.symbols };
      const found = nameOfAnswerHeldTo(without(result, parts), held, { ...settingOf(entry), dates: DATES }, covered);
      claims += found.claims;
      return found.faults.map((fault) => `${entry.organism}/${entry.name}: ${fault}`);
    });
    expect(wrong).toEqual([]);
    expect(claims).toBeGreaterThan(50);
  });

  it("is neither settled nor left to decide where one gene came back and nothing tells if another can be meant", () => {
    for (const { entry, result } of everyAnswer) {
      const partial = without(result, parts);
      const row = answeredOf(partial);
      const untold = untoldWords(partial);
      if (isUnchecked(partial)) {
        expect(statusOf(partial, settingOf(entry)), entry.name).toMatch(/, certainty unknown$|^Found, no /);
        expect(untold, entry.name).toMatch(/whether another gene can be meant/i);
        expect([isNoted(row, {}), isToDecide(row, {})], entry.name).toEqual([false, false]);
      }
      // A tie is counted alike by the page and by a row, whatever could be told of its genes.
      if (partial.answer_genes.length > 1 && toldStatus(partial) === "tie") {
        const status = statusOf(partial, settingOf(entry))
          .replace(/^Tie/, "tie")
          .replace(/copies$/, "gene IDs");
        expect(happened(row, RUN), entry.name).toContain(status);
      }
    }
  });

  it("has a page that stands, with one line of what could not be told", () => {
    // Every page takes a while to draw: each part is put away from some of the answers, and all of them from others.
    const turn = CASES.findIndex(([one]) => one === name);
    for (const { entry, result } of everyAnswer.filter((_, i) => i % CASES.length === turn)) {
      const partial = without(result, parts);
      const { container } = show(entry, { result: partial });
      const text = container.textContent;
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      const untold = untoldWords(partial);
      expect(text.split("could not be told").length - 1, entry.name).toBe(untold ? 1 : 0);
      if (untold) expect(container.querySelector(".answer__first")?.textContent).toContain(`${untold} Ask again`);
      // Every gene of the answer is on the page, and none of them is drawn as a gene without a symbol.
      for (const gene of partial.answer_genes) expect(text, entry.name).toContain(gene);
      cleanup();
    }
  });
});

describe("an answer without how sure it is", () => {
  const entry = fixture("homo_sapiens", "convert_became_renamed");
  const partial = without(JSON.parse(entry.raw) as ConversionResult, ["certainty"]);

  it("asks again on a press", () => {
    const again = vi.fn();
    show(entry, { result: partial, onAgain: again });
    fireEvent.click(screen.getByRole("button", { name: "Ask again" }));
    expect(again).toHaveBeenCalledOnce();
  });

  it("is told so in what a reader takes along", () => {
    const graph = description("homo_sapiens");
    const parameters = {
      identifier: partial.query_id,
      fromRelease: 75,
      toRelease: null,
      finalDatabase: null,
      fromDatabase: null,
      inference: true,
    };
    const taken = {
      result: partial,
      description: graph,
      parameters,
      version: null,
      received: new Date(),
      origin: "https://idtrack.test",
    };
    expect(notebookLine(taken)).toContain("whether another gene can be meant was not checked");
    expect(methodsWords(partial, graph, settingOf(entry), DATES)).toContain(
      "Whether it can mean another gene was not checked.",
    );
  });

  it("is not held: the same is asked anew", async () => {
    const sent = [partial, partial];
    const fetched = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify(sent.shift()), { headers: { "content-type": "application/json" } })),
    );
    vi.stubGlobal("fetch", fetched);
    await api.convert("homo_sapiens", { identifier: "GNB2L1" });
    await api.convert("homo_sapiens", { identifier: "GNB2L1" });
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});
