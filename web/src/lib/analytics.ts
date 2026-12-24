// Counting visits (the server's `IDTRACK_WEB_ANALYTICS_ID`, reported by `/version` as `analytics_id`): Google
// Analytics, loaded only after the visitor accepts, with Google signals and ad personalisation off.
//
// One rule decides what Google may learn of a page: its address on this site without the query or the fragment (which
// hold what is converted; a graph's page under the graph's own name only where the server holds that graph, a gene's
// page there without the gene it shows, every
// address whose page is the page of no such thing as `/404`), its name ("Convert · IDTrack", never the tab's title,
// which on an answer holds the answer; "Not found · IDTrack" for `/404`), and as the page that led there only another
// site's origin (an address of this site carries a query). The site's own code counts each page with these fields.
// A gate in front of the top window's ways of sending (`navigator.sendBeacon`, `fetch`, `XMLHttpRequest`, the address of
// a script), put in place before the tag is loaded, lets a request to another host leave only while consent is granted,
// and only as a page view this code sent (each carries a random mark the gate knows), of the measurement id the server
// names, rebuilt by the gate: the parameters of a list it allows, the address, name and referrer this code computed for
// the view, no body, and the gate's own fixed request. Every other hit is dropped: the tag's own page views on a change
// of the browser's history, its form, click, download, scroll and engagement events, and the diagnosis of its own that
// it sends as the loading of a script; a batched request is filtered event by event. The gate covers what the tag sends
// through those four ways of the top window, the ways it sends by; the page's policy (api/idtrack_web_api/guard.py) lets
// no image and no frame load from Google's hosts and lets requests reach Google's collection path alone, and its
// Permissions-Policy closes the topics of a visitor's browsing. The tag's cookies are kept on this host alone
// (`cookie_domain: "none"`), never on a domain above it that other sites share.
//
// A consent withdrawn, in this tab or in another one of the site (read from the browser's storage at each request, and
// at its `storage` event), stops the tag (Google's `ga-disable-<id>`), closes the gate, so that a hit the tag queued
// before is not sent either, and deletes the tag's cookies on this host. Nothing is deleted where nothing was counted:
// a page whose tag never started and whose consent was never granted touches no cookie. The choice is kept in the
// browser.
import { useSyncExternalStore } from "react";
import type { OrganismsResponse } from "../api/types";
import { organismNamed } from "./explore/organismAddress";
import { routeOf } from "./routes";
import { documentTitle, pageNameOf } from "./title";

export type Consent = "granted" | "denied" | null;

const KEY = "idtrack-consent";
const CHANGE = "idtrack:consent";

function read(): Consent {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

let current: Consent | undefined;

/** Keep the visitor's choice (`null`: ask again). */
export function setConsent(consent: Consent): void {
  try {
    if (consent === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, consent);
  } catch {
    // Storage may be off: the choice lasts for this page.
  }
  current = consent;
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(callback: () => void): () => void {
  // Another tab of the site changed the choice: this tab reads it again (the event never fires in the tab that wrote).
  const stored = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    current = read();
    callback();
  };
  window.addEventListener(CHANGE, callback);
  window.addEventListener("storage", stored);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener("storage", stored);
  };
}

export function useConsent(): Consent {
  return useSyncExternalStore(
    subscribe,
    () => (current === undefined ? (current = read()) : current),
    () => null,
  );
}

/** The graphs the server holds, with the names each takes (`GET /organisms`); null while they are not known. */
export type Graphs = Pick<OrganismsResponse, "organisms"> & { names?: OrganismsResponse["names"] };

/** What stands for the gene in the counted path of a gene's page (lib/title.ts names it "A gene"). */
const UNNAMED_GENE = ":gene";

/** The path a page is counted under: the path of a page of the site; a graph's page under the graph's own name, and
 *  only where its name is a graph the server holds (`graphs`; by the rule the api reads the name with), and a gene's
 *  page in it without the gene; `/404` for
 *  every address whose page is the page of no such thing (it holds whatever was typed), and for a graph's address
 *  while the server's graphs are not known. */
