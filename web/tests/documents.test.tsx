// Each of the site's own pages carries the day its text last changed (lib/site/dates.ts `UPDATED`), a fact of a privacy
// notice and of an accessibility statement. The test holds, beside each page's date, a hash of the text the page
// renders in both languages and, for the privacy page, for every way a server may be set (how it is reached over
// https, whether it counts visits, and before it has said): a change of the text fails here until its date is set to
// the day of the change and both are written into tests/fixtures/documents.lock.json.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrganismsProvider } from "../src/lib/organisms";
import { UPDATED } from "../src/lib/site/dates";
import { AccessibilityPage } from "../src/pages/site/AccessibilityPage";
import { LegalPage } from "../src/pages/site/LegalPage";
import { LicencesPage } from "../src/pages/site/LicencesPage";
import { PrivacyPage, type ServerFacts } from "../src/pages/site/PrivacyPage";

const LOCK = join(import.meta.dirname, "fixtures", "documents.lock.json");
const lock = JSON.parse(readFileSync(LOCK, "utf8")) as Record<
  keyof typeof UPDATED,
  { updated: string; sha256: string }
>;

/** What a page drawn to text reads of the browser, as the build's prerender gives it: an address, storage that holds
 *  nothing (scripts/prerender.ts). */
beforeEach(() => {
  const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  const listeners = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("window", {
    location: new URL("http://localhost/"),
    localStorage: storage,
    sessionStorage: storage,
    ...listeners,
  });
  vi.stubGlobal("document", { getElementById: () => null, visibilityState: "visible", ...listeners });
  return () => {
    vi.unstubAllGlobals();
  };
});

/** The text a page renders, as a reader reads it (tags and the places where a long word may part removed, white space
 *  as one space). */
function textOf(page: ReactNode): string {
  return renderToStaticMarkup(<OrganismsProvider>{page}</OrganismsProvider>)
    .replace(/<[^>]+>/g, " ")
    .replaceAll("\u00AD", "")
    .replace(/\s+/g, " ")
    .trim();
}

const SERVERS: ServerFacts[] = [
  { analytics: undefined, route: undefined },
  ...(["lets_encrypt", "institute_certificate", "behind_proxy", null] as const).flatMap((route) =>
    [null, "G-ABCDEFGHIJ"].map((analytics) => ({ analytics, route })),
  ),
];

const TEXTS: Record<keyof typeof UPDATED, () => string[]> = {
  legal: () => (["en", "de"] as const).map((lang) => textOf(<LegalPage lang={lang} />)),
  privacy: () =>
    (["en", "de"] as const).flatMap((lang) =>
      SERVERS.map((facts) => textOf(<PrivacyPage lang={lang} facts={facts} />)),
    ),
  licences: () => [textOf(<LicencesPage />)],
  accessibility: () => (["en", "de"] as const).map((lang) => textOf(<AccessibilityPage lang={lang} />)),
};

describe("the site's own pages' dates", () => {
  for (const name of Object.keys(UPDATED) as (keyof typeof UPDATED)[])
    it(`/${name}: its text is the one its date was set for`, () => {
      const sha256 = createHash("sha256").update(TEXTS[name]().join("\n")).digest("hex");
      expect(UPDATED[name], `the date of /${name} is not the one written beside its text's hash`).toBe(
        lock[name].updated,
      );
      expect(
        sha256,
        `the text of /${name} changed: set UPDATED.${name} (lib/site/dates.ts) to the day of the change, and write that day and this hash into tests/fixtures/documents.lock.json`,
      ).toBe(lock[name].sha256);
    });
});
