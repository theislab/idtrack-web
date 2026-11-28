// @vitest-environment jsdom
// Counting visits (lib/analytics.ts, components/shell/Consent.tsx): Google is told only a page's path and its name and
// as a referrer only another site's origin, before its tag loads and at every change of page; the gate in front of the
// browser's ways of sending lets only the site's own marked page views leave, written by the site, and nothing once
// consent is withdrawn; its cookies stay on this host; a consent withdrawn in any tab stops the tag, and a page that
// never counted touches no cookie. The notice is a
// bar whose two answers weigh the same, that reserves its height, lets Escape leave it and hands the focus on.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Analytics from "../src/lib/analytics";

vi.mock("../src/lib/organisms", () => ({ useOrganisms: () => ({ version: { analytics_id: "G-TEST1234" } }) }));

/** The module afresh (its tag not started, its choice not read), as a newly opened page has it. */
async function fresh(): Promise<typeof Analytics> {
  vi.resetModules();
  return import("../src/lib/analytics");
}

/** Google's switch that stops the tag of the test's id (a property of the window named after the id). */
const FLAG = "ga-disable-G-TEST1234";

const layer = () => (window.dataLayer ?? []).map((a): unknown[] => Array.from(a as ArrayLike<unknown>));

function clearCookies(): void {
  for (const pair of document.cookie.split(";")) {
    const name = pair.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

beforeEach(() => {
  delete window.dataLayer;
  Reflect.deleteProperty(window, FLAG);
  for (const s of document.head.querySelectorAll("script")) s.remove();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  clearCookies();
  document.documentElement.style.removeProperty("--consent-h");
  window.history.replaceState(null, "", "/");
});

describe("what Google is told", () => {
  it("loads the tag once, configured with the page's path and name, host-only cookies, signals and ads off", async () => {
    const { startAnalytics } = await fresh();
    document.title = "TP53 → ENSG00000141510.20 · Convert · IDTrack";
    startAnalytics("G-TEST1234", "/convert");
    startAnalytics("G-TEST1234", "/convert");
    const scripts = [...document.head.querySelectorAll("script")].filter((s) => s.src.includes("googletagmanager"));
    expect(scripts.map((s) => s.src)).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-TEST1234"]);
    const fields = {
      page_location: `${window.location.origin}/convert`,
      page_title: "Convert · IDTrack",
      page_referrer: "",
    };
    const calls = layer();
    // The fields are set before the tag is configured, so that its first hit already carries them.
    expect(calls.map((a) => a[0])).toEqual(["js", "set", "config"]);
    expect(calls[1]?.[1]).toEqual(fields);
    expect(calls[2]?.[2]).toEqual({
      ...fields,
      send_page_view: false,
      cookie_domain: "none",
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    expect(JSON.stringify(calls)).not.toContain("TP53");
  });

  it("sets the page's fields again before it counts each page, whatever the tab's title", async () => {
    const { countPage, startAnalytics } = await fresh();
    startAnalytics("G-TEST1234", "/convert");
    document.title = "Q304W3 → ENSSSCG00000052950.1 · Convert · IDTrack";
    countPage("/convert");
    countPage("/organisms/sus_scrofa");
    const after = layer().slice(3);
    expect(after.map((a) => (a[0] === "event" ? `event ${String(a[1])}` : String(a[0])))).toEqual([
      "set",
      "event page_view",
      "set",
      "event page_view",
    ]);
    expect(after[1]?.[2]).toEqual({
      page_location: `${window.location.origin}/convert`,
      page_title: "Convert · IDTrack",
      page_referrer: "",
      idtrack_view: "1",
    });
    expect(after[2]?.[1]).toMatchObject({ page_location: `${window.location.origin}/organisms/sus_scrofa` });
    expect(after[3]?.[2]).toMatchObject({ page_title: "Sus scrofa · IDTrack" });
    expect(JSON.stringify(after)).not.toContain("Q304W3");
  });

  it("names a page by its route alone, an organism's by its name, never by what the address asks", async () => {
    const { pageNameOf } = await import("../src/lib/title");
    expect(pageNameOf("/convert")).toBe("Convert");
    expect(pageNameOf("/organisms/homo_sapiens")).toBe("Homo sapiens");
    expect(pageNameOf("/organisms/<script>")).toBe("An unknown graph");
    // A name that is no production name is written as it was typed, never made to look like one.
    expect(pageNameOf("/organisms/nope")).toBe("nope");
    expect(pageNameOf("/organisms/PIG")).toBe("PIG");
  });

  it("counts an address that is no page as /404, never as typed", async () => {
    const { countedPath } = await fresh();
    expect(countedPath("/convert")).toBe("/convert");
    expect(countedPath("/batch/")).toBe("/batch");
    expect(countedPath("/organisms/homo_sapiens")).toBe("/organisms/homo_sapiens");
    expect(countedPath("/organisms/ENSG00000141510")).toBe("/404");
    expect(countedPath("/ENSG00000141510")).toBe("/404");
    expect(countedPath("/convert/TP53")).toBe("/404");
  });

  it("names as the referrer only another site's origin, never an address of this site", async () => {
    const { pageFields } = await fresh();
    const referrer = (value: string) => {
      Object.defineProperty(document, "referrer", { configurable: true, get: () => value });
    };
    referrer(`${window.location.origin}/convert?organism=sus_scrofa&id=HSPB1`);
    expect(pageFields("/batch").page_referrer).toBe("");
    referrer("https://idtrack.readthedocs.io/en/stable/usage.html?highlight=convert#section");
    expect(pageFields("/batch").page_referrer).toBe("https://idtrack.readthedocs.io/");
    referrer("");
    expect(pageFields("/batch").page_referrer).toBe("");
  });
});

describe("the gate in front of the browser's ways of sending", () => {
  const COLLECT = "https://region1.google-analytics.com/g/collect";
  /** A hit as the tag writes it: the request's shared parameters, then one line per event. */
  const shared = (dl: string) => `${COLLECT}?v=2&tid=G-TEST1234&cid=1.2&dl=${encodeURIComponent(dl)}&dt=TP53&ul=en`;

  async function counting(): Promise<typeof Analytics> {
    window.localStorage.setItem("idtrack-consent", "granted");
    const analytics = await fresh();
    analytics.startAnalytics("G-TEST1234", "/convert");
    return analytics;
  }

  it("lets only a page view the site marked leave, with the site's own address, name and referrer", async () => {
    const { countPage, gate } = await counting();
    countPage("/convert");
    const asked = `${window.location.origin}/convert?organism=sus_scrofa&id=ENSSSCG00000038317.1`;
    const body = [
      "en=page_view&ep.idtrack_view=1&_et=5",
      // The tag's own page view on a change of history, its form and click events, its engagement.
      `en=page_view&dl=${encodeURIComponent(asked)}&dr=${encodeURIComponent(asked)}`,
      `en=form_start&ep.form_destination=${encodeURIComponent(asked)}`,
      "en=click&ep.link_url=https%3A%2F%2Fwww.ensembl.org%2FGene%2FIdhistory%3Fg%3DENSSSCG00000013447&ep.outbound=true",
      "en=user_engagement&_et=4000",
    ].join("\n");
    const hits = gate(shared(asked), body);
    expect(hits).toHaveLength(1);
    const [hit] = hits;
    const url = new URL(hit?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(COLLECT);
    expect(url.searchParams.get("dl")).toBe(`${window.location.origin}/convert`);
    expect(url.searchParams.get("dt")).toBe("Convert · IDTrack");
    expect(url.searchParams.has("dr")).toBe(false);
    expect(url.searchParams.get("cid")).toBe("1.2");
    expect(hit?.body).toBe("en=page_view&_et=5");
    expect(JSON.stringify(hits)).not.toMatch(/ENSSSCG|idtrack_view|TP53/);
  });

  it("drops a page view it did not mark, every other event, and every request but a hit of the collection", async () => {
    const { countPage, gate } = await counting();
    countPage("/batch");
    expect(gate(`${COLLECT}?v=2&en=page_view&ep.idtrack_view=99`, "")).toEqual([]);
    expect(gate(`${COLLECT}?v=2&en=scroll&ep.idtrack_view=1`, "")).toEqual([]);
    expect(gate("https://www.google.com/ccm/collect?en=page_view&ep.idtrack_view=1", "")).toEqual([]);
    expect(gate("https://www.googletagmanager.com/a?id=G-TEST1234&en=page_view&ep.idtrack_view=1", "")).toEqual([]);
    // A hit whose one event is in its own address (no body) is read there.
    const [single] = gate(`${COLLECT}?v=2&en=page_view&ep.idtrack_view=1&ep.extra=x&up.who=y`, "");
    expect(single?.url).toContain(`dl=${encodeURIComponent(`${window.location.origin}/batch`)}`);
    expect(single?.url).not.toMatch(/ep\.|up\./);
  });

  it("is closed once consent is withdrawn, here or in another tab, also for a hit queued before", async () => {
    const { countPage, gate, stopAnalytics } = await counting();
    countPage("/convert");
    const queued = `${COLLECT}?v=2&en=page_view&ep.idtrack_view=1`;
    expect(gate(queued, "")).toHaveLength(1);
    // Another tab removed the choice: this tab's next request reads it at once, before any event reaches it.
    window.localStorage.removeItem("idtrack-consent");
    expect(gate(queued, "")).toEqual([]);
    window.localStorage.setItem("idtrack-consent", "granted");
    stopAnalytics("G-TEST1234");
    expect(gate(queued, "")).toEqual([]);
  });

  it("stands in front of sendBeacon, fetch and XMLHttpRequest before the tag loads, leaving the site's own requests be", async () => {
    const beacons: [string, unknown][] = [];
    const sendBeacon = (url: string | URL, data?: unknown) => {
      beacons.push([String(url), data]);
      return true;
    };
    Object.defineProperty(Navigator.prototype, "sendBeacon", { configurable: true, writable: true, value: sendBeacon });
    const fetched: string[] = [];
    const fetcher = vi.fn((input: RequestInfo | URL) => {
      fetched.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal("fetch", fetcher);
    const { countPage } = await counting();
    expect(document.head.querySelector("script[src*='googletagmanager']")).toBeTruthy();
    countPage("/convert");
    expect(navigator.sendBeacon(`${COLLECT}?v=2`, "en=page_view&ep.idtrack_view=1\nen=form_start")).toBe(true);
    expect(navigator.sendBeacon(`${COLLECT}?v=2&en=page_view`, "")).toBe(true);
    expect(beacons).toHaveLength(1);
    expect(beacons[0]?.[1]).toBe("en=page_view");
    await window.fetch(`${COLLECT}?v=2&en=click&ep.link_url=x`, { method: "POST", keepalive: true });
    await window.fetch("/api/v1/organisms");
    expect(fetched).toEqual(["/api/v1/organisms"]);
    Reflect.deleteProperty(Navigator.prototype, "sendBeacon");
    vi.unstubAllGlobals();
  });
});

describe("a consent withdrawn", () => {
  it("stops the tag and deletes its cookies on this host, and nothing is counted after", async () => {
    const { countPage, startAnalytics, stopAnalytics } = await fresh();
    startAnalytics("G-TEST1234", "/convert");
    document.cookie = "_ga=GA1.1.1.1; path=/";
    document.cookie = "_ga_TEST1234=GS1.1.1; path=/";
    document.cookie = "kept=1; path=/";
    stopAnalytics("G-TEST1234");
    expect(Reflect.get(window, FLAG)).toBe(true);
    expect(document.cookie).not.toContain("_ga");
    expect(document.cookie).toContain("kept=1");
    const before = layer().length;
    countPage("/batch");
    expect(layer().length).toBe(before);
    // Accepted again: the tag counts again.
    startAnalytics("G-TEST1234", "/batch");
    expect(Reflect.get(window, FLAG)).toBe(false);
    countPage("/batch");
    expect(layer().length).toBe(before + 2);
  });

  it("touches no cookie in a page that never counted", async () => {
    const { stopAnalytics } = await fresh();
    document.cookie = "_ga=GA1.1.other-site; path=/";
    stopAnalytics("G-TEST1234");
    expect(document.cookie).toContain("_ga=GA1.1.other-site");
    expect(Reflect.get(window, FLAG)).toBeUndefined();
  });

  it("in another tab reaches this one (the browser's storage event)", async () => {
    window.localStorage.setItem("idtrack-consent", "granted");
    await fresh();
    const { Consent } = await import("../src/components/shell/Consent");
    render(<Consent />);
    expect(Reflect.get(window, FLAG)).toBe(false);
    // The other tab removes the choice ("Cookie settings"): this tab stops and asks again.
    window.localStorage.removeItem("idtrack-consent");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: "idtrack-consent", oldValue: "granted", newValue: null }),
      );
    });
    expect(Reflect.get(window, FLAG)).toBe(true);
    expect(screen.getByRole("region", { name: "Counting visits" })).toBeTruthy();
  });
});

describe("the notice", () => {
  it("asks with two answers of one weight, reserves its height, and hands the focus to the page", async () => {
    await fresh();
    const { Consent } = await import("../src/components/shell/Consent");
    const main = document.createElement("main");
    main.id = "main";
    main.tabIndex = -1;
    document.body.append(main);
    render(<Consent />);
    const notice = screen.getByRole("region", { name: "Counting visits" });
    const [decline, accept] = [
      screen.getByRole("button", { name: "Decline" }),
      screen.getByRole("button", { name: "Accept" }),
    ];
    expect(decline.className).toBe(accept.className);
    expect(document.documentElement.style.getPropertyValue("--consent-h")).toMatch(/^\d+px$/);
    // Escape leaves the notice for the page, answering nothing.
    accept.focus();
    fireEvent.keyDown(accept, { key: "Escape" });
    expect(document.activeElement).toBe(main);
    expect(notice.isConnected).toBe(true);
    expect(window.localStorage.getItem("idtrack-consent")).toBeNull();
    // An answer: the notice goes, its room is given back, the focus is the page's.
    decline.focus();
    fireEvent.click(decline);
    expect(screen.queryByRole("region", { name: "Counting visits" })).toBeNull();
    expect(window.localStorage.getItem("idtrack-consent")).toBe("denied");
    expect(document.documentElement.style.getPropertyValue("--consent-h")).toBe("");
    expect(document.activeElement).toBe(main);
    main.remove();
  });

  it("takes the focus when the visitor asks again (Cookie settings), not when it first asks", async () => {
    window.localStorage.setItem("idtrack-consent", "denied");
    await fresh();
    const { Consent, ConsentSettings } = await import("../src/components/shell/Consent");
    render(
      <>
        <Consent />
        <ConsentSettings />
      </>,
    );
    expect(screen.queryByRole("region", { name: "Counting visits" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cookie settings" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Decline" }));
  });
});
