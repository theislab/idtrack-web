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

/** The browser's own way to give a script its address, which each page's gate stands in front of. */
const SOURCE = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src") ?? {};

/** The module afresh (its tag not started, its choice not read), as a newly opened page has it. */
async function fresh(): Promise<typeof Analytics> {
  vi.resetModules();
  return import("../src/lib/analytics");
}

/** The graphs a server holds, with the names each takes (`GET /organisms`). */
const GRAPHS = {
  organisms: [{ organism: "sus_scrofa" }, { organism: "homo_sapiens" }] as Analytics.Graphs["organisms"],
  names: [{ organism: "sus_scrofa", aliases: ["pig"] }] as Analytics.Graphs["names"],
};

/** The mark of the page view counted last (the event's own parameter, as the data layer holds it). */
function lastMark(): string {
  const views = layer().filter((a) => a[0] === "event" && a[1] === "page_view");
  const mark = (views[views.length - 1]?.[2] as Record<string, unknown> | undefined)?.["idtrack_view"];
  return typeof mark === "string" ? mark : "";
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
  Object.defineProperty(HTMLScriptElement.prototype, "src", SOURCE);
  Reflect.deleteProperty(HTMLScriptElement.prototype, "setAttribute");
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
    document.title = "TP53 → ENSG00000141510.20 · Convert an identifier · IDTrack";
    startAnalytics("G-TEST1234", "/convert", GRAPHS);
    startAnalytics("G-TEST1234", "/convert", GRAPHS);
    const scripts = [...document.head.querySelectorAll("script")].filter((s) => s.src.includes("googletagmanager"));
    expect(scripts.map((s) => s.src)).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-TEST1234"]);
    const fields = {
      page_location: `${window.location.origin}/convert`,
      page_title: "Convert an identifier · IDTrack",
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
    startAnalytics("G-TEST1234", "/convert", GRAPHS);
    document.title = "Q304W3 → ENSSSCG00000052950.1 · Convert an identifier · IDTrack";
    countPage("/convert", GRAPHS);
    countPage("/organisms/sus_scrofa", GRAPHS);
    const after = layer().slice(3);
    expect(after.map((a) => (a[0] === "event" ? `event ${String(a[1])}` : String(a[0])))).toEqual([
      "set",
      "event page_view",
      "set",
      "event page_view",
    ]);
    expect(after[1]?.[2]).toEqual({
      page_location: `${window.location.origin}/convert`,
      page_title: "Convert an identifier · IDTrack",
      page_referrer: "",
      idtrack_view: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown,
    });
    // Each page view's mark is drawn at random: no script of the page can guess the next one.
    expect((after[3]?.[2] as { idtrack_view: string }).idtrack_view).not.toBe(
      (after[1]?.[2] as { idtrack_view: string }).idtrack_view,
    );
    expect(after[2]?.[1]).toMatchObject({ page_location: `${window.location.origin}/organisms/sus_scrofa` });
    expect(after[3]?.[2]).toMatchObject({ page_title: "Sus scrofa · IDTrack" });
    expect(JSON.stringify(after)).not.toContain("Q304W3");
  });

  it("names a page by its route alone, an organism's by its name, never by what the address asks", async () => {
    const { pageNameOf } = await import("../src/lib/title");
    expect(pageNameOf("/convert")).toBe("Convert an identifier");
    expect(pageNameOf("/organisms/homo_sapiens")).toBe("Homo sapiens");
    expect(pageNameOf("/organisms/<script>")).toBe("An unknown graph");
    // A name that is no production name is written as it was typed, never made to look like one.
    expect(pageNameOf("/organisms/nope")).toBe("nope");
    expect(pageNameOf("/organisms/PIG")).toBe("PIG");
  });

  it("counts every address whose page is the page of no such thing as /404, never as typed", async () => {
    const { countedPath, pageFields } = await fresh();
    expect(countedPath("/convert", GRAPHS)).toBe("/convert");
    expect(countedPath("/batch/", GRAPHS)).toBe("/batch");
    expect(countedPath("/organisms/homo_sapiens", GRAPHS)).toBe("/organisms/homo_sapiens");
    // Another name of a graph is counted under the graph's own address, the page the site shows for it.
    expect(countedPath("/organisms/PIG", GRAPHS)).toBe("/organisms/sus_scrofa");
    expect(countedPath("/organisms/ENSG00000141510", GRAPHS)).toBe("/404");
    // A word shaped like an organism's name that names no graph of the server (a gene's symbol) is never sent.
    expect(countedPath("/organisms/KRAS", GRAPHS)).toBe("/404");
    expect(countedPath("/organisms/nothing", GRAPHS)).toBe("/404");
    expect(countedPath("/organisms/mus_musculus", GRAPHS)).toBe("/404");
    // While the server's graphs are not known, a graph's address is counted as /404 too.
    expect(countedPath("/organisms/homo_sapiens", null)).toBe("/404");
    expect(countedPath("/ENSG00000141510", GRAPHS)).toBe("/404");
    expect(countedPath("/convert/TP53", GRAPHS)).toBe("/404");
    expect(pageFields("/organisms/KRAS", GRAPHS)).toMatchObject({
      page_location: `${window.location.origin}/404`,
      page_title: "Not found · IDTrack",
    });
  });

  it("names as the referrer only another site's origin, never an address of this site", async () => {
    const { pageFields } = await fresh();
    const referrer = (value: string) => {
      Object.defineProperty(document, "referrer", { configurable: true, get: () => value });
    };
    referrer(`${window.location.origin}/convert?organism=sus_scrofa&id=HSPB1`);
    expect(pageFields("/batch", GRAPHS).page_referrer).toBe("");
    referrer("https://idtrack.readthedocs.io/en/stable/usage.html?highlight=convert#section");
    expect(pageFields("/batch", GRAPHS).page_referrer).toBe("https://idtrack.readthedocs.io/");
    referrer("");
    expect(pageFields("/batch", GRAPHS).page_referrer).toBe("");
  });
});

