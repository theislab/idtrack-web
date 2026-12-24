// The code of a request, run: curl, Python, R and JavaScript each send the request the site describes, byte for byte,
// to a server that writes down what it was sent and answers in the API's form. What a machine does not have (requests and
// pandas for Python, httr2 for R) is left out there.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import facts from "../src/generated/docs/facts.json";
import { conversionCall, joinCall, listCall } from "../src/lib/api/calls";
import {
  codeOf,
  longListCode,
  pythonLiteral,
  readsFile,
  rLiteral,
  rName,
  shellWord,
  shortListCode,
} from "../src/lib/api/code";
import { listText, sentBody, urlOf, type ApiRequest } from "../src/lib/api/request";
import { plainConversion } from "../src/lib/convertParameters";
import { endpoints, type OpenApiDocument } from "../src/lib/openapi";
import { requestAt } from "../src/lib/ways/requests";

const DOCUMENT = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8"),
) as OpenApiDocument;
const HUMAN = "homo_sapiens";
const SHORT = ["GNB2L1", "SEPT2", "HLA-DRB1*15:01", "it's a name", "50% & more"];
const LONG = Array.from({ length: 40 }, (_, i) => `GENE${String(i)}`);

/** A request with more values of its address. */
const asked = (request: ApiRequest, values: Record<string, string>): ApiRequest => ({
  ...request,
  values: { ...request.values, ...values },
});

/** Every kind of request the site shows, with values that an address, a shell or a language must escape. */
const CALLS = {
  conversion: conversionCall(HUMAN, {
    ...plainConversion("GNB2L1"),
    fromRelease: 84,
    finalDatabase: "HGNC Symbol",
  }),
  "a conversion with every setting": conversionCall(HUMAN, {
    identifier: `it's "one" & \\ $HOME €/%41`,
    fromRelease: "74-75",
    toRelease: 100,
    finalDatabase: "Uniprot/SWISSPROT",
    fromDatabase: "EntrezGene",
    inference: false,
  }),
  "a short list": listCall(HUMAN, { identifiers: SHORT, from_release: 93, to_database: "HGNC Symbol" }),
  "a list from a file": listCall(HUMAN, { identifiers: LONG, inference: false, read_copies: false }),
  "two lists": joinCall(HUMAN, {
    a: ["GNB2L1", "it's"],
    b: ["RACK1"],
    from_release_a: 75,
    from_release_b: null,
    counts_a: [1.5, 2],
    to_database: "HGNC Symbol",
  }),
  "a name at a release": requestAt("name", 84),
  "an organism's releases": requestAt("organism", 84),
  "two lists as a table": asked(joinCall(HUMAN, { a: ["GNB2L1"], b: ["RACK1"] }), { format: "tsv" }),
  "a list as a table with its record": asked(listCall(HUMAN, { identifiers: SHORT }), {
    format: "tsv",
    provenance: "true",
  }),
  "a body that is not JSON": { ...joinCall(HUMAN, { a: ["A"], b: ["B"] }), body: { kind: "json", text: "@it's {" } },
};

/** The requests of the guide (src/docs/api.md), as its page writes them. */
const GUIDE = Object.fromEntries(
  facts.samples.map((s, i) => [`the guide's ${String(i + 1)}`, s.request as ApiRequest]),
);

/** One of them by its name. */
function call(name: string): ApiRequest {
  const found = ({ ...CALLS, ...GUIDE } as Record<string, ApiRequest | null>)[name];
  if (!found) throw new Error(name);
  return found;
}

/** What the server was sent: the last request. */
interface Sent {
  method: string;
  url: string;
  type: string | undefined;
  body: string;
}
let sent: Sent | null = null;
let server: Server;
let origin = "";
let folder = "";

/** An answer in the API's form that every program can end with. */
const ANSWER = JSON.stringify({
  status: "converted",
  candidates: [{ target: "RACK1", best: true }],
  dating: { sentence: "was written at releases 83 to 100" },
  read_at: "83-100",
  join: { methods_sentence: "Joined.", table: [{ class: "restored" }] },
  genes: [{ gene: "ENSG00000204628", genes: [{ symbol: "RACK1" }] }],
  releases: [{ release: 84, genes_active: 66867 }],
});
const TABLE = "query\tstatus\ttarget\nGNB2L1\tconverted\tRACK1\n";
/** What a table begins with where it says how it was made: lines with tabs, quotes and commas of their own. */
const RECORD =
  '# IDTrack\n# options {"a": null, "b": [1, 2]}\n# written 2026-12-24T04:47:34Z\n# cite Inecik, K. (2026)\n';
