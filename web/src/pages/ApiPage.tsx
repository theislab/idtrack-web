// The HTTP API: its base address with its copy, a first request (its answer drawn still beside it, then sent, as text
// and in ink), then how to use the API as rows (the conventions every endpoint shares, how to read an answer, the rules
// for programs, the error codes), every endpoint read live from the server's OpenAPI document (`/api/v1/openapi.json`),
// each folded to one row that opens to its flat reference (About, Try it, Response, its recorded answer), the schemas
// those hold, each written once, and recipes: the same answers from the Python package, and a whole feature list over
// HTTP. Every row is a fold whose content holds no further fold. The contents (a column beside the reference, a bar on
// a narrower screen) hold the texts for programs and agents (llms.txt, llms-full.txt, the OpenAPI document, the API's
// index). Every row opened is written into the address (`#get-organisms-organism-convert`), which opens it again.
import { docsPage } from "../lib/links";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_BASE, TimeoutError, api, isAbort, send, type Exchange } from "../api/client";
import type { ConversionResult, LimitsResponse } from "../api/types";
import { ErrorPanel } from "../components/ErrorPanel";
import { CodeBlock, LanguageMenu, LanguageProvider } from "../components/api/CodeTabs";
import { EndpointSection, SchemaAbout, SchemaFields } from "../components/api/EndpointSection";
import { conversionOf } from "../components/api/answerLines";
import { DrawnAnswer } from "../components/api/DrawnAnswer";
import { ExchangeView } from "../components/api/Exchange";
import { Button, CopyButton, Mono, Prose, Skeleton } from "../components/ui";
import { Expandable } from "../components/v2/Expandable";
import { FoldChevron } from "../components/v2/fold";
import {
  exampleOrganism,
  exampleRequest,
  firstRequest,
  recordedRequest,
  requestUrl,
  type OrganismExample,
  type RequestSpec,
} from "../lib/apiExamples";
import { pipelinePython, pipelineR } from "../lib/apiRecipes";
import { rawValueAt } from "../lib/jsonView";
import { groupedInteger, plural, pythonFloat } from "../lib/numbers";
import {
  endpoints,
  fieldsOf,
  firstSentence,
  grouped,
  schemaAnchor,
  schemaDescription,
  schemasOf,
  sharedHeaders,
  tocPath,
  type Endpoint,
  type Header,
  type OpenApiDocument,
} from "../lib/openapi";
import { isCaseKind } from "../lib/home/caseKinds";
import { commonName, organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { beginWait } from "../lib/pending";
import { fromShowcase, useShowcase, useShowcaseQueries } from "../lib/showcase";
import { parseServerTiming, TIMING_METRICS } from "../lib/serverTiming";
import { usePhone } from "../lib/usePhone";
import { useRequest } from "../lib/useRequest";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import "../styles/api.css";

/** Bring the place a press asked for into view, once (the ref is emptied). */
function bringIntoView(place: { current: string | null }) {
  const id = place.current;
  if (id === null) return;
  place.current = null;
  window.document.getElementById(id)?.scrollIntoView();
}

/** A focus moved without its ring (`focusVisible`, not yet in TypeScript's list of the browser's options). */
const QUIET_FOCUS: FocusOptions & { focusVisible?: boolean } = { preventScroll: true, focusVisible: false };

/** Write a part of the page into the address (`#errors`, `#get-organisms-organism-convert`), replacing the address:
 *  a reload or a shared link opens it again. */
function writeAddress(id: string): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", `${pathname}${search}#${id}`);
}

/** A part folded: the address no longer names it (where it named it). */
function forgetAddress(id: string): void {
  const named = decodeURIComponent(window.location.hash.slice(1));
  if (named !== id) return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", `${pathname}${search}`);
}

/** The value of a bound of `/limits` as sent, with its unit where the field's name states one (what the value means
 *  is the field's description, beside it). */
function boundValue(name: string, value: number): string {
  if (name.endsWith("_bytes"))
    return `${groupedInteger(value)} bytes${value >= 1024 * 1024 ? ` (${value / 1024 / 1024} MiB)` : ""}`;
  if (name.endsWith("_seconds")) return `${pythonFloat(value)} s`;
  return groupedInteger(value);
}

function rateWords(limits: LimitsResponse | null): string {
  if (!limits) return "…";
  if (limits.rate_per_minute === 0) return "not limited on this server";
  const searchTime =
    limits.rate_search_seconds > 0 ? `, and ${pythonFloat(limits.rate_search_seconds)} s of search per minute` : "";
  return `${groupedInteger(limits.rate_per_minute)} searches per minute per client (bursts of ${groupedInteger(limits.rate_burst)})${searchTime}; other requests ${limits.read_share} times as many`;
}

function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="api-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="api-section__head section-head">
        <h2 id={`${id}-title`}>{title}</h2>
        {aside ? <p className="api-section__aside">{aside}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** The rows of "Using the API", each with the address that opens it (`/developers#errors`). */
const GUIDE = [
  { id: "conventions", label: "Conventions", meta: "headers, errors, bounds, timing" },
  { id: "reading", label: "Reading an answer", meta: "rules, an annotated answer" },
  { id: "programs", label: "For programs and agents", meta: null },
  { id: "errors", label: "Error codes", meta: "status, retry, meaning" },
] as const;
type GuideTab = (typeof GUIDE)[number]["id"];

function isGuideTab(id: string): id is GuideTab {
  return GUIDE.some((g) => g.id === id);
}

/** The texts for programs and agents, each one click away. */
function ProgramTexts({ openapi }: { openapi: string | null }) {
  return (
    <>
      <a href="/llms.txt" className="api-toc__link">
        llms.txt
      </a>
      <a href="/llms-full.txt" className="api-toc__link">
        llms-full.txt
      </a>
      <a href={`${API_BASE}/openapi.json`} className="api-toc__link">
        openapi.json{openapi ? <span className="api-toc__count">OpenAPI {openapi}</span> : null}
      </a>
      <a href={API_BASE} className="api-toc__link">
        The API&apos;s index
      </a>
    </>
  );
}

/** The page's contents: three entries, how to use the API (its rows), the endpoints (one entry that opens to their
 *  groups, each a link to its section, the group whose endpoint is read marked, and the schemas), and for programs
 *  (the recipes and the texts for programs). One level deep: a group opened holds links alone (in the bar, itself a fold, every group is flat). The
 *  entries do not wait for the document: before it has come, the endpoints' entry holds nothing yet. */
function ContentsLinks({
  groups,
  active,
  openapi,
  follow,
  programs,
  onFollow,
}: {
  groups: ReturnType<typeof grouped>;
  active: string | null;
  openapi: string | null;
  follow: (id: string) => void;
  /** The texts for programs: a folded group (beside the reference), or a row of the list (in the bar). */
  programs: "group" | "row";
  onFollow?: () => void;
}) {
  const link = (id: string, label: ReactNode, current: boolean, className = "") => (
    <a
      key={id}
      href={`#${id}`}
      className={`api-toc__link ${className}`}
      aria-current={current ? "location" : undefined}
      onClick={() => {
        follow(id);
        onFollow?.();
      }}
    >
      {label}
    </a>
  );
  return (
    <>
      <TocGroup
        title="Using the API"
        holds={active !== null && (active === "using" || isGuideTab(active))}
        flat={programs === "row"}
      >
        {GUIDE.map((g) => link(g.id, g.label, active === g.id))}
      </TocGroup>
      <TocGroup
        title="Endpoints"
        holds={active !== null && groups.some((g) => readsIn(g, active))}
        flat={programs === "row"}
      >
        {groups.map((g) => link(`group-${g.tag}`, g.title, active !== null && readsIn(g, active)))}
        {groups.length ? link("schemas", "Schemas", active?.startsWith("schema") === true) : null}
      </TocGroup>
      {/* The recipes are for programs too: their entry stands with the texts for programs. */}
      {programs === "group" ? (
        <TocGroup title="For programs" holds={active === "recipes"}>
          {link("recipes", "Recipes", active === "recipes")}
          <ProgramTexts openapi={openapi} />
        </TocGroup>
      ) : (
        <div className="api-contents__programs" role="group" aria-label="For programs">
          <span className="api-contents__programs-name">For programs</span>
          {link("recipes", "Recipes", active === "recipes")}
          <ProgramTexts openapi={openapi} />
        </div>
      )}
    </>
  );
}

/** Whether the entry being read is a group's (its own section, or one of its endpoints). */
function readsIn(group: ReturnType<typeof grouped>[number], active: string): boolean {
  return active === `group-${group.tag}` || group.endpoints.some((e) => e.anchor === active);
}

/** A group of the contents, folded to its name; it opens by itself while one of its entries is read, and opened or
 *  folded by hand it stays as the reader left it. `flat`: its name and its links, unfolded (inside the bar, which is
 *  itself a fold). */
function TocGroup({
  title,
  holds,
  flat = false,
  children,
}: {
  title: string;
  holds: boolean;
  flat?: boolean;
  children: ReactNode;
}) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? holds;
  if (flat)
    return (
      <div className="api-toc__group" role="group" aria-label={title}>
        <span className="api-toc__group-label">{title}</span>
        {children}
      </div>
    );
  return (
    <details
      className="api-toc__group"
      open={open}
      onToggle={(event) => {
        if (event.currentTarget.open !== open) setChosen(event.currentTarget.open);
      }}
    >
      <summary className="api-toc__group-name">{title}</summary>
      {open ? children : null}
    </details>
  );
}