export function countedPath(path: string, graphs: Graphs | null): string {
  const route = routeOf(path);
  if (route.page === "none") return "/404";
  if (route.page === "redirect") return countedPath(route.to, graphs);
  if (route.page === "organism") {
    const named = graphs ? organismNamed(route.organism, graphs) : null;
    return named === null ? "/404" : `/organisms/${named}`;
  }
  // A gene's page names the gene it shows, which is what a visitor looked up: it is counted without it.
  if (route.page === "gene") {
    const named = graphs ? organismNamed(route.organism, graphs) : null;
    return named === null ? "/404" : `/organisms/${named}/genes/${UNNAMED_GENE}`;
  }
  return path;
}

/** Everything Google is told of a page (the rule at the top of this file). */
interface PageFields {
  page_location: string;
  page_title: string;
  page_referrer: string;
}

/** Everything Google is told of the page at `path` (the rule at the top of this file). */
export function pageFields(path: string, graphs: Graphs | null): PageFields {
  let referrer = "";
  try {
    const from = new URL(document.referrer);
    if (from.origin !== window.location.origin && /^https?:$/.test(from.protocol)) referrer = `${from.origin}/`;
  } catch {
    // No referrer, or none that parses: none is given.
  }
  const counted = countedPath(path, graphs);
  return {
    page_location: `${window.location.origin}${counted}`,
    page_title: documentTitle(pageNameOf(counted)),
    page_referrer: referrer,
  };
}

/** The measurement id whose tag this page loaded (null: none yet). */
let started: string | null = null;

/** Google's switch that stops its tag for one measurement id: a property of the window named after the id (so not a
 *  name a type can declare: it is set and read by its name). */
const disabled = (id: string) => `ga-disable-${id}`;
const setDisabled = (id: string, value: boolean) => Reflect.set(window, disabled(id), value);
const isDisabled = (id: string) => Reflect.get(window, disabled(id)) === true;

/** Load Google's tag for `id`, once, with the fields of the page at `path` (and let it count again where a consent was
 *  withdrawn before). */