let refuse = false;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "api-code-"));
  writeFileSync(join(folder, "genes.txt"), `${listText(LONG)}\n`);
  server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const body = Buffer.concat(parts).toString("utf8");
      sent = { method: request.method ?? "", url: request.url ?? "", type: request.headers["content-type"], body };
      if (refuse) {
        response.writeHead(400, { "content-type": "application/json" });
        response.end('{"error":{"code":"unknown_release","message":"2018 is a year."}}');
        return;
      }
      // A list sent as text is answered as a table where it is converted, as JSON where it is dated.
      const values = new URL(sent.url, origin).searchParams;
      const table =
        values.get("format") === "tsv" ||
        (sent.type?.startsWith("text/plain") === true && sent.url.includes("/convert/batch"));
      const record = sent.url.includes("/join") || values.get("provenance") === "true" ? RECORD : "";
      response.writeHead(200, { "content-type": table ? "text/tab-separated-values" : "application/json" });
      response.end(table ? record + TABLE : ANSWER);
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(() => {
  server.close();
  rmSync(folder, { recursive: true, force: true });
});

function has(command: string, ...args: string[]): boolean {
  return spawnSync(command, args, { stdio: "ignore" }).status === 0;
}
const PYTHON = process.env["IDTRACK_WEB_TEST_PYTHON"] ?? "python3";
const RSCRIPT = process.env["IDTRACK_WEB_TEST_RSCRIPT"] ?? "Rscript";
/** How each language's code is run, and whether it can be here. */
const RUNS: Record<string, { file: string; command: string; here: boolean }> = {
  curl: { file: "request.sh", command: "bash", here: has("curl", "--version") },
  python: { file: "request.py", command: PYTHON, here: has(PYTHON, "-c", "import requests, pandas") },
  r: { file: "request.R", command: RSCRIPT, here: has(RSCRIPT, "-e", "library(httr2)") },
  javascript: { file: "request.mjs", command: process.execPath, here: true },
};

function run(key: string, code: string): Promise<{ failed: boolean; out: string }> {
  const how = RUNS[key];
  if (!how) throw new Error(key);
  const path = join(folder, how.file);
  writeFileSync(path, code);
  return new Promise((done) => {
    execFile(how.command, [path], { cwd: folder, encoding: "utf8" }, (error, stdout, stderr) => {
      done({ failed: error !== null, out: stdout + stderr });
    });
  });
}