/** How far above the window the region of what has been passed runs: further than any page is long. */
const ABOVE = 1_000_000;

/** The section or endpoint being read: the last whose top has passed a line just below where an anchor lands, watched
 *  with an IntersectionObserver. Every target lands at one offset (the page's scroll padding and the targets' one
 *  scroll margin), read once after the first frame (never while the page is laid out the first time) and again when
 *  the window's size changes, so the entry just followed is the one marked. Where the page has reached its end, the
 *  targets near it can no longer reach the line: there the entry followed is marked while its target is in view, else
 *  the last target whose top is in view (read only at the end, on scrolling). */
function useReading(
  groups: ReturnType<typeof grouped>,
  complete: boolean,
  followed: { current: string | null },
): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    let observer: IntersectionObserver | null = null;
    let frame = 0;
    let decide: () => void = () => undefined;
    const watch = () => {
      observer?.disconnect();
      const targets = [
        ...document.querySelectorAll<HTMLElement>(".api-section, .api-guide__item, .endpoint, .api-first"),
      ];
      const [first] = targets;
      if (!first) return;
      const landing =
        (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) +
        (parseFloat(getComputedStyle(first).scrollMarginTop) || 0);
      const line = Math.ceil(landing) + 8;
      const passed = new Map<string, boolean>();
      const order = targets.map((t) => t.id);
      const topInView = (t: HTMLElement) => {
        const top = t.getBoundingClientRect().top;
        return top >= landing - 1 && top < window.innerHeight;
      };
      decide = () => {
        let current: string | null = null;
        for (const id of order) if (passed.get(id)) current = id;
        const root = document.documentElement;
        if (window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 2) {
          const wanted = targets.find((t) => t.id === followed.current);
          const last = [...targets].reverse().find(topInView);
          if (wanted && topInView(wanted)) current = wanted.id;
          else if (last && order.indexOf(last.id) > (current === null ? -1 : order.indexOf(current))) current = last.id;
        }
        setActive(current);
      };
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            // Above the line: the target's top has passed it, so it meets the region above the line (which runs far
            // above the window, so that a jump past a target is seen as well as a scroll across it).
            passed.set(entry.target.id, entry.isIntersecting);
          }
          decide();
        },
        { rootMargin: `${String(ABOVE)}px 0px -${String(Math.max(0, window.innerHeight - line))}px 0px` },
      );
      for (const t of targets) observer.observe(t);
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(watch);
    };
    // At the page's end the line no longer moves past the last targets: what is in view decides, read once a frame.
    let pending = 0;
    const scrolled = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        decide();
      });
    };
    // A scroll of the reader's own ends the entry followed.
    const own = () => {
      followed.current = null;
    };
    later();
    window.addEventListener("resize", later);
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("wheel", own, { passive: true });
    window.addEventListener("touchmove", own, { passive: true });
    window.addEventListener("keydown", own, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      window.removeEventListener("resize", later);
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("wheel", own);
      window.removeEventListener("touchmove", own);
      window.removeEventListener("keydown", own);
      observer?.disconnect();
    };
  }, [groups, complete, followed]);
  return active;
}

/** The contents beside the reference on a wide screen. */
function Contents({
  groups,
  complete,
  openapi,
  follow,
  followed,
}: {
  groups: ReturnType<typeof grouped>;
  complete: boolean;
  openapi: string | null;
  follow: (id: string) => void;
  /** The entry the reader followed last, until they scroll by themselves. */
  followed: { current: string | null };
}) {
  const active = useReading(groups, complete, followed);
  return (
    <nav className="api-toc" aria-label="On this page">
      <p className="api-toc__head">On this page</p>
      <ContentsLinks groups={groups} active={active} openapi={openapi} follow={follow} programs="group" />
    </nav>
  );
}

/** On a narrower screen, a bar that stays under the masthead and opens to the same list, the texts for programs a
 *  row of it (no control floats over the text). */
function PhoneContents({
  groups,
  openapi,
  follow,
}: {
  groups: ReturnType<typeof grouped>;
  openapi: string | null;
  follow: (id: string) => void;
}) {
  // The list is drawn only while the bar is open (a folded list is no part of the page).
  const [open, setOpen] = useState(false);
  return (
    <details
      className="api-contents"
      id="contents"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>
        <FoldChevron />
        On this page
      </summary>
      {open ? (
        <nav aria-label="On this page" className="api-contents__list">
          <ContentsLinks
            groups={groups}
            active={null}
            openapi={openapi}
            follow={follow}
            programs="row"
            onFollow={() => {
              setOpen(false);
            }}
          />
        </nav>
      ) : null}
    </details>
  );
}

/** What the first request is asked with: the server's organisms, and whether the document has come. */
interface FirstOrganisms {
  status: "loading" | "done" | "failed";
  held: number;
  retry: () => void;
  /** The organism the first request asks, and what the page still reads to ask it (the API's document, for the
   *  convert endpoint's parameters; the graph's showcase, for its first case), or null. */
  organism: string;
  reading: "document" | "showcase" | null;
}

/** What came of the first request: its answer, and the request it came for (an answer is shown only with the request
 *  it answers: another organism in view asks another request, and the answer of the one before goes with it), the
 *  same request without its release beside it, how many answers came, and the press that asks. */
function useFirstAnswer(origin: string, spec: RequestSpec | null) {
  const [came, setCame] = useState<{
    url: string;
    answer: Exchange | "asking" | "unreachable" | "late";
  } | null>(null);
  const asked = spec ? requestUrl("", spec) : null;
  const answer = came && (asked === null || came.url === asked) ? came.answer : null;
  const setAnswer = (url: string, value: Exchange | "asking" | "unreachable" | "late") => {
    setCame({ url, answer: value });
  };
  const [other, setOther] = useState<{ spec: RequestSpec; exchange: Exchange } | null>(null);
  const [sent, setSent] = useState(0);
  // The request out, if one is: a press while it is out sends nothing more, and leaving the page cancels it (its wait
  // ends with it, so the next page never shows a wait of this one).
  const asking = useRef<{ controller: AbortController; done: () => void; url: string } | null>(null);
  /** Cancel what was asked: its request and its wait. */
  const cancel = useCallback(() => {
    asking.current?.controller.abort();
    asking.current?.done();
    asking.current = null;
  }, []);
  // Leaving the page cancels what was asked; so does another request named (another organism in view).
  useEffect(() => cancel, [cancel]);
  useEffect(() => {
    if (asking.current && asked !== null && asking.current.url !== asked) cancel();
  }, [asked, cancel]);
  const run = () => {
    // The button keeps the focus all along.
    if (asking.current || !spec) return;
    const controller = new AbortController();
    // The wait is the site's one sign of a wait: the masthead's pen, after 150 ms.
    const done = beginWait();
    const url = requestUrl("", spec);
    const out = { controller, done, url };
    asking.current = out;
    setAnswer(url, "asking");
    setOther(null);
    const alone = withoutRelease(spec);
    const settle = () => {
      done();
      if (asking.current === out) asking.current = null;
    };
    Promise.all([
      send("GET", requestUrl(origin, spec), null, controller.signal),
      alone ? send("GET", requestUrl(origin, alone), null, controller.signal).catch(() => null) : null,
    ]).then(
      ([exchange, without]) => {
        settle();
        setAnswer(url, exchange);
        setSent((n) => n + 1);
        setOther(alone && without ? { spec: alone, exchange: without } : null);
      },
      (error: unknown) => {
        settle();
        if (controller.signal.aborted || isAbort(error)) return;
        setAnswer(url, error instanceof TimeoutError ? "late" : "unreachable");
      },
    );
  };
  return { answer, other, sent, run };
}

/** A first request, above everything else: a conversion of the graph in view with its path (the first case of its
 *  showcase) in a sentence and a button, and beside them its answer as this server recorded it (the showcase), drawn
 *  still, the plate's signature line naming the request. On a press its answer comes: its status and best targets in
 *  a line, then the answer as text beside the same drawing, now in ink (components/api/DrawnAnswer.tsx), the whole
 *  answer one press away. Where the request names the release it is read at, the same request without it is asked
 *  beside it, and where its answer differs, a line says what it answers and opens it in the console. While the page
 *  still reads what it asks with, the section is drawn at its size, its button inert; without a request it can ask
 *  (the organisms not read, none held) it says why, never a request that cannot answer. */
