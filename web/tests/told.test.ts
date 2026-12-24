// Every sentence that the site says of a name, held against the name's record: over the recorded answers and look-ups.
// `npm run told` does the same over names drawn from a whole graph.
import { describe, expect, it } from "vitest";
import type { ConversionResult, GenesNamedResponse } from "../src/api/types";
import { textOf } from "../src/lib/answer/said";
import { becameOf } from "../src/lib/answer/words";
import { conversions, ORGANISMS, recorded, releasesResponse } from "./fixtures";
import { bearer, gift, had, result } from "./listResults";
import {
  answerHeldTo,
  apart,
  datesOf,
  miscountedOf,
  nameHeldTo,
  passageOf,
  recordOfAnswer,
  recordOfLookUp,
  tieMiscountedOf,
  type Had,
} from "./told";

const dates = datesOf(releasesResponse());
const COVERED = { began: 0, latest: 116, synonymsUntil: {} };
const answers = conversions()
  .filter(({ result }) => result.had_by !== null)
  .map(({ entry, result }) => ({ of: `${entry.organism} ${entry.name}`, organism: entry.organism, result }));
const lookUps = ORGANISMS.flatMap((organism) =>
  recorded(organism)
    .filter(({ path, status }) => path.endsWith("/genes-named") && status === 200)
    .map(({ name, query, raw }) => ({
      of: `${organism} ${name}`,
      name: String(query["name"]),
      found: JSON.parse(raw) as GenesNamedResponse,
    })),
);

const settingOf = (organism: string) => ({ organism, database: null, inference: true, latest: 116, dates });
const held = (result: ConversionResult, record: readonly Had[], organism = "homo_sapiens") =>
  answerHeldTo(result, record, settingOf(organism), COVERED);

/** An answer's record without the releases of one of its genes that `part` names. */
const without = (result: ConversionResult, id: string, part: (release: number) => boolean): Had[] =>
  recordOfAnswer(result).map((had) =>
    had.id !== id
      ? had
      : {
          ...had,
          given: had.given.map((by) => ({ ...by, releases: new Set([...by.releases].filter((at) => !part(at))) })),
        },
  );

const recordedAs = (name: string): ConversionResult => {
  const { result } = answers.find(({ of }) => of === `homo_sapiens convert_became_${name}`) ?? {};
  if (!result) throw new Error("no such answer");
  return result;
};