describe.each(["curl", "python", "r", "javascript"])("the code in %s", (key) => {
  const codeIn = (request: ApiRequest) => codeOf(origin, request).find((c) => c.key === key)?.text ?? "";

  it.runIf(RUNS[key]?.here)(
    "sends the request it is written for, and ends",
    async () => {
      for (const name of [...Object.keys(CALLS), ...Object.keys(GUIDE)]) {
        const request = call(name);
        if (request.body?.kind === "list")
          writeFileSync(join(folder, "genes.txt"), `${listText(request.body.names)}\n`);
        sent = null;
        const { failed, out } = await run(key, codeIn(request));
        expect(failed, `${name}: ${out}`).toBe(false);
        if (name.includes("as a table") && (key === "python" || key === "r"))
          expect(out, name).toMatch(/query +status +target\s+\d +GNB2L1 +converted +RACK1/);
        const made = sent as Sent | null;
        const asked = new URL(urlOf(origin, request));
        const came = new URL(made?.url ?? "", origin);
        expect(made?.method, name).toBe(request.method);
        expect(decodeURIComponent(came.pathname), name).toBe(decodeURIComponent(asked.pathname));
        expect([...came.searchParams], name).toEqual([...asked.searchParams]);
        const body = sentBody(request);
        if (!body) {
          expect(made?.body, name).toBe("");
          continue;
        }
        expect(made?.type, name).toMatch(new RegExp(`^${body.type}`));
        if (request.body?.kind === "list")
          expect((made?.body ?? "").trimEnd().split("\n"), name).toEqual(request.body.names);
        else if (name.startsWith("a body")) expect(made?.body, name).toBe(body.text);
        else expect(JSON.parse(made?.body ?? ""), name).toEqual(JSON.parse(body.text));
      }
    },
    90_000,
  );

  it.runIf(RUNS[key]?.here)(
    "stops where the API refuses, in the API's words",
    async () => {
      refuse = true;
      try {
        const { failed, out } = await run(key, codeIn(call("conversion")));
        expect(out).toContain("2018 is a year.");
        expect(failed).toBe(key !== "curl");
        const list = await run(key, codeIn(call("a list from a file")));
        expect(list.failed).toBe(true);
      } finally {
        refuse = false;
      }
    },
    60_000,
  );

  // An address can be written by anybody, and its code is pasted into a shell: no value of it may become code.
  it.runIf(RUNS[key]?.here)(
    "runs nothing of a value that is written like code",
    async () => {
      const values = [
        "$(touch PWNED)",
        "`touch PWNED`",
        "'; touch PWNED; '",
        `"; touch PWNED; "`,
        "a\ntouch PWNED\n",
        "@/etc/hostname",
        "\\",
        `"); import os; os.system("touch PWNED"); ("`,
        `'); file.create('PWNED'); ('`,
        `"); file.create("PWNED"); ("`,
        "`); file.create('PWNED'); (`",
        `"); (await import("node:fs")).writeFileSync("PWNED", ""); ("`,
        "${(await import('node:fs')).writeFileSync('PWNED', '')}",
        "{__import__('os').system('touch PWNED')}",
      ];
      const holds = async (request: ApiRequest) => {
        sent = null;
        await run(key, codeIn(request));
        expect(existsSync(join(folder, "PWNED")), codeIn(request)).toBe(false);
        return sent as Sent | null;
      };
      for (const value of values) {
        const asked = conversionCall(value, { ...plainConversion("TP53"), finalDatabase: value });
        if (!asked) throw new Error(value);
        const made = await holds({ ...asked, values: { ...asked.values, identifier: value } });
        const came = new URL(made?.url ?? "", origin);
        expect(came.searchParams.get("identifier"), value).toBe(value);
        expect(came.searchParams.get("to_database"), value).toBe(value);
      }
      const names = values.flatMap((value) => value.split("\n")).filter((name) => name !== "");
      for (let from = 0; from < names.length; from += 2) {
        const some = names.slice(from, from + 2);
        const list = await holds(listCall(HUMAN, { identifiers: some, to_database: some[0] ?? "" }));
        expect(list?.body.trimEnd().split("\n")).toEqual(some);
      }
      const joined = await holds(joinCall(HUMAN, { a: values, b: values, to_database: values[0] ?? "" }));
      expect(JSON.parse(joined?.body ?? "null")).toMatchObject({ a: values, b: values });
    },
    120_000,
  );

  it("stays inside the frame the guide gives it, but for an address", () => {
    for (const name of ["conversion", "a short list", ...Object.keys(GUIDE)])
      for (const line of codeOf("https://idtrack.app", call(name))
        .find((c) => c.key === key)
        ?.text.split("\n") ?? [])
        if (!line.includes("https://")) expect(line.length, `${name}: ${line}`).toBeLessThanOrEqual(77);
  });
});

