// The API page's recipes for a whole feature list run as copied: the Python is parsed by Python (the CI's runner has
// it) and run whole against a stub of the API, the R parsed by R where it is installed; both keep a name and its
// copies in one request, retry as the API's vocabulary says and date the whole list once by a sample spread over it,
// then read every request at the dating's range (or by the default reading where the list cannot be dated).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pipelinePython, pipelineR } from "../src/lib/apiRecipes";

const BASE = "https://idtrack.example/api/v1";

function has(command: string): boolean {
  return spawnSync(command, ["--version"], { encoding: "utf8" }).status === 0;
}

/**
 * The Python recipe run whole against a stub of the API (a module `requests` of its own, and `time.sleep` recorded,
 * not slept), with no network: each path answers in turn the refusals given for it, then its answer. It prints what
 * the recipe asked (method, path, body), the waits it slept and the table it wrote.
 */
const STUB = String.raw`
import json, os, sys, types

scenario = json.loads(sys.argv[1])
recipe = sys.stdin.read()
asked, slept = [], []
ERRORS = [
    {"code": "invalid_request", "status": 400, "retryable": False, "retry_after": False},
    {"code": "request_timeout", "status": 408, "retryable": True, "retry_after": False},
    {"code": "rate_limited", "status": 429, "retryable": True, "retry_after": True},
    {"code": "internal_error", "status": 500, "retryable": True, "retry_after": False},
    {"code": "server_busy", "status": 503, "retryable": True, "retry_after": True},
]
STATUS = {e["code"]: e["status"] for e in ERRORS}


class Answer:
    def __init__(self, status, body, headers=None):
        self.status_code, self.body = status, body
        self.headers = {"Content-Type": "application/json", **(headers or {})}
        self.ok = status < 400

    def json(self):
        return self.body

    def raise_for_status(self):
        if not self.ok:
            raise RuntimeError(f"HTTP {self.status_code}")


def answer(path, body):
    if path.endswith("/vocabulary"):
        return {"errors": ERRORS}
    if path.endswith("/version"):
        return {"api_version": "9.9.9", "idtrack_version": "8.8.8"}
    if path.endswith("/limits"):
        return {"batch_max": scenario["batch_max"]}
    if path.endswith("/releases"):  # 50, 51 and 115 dated, 52 not
        dated = [(50, 2008, 7), (51, 2008, 11), (115, 2025, 9)]
        return {"releases": [{"release": r, "year": y, "month": m, "sources": []} for r, y, m in dated]}
    if path.endswith("/dating"):  # the document's DatingResponse: IDTrack's ListDate.to_dict()
        first, last = scenario["range"] if scenario["range"] else (None, None)
        sentence = scenario["sentence"]
        dating = {
            "range": {"first": first, "last": last} if first is not None else None, "assembly": None,
            "datable": scenario["datable"], "years": None, "rests_on": "symbols", "found": len(body["identifiers"]),
            "distinct": len(body["identifiers"]), "margin": None, "next_best": None, "by_kind": {},
            "changes_if_read_today": None, "differ_within_range": None, "sentence": sentence,
        }
        return {"organism": "homo_sapiens", "arguments": {}, "dating": dating}
    # Each answer carries a warning and a fact: the table keeps the warning's code alone.
    notes = [
        {"code": "places_apart", "tone": "warning", "text": "w", "genes": [], "releases": []},
        {"code": "lowest_score", "tone": "fact", "text": "f", "genes": [], "releases": []},
    ]
    results = [
        {"query_id": q, "status": "converted", "match": "exact", "route": "same_id", "change": "unchanged",
         "decided_by": None, "to_release": 115, "candidates": [{"best": True, "target": q.upper()}], "notes": notes}
        for q in body["identifiers"]
    ]
    return {"results": results}


def request(method, url, timeout=None, json=None):
    path = url.split("/api/v1", 1)[1]
    asked.append([method, path, json])
    key = path.rsplit("/", 1)[-1]
    refusals = scenario["refusals"].get(key, [])
    if refusals:
        code, wait = refusals.pop(0)
        headers = {"Retry-After": str(wait)} if wait is not None else {}
        error = {"code": code, "message": "stub", "request_id": "r"}
        return Answer(STATUS[code], {"error": error}, headers)
    return Answer(200, answer(path, json), {"Idtrack-Graph-Digest": "d1"})


sys.modules["requests"] = types.SimpleNamespace(request=request)
sys.modules["time"] = types.SimpleNamespace(sleep=slept.append)
outcome = "written"
try:
    exec(compile(recipe, "recipe", "exec"), {"__name__": "__main__"})
except Exception as refusal:
    outcome = f"stopped: {refusal}"
table = open("mapping.tsv").read() if os.path.exists("mapping.tsv") else ""
print(json.dumps({"asked": asked, "slept": slept, "table": table, "outcome": outcome}))
`;