describe("what is said of a name", () => {
  it("is what the record of the answer bears out, and no gene with a claim to the name is left out", () => {
    const found = answers.map(({ of, organism, result }) => ({
      of,
      ...held(result, recordOfAnswer(result), organism),
    }));
    expect(found.flatMap(({ of, faults }) => faults.map((fault) => `${of}: ${fault}`))).toEqual([]);
    // The clauses are read back from the words: a new way to say it that nothing reads would hold nothing.
    expect(found.reduce((sum, { claims }) => sum + claims, 0)).toBeGreaterThan(answers.length / 2);
  });

  it("is what the look-up of the name bears out, on the page of the name", () => {
    const found = lookUps.map(({ of, name, found: up }) => ({
      of,
      ...nameHeldTo(name, up, dates, COVERED),
      rows: recordOfLookUp(name, up).length,
    }));
    expect(found.flatMap(({ of, faults }) => faults.map((fault) => `${of}: ${fault}`))).toEqual([]);
    for (const { of, claims, rows } of found) expect(claims > 0, of).toBe(rows > 0);
  });

  it("is caught where the record says otherwise", () => {
    const { result } = answers.find(({ of }) => of === "homo_sapiens convert_became_name_on_two_genes") ?? {};
    if (!result) throw new Error("no such answer");
    const [rival] = result.certainty?.rivals ?? [];
    const id = rival?.gene.replace(/\.\d+$/, "") ?? "";
    expect(held(result, recordOfAnswer(result)).faults).toEqual([]);
    expect(
      held(
        result,
        without(result, id, () => true),
      ).faults,
    ).not.toEqual([]);
    expect(
      held(
        result,
        without(result, id, (at) => at === result.read_at?.last),
      ).faults,
    ).not.toEqual([]);
  });

  it("is caught where another gene had the name at more releases than are told", () => {
    const answer = recordedAs("named_then_too");
    const wider = recordOfAnswer(answer).map((had) => ({
      ...had,
      given: had.given.map((by) => ({ ...by, releases: new Set([...by.releases, 91]) })),
    }));
    expect(held(answer, recordOfAnswer(answer)).faults).toEqual([]);
    expect(held(answer, wider).faults).toEqual([expect.stringMatching(/ENSG00000284024 had it at 91 too$/)]);
  });

  it("is caught where an answer is settled beside a gene that has the name, or had it at the release asked", () => {
    for (const name of ["named_then_too", "named_today_too"]) {
      const answer = recordedAs(name);
      const settled: ConversionResult = { ...answer, certainty: { code: "settled", because: [], rivals: [] } };
      expect(held(answer, recordOfAnswer(answer)).faults).toEqual([]);
      expect(held(settled, recordOfAnswer(answer)).faults).toEqual([expect.stringMatching(/^settled, and ENSG/)]);
    }
  });

  it("is caught where transcripts that have ended are said to be in a gene now", () => {
    const answer = recordedAs("transcripts_replaced");
    const heldAs = (kind: ConversionResult["evidence"][number]["kind"]) => {
      const evidence = answer.evidence.map((row) => (row.votes ? { ...row, kind } : row));
      return textOf(becameOf({ ...answer, evidence }, settingOf("homo_sapiens")));
    };
    expect(heldAs("transcript_history")).toBe(
      "ENSG00000182230 was retired after release 106; all 15 of its transcripts were replaced by transcripts of ENSG00000289731.",
    );
    expect(heldAs("kept_transcript")).toBe(
      "ENSG00000182230 was retired after release 106; all 15 of its transcripts are now in ENSG00000289731.",
    );
    expect(passageOf(answer, heldAs("transcript_history"))).toEqual([]);
    expect(passageOf(answer, heldAs("kept_transcript"))).toHaveLength(1);
    expect(passageOf(answer, "O15016 belonged to TRIM66 until release 103.")).toHaveLength(1);
  });

  it("is caught where gene IDs of one symbol are counted as genes", () => {
    const copies = ["ENSG2", "ENSG3", "ENSG4"].map((gene) => bearer(gene, [gift("symbol", [[50, 60]])], [`${gene}.1`]));
    const answer = result("NAME", [["ENSG1.1", "ONE"]], {
      had_by: had(bearer("ENSG1", [gift("symbol", [[61, 116]])], ["ENSG1.1"]), ...copies),
      symbols: { "ENSG1.1": "ONE", "ENSG2.1": "ONE", "ENSG3.1": "ONE", "ENSG4.1": "TWO" },
    });
    const faultsOf = (lead: string, text = "") => miscountedOf(answer, recordOfAnswer(answer), lead, text).length;
    expect(faultsOf("Also once the symbol of 3 other genes")).toBe(1);
    expect(faultsOf("Also once a name of ONE")).toBe(1);
    expect(faultsOf("Also once the symbol of TWO", "NAME was the symbol of 3 genes at releases 50 to 60.")).toBe(1);
    expect(faultsOf("Also once the symbol of TWO", "NAME was the symbol of 3 gene IDs at releases 50 to 60.")).toBe(0);
    expect(faultsOf("Also once the symbol of another gene")).toBe(0);
  });

  it("is caught where the gene IDs of a tie are", () => {
    const tie = result("NAME", [
      ["ENSG1.1", "ONE"],
      ["ENSG2.1", "ONE"],
    ]);
    expect(tieMiscountedOf(tie, ["Tie of 2 genes", "HGNC lists it as a synonym of both genes."])).toHaveLength(2);
    expect(tieMiscountedOf(tie, ["At release 60, NAME named more than one gene; they are now ONE."])).toHaveLength(1);
    expect(tieMiscountedOf(tie, ["Tie of 2 gene IDs", "HGNC lists it as a synonym of both gene IDs."])).toEqual([]);
    expect(tieMiscountedOf(tie, ["At release 60, NAME named more than one gene ID; they are now ONE."])).toEqual([]);
    expect(tieMiscountedOf({ ...tie, symbols: { "ENSG1.1": "ONE" } }, ["Tie of 2 genes"])).toEqual([]);
  });
});

describe("a row of a list", () => {
  const older = (part: "transcript" | "translation"): ConversionResult => {
    const answer = result("NM_1.1", [["ENSG1.1", "ONE"]], {
      from_databases: ["RefSeq_mRNA"],
      answer_read: ["ENSG1.1"],
      current_version: "NM_1.2",
      had_by: had(bearer("ENSG1", [{ ...gift("identifier", [[48, 116]]), of: part }], ["ENSG1.1"])),
      read_at: { first: 48, last: 48 },
      read_at_given: { first: 48, last: 48 },
    });
    return { ...answer, candidates: answer.candidates.map((one) => ({ ...one, authority: false })) };
  };
  const row = { ...older("transcript"), had_by: null };

  it("says what its data hold: an older version of an ID, where only the page knows it as a transcript's", () => {
    expect(apart(older("transcript"), row, settingOf("homo_sapiens"))).toEqual([]);
    expect(apart(older("translation"), row, settingOf("homo_sapiens"))).toEqual([]);
  });

  it("says of transcripts what it can, where only the page knows which gene had them", () => {
    const page = recordedAs("transcripts_replaced");
    const [first] = page.candidates;
    if (!first) throw new Error("no candidate");
    const rowOf = (...links: typeof first.links) => ({
      ...page,
      evidence: [],
      candidates: page.candidates.map((one) => ({ ...one, links })),
    });
    const setting = settingOf("homo_sapiens");
    expect(apart(page, rowOf("transcript_history"), setting)).toEqual([]);
    expect(apart(page, rowOf("kept_transcript", "transcript_history"), setting)).toEqual([]);
    expect(apart(page, rowOf("kept_transcript"), setting)).toHaveLength(1);
  });

  it("is caught where it says another thing than the page", () => {
    expect(apart(older("transcript"), older("translation"), settingOf("homo_sapiens"))).toHaveLength(1);
    expect(apart(older("transcript"), { ...row, current_version: "NM_1.3" }, settingOf("homo_sapiens"))).toHaveLength(
      1,
    );
  });
});