describe("a call of a page", () => {
  it("is an endpoint of the document, with its parameters", () => {
    const known = new Map(endpoints(DOCUMENT).map((e) => [e.operationId, e]));
    for (const name of Object.keys(CALLS)) {
      const made = call(name);
      const endpoint = known.get(made.operation);
      expect(endpoint?.key, name).toBe(`${made.method} ${made.path}`);
      const taken = endpoint?.parameters.map((p) => p.name) ?? [];
      for (const value of Object.keys(made.values)) expect(taken, name).toContain(value);
      for (const p of endpoint?.parameters.filter((q) => q.required) ?? [])
        expect(made.values[p.name], `${name}: ${p.name}`).toBeTruthy();
    }
  });

  it("leaves what is not given to the API, and asks nothing where the page asks nothing", () => {
    expect(conversionCall(HUMAN, plainConversion(""))).toBeNull();
    expect(conversionCall(HUMAN, { ...plainConversion("TP53"), fromRelease: "soon" })).toBeNull();
    // Null is a choice of its own for a joined list's release (read as today), whose default is another.
    expect(JSON.parse(sentBody(call("two lists"))?.text ?? "")).toEqual({
      a: ["GNB2L1", "it's"],
      b: ["RACK1"],
      from_release_a: 75,
      from_release_b: null,
      counts_a: [1.5, 2],
      to_database: "HGNC Symbol",
    });
  });

  it("writes a short list out and reads a longer one from its file", () => {
    expect(readsFile(call("a short list"))).toBe(false);
    expect(readsFile(call("a list from a file"))).toBe(true);
  });

  it.runIf(has("curl", "--version"))(
    "runs nothing of an option of the programs that is written like code",
    async () => {
      for (const value of ["$(touch PWNED)", "`touch PWNED`", "'; touch PWNED; '", '"; touch PWNED; "']) {
        const made = longListCode(origin, listCall(HUMAN, { identifiers: LONG, to_database: value }));
        await run("curl", made.find((c) => c.key === "python")?.text ?? "");
        expect(existsSync(join(folder, "PWNED")), value).toBe(false);
      }
    },
  );

  it("names the programs' options for a list longer than a request", () => {
    const made = longListCode("https://idtrack.app", call("a list from a file"));
    expect(made.map((c) => c.text)).toEqual([
      [
        "curl -sSfO https://idtrack.app/clients/idtrack_list.py",
        "python3 idtrack_list.py genes.txt converted.tsv \\",
        "  --from-release none \\",
        "  --no-inference",
      ].join("\n"),
      [
        'download.file("https://idtrack.app/clients/idtrack_list.R", "idtrack_list.R")',
        'source("idtrack_list.R")  # needs httr2 and jsonlite',
        "table <- convert_list(",
        '  lines_of("genes.txt"),',
        "  from_release = NULL,",
        "  inference = FALSE",
        ")",
      ].join("\n"),
    ]);
  });
});

describe("a list that one request takes", () => {
  const inR = (request: ApiRequest) =>
    shortListCode("https://idtrack.app", request)
      .find((c) => c.key === "r")
      ?.text.split("\n") ?? [];
  it("is one call in R, with its names written out or read from their file", () => {
    const few = listCall(HUMAN, { identifiers: ["TP53", 'A"B'], from_release: 75, to_database: "HGNC Symbol" });
    expect(inR(few)).toEqual([
      'download.file("https://idtrack.app/clients/idtrack_list.R", "idtrack_list.R")',
      'source("idtrack_list.R")  # needs httr2 and jsonlite',
      "table <- convert_list(",
      '  c("TP53", "A\\"B"),',
      "  from_release = 75,",
      '  to_database = "HGNC Symbol"',
      ")",
    ]);
    expect(inR(listCall(HUMAN, { identifiers: LONG }))[3]).toMatch(/^ {2}\w+\("genes\.txt"\),$/);
    const others = (made: ReturnType<typeof codeOf>) => made.filter((c) => c.key !== "r");
    expect(others(shortListCode(origin, few))).toEqual(others(codeOf(origin, few)));
  });
});

describe("values in a language", () => {
  it("JSON as Python and R write it", () => {
    expect(pythonLiteral({ a: null, b: true, c: [1, "x"] })).toBe('{"a": None, "b": True, "c": [1, "x"]}');
    expect(rLiteral({ a: null, b: false, c: [1, "x"] })).toBe('list(a = NA, b = FALSE, c = list(1, "x"))');
    expect(rLiteral({ "from-x": 1 })).toBe("list(`from-x` = 1)");
  });

  it("a word for a shell, bare or quoted", () => {
    expect(shellWord("ENSG00000141510.20")).toBe("ENSG00000141510.20");
    expect(shellWord("it's $HOME")).toBe(`'it'\\''s $HOME'`);
  });

  const hostile = ["a` = file.create('PWNED'), `b", "back\\slash", "new\nline", "tab\there", "plain_name", "1st"];

  it("a name in R, which cannot close itself and become code", () => {
    expect(rName("plain_name")).toBe("plain_name");
    expect(rName("a` = x, `b")).toBe("`a\\` = x, \\`b`");
    for (const name of hostile) {
      const written = rName(name);
      const inner = written.startsWith("`") ? written.slice(1, -1) : written;
      expect(inner.replace(/\\\\/g, "").replace(/\\`/g, "")).not.toContain("`");
      expect(written).not.toContain("\n");
    }
  });

  it.runIf(has(RSCRIPT, "--version"))(
    "a name read back in R as it was given",
    () => {
      for (const name of hostile) {
        const made = spawnSync(RSCRIPT, ["-e", `cat(names(list(${rName(name)} = 1)), sep = "")`], { encoding: "utf8" });
        expect(made.stdout).toBe(name);
      }
    },
    60_000,
  );
});