function FirstRequest({
  origin,
  spec,
  recorded,
  organisms,
  onOther,
}: {
  origin: string;
  /** The first request (`firstRequest` of lib/apiExamples.ts); null while it is not known. */
  spec: RequestSpec | null;
  /** The answer this server recorded for it (its showcase's case), drawn before it is sent; null: none. */
  recorded: ConversionResult | null;
  organisms: FirstOrganisms;
  /** Open a request in the convert endpoint's console (null: the page has no console of it). */
  onOther: ((spec: RequestSpec) => void) | null;
}) {
  const { answer, other, sent, run } = useFirstAnswer(origin, spec);
  const exchange = typeof answer === "object" && answer !== null ? answer : null;
  const summary = exchange ? firstSummary(exchange) : null;
  const otherSummary = other?.exchange.status === 200 ? firstSummary(other.exchange) : null;
  const drawn = exchange && spec ? conversionOf(exchange.raw) : null;
  // The drawing: the answer that came (in ink, beside its JSON), else the one this server recorded (still).
  const pictured = drawn ?? (exchange ? null : recorded);
  return (
    <section
      className={`api-first${spec && pictured ? " api-first--drawn" : ""}`}
      id="first-request"
      aria-labelledby="first-request-title"
      aria-busy={answer === "asking"}
    >
      <div className="api-first__head">
        <h2 id="first-request-title" className="api-first__title">
          A first request
        </h2>
        {spec ? (
          <>
            <FirstSentence spec={spec} />
            <div className="api-first__run">
              <Button
                variant="primary"
                onClick={run}
                aria-disabled={answer === "asking" ? true : undefined}
                className={answer === "asking" ? "is-busy" : ""}
              >
                {answer === "asking" ? "Asking…" : "Send it"}
              </Button>
              {answer !== null && answer !== "asking" ? <FirstStatus answer={answer} summary={summary} /> : null}
            </div>
            {other && summary && otherSummary && otherSummary !== summary ? (
              <OtherReading
                summary={otherSummary}
                onOpen={
                  onOther
                    ? () => {
                        onOther(other.spec);
                      }
                    : null
                }
              />
            ) : null}
          </>
        ) : (
          <NoFirstRequest organisms={organisms} />
        )}
      </div>
      {spec && pictured ? (
        <DrawnAnswer
          raw={drawn && exchange ? exchange.raw : null}
          result={pictured}
          request={`GET ${requestUrl("", spec)}`}
          penKey={`first-request|${String(sent)}|${requestUrl("", spec)}`}
          what="The first request's answer: its JSON"
        />
      ) : null}
      {spec && exchange ? (
        <details className="api-first__whole">
          <summary>
            <FoldChevron />
            The whole answer, as sent
          </summary>
          <ExchangeView exchange={exchange} what="The first request's answer" />
        </details>
      ) : null}
    </section>
  );
}

/** What the same request answers without the release it is read at, where it differs; it opens in the console. */
function OtherReading({ summary, onOpen }: { summary: string; onOpen: (() => void) | null }) {
  return (
    <p className="api-first__other">
      Without <Mono>from_release</Mono>: {statusWords(summary)}.
      {onOpen ? (
        <>
          {" "}
          <Button className="api-first__open" onClick={onOpen}>
            Open it in Try it
          </Button>
        </>
      ) : null}
    </p>
  );
}

/** The first request in a sentence, in Convert's words: what it converts, the release it is read at, to what and at
 *  which release, in which graph (its common name, as the masthead names it), and that its path comes with it. */
function FirstSentence({ spec }: { spec: RequestSpec }) {
  const value = (name: string) => spec.values[name] ?? "";
  const organism = value("organism");
  return (
    <p className="api-card__text api-first__sentence">
      Convert <Mono>{value("identifier")}</Mono>
      {value("from_release") ? (
        <>
          , read at release <Mono>{value("from_release")}</Mono>,
        </>
      ) : null}{" "}
      to {value("to_database") ? <Mono>{value("to_database")}</Mono> : "its gene"}
      {value("to_release") ? (
        <>
          {" "}
          at release <Mono>{value("to_release")}</Mono>
        </>
      ) : null}{" "}
      in the {commonName(organism) ?? organismName(organism)} graph
      {value("explain") === "true" ? ", with its path" : ""}.
    </p>
  );
}

/** The first request while there is none to send: while the page still reads what it asks with, the card at its
 *  size with its buttons in their places, inert; else why it has none (the organisms not read, with Try again; none
 *  held; no identifier of the graph). */
function NoFirstRequest({ organisms }: { organisms: FirstOrganisms }) {
  const loading =
    organisms.status === "loading" || (organisms.status === "done" && organisms.held > 0 && organisms.reading !== null);
  if (loading)
    return (
      <>
        <p className="api-card__text api-first__sentence" role="status">
          {organisms.status === "loading"
            ? "Reading this server's organisms, to ask with an identifier of one of its graphs…"
            : organisms.reading === "showcase"
              ? "Reading this graph's showcase, to ask with its first case…"
              : "Reading the API's document, to ask with its example…"}
        </p>
        <div className="api-first__run" inert>
          <Button variant="primary">Send it</Button>
        </div>
      </>
    );
  return (
    <div className="api-first__missing" role="status">
      <p className="api-card__text">
        {organisms.status === "failed"
          ? "The list of this server's organisms could not be read, so the page has no identifier to ask with yet."
          : organisms.held === 0
            ? "This server holds no graph, so there is nothing to convert."
            : `The page knows no identifier of the ${organisms.organism} graph: write one into the console of GET …/convert under Conversion below.`}
      </p>
      {organisms.status === "failed" ? <Button onClick={organisms.retry}>Try again</Button> : null}
    </div>
  );
}

/** The same request without the release it is read at (`from_release`), where it names one. */
function withoutRelease(spec: RequestSpec): RequestSpec | null {
  if (!spec.values["from_release"]) return null;
  return { ...spec, values: { ...spec.values, from_release: "" } };
}

/** The first request's status line: what its answer says (a refusal with its status first), or, where the answer
 *  cannot be read, what came and where to see it. */
function FirstStatus({ answer, summary }: { answer: Exchange | "unreachable" | "late"; summary: string | null }) {
  return (
    <p className="api-first__summary" role="status">
      {answer === "late" ? (
        "No answer came in time; press Send it to ask again."
      ) : answer === "unreachable" ? (
        "No answer came from the server; press Send it to ask again."
      ) : (
        <FirstStatusWords exchange={answer} summary={summary} />
      )}
    </p>
  );
}

function FirstStatusWords({ exchange, summary }: { exchange: Exchange; summary: string | null }) {
  if (summary === null)
    return (
      <>
        The answer is not JSON (<Mono>{exchange.status}</Mono>, <Mono>{plural(exchange.bytes, "byte")}</Mono>); see it
        as sent below.
      </>
    );
  return exchange.status >= 200 && exchange.status < 300 ? (
    <>{statusWords(summary)}</>
  ) : (
    <>
      <Mono strong>{exchange.status}</Mono> {statusWords(summary)}
    </>
  );
}

/** What an answer of convert says, in a line: its status and best targets (a string without its JSON quotes), or
 *  null where its text is not JSON. A refusal's status is said before it (`503 error server_busy`); a success's is
 *  not: its status word says it. */
function firstSummary(exchange: Exchange): string | null {
  const { raw } = exchange;
  if (!isJson(raw)) return null;
  const text = (path: string[]) => {
    const value = rawValueAt(raw, path);
    return value?.startsWith('"') ? (JSON.parse(value) as string) : value;
  };
  const status = text(["status"]);
  if (status === null) {
    const code = text(["error", "code"]);
    return code ? `error ${code}` : `no status (${String(exchange.status)})`;
  }
  const targets: string[] = [];
  for (let i = 0; ; i++) {
    const best = rawValueAt(raw, ["candidates", String(i), "best"]);
    if (best === null) break;
    if (best === "true") targets.push(text(["candidates", String(i), "target"]) ?? "");
  }
  return `status ${status}${targets.length ? `, best ${targets.join(", ")}` : ""}`;
}

/** The best targets a status line names before it counts the rest (a tie of many is a long list: its JSON holds
 *  every one). */
const NAMED_TARGETS = 3;

/** A status line as it is written: past `NAMED_TARGETS` best targets, the first two and how many more. */
function statusWords(summary: string): string {
  const [head = "", list] = summary.split(", best ");
  const targets = list === undefined ? [] : list.split(", ");
  if (targets.length <= NAMED_TARGETS) return summary;
  return `${head}, best ${targets.slice(0, 2).join(", ")} and ${String(targets.length - 2)} more (each in the JSON)`;
}

/** Whether a text is JSON. */
function isJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

/** The fields of the recorded answer annotated: what a reader weighs, in the document's own words. */
const READ_FIELDS: { path: string[]; schema: string }[] = [
  { path: ["status"], schema: "ConversionResult" },
  { path: ["match"], schema: "ConversionResult" },
  { path: ["read_at"], schema: "ConversionResult" },
  { path: ["read_at_given"], schema: "ConversionResult" },
  { path: ["final_database"], schema: "ConversionResult" },
  { path: ["candidates", "0", "target"], schema: "Candidate" },
  { path: ["candidates", "0", "best"], schema: "Candidate" },
  { path: ["route"], schema: "ConversionResult" },
  { path: ["change"], schema: "ConversionResult" },
  { path: ["decided_by"], schema: "ConversionResult" },
  { path: ["record_answer"], schema: "ConversionResult" },
  { path: ["other_readings"], schema: "ConversionResult" },
  { path: ["notes"], schema: "ConversionResult" },
];