interface Run {
  asked: [string, string, { identifiers?: string[]; from_release?: number | string } | null][];
  slept: number[];
  table: string;
  outcome: string;
}

/** The list cannot tell when it was written: no from_release is sent. */
const UNDATED = {
  range: [48, 112] as [number, number],
  datable: false,
  sentence: "cannot tell when it was written: its symbols fit every release from 48 to 112 alike (two assemblies)",
};
/** The list dates itself to two releases. */
const DATED = { range: [50, 51] as [number, number], datable: true, sentence: "written at Ensembl 50 or 51" };

function runPython(scenario: {
  batch_max: number;
  range: [number, number] | null;
  datable: boolean;
  sentence: string;
  refusals: Record<string, [string, number | null][]>;
}): Run {
  const folder = mkdtempSync(join(tmpdir(), "recipe-"));
  try {
    const out = execFileSync("python3", ["-c", STUB, JSON.stringify(scenario)], {
      input: pipelinePython(BASE),
      cwd: folder,
      encoding: "utf8",
    });
    return JSON.parse(out) as Run;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("the recipes of a whole feature list", () => {
  it("the Python recipe is Python that parses, with no line broken inside a string", () => {
    const code = pipelinePython(BASE);
    const out = execFileSync("python3", ["-c", "import ast, sys; ast.parse(sys.stdin.read()); print('ok')"], {
      input: code,
      encoding: "utf8",
    });
    expect(out.trim()).toBe("ok");
    // The escapes are the recipe's own: a newline and a tab written as Python writes them.
    expect(code).toContain('to_release {dated(targets.pop())}\\n"');
    expect(code).toContain('delimiter="\\t"');
    expect(code).not.toContain("\t");
  });

  it.runIf(has("Rscript"))(
    "the R recipe is R that parses",
    () => {
      const out = execFileSync("Rscript", ["-e", "invisible(parse(file('stdin'))); cat('ok')"], {
        input: pipelineR(BASE),
        encoding: "utf8",
      });
      expect(out.trim()).toBe("ok");
    },
    60_000,
  ); // Rscript takes seconds to start

  it("both keep a name and its copies (-1, .1, _1 appended) in one request, and ask with the server's bound", () => {
    for (const code of [pipelinePython(BASE), pipelineR(BASE)]) {
      expect(code).toContain("^(.+)([-_.])([0-9]+)$"); // idtrack.ids.NUMBERED_SUFFIX
      expect(code).toContain("batch_max");
      expect(code).toContain(BASE);
      // IDTrack's own fields a pipeline should keep beside each answer, and the arguments of 0.2.0.
      for (const column of ["match", "route", "change", "decided_by", "warnings"]) expect(code).toContain(column);
      expect(code).toContain("to_database");
      for (const old of ["final_database", "bridges", "cautions", "source-inference"]) expect(code).not.toContain(old);
      // The notes kept are those of tone warning; the dates are the API's (GET /releases).
      expect(code).toContain('"warning"');
      expect(code).toContain("/releases");
      // The list is read as it was written (its release given, or the dating's range), and the table names the graph
      // every answer came from (one digest, from the answers' own header) with both releases.
      expect(code).toContain("/dating");
      expect(code).toMatch(/from_release/);
      expect(code).toContain("Idtrack-Graph-Digest");
      expect(code).toContain("mapping.tsv");
      expect(code).toMatch(/graph %?\{?.*from_release.*to_release/);
    }
  });

  it("both date the whole list once by IDTrack's dating, and write its range and sentence in the table's first line", () => {
    for (const code of [pipelinePython(BASE), pipelineR(BASE)]) {
      // Whether the list is dated is IDTrack's `datable`; the range is sent as IDTrack writes it, never "infer" (a
      // list in several requests would be dated request by request).
      expect(code).toContain("datable");
      expect(code).toMatch(/range.*first/);
      expect(code).toContain("sentence");
      expect(code).toContain("default reading");
      expect(code).toContain("dated request by request");
      expect(code).not.toMatch(/from_release\W+"infer"/);
      expect(code).toContain("read_at");
    }
  });

  it("Python, against a stub: retries as the vocabulary says (500 once, 408, 429), a seeded spread of the list dated", () => {
    const run = runPython({
      batch_max: 2,
      ...UNDATED,
      refusals: {
        vocabulary: [["rate_limited", 3]], // before the vocabulary is read: retried as its wait names
        dating: [["request_timeout", null]], // 408: sent again at once
        batch: [["internal_error", null]], // 500 once: a few seconds, then again
      },
    });
    expect(run.outcome).toBe("written");
    // The waits slept: Retry-After's 3 s, nothing for the 408, 2 s for the 500.
    expect(run.slept).toEqual([3, 2]);
    const paths = run.asked.map(([method, path]) => `${method} ${path}`);
    expect(paths.filter((p) => p.endsWith("/dating"))).toHaveLength(2); // once, and once again after the 408
    expect(paths.filter((p) => p.endsWith("/convert/batch"))).toHaveLength(4); // 3 batches, the first twice
    // The list of 5 dated by 2 of its identifiers evenly spaced (the 0th and the 2nd), not by its first 2.
    const dating = run.asked.find(([, path]) => path.endsWith("/dating"));
    expect(dating?.[2]).toEqual({ identifiers: ["TP53", "BRCA1"] });
    // A list that cannot be dated: no from_release in any batch's body (the key left out, not sent as null).
    for (const [, path, body] of run.asked)
      if (path.endsWith("/convert/batch")) expect(Object.keys(body ?? {})).not.toContain("from_release");
    const first = run.table.split("\n")[0] ?? "";
    expect(first).toContain(
      "idtrack-web 9.9.9 at https://idtrack.example/api/v1, IDTrack 8.8.8, organism homo_sapiens",
    );
    expect(first).toContain("graph d1");
    // Read by the default reading, with the dating's sentence as IDTrack wrote it.
    expect(first).toContain(
      `from_release none, each identifier read by the default reading (dating of 2 of 5 distinct identifiers, evenly spaced: ${UNDATED.sentence})`,
    );
    // A release with the month Ensembl published it (GET /releases).
    expect(first).toMatch(/, to_release 115 \(Sep 2025\)$/);
    expect(run.table.split("\n")).toHaveLength(1 + 1 + 5 + 1); // the line, the head, a row per identifier, the end
    // IDTrack's fields of each answer, and the codes of its warnings (the facts left out).
    const [, head = "", row = ""] = run.table.split("\n");
    expect(head.split("\t")).toEqual(["query", "status", "best", "match", "route", "change", "decided_by", "warnings"]);
    expect(row.split("\t")).toEqual(["TP53", "converted", "TP53", "exact", "same_id", "unchanged", "", "places_apart"]);
  });

  it("Python, against a stub: a dated list sends its range in every request; a code the vocabulary calls final stops at once", () => {
    const dated = runPython({ batch_max: 2, ...DATED, refusals: {} });
    const batches = dated.asked.filter(([, path]) => path.endsWith("/convert/batch"));
    expect(batches).toHaveLength(3);
    for (const [, , body] of batches) expect(body?.from_release).toBe("50-51");
    expect(dated.asked.filter(([, path]) => path.endsWith("/dating"))).toHaveLength(1); // the whole list, once
    expect(dated.table.split("\n")[0]).toContain(
      `from_release 50-51 (Jul 2008 to Nov 2008, dating of 2 of 5 distinct identifiers, evenly spaced: ${DATED.sentence}), to_release 115 (Sep 2025)`,
    );
    // A range of one release is sent as that release's text; a release the table does not date is its number alone.
    const one = runPython({ batch_max: 1000, ...DATED, range: [50, 50], refusals: {} });
    for (const [, path, body] of one.asked) if (path.endsWith("/convert/batch")) expect(body?.from_release).toBe("50");
    expect(one.table).toContain(`from_release 50 (Jul 2008, dating of 5 of 5 distinct identifiers: ${DATED.sentence})`);
    const undated = runPython({ batch_max: 1000, ...DATED, range: [52, 52], refusals: {} });
    expect(undated.table).toContain(`from_release 52 (dating of 5 of 5 distinct identifiers: ${DATED.sentence})`);
    const refused = runPython({
      batch_max: 1000,
      ...DATED,
      refusals: { batch: [["invalid_request", null]] },
    });
    expect(refused.outcome).toMatch(/^stopped: invalid_request: stub/);
    expect(refused.asked.filter(([, path]) => path.endsWith("/convert/batch"))).toHaveLength(1);
    expect(refused.slept).toEqual([]);
  });

  it.runIf(has("Rscript"))(
    "the R recipe spreads its sample over the list as the Python one does",
    () => {
      const code = pipelineR(BASE);
      const line = /^ {2}sample <- .*$/m.exec(code)?.[0] ?? "";
      expect(line).toContain("floor(");
      const out = execFileSync(
        "Rscript",
        ["-e", `distinct <- sprintf("g%d", 0:2499); n <- 1000\n${line.trim()}\ncat(sample, sep = " ")`],
        { encoding: "utf8" },
      );
      const python = Array.from({ length: 1000 }, (_, i) => `g${String(Math.floor((i * 2500) / 1000))}`);
      expect(out.trim().split(" ")).toEqual(python);
    },
    60_000,
  );

  it("both retry by the vocabulary's retryable set, and leave from_release out where none is sent", () => {
    for (const code of [pipelinePython(BASE), pipelineR(BASE)]) {
      expect(code).toContain("/vocabulary");
      expect(code).toContain("retryable");
      expect(code).toContain("/version");
      expect(code).toMatch(/api_version/);
      expect(code).toMatch(/idtrack_version/);
      expect(code).toContain("evenly spaced");
      // Not a list of statuses of its own: the vocabulary's.
      expect(code).not.toContain("status_code in (429, 503)");
      expect(code).not.toContain("%in% c(429, 503)");
    }
    expect(pipelinePython(BASE)).not.toContain('"from_release": FROM_RELEASE');
  });

  it("both send a batch in halves when request_budget_exceeded comes again, a name and its copies kept together", () => {
    for (const code of [pipelinePython(BASE), pipelineR(BASE)]) {
      expect(code).toContain("request_budget_exceeded");
      expect(code).toMatch(/budget == 2/);
      expect(code).toMatch(/batches\(chunk, (\(len\(chunk\) \+ 1\) \/\/ 2|ceiling\(length\(chunk\) \/ 2\))\)/);
    }
  });

  it("keep every item idtrack can read as another's copy in that item's request, chains too (Python)", () => {
    // The recipe's own function, run on a list where the copies are far apart and the requests small.
    const code = pipelinePython(BASE);
    const start = code.indexOf("def batches(");
    const end = code.indexOf("\nanswers, graphs", start);
    const program = `import re\n${code.slice(start, end)}\nimport json, sys\nprint(json.dumps(batches(json.loads(sys.argv[1]), 2)))`;
    const list = ["TP53", "BRCA1", "EGFR", "TP53-2", "KRAS", "TP53_10", "MYC", "TP53.3", "TP53-2-1", "ALB", "X-1"];
    const out = execFileSync("python3", ["-c", program, JSON.stringify(list)], { encoding: "utf8" });
    const chunks = JSON.parse(out) as string[][];
    const tp53 = chunks.find((c) => c.includes("TP53")) ?? [];
    for (const copy of ["TP53-2", "TP53_10", "TP53.3", "TP53-2-1"]) expect(tp53, copy).toContain(copy);
    expect(chunks.flat().sort()).toEqual([...list].sort()); // every item once
    expect(chunks.find((c) => c.includes("X-1"))).not.toContain("TP53"); // no item X: X-1 is itself
  });

  it.runIf(has("Rscript"))(
    "keep every item idtrack can read as another's copy in that item's request, chains too (R)",
    () => {
      const code = pipelineR(BASE);
      const start = code.indexOf("batches <- function(");
      const end = code.indexOf("\n}\n", start) + 2;
      const list = ["TP53", "BRCA1", "EGFR", "TP53-2", "KRAS", "TP53_10", "MYC", "TP53.3", "TP53-2-1", "ALB", "X-1"];
      const program = `${code.slice(start, end)}\nfor (chunk in batches(c(${list.map((x) => JSON.stringify(x)).join(", ")}), 2)) cat(chunk, "\\n")`;
      const out = execFileSync("Rscript", ["-e", program], { encoding: "utf8" });
      const tp53 = out.split("\n").find((line) => line.split(" ").includes("TP53")) ?? "";
      for (const copy of ["TP53-2", "TP53_10", "TP53.3", "TP53-2-1"]) expect(tp53.split(" "), copy).toContain(copy);
    },
    60_000,
  );
});
