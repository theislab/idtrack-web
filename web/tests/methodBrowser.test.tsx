// @vitest-environment jsdom
// Method's Limits tab says what the site keeps in the browser from the privacy page's own list (lib/site/storage.ts),
// on a server that counts visits and on one that counts none.
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { STORED, storedHere } from "../src/lib/site/storage";

const server = vi.hoisted(() => ({ analytics: null as string | null }));
vi.mock("../src/lib/organisms", () => ({ useOrganisms: () => ({ version: { analytics_id: server.analytics } }) }));

const { BrowserKept } = await import("../src/pages/MethodPage");

describe("what the Method page says the browser keeps", () => {
  for (const analytics of [null, "G-TEST1234"]) {
    it(`counts the privacy page's keys (${analytics ?? "no counting"})`, () => {
      server.analytics = analytics;
      const kept = storedHere(analytics);
      const { container } = render(<BrowserKept />);
      expect(container.textContent).toContain(`keeps ${String(kept.length)} things in your browser`);
      expect(container.querySelector("a")?.getAttribute("href")).toMatch(/\/privacy#browser$/);
    });
  }
  it("keeps the answer to counting only where the server counts", () => {
    expect(storedHere(null).length).toBe(STORED.length - STORED.filter((s) => s.counting).length);
    expect(storedHere("G-TEST1234").length).toBe(STORED.length);
  });
});