/** The characters of a recorded value written in the annotated answer (a longer one is cut there, its length said). */
const LONG_VALUE = 80;

/** Inline marks of a rule's text: `code` and **strong**. */
function Marked({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, i) =>
        i % 2 ? (
          <code key={i} className="mono">
            {part}
          </code>
        ) : (
          part.split("**").map((piece, j) => (j % 2 ? <strong key={`${i}-${j}`}>{piece}</strong> : piece))
        ),
      )}
    </>
  );
}

/** The section "Reading an answer" of /llms-full.txt (the API's one text of its rules), as its list of rules. */
function useReadingRules(): { state: "loading" | "done" | "failed"; rules: string[] } {
  const [result, setResult] = useState<{ state: "loading" | "done" | "failed"; rules: string[] }>({
    state: "loading",
    rules: [],
  });
  useEffect(() => {
    const controller = new AbortController();
    // A request in hand: the masthead's wait, for as long as it is out.
    const done = beginWait();
    fetch("/llms-full.txt", { signal: controller.signal, headers: { Accept: "text/markdown, text/plain" } })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .finally(done)
      .then(
        (text) => {
          const start = text.indexOf("\n## Reading an answer");
          const end = start < 0 ? -1 : text.indexOf("\n## ", start + 4);
          const body = start < 0 ? "" : text.slice(start, end < 0 ? undefined : end);
          const rules = body
            .split("\n")
            .filter((line) => line.startsWith("- "))
            .map((line) => line.slice(2));
          setResult({ state: rules.length ? "done" : "failed", rules });
        },
        () => {
          if (!controller.signal.aborted) setResult({ state: "failed", rules: [] });
        },
      );
    return () => {
      done();
      controller.abort();
    };
  }, []);
  return result;
}

/** A rule's lead (its words in bold, else its first sentence) and the rest, which opens on demand. */
function ruleParts(rule: string): { lead: string; rest: string } {
  const bold = /^\*\*([^*]+)\*\*\s*(.*)$/s.exec(rule);
  if (bold) return { lead: bold[1] ?? "", rest: bold[2] ?? "" };
  const { first, rest } = firstSentence(rule);
  return { lead: first, rest };
}

/** How to read an answer: the rules, each a line that opens to the whole rule, then the convert endpoint's recorded
 *  answer annotated field by field (one press away). */
