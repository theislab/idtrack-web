// A gene without an ID in the database asked: no page, no copy and no file gives its gene ID as an ID of that database
// (lib/noTarget.ts), whichever status IDTrack gives the answer.
import { describe, expect, it } from "vitest";
import type { ConversionResult, GraphDescription, VersionResponse } from "../src/api/types";
import { returnedBy } from "../src/lib/answer/returned";
import { notebookLine } from "../src/lib/answer/take";
import { databaseIdWords } from "../src/lib/databases";
import { textOf } from "../src/lib/answer/said";
import { becameOf, statusOf } from "../src/lib/answer/words";
import { lifeOfAnswer } from "../src/lib/life/model";
import { answersText, columnsOf, columnText } from "../src/lib/list/export";
import { answeredOf } from "../src/lib/list/outcome";
import type { ListRun } from "../src/lib/list/run";
import { toldStatus, withoutId } from "../src/lib/noTarget";
import { conversions, fixture } from "./fixtures";

const without = conversions().filter(({ result }) => withoutId(result));
const asked = ({ query }: { query: Record<string, unknown> }) => String(query["to_database"]);
const version = JSON.parse(fixture("homo_sapiens", "version").raw) as VersionResponse;

/** The list of one name that has this answer. */
const listOf = (result: ConversionResult, database: string) => ({
  run: {
    id: "x",
    organism: "homo_sapiens",
    list: { name: "one.txt", identifiers: [result.query_id], table: null, lines: null },
    ask: { from: null, to: null, database, source: null, inference: true },
    date: null,
    state: "done",
    answers: new Map([[result.query_id, answeredOf(result)]]),
    requests: [],
    to: result.to_release,
    at: "2026-12-23T08:00:00Z",
    chosen: {},
    more: [],
    shown: null,
  } as unknown as ListRun,
  description: {
    organism: "homo_sapiens",
    snapshot_release: 116,
    content_digest: "abc",
  } as unknown as GraphDescription,
  version: null,
  site: "https://site.test",
  now: new Date("2026-12-23T09:00:00Z"),
});

describe("a gene without an ID in the database asked", () => {
  it("is recorded both as IDTrack's `no_target` and, read at a range of releases, as its tie", () => {
    expect(new Set(without.map(({ result }) => result.status))).toEqual(new Set(["no_target", "tie"]));
    for (const { entry, result } of without) {
      expect(result.final_database, entry.name).toBe("ensembl_gene");
      expect(asked(entry), entry.name).not.toBe("undefined");
    }
  });

  it.each(without.map(({ entry, result }) => [entry.name, asked(entry), result] as const))(
    "stands nowhere as an ID there: %s",
    (_name, database, result) => {
      const setting = { database, organism: "human", latest: 116 };
      expect(toldStatus(result)).toBe("no_target");
      expect(statusOf(result, setting)).toMatch(/^Found, no /);
      expect(textOf(becameOf(result, setting))).toContain(` no ${databaseIdWords(database)} at `);

      const parameters = {
        identifier: result.query_id,
        fromRelease: null,
        toRelease: null,
        finalDatabase: database,
        fromDatabase: null,
        inference: true,
      };
      const description = { organism: "homo_sapiens", content_digest: "abc" } as unknown as GraphDescription;
      const line = notebookLine({ result, description, parameters, version, received: new Date(), origin: "" });
      expect(line.split(", Ensembl ")[0]).toMatch(/ → no /);

      // At the ends of the lines stand the genes themselves, and no ID of another database.
      expect(returnedBy(result)).toEqual(result.answer_genes.map((gene) => ({ gene, ids: [], none: false })));

      expect(lifeOfAnswer(result)?.entries ?? 0).toBe(0);

      const list = listOf(result, database);
      // The genes of a tie are parted by a semicolon, so that each has its place.
      expect(columnText(list.run, "ids").replaceAll(";", "").trim()).toBe("");
      const place = columnsOf(list).findIndex((column) => column.name === "target");
      const [cells] = answersText(list)
        .trimEnd()
        .split("\n")
        .slice(-1)
        .map((row) => row.split("\t"));
      expect(place).toBeGreaterThan(0);
      expect(cells?.[place]?.replaceAll(";", "")).toBe("");
    },
  );
});
