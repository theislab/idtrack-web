// GitHub's workflow runs the checks `npm run check` runs (SETUP.md, "Checks and tests"): every check of
// scripts/check.ts is a step of .github/workflows/web.yml, so that the workflow cannot be green where the local gate
// fails; and every file a step reads is among the paths that start the workflow.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const checkScript = readFileSync(join(WEB, "scripts", "check.ts"), "utf8");
const workflow = readFileSync(join(WEB, "..", ".github", "workflows", "web.yml"), "utf8");

/** The names of the checks, in the list's order: a generated file's check and every other check by its `name`. */
const list = checkScript.slice(checkScript.indexOf("const CHECKS"), checkScript.indexOf("interface Outcome"));
const checks = [...list.matchAll(/generated\("([^"]+)"|name: "([^"]+)"/g)].map((m) => m[1] ?? m[2] ?? "");

describe("the web workflow", () => {
  it("has one step for every check of npm run check, in its order", () => {
    expect(checks.length).toBeGreaterThan(10);
    const steps = [...workflow.matchAll(/npm run check -- --only "([^"]+)"/g)].map((m) => m[1]);
    expect(steps).toEqual(checks);
  });

  it("is shown whole by SETUP.md: the table it prints there has a row for every check, in their order", () => {
    const setup = readFileSync(join(WEB, "..", "SETUP.md"), "utf8");
    const printed = /^check +result +count +time\n-.*\n((?:.+\n)+)/m.exec(setup)?.[1] ?? "";
    expect(
      printed
        .trimEnd()
        .split("\n")
        .map((row) => row.split(/ {2,}/)[0]),
    ).toEqual(checks);
  });

  it("starts on a change of every folder or file its steps read", () => {
    const lists = [...workflow.matchAll(/paths:\s*\[([^\]]*)\]/g)].map((m) => m[1] ?? "");
    expect(lists.length).toBe(2);
    for (const list of lists)
      for (const path of ["web/**", "api/**", "deploy/**", "README.md", "SETUP.md"])
        expect(list).toContain(`"${path}"`);
  });
});