describe("the gate in front of the browser's ways of sending", () => {
  const COLLECT = "https://region1.google-analytics.com/g/collect";
  /** A hit as the tag writes it: the request's shared parameters, then one line per event. */
  const shared = (dl: string) => `${COLLECT}?v=2&tid=G-TEST1234&cid=1.2&dl=${encodeURIComponent(dl)}&dt=TP53&ul=en`;

  async function counting(): Promise<typeof Analytics> {
    window.localStorage.setItem("idtrack-consent", "granted");
    const analytics = await fresh();
    analytics.startAnalytics("G-TEST1234", "/convert", GRAPHS);
    return analytics;
  }

  it("lets only a page view the site marked leave, with the site's own address, name and referrer", async () => {
    const { countPage, gate } = await counting();
    countPage("/convert", GRAPHS);
    const mark = lastMark();
    const asked = `${window.location.origin}/convert?organism=sus_scrofa&id=ENSSSCG00000038317.1`;
    const body = [
      `en=page_view&ep.idtrack_view=${mark}&_et=5&uid=${encodeURIComponent(asked)}&_c=${encodeURIComponent(asked)}`,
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
    expect(url.searchParams.get("dt")).toBe("Convert an identifier · IDTrack");
    expect(url.searchParams.has("dr")).toBe(false);
    expect(url.searchParams.get("cid")).toBe("1.2");
    // Rebuilt from the parameters the gate allows: an unnamed parameter (a user id, anything) never passes.
    expect([...url.searchParams.keys()].sort()).toEqual(["_et", "cid", "dl", "dt", "en", "tid", "ul", "v"]);
    expect(Object.keys(hit ?? {})).toEqual(["url"]);
    expect(JSON.stringify(hits)).not.toMatch(/ENSSSCG|idtrack_view|TP53|uid|_c=/);
  });

  it("drops a page view it did not mark, every other event, and every request but a hit of the collection", async () => {
    const { countPage, gate } = await counting();
    countPage("/batch", GRAPHS);
    const mark = lastMark();
    expect(gate(`${COLLECT}?v=2&tid=G-TEST1234&en=page_view&ep.idtrack_view=1`, "")).toEqual([]);
    expect(gate(`${COLLECT}?v=2&tid=G-TEST1234&en=scroll&ep.idtrack_view=${mark}`, "")).toEqual([]);
    expect(gate(`https://www.google.com/ccm/collect?tid=G-TEST1234&en=page_view&ep.idtrack_view=${mark}`, "")).toEqual(
      [],
    );
    expect(gate(`https://www.googletagmanager.com/a?id=G-TEST1234&en=page_view&ep.idtrack_view=${mark}`, "")).toEqual(
      [],
    );
    // A marked page view of another measurement id than the server's is no hit of this site's.
    expect(gate(`${COLLECT}?v=2&tid=G-OTHER999&en=page_view&ep.idtrack_view=${mark}`, "")).toEqual([]);
    // A hit whose one event is in its own address (no body) is read there.
    const [single] = gate(`${COLLECT}?v=2&tid=G-TEST1234&en=page_view&ep.idtrack_view=${mark}&ep.extra=x&up.who=y`, "");
    expect(single?.url).toContain(`dl=${encodeURIComponent(`${window.location.origin}/batch`)}`);
    expect(single?.url).not.toMatch(/ep\.|up\./);
  });

  it("is closed once consent is withdrawn, here or in another tab, also for a hit queued before", async () => {
    const { countPage, gate, stopAnalytics } = await counting();
    countPage("/convert", GRAPHS);
    const queued = `${COLLECT}?v=2&tid=G-TEST1234&en=page_view&ep.idtrack_view=${lastMark()}`;
    expect(gate(queued, "")).toHaveLength(1);
    // Another tab removed the choice: this tab's next request reads it at once, before any event reaches it.
    window.localStorage.removeItem("idtrack-consent");
    expect(gate(queued, "")).toEqual([]);
    window.localStorage.setItem("idtrack-consent", "granted");
    stopAnalytics("G-TEST1234");
    expect(gate(queued, "")).toEqual([]);
  });

  it("lets no script of another host be loaded beside the tag, whose address could hold the page's", async () => {
    await counting();
    const tags = () => [...document.head.querySelectorAll("script")].map((script) => script.src).filter(Boolean);
    expect(tags()).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-TEST1234"]);
    const diagnosis = "https://www.googletagmanager.com/gtag/js?id=G-TEST1234&is_td=1&dl=idtrack.app%2Fconvert";
    const [assigned, given, own] = [0, 1, 2].map(() => document.createElement("script"));
    if (!assigned || !given || !own) throw new Error("no script");
    assigned.src = diagnosis;
    given.setAttribute("SRC", diagnosis);
    own.src = "/assets/own.js";
    own.setAttribute("data-of", diagnosis);
    document.head.append(assigned, given);
    expect(tags()).toHaveLength(1);
    expect(new URL(own.src).pathname).toBe("/assets/own.js");
    expect(own.getAttribute("data-of")).toBe(diagnosis);
  });

  it("stands in front of sendBeacon, fetch and XMLHttpRequest before the tag loads, leaving the site's own requests be", async () => {
    const beacons: [string, unknown][] = [];
    const sendBeacon = (url: string | URL, data?: unknown) => {
      beacons.push([String(url), data]);
      return true;
    };
    Object.defineProperty(Navigator.prototype, "sendBeacon", { configurable: true, writable: true, value: sendBeacon });
    const fetched: string[] = [];
    const fetcher = vi.fn((...args: [RequestInfo | URL, RequestInit?]) => {
      const [input] = args;
      fetched.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal("fetch", fetcher);
    const { countPage } = await counting();
    expect(document.head.querySelector("script[src*='googletagmanager']")).toBeTruthy();
    countPage("/convert", GRAPHS);
    const mark = lastMark();
    expect(
      navigator.sendBeacon(`${COLLECT}?v=2&tid=G-TEST1234`, `en=page_view&ep.idtrack_view=${mark}\nen=form_start`),
    ).toBe(true);
    expect(navigator.sendBeacon(`${COLLECT}?v=2&tid=G-TEST1234&en=page_view`, "")).toBe(true);
    // The marked page view leaves alone, rebuilt in its address, without a body.
    expect(beacons).toHaveLength(1);
    expect(beacons[0]?.[0]).toContain("en=page_view");
    expect(beacons[0]?.[1]).toBeUndefined();
    await window.fetch(`${COLLECT}?v=2&tid=G-TEST1234&en=click&ep.link_url=x`, { method: "POST", keepalive: true });
    await window.fetch("/api/v1/organisms");
    expect(fetched).toEqual(["/api/v1/organisms"]);
    // A page view that passes is sent by the gate's own fixed request, not with the tag's options or body.
    await window.fetch(`${COLLECT}?v=2&tid=G-TEST1234&en=page_view&ep.idtrack_view=${mark}`, {
      method: "PUT",
      credentials: "include",
      body: "en=page_view",
      browsingTopics: true,
    } as RequestInit);
    expect(fetcher.mock.calls[1]?.[1]).toEqual({
      method: "POST",
      keepalive: true,
      mode: "no-cors",
      credentials: "omit",
    });
    Reflect.deleteProperty(Navigator.prototype, "sendBeacon");
    vi.unstubAllGlobals();
  });
});

describe("a consent withdrawn", () => {
  it("stops the tag and deletes its cookies on this host, and nothing is counted after", async () => {
    const { countPage, startAnalytics, stopAnalytics } = await fresh();
    startAnalytics("G-TEST1234", "/convert", GRAPHS);
    document.cookie = "_ga=GA1.1.1.1; path=/";
    document.cookie = "_ga_TEST1234=GS1.1.1; path=/";
    document.cookie = "kept=1; path=/";
    stopAnalytics("G-TEST1234");
    expect(Reflect.get(window, FLAG)).toBe(true);
    expect(document.cookie).not.toContain("_ga");
    expect(document.cookie).toContain("kept=1");
    const before = layer().length;
    countPage("/batch", GRAPHS);
    expect(layer().length).toBe(before);
    // Accepted again: the tag counts again.
    startAnalytics("G-TEST1234", "/batch", GRAPHS);
    expect(Reflect.get(window, FLAG)).toBe(false);
    countPage("/batch", GRAPHS);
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
    // The other tab removes the choice ("Cookies"): this tab stops and asks again.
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

  it("says in both languages what is sent of each page, and what never is", async () => {
    for (const [path, words] of [
      ["/", "Of each page only its path and name are sent, never what you convert."],
      ["/privacy/de", "Von jeder Seite werden nur Pfad und Name gesendet, nie, was Sie umwandeln."],
    ] as const) {
      window.history.replaceState(null, "", path);
      await fresh();
      const { Consent } = await import("../src/components/shell/Consent");
      render(<Consent />);
      expect(screen.getByRole("region").textContent).toContain(words);
      cleanup();
    }
  });

  it("takes the focus when the visitor asks again (Cookies in the footer), not when it first asks", async () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Cookies" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Decline" }));
  });
});
