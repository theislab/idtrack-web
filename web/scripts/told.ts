// Whether the pages say of names what the data records of them: for each name of a file (scripts/draw_names.py of the
// repository draws them from a graph by rule), a server is asked for the answers and for the record of the name, and
// every clause of the pages' sentences is held against that record (tests/told.ts, which the unit tests share).
//
//     npm run told -- --names <file.json> [--server http://127.0.0.1:8000] [--organism homo_sapiens] [--from 48,75,93]
//
// Each name is asked without a release and at each of `--from`; as a page asks it, and as a list does, whose certainty
// and first sentence have to be the page's. Prints a table of the kinds of names, then each fault, and ends with 1 where
// there is one.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { runnerImport } from "vite";

/** An answer and a look-up as the server sends them: the reader of the sentences alone looks into them. */
interface Result {
  certainty: { code: string } | null;
}
type LookUp = Record<"matches" | "genes", unknown>;
type Dates = ReadonlyMap<number, unknown>;
interface Found {
  claims: number;
  faults: string[];
}

/** What tests/told.ts gives. */
interface Told {
  datesOf: (releases: unknown) => Dates;
  recordOfAnswer: (result: Result) => unknown;
  recordOfLookUp: (name: string, found: LookUp) => unknown;
  answerHeldTo: (result: Result, record: unknown, setting: object, covered: object) => Found;
  nameHeldTo: (name: string, found: LookUp, dates: Dates, covered: object) => Found;
  apart: (page: Result, row: Result, setting: object) => string[];
}

const { values: given } = parseArgs({
  options: {
    names: { type: "string" },
    server: { type: "string", default: "http://127.0.0.1:8000" },
    organism: { type: "string", default: "homo_sapiens" },
    from: { type: "string", default: "48,75,93" },
  },
});
if (!given.names) throw new Error("name the file of names: --names <file.json>");

const API = `${given.server}/api/v1`;
const OF_ORGANISM = `${API}/organisms/${given.organism}`;
const AT_ONCE = 60;

async function ask<T>(address: string, body?: object): Promise<T> {
  const response = await fetch(address, {
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    headers: { "content-type": "application/json" },
  });
  if (!response.ok) throw new Error(`${address}: ${String(response.status)} ${await response.text()}`);
  return (await response.json()) as T;
}

const { module: told } = await runnerImport<Told>(new URL("../tests/told.ts", import.meta.url).pathname, {
  configFile: false,
  logLevel: "error",
});
const { names: kinds } = JSON.parse(await readFile(given.names, "utf8")) as { names: Record<string, string[]> };
const released = await ask<object>(`${API}/releases`);
const { releases, synonyms_until: synonymsUntil } = await ask<{ releases: number[]; synonyms_until: object }>(
  OF_ORGANISM,
);
const [began, latest] = [Math.min(...releases), Math.max(...releases)];
const covered = { began, latest, synonymsUntil };
const dates = told.datesOf(released);
const setting = { organism: given.organism, database: null, inference: true, latest, dates };
const asked = [null, ...given.from.split(",").map(Number)];

const batch = async (identifiers: string[], from_release: number | null, whole: boolean): Promise<Result[]> => {
  const body = { identifiers, from_release, explain: true, evidence: whole };
  return (await ask<{ results: Result[] }>(`${OF_ORGANISM}/convert/batch`, body)).results;
};

let [answers, claims] = [0, 0];
const faults: string[] = [];
for (const [kind, names] of Object.entries(kinds)) {
  const codes: Record<string, number> = {};
  const before = [answers, claims, faults.length] as const;
  const lookUps = new Map<string, LookUp>();
  for (const name of names) {
    const found = await ask<LookUp>(`${OF_ORGANISM}/genes-named?name=${encodeURIComponent(name)}&fold_case=true`);
    lookUps.set(name, found);
    const said = told.nameHeldTo(name, found, dates, covered);
    claims += said.claims;
    faults.push(...said.faults.map((fault) => `${name}, its page: ${fault}`));
  }
  for (const from of asked)
    for (let i = 0; i < names.length; i += AT_ONCE) {
      const part = names.slice(i, i + AT_ONCE);
      const [page, list] = await Promise.all([batch(part, from, true), batch(part, from, false)]);
      for (const [n, name] of part.entries()) {
        const [result, row, lookUp] = [page[n], list[n], lookUps.get(name)];
        if (!result || !row || !lookUp) throw new Error(`no answer for ${name}`);
        const at = `${name}${from === null ? "" : ` at ${String(from)}`}`;
        const code = result.certainty?.code ?? "no gene";
        codes[code] = (codes[code] ?? 0) + 1;
        answers += 1;
        for (const record of [told.recordOfAnswer(result), told.recordOfLookUp(name, lookUp)]) {
          const said = told.answerHeldTo(result, record, setting, covered);
          claims += said.claims;
          faults.push(...said.faults.map((fault) => `${at}: ${fault}`));
        }
        faults.push(...told.apart(result, row, setting).map((fault) => `${at}, in a list: ${fault}`));
      }
    }
  const counted = Object.entries(codes).map(([code, count]) => `${String(count)} ${code}`);
  console.log(
    `${kind}: ${String(names.length)} names, ${String(answers - before[0])} answers (${counted.join(", ")}), ` +
      `${String(claims - before[1])} clauses, ${String(faults.length - before[2])} faults`,
  );
}
for (const fault of new Set(faults)) console.log(`  ${fault}`);
console.log(
  `${String(answers)} answers, ${String(claims)} clauses held to the record, ${String(faults.length)} faults`,
);
process.exitCode = faults.length ? 1 : 0;
