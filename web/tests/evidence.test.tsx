// @vitest-environment jsdom
// A note's bound on this server says so with the server's own number.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { LimitsResponse } from "../src/api/types";
import { BoundHere } from "../src/components/Evidence";
import docs from "../src/generated/idtrack_docs.json";
import { BOUND_BY_THE_SERVER } from "../src/lib/evidence";
import { groupedInteger } from "../src/lib/numbers";
import { readVocabulary } from "../src/lib/vocabulary";
import { LimitsContext } from "../src/lib/vocabularyContext";
import { fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
afterEach(cleanup);

it("says, for a reading not followed for its budget, the server's bound and IDTrack's own", () => {
  const limits = JSON.parse(fixture("sus_scrofa", "limits").raw) as LimitsResponse;
  for (const code of BOUND_BY_THE_SERVER) expect(vocabulary.notes.has(code), code).toBe(true);
  render(
    <LimitsContext value={limits}>
      <p>
        <BoundHere code="other_reading_not_followed" />
      </p>
      <p>
        <BoundHere code="tie" />
      </p>
    </LimitsContext>,
  );
  const [bound, other] = [...document.querySelectorAll("p")].map((p) => p.textContent);
  expect(bound).toBe(
    ` A search on this site ends at ${groupedInteger(limits.search_states)} states; the Python package, at its default of ${groupedInteger(docs.searchBudget.budget)}, follows the reading.`,
  );
  expect(other).toBe("");
});