export function startAnalytics(id: string, path: string, graphs: Graphs | null): void {
  setDisabled(id, false);
  if (started === id) return;
  started = id;
  installGate();
  const layer = (window.dataLayer ??= []);
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params -- Google's tag reads only an arguments object from its data layer.
    layer.push(arguments);
  };
  const fields = pageFields(path, graphs);
  window.gtag("js", new Date());
  window.gtag("set", fields);
  window.gtag("config", id, {
    ...fields,
    send_page_view: false,
    cookie_domain: "none",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const url = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  // The page's Trusted Types allow one policy of its own, which passes the tag's address and nothing else.
  const policy = window.trustedTypes?.createPolicy("idtrack-analytics", {
    createScriptURL: (value: string) => {
      if (value !== url) throw new TypeError("Not the address of Google’s tag.");
      return value;
    },
  });
  const script = document.createElement("script");
  script.async = true;
  // The policy's trusted address itself is given to the element (its type names a string; the browser takes either).
  unGatedSource?.call(script, policy ? policy.createScriptURL(url) : url);
  document.head.append(script);
}

/** The event parameter that marks a page view of this code's own (`ep.<MARK>` in a hit; never sent on). */
export const MARK = "idtrack_view";
const VIEWS_KEPT = 32;
/** The fields of the page views this code sent, by their marks. */
const views = new Map<string, PageFields>();

/** A mark no other script of the page can guess: 64 random bits. */
function randomMark(): string {
  const bits = new Uint32Array(2);
  crypto.getRandomValues(bits);
  return [...bits].map((b) => b.toString(16).padStart(8, "0")).join("");
}

/** Count the page at `path`: the tag is first given the page's fields, then the page is counted with them and with
 *  its mark, by which the gate knows it as this code's own and writes its fields (the gate's rule below). */
export function countPage(path: string, graphs: Graphs | null): void {
  if (started === null || isDisabled(started)) return;
  const fields = pageFields(path, graphs);
  const mark = randomMark();
  views.set(mark, fields);
  // The page views of a long visit: the latest few are enough (a hit leaves within seconds of its view).
  for (const old of views.keys()) if (views.size > VIEWS_KEPT) views.delete(old);
  window.gtag?.("set", fields);
  window.gtag?.("event", "page_view", { ...fields, [MARK]: mark });
}

// The gate (the rule at the top of this file).

/** Whether a hit may leave now: the tag runs, and consent is granted, as the browser's storage holds it at this very
 *  moment (another tab may have withdrawn it a moment ago), or as this page was told where storage is off. */
function passing(): boolean {
  if (started === null || isDisabled(started)) return false;
  try {
    return window.localStorage.getItem(KEY) === "granted";
  } catch {
    return current === "granted";
  }
}

/** One request as it may leave. */
export interface Hit {
  url: string;
}

/** The parameters a counted page view keeps, of the request's own and its event's: the protocol (`v`), the
 *  measurement id (`tid`), the tag's build and the page load (`gtm`, `_p`), consent and its regions (`gcd`, `npa`,
 *  `dma`, `dma_cps`), the browser's id and session (`cid`, `sid`, `sct`, `seg`), the hit's place in the page load
 *  (`_s`, `_ss`, `_fv`, `_nsi`, `_et`), the language and screen (`ul`, `sr`), the tag's own flags (`frm`, `tfd`,
 *  `tag_exp`) and the event's name (`en`). Everything else is dropped, whatever it holds; the page's own address,
 *  name and referrer are written by the gate (`dl`, `dt`, `dr`). */
const ALLOWED = new Set([
  "v",
  "tid",
  "gtm",
  "_p",
  "gcd",
  "npa",
  "dma",
  "dma_cps",
  "cid",
  "sid",
  "sct",
  "seg",
  "_s",
  "_et",
  "_ss",
  "_fv",
  "_nsi",
  "ul",
  "sr",
  "frm",
  "tfd",
  "en",
  "tag_exp",
]);

/** The hit of one marked page view, rebuilt: the allowed parameters of the request and of its event (the event's
 *  own over the request's), with the address, name and referrer this code computed for the view; no body. */
function written(address: URL, event: URLSearchParams, fields: PageFields): Hit {
  const query = new URLSearchParams();
  for (const params of [address.searchParams, event])
    for (const [key, value] of params) if (ALLOWED.has(key)) query.set(key, value);
  query.set("dl", fields.page_location);
  query.set("dt", fields.page_title);
  if (fields.page_referrer) query.set("dr", fields.page_referrer);
  return { url: `${address.origin}${address.pathname}?${query.toString()}` };
}

/** What of a request to another host may leave (the gate's rule): nothing while the gate is closed or where it is no
 *  hit of Google Analytics' collection for the measurement id the tag was started with; else one request for each
 *  event of it (the request's own, or each line of its body) that is a page view this code marked, written by
 *  `written`. */
export function gate(address: string, body: string): Hit[] {
  if (!passing()) return [];
  let url: URL;
  try {
    url = new URL(address, window.location.href);
  } catch {
    return [];
  }
  if (!/(^|\.)(google-analytics\.com|analytics\.google\.com)$/.test(url.hostname) || url.pathname !== "/g/collect")
    return [];
  const lines = body.split(/\r?\n/).filter(Boolean);
  const events = lines.length > 0 ? lines.map((line) => new URLSearchParams(line)) : [new URLSearchParams()];
  return events.flatMap((event) => {
    const of = (name: string) => event.get(name) ?? url.searchParams.get(name);
    if (of("tid") !== started) return [];
    const fields = views.get(of(`ep.${MARK}`) ?? "");
    return of("en") === "page_view" && fields ? [written(url, event, fields)] : [];
  });
}

/** Whether an address is another host's (the site's own code asks its own server alone). */
function elsewhere(address: string | URL): boolean {
  try {
    return new URL(address, window.location.href).origin !== window.location.origin;
  } catch {
    return true;
  }
}

/** A request's body as the gate reads it: text, none (empty), or `null` where it is no text (it is not sent). */
const text = (body: unknown): string | null =>
  typeof body === "string" ? body : body === null || body === undefined ? "" : null;

/** How the gate sends a hit by `fetch`: a fixed request, without a body or credentials. */
const SENT: RequestInit = { method: "POST", keepalive: true, mode: "no-cors", credentials: "omit" };

let gated = false;
/** The browser's own `fetch`, before the gate (the gate's own requests go through it). */
let unGated: typeof window.fetch | null = null;
/** The browser's own way to give a script its address, before the gate (the tag itself is loaded by it). */
let unGatedSource: ((this: HTMLScriptElement, address: unknown) => void) | undefined;

/** Put the gate in front of the browser's four ways of sending, once, before the tag is loaded. */
function installGate(): void {
  if (gated) return;
  gated = true;
  gateBeacon();
  gateFetch();
  gateRequest();
  gateScript();
}

/** No script of another host is loaded beside the tag itself: from a part of the visits, taken by chance, the tag sends a
 *  diagnosis of its own as the loading of a script, whose address holds the page's. A script without an address loads
 *  nothing. */
function gateScript(): void {
  const scripts = HTMLScriptElement.prototype;
  const source = Object.getOwnPropertyDescriptor(scripts, "src");
  const give = Reflect.get<HTMLScriptElement, "setAttribute">(scripts, "setAttribute");
  unGatedSource = source && Reflect.get<PropertyDescriptor, "set">(source, "set");
  Object.defineProperty(scripts, "src", {
    ...source,
    set(this: HTMLScriptElement, address: unknown) {
      if (!elsewhere(String(address))) unGatedSource?.call(this, address);
    },
  });
  scripts.setAttribute = function setAttribute(this: HTMLScriptElement, name: string, value: string) {
    if (name.toLowerCase() !== "src" || !elsewhere(value)) give.call(this, name, value);
  };
}

function gateBeacon(): void {
  const beacon = Reflect.get(Navigator.prototype, "sendBeacon") as Navigator["sendBeacon"] | undefined;
  if (!beacon) return;
  Navigator.prototype.sendBeacon = function sendBeacon(this: Navigator, url: string | URL, data?: BodyInit | null) {
    if (!elsewhere(url)) return beacon.call(this, url, data);
    const body = text(data);
    for (const hit of body === null ? [] : gate(String(url), body)) beacon.call(this, hit.url);
    // What is dropped is answered as sent, so that the tag tries no other way.
    return true;
  };
}

function gateFetch(): void {
  const fetcher = window.fetch.bind(window);
  unGated = fetcher;
  window.fetch = function fetch(input: RequestInfo | URL, init?: RequestInit) {
    const address = input instanceof Request ? input.url : input;
    if (!elsewhere(address)) return fetcher(input, init);
    // A request object's body cannot be read in time (a hit sent as the page closes): only an address is let through.
    const body = input instanceof Request ? null : text(init?.body);
    // The gate's own request: nothing of the tag's (its options, its body) goes with a hit.
    const sent = (body === null ? [] : gate(String(address), body)).map((hit) => fetcher(hit.url, SENT));
    return sent[0] ?? Promise.resolve(new Response(null, { status: 204 }));
  };
}

function gateRequest(): void {
  const opened = Reflect.get<XMLHttpRequest, "open">(XMLHttpRequest.prototype, "open");
  const send = Reflect.get<XMLHttpRequest, "send">(XMLHttpRequest.prototype, "send");
  const asked = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  XMLHttpRequest.prototype.open = function open(this: XMLHttpRequest, ...args: unknown[]) {
    asked.set(this, { method: String(args[0]), url: String(args[1]) });
    Reflect.apply(opened, this, args);
  };
  XMLHttpRequest.prototype.send = function sendRequest(
    this: XMLHttpRequest,
    data?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const request = asked.get(this);
    if (!request || !elsewhere(request.url)) {
      send.call(this, data);
      return;
    }
    const body = text(data);
    const [first, ...more] = body === null ? [] : gate(request.url, body);
    for (const hit of more) void unGated?.(hit.url, SENT);
    if (!first) return;
    opened.call(this, "POST", first.url, true);
    send.call(this, null);
  };
}

/** Stop counting for `id` where this page started its tag (a consent withdrawn here or in another tab): Google's tag is
 *  told to send nothing more, and its cookies (`_ga`, `_ga_<the id without "G-">`) are deleted on this host, where
 *  `cookie_domain: "none"` keeps them. A page that never counted touches nothing. */
export function stopAnalytics(id: string): void {
  if (started !== id) return;
  setDisabled(id, true);
  for (const name of ["_ga", `_ga_${id.replace(/^G-/, "")}`])
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
}