function ReadingAnAnswer({
  doc,
  raw,
  request,
  docFailed,
}: {
  doc: OpenApiDocument | null;
  raw: string | null;
  /** The request the document recorded the answer of (its parameters' examples), where it states it whole. */
  request: RequestSpec | null;
  /** The document could not be read: its place says so (a place held for it would wait for nothing). */
  docFailed: boolean;
}) {
  const rules = useReadingRules();
  const recorded =
    raw !== null
      ? rawValueAt(raw, [
          "paths",
          `${API_BASE}/organisms/{organism}/convert`,
          "get",
          "responses",
          "200",
          "content",
          "application/json",
          "example",
        ])
      : null;
  // The recorded request's query parameters as sent (a parameter without an example was not sent).
  const asked = request ? request.order.filter((name) => request.values[name]) : [];
  const describe = (schema: string, field: string) =>
    doc ? (fieldsOf(doc, schema).find((f) => f.name === field)?.description ?? "") : "";
  return (
    <div className="api-reading">
      {rules.state === "done" ? (
        <ul className="api-list api-reading__list">
          {rules.rules.map((rule, i) => {
            const { lead, rest } = ruleParts(rule);
            return (
              <li key={i}>
                <p className="api-rule__plain">
                  <strong>
                    <Marked text={lead} />
                  </strong>
                  {rest ? (
                    <>
                      {" "}
                      <Marked text={rest} />
                    </>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ul>
      ) : rules.state === "failed" ? (
        <p className="muted">
          The rules could not be read from <a href="/llms-full.txt">/llms-full.txt</a>, where they are written.
        </p>
      ) : (
        <Skeleton height={220} />
      )}
      <p className="api-card__source">
        From <a href="/llms-full.txt">/llms-full.txt</a>, section &quot;Reading an answer&quot;: the same rules the API
        gives language models.
      </p>
      <div className="api-reading__figure">
        <h3 className="api-part__title">A recorded answer, annotated</h3>
        {recorded !== null && doc ? (
          <dl className="api-annotated">
            {READ_FIELDS.map(({ path, schema }) => {
              const value = rawValueAt(recorded, path);
              if (value === null) return null;
              const name = path[path.length - 1] ?? "";
              const key = path.length > 1 ? `candidates[0].${name}` : name;
              return (
                <div key={key} className="api-annotated__row">
                  <dt>
                    <Mono>{key}</Mono>{" "}
                    {value.length > LONG_VALUE ? (
                      // A long value (a list of objects) is cut at its first characters, its length said: it is whole
                      // in the convert endpoint's recorded answer.
                      <>
                        <Mono strong>{value.slice(0, LONG_VALUE)}…</Mono>{" "}
                        <span className="schema__count">{value.length} characters as written</span>
                      </>
                    ) : (
                      <Mono strong>{value}</Mono>
                    )}
                  </dt>
                  <dd>
                    <Prose text={describe(schema, name)} literal />
                  </dd>
                </div>
              );
            })}
          </dl>
        ) : docFailed ? (
          <DocumentFailed what="The recorded answer" />
        ) : (
          <Skeleton height={320} />
        )}
        <p className="api-card__source">
          The convert endpoint&apos;s recorded answer in <Mono>/api/v1/openapi.json</Mono>
          {asked.length ? (
            <>
              , of the request{" "}
              {asked.map((name, i) => (
                <Fragment key={name}>
                  {i ? ", " : ""}
                  <Mono>
                    {name}={request?.values[name]}
                  </Mono>
                </Fragment>
              ))}
            </>
          ) : null}
          : each value as written there (strings in their JSON quotes), each meaning the document&apos;s description of
          its field.
        </p>
      </div>
    </div>
  );
}

/** What the API's document holds, where the document could not be read: said in its place, with where it is retried. */
function DocumentFailed({ what }: { what: string }) {
  return (
    <p className="muted">
      {what} could not be read: the request of <Mono>/api/v1/openapi.json</Mono> failed (Endpoints, below, asks it
      again).
    </p>
  );
}

type ErrorEntry = ReturnType<typeof useVocabulary>["errors"] extends Map<string, infer E> ? E : never;

/** Whether a retry helps, and after what, as the vocabulary says it (`retryable`, `retry_after`). */
function retryWords(e: { retryable: boolean; retryAfter: boolean }): { short: string; long: string } {
  if (!e.retryable) return { short: "no", long: ": change the request" };
  return e.retryAfter
    ? { short: "yes", long: ", after Retry-After" }
    : { short: "yes", long: "; no Retry-After is sent" };
}

/** The GET endpoints whose success carries no `ETag`, as the document declares their headers. */
function withoutEtag(list: Endpoint[]): Endpoint[] {
  return list.filter(
    (e) =>
      e.method === "GET" &&
      !e.answers.some((a) => a.status.startsWith("2") && a.headers.some((h) => h.name === "ETag")),
  );
}

/** Words in a list: "a", "a and b", "a, b and c". */
function inWords(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;
}

/** Which answers carry a header, as the document declares each answer's headers: every answer, the refusals of some
 *  statuses, or the successes (or answers) of so many endpoints. */
function carriedBy(list: Endpoint[], name: string): string {
  const answers = list.flatMap((e) =>
    e.answers.map((a) => ({ endpoint: e.key, status: a.status, headers: a.headers })),
  );
  const carrying = answers.filter((a) => a.headers.some((h) => h.name === name));
  if (!answers.length || carrying.length === answers.length) return "every answer";
  if (!carrying.length) return "no answer the document declares";
  const statuses = [...new Set(carrying.map((a) => a.status))].sort();
  const endpoints = new Set(carrying.map((a) => a.endpoint));
  if (statuses.every((s) => Number(s) >= 400)) return `the refusals ${inWords(statuses)}`;
  const kind = statuses.every((s) => s.startsWith("2")) ? "the success" : "the answers";
  if (endpoints.size === 1) return `${kind} of ${[...endpoints][0] ?? ""}`;
  return `${kind} of ${String(endpoints.size)} of the ${String(list.length)} endpoints`;
}

/** The headers of the answers: those the document describes once (`components/headers`), each with which answers
 *  carry it and what it says, then those only one endpoint's answers carry. */
export function HeadersOfAnswers({ shared, list }: { shared: Header[]; list: Endpoint[] }) {
  const named = new Set(shared.map((h) => h.name));
  const own = new Map<string, Header>();
  for (const e of list)
    for (const a of e.answers)
      for (const h of a.headers) if (!named.has(h.name) && !own.has(h.name)) own.set(h.name, h);
  return (
    <>
      <dl className="api-header-list">
        {[...shared, ...own.values()].map((h) => (
          <div key={h.name} className="api-header-list__row">
            <dt>
              <Mono strong>{h.name}</Mono> <span className="api-header-list__where">{carriedBy(list, h.name)}</span>
            </dt>
            <dd>
              <Prose text={h.description} literal />
            </dd>
          </div>
        ))}
      </dl>
      <p className="api-card__source">
        The headers of <Mono>/api/v1/openapi.json</Mono> (<Mono>components.headers</Mono>, and those of one
        endpoint&apos;s answers in place), each in the document&apos;s words; which answers carry each is read from the
        headers the document declares for every answer (an endpoint&apos;s own: its Response tab, under each status).
      </p>
    </>
  );
}

/** The headers every answer carries, for the row's line ("X-Request-ID and Server-Timing on every answer"). */
function everyAnswerCarries(shared: Header[], list: Endpoint[]): string {
  const every = shared.filter((h) => carriedBy(list, h.name) === "every answer").map((h) => h.name);
  return every.length ? `${inWords(every)} on every answer` : "the headers of the answers";
}

/** A list in words: "a", "a and b", "a, b and c". */
function listed(items: ReactNode[]): ReactNode {
  return items.map((item, i) => (
    <span key={i}>
      {i === 0 ? "" : i === items.length - 1 ? " and " : ", "}
      {item}
    </span>
  ));
}

/** A part of the conventions: its heading and what it says, flat (the row of Conventions is the one fold). */
function Convention({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="api-convention" aria-label={title}>
      <h3 className="api-part__title">{title}</h3>
      {children}
    </section>
  );
}

/** The conventions every endpoint shares, each a headed part. */
function Conventions({
  limits,
  limitFields,
  limitsFailed,
  timing,
  uncached,
  headers,
  list,
  docFailed,
}: {
  limits: LimitsResponse | null;
  limitFields: ReturnType<typeof fieldsOf>;
  limitsFailed: boolean;
  timing: string | null;
  uncached: Endpoint[];
  /** The headers the document describes once; null: the document has not come. */
  headers: Header[] | null;
  list: Endpoint[];
  /** The document could not be read. */
  docFailed: boolean;
}) {
  const [errorExample, setErrorExample] = useState<Exchange | "asking" | "failed" | null>(null);
  const askError = () => {
    setErrorExample("asking");
    send("GET", `${API_BASE}/organisms/not_an_organism`, null).then(setErrorExample, () => {
      setErrorExample("failed");
    });
  };
  // The bounds the API names as per-client allowances: configured, and applied only where it enforces them.
  const allowances = new Set(limits?.allowance_fields ?? []);
  const allowancesOff = limits !== null && !limits.allowances_enforced;
  return (
    <div className="api-conventions">
      <Convention title="Requests and answers">
        <ul className="api-list">
          <li>
            Every endpoint is under <Mono>{API_BASE}</Mono> and answers JSON (<Mono>application/json</Mono>); a batch
            can also answer a table (<Mono>format=tsv</Mono>).
          </li>
          <li>
            A <Mono>GET</Mono> takes its arguments in the query; the batch is a <Mono>POST</Mono> of a JSON body with{" "}
            <Mono>Content-Type: application/json</Mono>. A query parameter the endpoint does not take, or one given
            twice, is refused.
          </li>
          <li>
            An organism is its Ensembl production name (<Mono>homo_sapiens</Mono>) or a short name IDTrack knows (
            <Mono>human</Mono>); <Mono>GET /organisms</Mono> lists those this server holds.
          </li>
          <li>
            A result is IDTrack&apos;s <Mono>to_dict()</Mono>, unchanged: a float is written as the shortest text that
            reads back as the same double, which JSON parsers read exactly. The API adds two things of its own, each
            said to be the API&apos;s: the stable <Mono>error.code</Mono> of a batch item that failed, and around a
            list&apos;s answers and its dating the <Mono>organism</Mono> and the <Mono>arguments</Mono> as read.
          </li>
          <li>
            No key and no cookie: any page may call the API from a browser (CORS{" "}
            <Mono>Access-Control-Allow-Origin: *</Mono>).
          </li>
          <li>
            A success of a <Mono>GET</Mono> carries an <Mono>ETag</Mono>: sent back as <Mono>If-None-Match</Mono>, an
            unchanged answer is <Mono>304</Mono>, without a search.{" "}
            {uncached.length ? (
              <>
                None is sent by{" "}
                {listed(
                  uncached.map((e) => (
                    <Mono key={e.key}>
                      {e.method} {tocPath(e.path)}
                    </Mono>
                  )),
                )}{" "}
                (their answers are never kept),
              </>
            ) : (
              <>None is sent</>
            )}{" "}
            by a <Mono>POST</Mono> or by a refusal (Headers, below; an endpoint&apos;s own: its Response tab).
          </li>
        </ul>
      </Convention>
      <Convention title="Headers">
        {headers ? <p className="api-card__text">{everyAnswerCarries(headers, list)}.</p> : null}
        {headers ? (
          <HeadersOfAnswers shared={headers} list={list} />
        ) : docFailed ? (
          <DocumentFailed what="The headers" />
        ) : (
          <Skeleton height={160} />
        )}
      </Convention>
      <Convention title="Errors">
        <p className="api-card__text">
          Every answer that is not a success is one object, <Mono>{`{"error": {...}}`}</Mono>, with a stable{" "}
          <Mono>code</Mono> (Error codes), a <Mono>message</Mono> that says what to change, the <Mono>argument</Mono> it
          is about and the values it <Mono>allowed</Mono>, where there are any, the <Mono>details</Mono> of a request of
          the wrong shape, and the <Mono>request_id</Mono>. Ask this server for an organism it does not hold:
        </p>
        <p className="api-card__request">
          <Mono>GET /api/v1/organisms/not_an_organism</Mono>
          {typeof errorExample === "object" && errorExample ? (
            <>
              {" "}
              → <Mono strong>{errorExample.status}</Mono>
            </>
          ) : null}
        </p>
        {typeof errorExample === "object" && errorExample ? (
          <pre className="raw api-raw">{errorExample.raw}</pre>
        ) : errorExample === "failed" ? (
          <p className="api-card__text">No answer came from the server.</p>
        ) : (
          <Button
            className="api-card__ask"
            onClick={() => {
              if (errorExample !== "asking") askError();
            }}
            aria-disabled={errorExample === "asking" ? true : undefined}
          >
            {errorExample === "asking" ? "Asking…" : "Ask this server"}
          </Button>
        )}
      </Convention>
      <Convention title="Bounds of this server">
        {limits && limitFields.length ? (
          <ul className="api-bounds">
            {limitFields.map((f) => {
              const value = (limits as unknown as Record<string, unknown>)[f.name];
              const allowance = allowances.has(f.name);
              return (
                <li key={f.name} className={`api-bounds__row${allowance ? " api-bounds__row--allowance" : ""}`}>
                  <p className="api-bounds__head">
                    <Mono>{f.name}</Mono>{" "}
                    <span className="api-bounds__value">
                      <Mono strong>
                        {typeof value === "number"
                          ? boundValue(f.name, value)
                          : Array.isArray(value)
                            ? `${value.length} names`
                            : String(value)}
                      </Mono>
                    </span>
                    {allowance && allowancesOff ? (
                      <span className="api-bounds__state">configured, not applied on this server</span>
                    ) : null}
                  </p>
                  <p className="api-bounds__meaning">
                    <Prose text={f.description} literal />
                    {Array.isArray(value) ? (
                      <>
                        {" "}
                        {value.map((v, i) => (
                          <span key={String(v)}>
                            {i ? ", " : ""}
                            <Mono>{String(v)}</Mono>
                          </span>
                        ))}
                        .
                      </>
                    ) : null}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : limitsFailed ? (
          <p className="muted">The bounds could not be read: the request of /api/v1/limits failed.</p>
        ) : (
          <Skeleton height={160} />
        )}
        <p className="api-card__source">
          <Mono>GET /api/v1/limits</Mono>, each bound with the document&apos;s description of it; the per-client
          allowances are those <Mono>allowance_fields</Mono> names
          {allowancesOff ? ", configured but not applied on this server (allowances_enforced is false)" : ""}. A
          parameter&apos;s fixed bounds (a length, a range) stand with the parameter.
        </p>
      </Convention>
      <Convention title="Timing">
        <p className="api-card__text">
          Every answer carries <Mono>Server-Timing</Mono>, in milliseconds measured by the server, readable by any page
          (it is exposed to every origin). Its metrics, in the API&apos;s words (<Mono>x-metrics</Mono> of the header in
          the document):
        </p>
        <dl className="api-timing">
          {Object.entries(TIMING_METRICS).map(([name, meaning]) => (
            <div key={name}>
              <dt>
                <Mono strong>{name}</Mono>
              </dt>
              <dd>
                <Prose text={meaning} literal />
              </dd>
            </div>
          ))}
        </dl>
        {timing ? (
          <p className="api-card__request">
            This page&apos;s request of the document: <Mono>Server-Timing: {timing}</Mono>
            {parseServerTiming(timing).length ? null : " (not read)"}
          </p>
        ) : null}
      </Convention>
    </div>
  );
}

/** How a program, an agent or another automated client should use the API: rules, each opening to its whole text. */
function ForPrograms({
  limits,
  waitCodes,
}: {
  limits: LimitsResponse | null;
  /** The error codes whose answers carry `Retry-After`, with their status. */
  waitCodes: [string, { status: number }][];
}) {
  return (
    <ol className="api-rules">
      <li>
        <p className="api-rule__plain">
          <strong>Read the document.</strong> <a href={`${API_BASE}/openapi.json`}>/api/v1/openapi.json</a> describes
          every endpoint, parameter and field (with the meaning of each), every closed set of codes as an enumeration,
          the error codes of each endpoint and a recorded answer of each, with the request it answers;{" "}
          <a href="/llms-full.txt">/llms-full.txt</a> says the rules in one text, and <Mono>GET {API_BASE}</Mono> names
          every endpoint.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Send and read JSON.</strong> Ask with <Mono>Accept: application/json</Mono>; send a body as{" "}
          <Mono>application/json</Mono>, typed strictly (a release is a number, never <Mono>&quot;115&quot;</Mono>).
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Branch on the code, not the message.</strong> <Mono>error.code</Mono> is stable; the message is for
          people and may change. A code that is not retryable (Error codes) will not change on a retry: change the
          request.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Wait when told to.</strong>{" "}
          {waitCodes.length ? (
            <>
              On{" "}
              {listed(
                waitCodes.map(([code, e]) => (
                  <Mono key={code}>
                    {e.status} {code}
                  </Mono>
                )),
              )}
              , the answer carries <Mono>Retry-After</Mono>: wait that many seconds, then retry; wait longer each time
              it repeats.
            </>
          ) : (
            <>
              Where an answer carries <Mono>Retry-After</Mono>, wait that many seconds, then retry; wait longer each
              time it repeats.
            </>
          )}{" "}
          How to go on after each code is the vocabulary&apos;s <Mono>retry</Mono> (Error codes); the recipe below
          follows it.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Many identifiers, one request.</strong> Send up to{" "}
          {limits ? <Mono>{groupedInteger(limits.batch_max)}</Mono> : "the bound of"} identifiers in one{" "}
          <Mono>POST …/convert/batch</Mono> rather than one request each: the results come in input order, each with its
          own status, and an identifier whose conversion fails is that item&apos;s error (with its <Mono>code</Mono>).
          An identifier the API refuses at its boundary (too long, control characters) refuses the whole batch, with
          every such index in <Mono>details</Mono>: correct it and send again. An item that is another item of the same
          batch with <Mono>-</Mono>, <Mono>.</Mono> or <Mono>_</Mono> and a number appended (<Mono>TP53-1</Mono>,{" "}
          <Mono>TP53_10</Mono>) can be answered as its copy; send <Mono>&quot;read_copies&quot;: false</Mono> to convert
          every item alone.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Ask for the path only when you read it.</strong> <Mono>explain=true</Mono> adds every candidate&apos;s
          path; an answer over {limits ? <Mono>{groupedInteger(limits.response_max_bytes)}</Mono> : "the bound of"}{" "}
          bytes is refused (<Mono>response_too_large</Mono>), never cut.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Keep to the bounds of /limits.</strong> They are under Conventions, Bounds of this server: at most{" "}
          {limits ? <Mono>{limits.identifier_max_length}</Mono> : "the bound of"} characters per identifier,{" "}
          {limits ? <Mono>{pythonFloat(limits.request_seconds)}</Mono> : "the budget of"} s of search per request (from
          when its search begins), {limits ? <Mono>{pythonFloat(limits.search_seconds)}</Mono> : "the budget of"} s per
          identifier&apos;s search, and at most{" "}
          {limits ? <Mono>{pythonFloat(limits.queue_seconds)}</Mono> : "the bound of"} s waiting for a worker (longer is{" "}
          <Mono>503 server_busy</Mono>, unsearched); the rate is {rateWords(limits)}.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Read meanings from the server.</strong> <Mono>/vocabulary</Mono> gives the meaning of every code of an
          answer (status, route, change, note, step reason, …) and every error code; it, <Mono>/organisms</Mono> and{" "}
          <Mono>/version</Mono> change only when the server&apos;s graphs or versions do (<Mono>/version</Mono> names
          each graph&apos;s content digest), so they can be kept between runs.
        </p>
      </li>
      <li>
        <p className="api-rule__plain">
          <strong>Quote the request id</strong> (<Mono>error.request_id</Mono>, also the <Mono>X-Request-ID</Mono>{" "}
          header of every answer) when reporting an <Mono>internal_error</Mono>.
        </p>
      </li>
    </ol>
  );
}

/** The error codes of `/vocabulary`: each its status, whether a retry helps (and after what), and what it says. */
function ErrorCodes({ errors }: { errors: [string, ErrorEntry][] }) {
  return errors.length ? (
    <div className="table-wrap" role="region" aria-label="Table of error codes" tabIndex={0}>
      <table className="table table--compact table--cards api-errors">
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col" className="num">
              Status
            </th>
            <th scope="col">Retry</th>
            <th scope="col">What it says, and how to go on</th>
          </tr>
        </thead>
        <tbody>
          {errors.map(([code, e]) => {
            const retry = retryWords(e);
            return (
              <tr key={code}>
                <td data-label="Code">
                  <Mono strong>{code}</Mono>
                </td>
                <td data-label="Status" className="num">
                  <Mono>{e.status}</Mono>
                </td>
                <td data-label="Retry">
                  {retry.short}
                  <span className="api-errors__long">{retry.long}</span>
                </td>
                <td data-label="When" className="cell-wrap">
                  {/* One child: in the cards of a phone, prose with code wraps as one paragraph. */}
                  <span className="cell-value">
                    <strong>{e.title}</strong> <Prose text={e.meaning} literal /> <Prose text={e.retry} literal />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="muted">
      The API&apos;s vocabulary did not answer; the codes are in the OpenAPI document&apos;s answers of each endpoint.
    </p>
  );
}

const INSTALL = `pip install idtrack                  # the package
pip install "idtrack[harmonize]"     # with HarmonizeFeatures, for count matrices`;

const HARMONIZE_EXAMPLE = `from idtrack.harmonize import HarmonizeFeatures

harmonizer = HarmonizeFeatures(
    project_name="my_project",
    data_h5ad_dict={"study_a": "study_a.h5ad", "study_b": "study_b.h5ad"},
    project_local_repository="./harmonization",  # the result cache, one JSON file per dataset
    idtrack_local_repository="./idtrack_cache",  # the local repository that holds the graph
    to_release=116,
    organism="homo_sapiens",
    to_database="HGNC Symbol",
    verbosity=0,
)
report = harmonizer.conversion_report()        # one row per input feature
adata = harmonizer.unify_multiple_anndatas(features="union")   # or features="intersect"`;

const PYTHON_EXAMPLE = `from idtrack import API

api = API.fetch("human")  # downloaded once into the repository (./idtrack_cache), then loaded from there
print(api.convert("TP53").targets())
print(api.convert("ENSG00000141510", from_release=100, to_database="HGNC Symbol").targets())`;

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function ApiHead() {
  return (
    <header className="page-head">
      <h1>IDTrack over HTTP</h1>
      <p className="lede">Every answer of this site comes from this API.</p>
    </header>
  );
}

/** What of the reference is open, kept in the address: which endpoints are open (on a phone one at a time), which
 *  rows of "Using the API" and which schemas are, and the requests set into consoles from elsewhere on the page. An
 *  address of the page (`#errors`, `#get-organisms-organism-convert`, `#schema-Candidate`) opens what it names on
 *  arrival (once the document is drawn) and on every change; every row opened writes it. */
function useReference(anchors: ReadonlySet<string>, schemas: ReadonlySet<string>, phone: boolean, settled: boolean) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [guide, setGuide] = useState<ReadonlySet<GuideTab>>(() => new Set());
  const [schemasOpen, setSchemasOpen] = useState<ReadonlySet<string>>(() => new Set());
  // A request set into an endpoint's console from elsewhere on the page (the first request's other reading).
  const [presets, setPresets] = useState<ReadonlyMap<string, RequestSpec>>(() => new Map());
  // Where to bring the window once the page is drawn with the change a press made, and the entry followed last.
  const scrollTo = useRef<string | null>(null);
  const followed = useRef<string | null>(null);
  /** Follow an address of the page: a row of "Using the API" or a schema opened, an endpoint opened (on a phone, the
   *  only one open), and brought into view once drawn (or the part of it named by `place`), its row's button focused.
   *  False where the address is none of these. */
  const follow = useCallback(
    (id: string, place: string = id): boolean => {
      if (!isGuideTab(id) && !anchors.has(id) && !schemas.has(id)) return false;
      if (isGuideTab(id)) setGuide((now) => (now.has(id) ? now : new Set(now).add(id)));
      else if (schemas.has(id)) setSchemasOpen((now) => (now.has(id) ? now : new Set(now).add(id)));
      else
        setOpen((now) =>
          now.has(id) && (!phone || now.size === 1) ? now : phone ? new Set([id]) : new Set(now).add(id),
        );
      scrollTo.current = place;
      followed.current = id;
      // Where nothing changed (the row already open), no drawing follows: the next frame. The row's own button takes
      // the focus (after the page's move of the focus to the address's element, which runs before frames).
      requestAnimationFrame(() => {
        bringIntoView(scrollTo);
        // Its ring is not drawn (the arrival looks as a press leaves it); the keys go on from it.
        document
          .getElementById(id)
          ?.querySelector<HTMLElement>(anchors.has(id) ? ".endpoint__toggle" : ".expandable__summary")
          ?.focus(QUIET_FOCUS);
      });
      return true;
    },
    [anchors, schemas, phone],
  );
  const toggle = (id: string) => {
    const opening = !open.has(id);
    setOpen((now) => {
      if (now.has(id)) {
        const next = new Set(now);
        next.delete(id);
        return next;
      }
      // On a phone one endpoint is open at a time: its console is the one on the screen.
      return phone ? new Set([id]) : new Set(now).add(id);
    });
    if (opening) writeAddress(id);
    else forgetAddress(id);
  };
  /** An endpoint's console set to a request, its row opened on its Try it (the first request's reading without its
   *  release). */
  const openInConsole = (id: string, spec: RequestSpec) => {
    setPresets((now) => new Map(now).set(id, spec));
    follow(id, `${id}-try`);
    writeAddress(id);
  };
  /** A row of Using the API, or a schema, opened or folded by a press. */
  const setGuideRow = (id: GuideTab, opened: boolean) => {
    setGuide((now) => {
      const next = new Set(now);
      if (opened) next.add(id);
      else next.delete(id);
      return next;
    });
    if (opened) writeAddress(id);
    else forgetAddress(id);
  };
  const setSchemaRow = (id: string, opened: boolean) => {
    setSchemasOpen((now) => {
      const next = new Set(now);
      if (opened) next.add(id);
      else next.delete(id);
      return next;
    });
    if (opened) writeAddress(id);
    else forgetAddress(id);
  };
  // After every drawing: the place a press asked for, once.
  useLayoutEffect(() => {
    bringIntoView(scrollTo);
  });
  // The address's fragment, on arrival (once the document is drawn, or known not to come: the rows of Using the API
  // are drawn without it) and on every change.
  useEffect(() => {
    if (!settled) return;
    const read = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && !follow(id)) document.getElementById(id)?.scrollIntoView();
    };
    read();
    window.addEventListener("hashchange", read);
    return () => {
      window.removeEventListener("hashchange", read);
    };
  }, [settled, follow]);
  return { open, guide, schemasOpen, presets, followed, follow, toggle, openInConsole, setGuideRow, setSchemaRow };
}

export function ApiPage() {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const base = `${origin}${API_BASE}`;
  const document = useRequest("openapi", (signal, fresh) => api.openapi({ signal, fresh }));
  const limits = useLimits();
  const vocabulary = useVocabulary();
  const { organisms, facts, status: organismsStatus, retry: retryOrganisms, current } = useOrganisms();
  const heldKey = organisms.map((o) => o.organism).join(" ");
  const held = useMemo(() => (heldKey ? heldKey.split(" ") : []), [heldKey]);
  const { organism, example } = exampleOrganism(held);
  const phone = usePhone();
  const doc = document.state === "done" ? (document.answer.data as OpenApiDocument) : null;
  const raw = document.state === "done" ? document.answer.raw : null;
  const described = organisms.find((o) => o.organism === organism);
  const releases = described?.releases.length
    ? {
        organism,
        first: described.releases[0] ?? 0,
        last: described.releases[described.releases.length - 1] ?? 0,
      }
    : null;
  const list = useMemo(() => (doc ? endpoints(doc) : []), [doc]);
  const groups = useMemo(() => grouped(list), [list]);
  // Every endpoint's example request of this server, and the request its recorded answer is of (made once per
  // document and organisms: a console keeps what is typed into it).
  const examples = useMemo(
    () =>
      new Map(
        list.map((e) => [
          e.anchor,
          {
            example: exampleRequest(e, organism, example, held),
            recorded: recordedRequest(e),
          },
        ]),
      ),
    [list, organism, example, held],
  );
  const timing = document.state === "done" ? (document.answer.serverTiming ?? null) : null;
  const limitFields = doc ? fieldsOf(doc, "LimitsResponse") : [];
  const complete = doc !== null;
  const openapi = doc?.openapi ?? null;

  const convert = list.find((e) => e.key === `GET ${API_BASE}/organisms/{organism}/convert`);
  const convertExample = convert ? (examples.get(convert.anchor)?.example ?? null) : null;
  const first = useFirstRequest({
    convertExample,
    fallback: document.state === "failed" && example ? fallbackFirst(organism, example) : null,
    held,
    ready: organismsStatus === "done",
    inView: current?.organism ?? null,
  });
  const firstSpec = first.spec;

  const anchors = useMemo(() => new Set(list.map((e) => e.anchor)), [list]);
  const schemaNames = useMemo(() => (doc ? schemasOf(doc, list) : []), [doc, list]);
  const schemaAnchors = useMemo(() => new Set(schemaNames.map(schemaAnchor)), [schemaNames]);
  const reference = useReference(anchors, schemaAnchors, phone, complete || document.state === "failed");
  const { open, guide, schemasOpen, presets, followed, toggle, openInConsole, setGuideRow, setSchemaRow } = reference;

  const errors = [...vocabulary.errors.entries()];
  const waitCodes = errors.filter(([, e]) => e.retryable && e.retryAfter);
  const uncached = withoutEtag(list);

  const guidePanel = (id: GuideTab): ReactNode =>
    id === "conventions" ? (
      <Conventions
        limits={limits}
        limitFields={limitFields}
        limitsFailed={facts.limits === "failed" || document.state === "failed"}
        timing={timing}
        uncached={uncached}
        headers={doc ? sharedHeaders(doc) : null}
        list={list}
        docFailed={document.state === "failed"}
      />
    ) : id === "reading" ? (
      <ReadingAnAnswer
        doc={doc}
        raw={raw}
        request={convert ? (examples.get(convert.anchor)?.recorded ?? null) : null}
        docFailed={document.state === "failed"}
      />
    ) : id === "programs" ? (
      <ForPrograms limits={limits} waitCodes={waitCodes} />
    ) : (
      <ErrorCodes errors={errors} />
    );

  return (
    <LanguageProvider>
      <div className="page api-page">
        <ApiHead />

        <p className="api-base">
          <span className="api-base__label">Base address</span>
          <Mono strong>{base}</Mono>
          <CopyButton text={base} what="the base address" />
        </p>

        <PhoneContents groups={groups} openapi={openapi} follow={reference.follow} />

        <div className="api-layout">
          <Contents
            groups={groups}
            complete={complete}
            openapi={openapi}
            follow={reference.follow}
            followed={followed}
          />
          <div className="api-main">
            <FirstRequest
              origin={origin}
              spec={firstSpec}
              recorded={first.recorded}
              organisms={{
                status: organismsStatus,
                held: held.length,
                retry: retryOrganisms,
                organism: first.organism ?? organism,
                reading: document.state === "loading" ? "document" : first.settled ? null : "showcase",
              }}
              onOther={
                convert
                  ? (other) => {
                      openInConsole(convert.anchor, other);
                    }
                  : null
              }
            />

            <Section id="using" title="Using the API">
              <div className="api-guide">
                {GUIDE.map((g) => (
                  <div key={g.id} id={g.id} className="api-guide__item">
                    <Expandable
                      summary={g.label}
                      meta={g.meta}
                      expanded={guide.has(g.id)}
                      onExpandedChange={(opened) => {
                        setGuideRow(g.id, opened);
                      }}
                    >
                      {guidePanel(g.id)}
                    </Expandable>
                  </div>
                ))}
              </div>
            </Section>

            {doc ? (
              <p className="api-language">
                The requests are written in <LanguageMenu />
              </p>
            ) : null}

            {document.state === "failed" ? (
              <ErrorPanel error={document.error} onRetry={document.retry} context="The OpenAPI document" />
            ) : !doc ? (
              <div aria-busy="true" className="api-endpoints-loading">
                <p className="visually-hidden">Loading the OpenAPI document…</p>
                <Skeleton height={28} width="30%" />
                <Skeleton height={320} className="skeleton--gap" />
              </div>
            ) : (
              groups.map((g) => (
                <Section key={g.tag} id={`group-${g.tag}`} title={g.title} aside={g.about}>
                  <div className="endpoints">
                    {g.endpoints.map((e) => {
                      const made = examples.get(e.anchor);
                      if (!made) return null;
                      return (
                        <EndpointSection
                          key={`${e.key} ${requestUrl("", made.example)} ${made.example.body ?? ""}`}
                          document={doc}
                          endpoint={e}
                          example={made.example}
                          recorded={made.recorded}
                          origin={origin}
                          organisms={held}
                          open={open.has(e.anchor)}
                          onToggle={() => {
                            toggle(e.anchor);
                          }}
                          preset={presets.get(e.anchor) ?? null}
                          releases={releases}
                          batchMax={limits?.batch_max ?? null}
                          joinMax={limits?.join_max ?? null}
                          raw={raw}
                          inView={current?.organism ?? null}
                        />
                      );
                    })}
                  </div>
                </Section>
              ))
            )}

            {doc && schemaNames.length ? (
              <Section id="schemas" title="Schemas" aside="Every object the answers and the bodies hold, written once.">
                <div className="api-guide api-schemas">
                  {schemaNames.map((name) => (
                    <div key={name} id={schemaAnchor(name)} className="api-guide__item">
                      <Expandable
                        summary={<Mono>{name}</Mono>}
                        meta={`${String(fieldsOf(doc, name).length)} fields`}
                        expanded={schemasOpen.has(schemaAnchor(name))}
                        onExpandedChange={(opened) => {
                          setSchemaRow(schemaAnchor(name), opened);
                        }}
                      >
                        {schemaDescription(doc, name) ? <SchemaAbout text={schemaDescription(doc, name)} /> : null}
                        <SchemaFields document={doc} name={name} />
                      </Expandable>
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}

            <Section id="recipes" title="Recipes">
              <div className="api-guide api-recipes">
                <Expandable summary="Locally, in Python" meta="IDTrack itself: the same answers without a server">
                  <div className="api-local">
                    <p className="api-card__text">
                      The API answers with IDTrack, the Python package (Python 3.12 to 3.15). Installed, it fetches an
                      organism&apos;s released graph once (or builds it from Ensembl&apos;s tables) and answers offline,
                      with the same results as this server for the same graph. Its{" "}
                      <a href={docsPage()}>documentation&nbsp;↗</a> has the quickstart, how it answers and its
                      limitations.
                    </p>
                    <p className="api-card__text" id="harmonizing">
                      For single-cell and other count matrices, IDTrack&apos;s <Mono>HarmonizeFeatures</Mono> converts
                      the features of several <Mono>.h5ad</Mono> datasets to one Ensembl release and merges them into
                      one AnnData, with a report of every feature&apos;s conversion, nothing dropped or rewritten
                      silently (<a href={docsPage("harmonization.html")}>Harmonizing Datasets&nbsp;↗</a>, where the
                      example makes its own toy datasets).
                    </p>
                    <CodeBlock code={INSTALL} what="the install commands" label="Install" language="bash" />
                    <CodeBlock
                      code={PYTHON_EXAMPLE}
                      what="Convert in Python (IDTrack's README)"
                      label="Convert (IDTrack's README)"
                      language="python"
                    />
                    <CodeBlock
                      code={HARMONIZE_EXAMPLE}
                      what="Harmonize in Python (IDTrack's documentation)"
                      label="Harmonize (IDTrack's documentation)"
                      language="python"
                    />
                  </div>
                </Expandable>
                <Expandable
                  summary="A whole feature list, over HTTP"
                  meta="in Python and R: the list dated, batched and written with its provenance"
                >
                  <>
                    <p className="api-card__text api-prose">
                      A list of any length, read as it was made, in requests of at most <Mono>batch_max</Mono>, written
                      with its provenance above the table.
                    </p>
                    <h3 className="api-part__title">What it does, step by step</h3>
                    <ul className="api-list">
                      <li>
                        <strong>Dates the list</strong> by the release or range you give (<Mono>FROM_RELEASE</Mono>), or
                        once, whole, by one <Mono>POST …/dating</Mono> of at most <Mono>batch_max</Mono> of its distinct
                        identifiers, evenly spaced through the list (never only its first ones). Where{" "}
                        <Mono>dating.datable</Mono> is <Mono>true</Mono>, every batch is read at the range, sent as{" "}
                        <Mono>from_release</Mono> (<Mono>&quot;74-75&quot;</Mono>); where it is <Mono>false</Mono>, no{" "}
                        <Mono>from_release</Mono> is sent, and each identifier is read by the default reading (with a
                        warning that quotes <Mono>dating.sentence</Mono>). The list is not sent with{" "}
                        <Mono>&quot;infer&quot;</Mono>: in several requests it would be dated request by request.
                      </li>
                      <li>
                        <strong>Waits as the vocabulary says</strong> (<Mono>retryable</Mono> of{" "}
                        <Mono>GET /vocabulary</Mono>): after <Mono>Retry-After</Mono>, after a few seconds for a fault
                        of the server&apos;s own, at once for a request that came too slowly; a batch goes in halves
                        when <Mono>request_budget_exceeded</Mono> comes again.
                      </li>
                      <li>
                        <strong>Keeps a name with its copies</strong> (<Mono>-</Mono>, <Mono>.</Mono> or <Mono>_</Mono>{" "}
                        and a number appended, IDTrack&apos;s rule) in one request, and only the answers in the database
                        asked (<Mono>converted</Mono>, <Mono>tie</Mono>) with <Mono>match</Mono>, <Mono>route</Mono>,{" "}
                        <Mono>change</Mono>, <Mono>decided_by</Mono> and the codes of the <Mono>notes</Mono> of tone{" "}
                        <Mono>warning</Mono> (the facts are left out).
                      </li>
                      <li>
                        <strong>Writes the first line:</strong> the versions of the API and of IDTrack (
                        <Mono>GET /version</Mono>), the graph (<Mono>Idtrack-Graph-Digest</Mono>, checked to be one),
                        both releases with the month Ensembl published each (<Mono>GET /releases</Mono>), and how many
                        identifiers dated the list with the dating&apos;s sentence. A batch&apos;s own table names the
                        same with <Mono>provenance=true</Mono>.
                      </li>
                    </ul>
                    <CodeBlock
                      code={pipelinePython(base)}
                      what="The pipeline in Python"
                      label="Python (requests)"
                      language="python"
                    />
                    <CodeBlock code={pipelineR(base)} what="The pipeline in R" label="R (httr2)" language="r" />
                  </>
                </Expandable>
              </div>
            </Section>
          </div>
        </div>
      </div>
    </LanguageProvider>
  );
}

/** The first request (DESIGN.md, "The API page"): a conversion of the graph in view with its path, the first case
 *  of its showcase, asked with the convert endpoint's parameters (the document's); without a case (a graph whose
 *  showcase holds none, or whose showcase cannot be read), the convert endpoint's example (the document's recorded
 *  request where this server can answer it) with its path; without the document, the page's own example of the
 *  organism (`fallback`), so the first request does not wait on it. Asked only of an organism this server holds, with
 *  an identifier to ask; null until all of it is read. */
function useFirstRequest({
  convertExample,
  fallback,
  held,
  ready,
  inView,
}: {
  convertExample: RequestSpec | null;
  fallback: RequestSpec | null;
  held: readonly string[];
  ready: boolean;
  inView: string | null;
}): {
  spec: RequestSpec | null;
  organism: string | null;
  settled: boolean;
  recorded: ConversionResult | null;
} {
  const organism = inView && held.includes(inView) ? inView : null;
  const queries = useShowcaseQueries(organism);
  const firstCase =
    queries.state === "done" ? (queries.answer.data.cases.find((c) => isCaseKind(c.kind))?.query ?? null) : null;
  // The case's answer as this server computed it (the showcase, shared with the pages that draw it): drawn still
  // before the request is sent.
  const showcase = useShowcase(firstCase ? organism : null);
  const recorded =
    firstCase && showcase.state === "done"
      ? fromShowcase(showcase.answer.data, {
          identifier: firstCase.identifier,
          from: firstCase.from_release,
          to: firstCase.to_release,
          db: firstCase.to_database,
        })
      : null;
  const settled = organism === null || queries.state === "done" || queries.state === "failed";
  const asked = convertExample ?? fallback;
  if (!ready || !asked || !settled) return { spec: null, organism, settled, recorded: null };
  if (firstCase) return { spec: firstRequest(asked, organism, firstCase), organism, settled, recorded };
  const answers = held.includes(asked.values["organism"] ?? "") && asked.values["identifier"];
  return { spec: answers ? firstRequest(asked, null, null) : null, organism, settled, recorded: null };
}

/** The first request without the document: convert the page's example identifier of the organism, at the graph's
 *  last release (every parameter but the identifier left to the API's defaults). */
function fallbackFirst(organism: string, example: OrganismExample): RequestSpec {
  return {
    method: "GET",
    path: `${API_BASE}/organisms/{organism}/convert`,
    values: { organism, identifier: example.identifier },
    kinds: {
      identifier: "string",
      from_release: "integer",
      to_release: "integer",
      to_database: "string",
      explain: "boolean",
    },
    order: ["identifier", "from_release", "to_release", "to_database", "explain"],
    pathNames: ["organism"],
    body: null,
  };
}
