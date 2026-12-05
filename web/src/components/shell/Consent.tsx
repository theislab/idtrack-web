// The visitor's choice about counting visits, asked once where the server counts visits at all (`analytics_id` of
// `/version`): a slim bar docked at the foot of the window, one sentence and two buttons of one weight, refusing as
// easy as accepting. It comes right after "Skip to the content" in the page, so that a keyboard or a screen reader
// meets it first. While it shows, its height is reserved (`--consent-h`: the home's hero stands above it, every page
// can scroll its last line and a focused link clear of it, styles/consent.css), so it covers nothing. Escape leaves
// it for the page without answering; an answer hands the focus to the page. Once accepted, each page is counted by
// its path and its name (lib/analytics.ts); declined or withdrawn, in this tab or another, Google's tag is stopped and
// its cookies deleted. On a page in German (`/<page>/de`) the bar and the footer's way back are German, and the
// details are those of the German privacy page.
import "../../styles/consent.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  countPage,
  setConsent,
  startAnalytics,
  stopAnalytics,
  useConsent,
  type Consent as Choice,
} from "../../lib/analytics";
import { api } from "../../api/client";
import { useOrganisms } from "../../lib/organisms";
import { useRequest } from "../../lib/useRequest";
import { routeOf } from "../../lib/routes";
import { useLocation } from "../../lib/router";
import { Button, Link } from "../ui";

/** Whether the bar takes the focus when it next shows: when the visitor asked for it again ("Cookies" in the footer), never
 *  when it asks of its own accord. */
let focusWhenShown = false;

/** The bar's words in each language of the site's pages: the question in full (a wide window adds what is sent), and
 *  on a phone in fewer words, which name the service asked about and keep the way to the details, in two lines beside
 *  the two buttons. */
const WORDS = {
  en: {
    region: "Counting visits",
    wide: "May IDTrack count",
    narrow: "Count this visit with Google Analytics?",
    rest: "this visit with Google Analytics?",
    more: "Of each page only its path and name are sent, never what you convert.",
    details: "/privacy#statistics",
    decline: "Decline",
    accept: "Accept",
    settings: "Cookies",
  },
  de: {
    region: "Besuche zählen",
    wide: "Darf IDTrack diesen Besuch",
    narrow: "Google Analytics zulassen?",
    rest: "mit Google Analytics zählen?",
    more: "Von jeder Seite werden nur Pfad und Name gesendet, nie, was Sie umwandeln.",
    details: "/privacy/de#statistik",
    decline: "Ablehnen",
    accept: "Zustimmen",
    settings: "Cookies",
  },
} as const;

/** The language of the page at `path`: German for a site's page at `/<page>/de`, else English. */
function languageOf(path: string): keyof typeof WORDS {
  return routeOf(path).page.endsWith("-de") ? "de" : "en";
}

/** The page's main region takes the focus without scrolling (an answer leaves the visitor where they were). */
function focusMain(): void {
  document.getElementById("main")?.focus({ preventScroll: true });
}

export function Consent() {
  const { version } = useOrganisms();
  const id = version?.analytics_id ?? null;
  const consent = useConsent();
  const location = useLocation();
  // The graphs the server holds, with each one's names: a graph's page is counted under its own name only where the
  // server holds it (lib/analytics.ts); until they are known, such a page waits to be counted.
  const listed = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  const graphs = listed.state === "done" ? listed.answer.data : null;
  const page = routeOf(location.path).page;
  const known = graphs !== null || listed.state === "failed" || (page !== "organism" && page !== "gene");
  const bar = useRef<HTMLElement>(null);
  const shown = Boolean(id) && consent === null;
  useEffect(() => {
    if (!id) return;
    if (consent === "granted") startAnalytics(id, location.path, graphs);
    else stopAnalytics(id);
    // The tag starts with the page shown when consent is given; later pages are counted below.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of page alone neither starts nor stops the tag.
  }, [id, consent]);
  useEffect(() => {
    if (id && consent === "granted" && known) countPage(location.path, graphs);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a page is counted once, when its graphs are known.
  }, [id, consent, location.path, known]);
  // While the bar shows, the page knows its height (it reserves that room); when it goes, the room is given back.
  useLayoutEffect(() => {
    const element = bar.current;
    if (!shown || !element) return;
    const root = document.documentElement;
    const write = () => {
      root.style.setProperty("--consent-h", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    };
    write();
    if (focusWhenShown) {
      focusWhenShown = false;
      element.querySelector("button")?.focus();
    }
    const observer = new ResizeObserver(write);
    observer.observe(element);
    // Escape on any of its controls leaves the bar for the page, answering nothing (the bar itself is no control).
    const leave = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      focusMain();
    };
    element.addEventListener("keydown", leave);
    return () => {
      element.removeEventListener("keydown", leave);
      observer.disconnect();
      root.style.removeProperty("--consent-h");
    };
  }, [shown]);
  if (!shown) return null;
  const lang = languageOf(location.path);
  const words = WORDS[lang];
  const answer = (choice: Exclude<Choice, null>) => {
    const inside = bar.current?.contains(document.activeElement) ?? false;
    setConsent(choice);
    if (inside || document.activeElement === document.body) focusMain();
  };
  return (
    <section ref={bar} lang={lang} className="consent" aria-label={words.region}>
      <div className="consent__inner">
        <p className="consent__text">
          <span className="consent__wide">
            {words.wide} {words.rest}
          </span>
          <span className="consent__narrow">{words.narrow}</span>
          <span className="consent__more"> {words.more}</span>{" "}
          <Link to={words.details} className="consent__link">
            Details
          </Link>
        </p>
        <div className="consent__actions">
          <Button
            onClick={() => {
              answer("denied");
            }}
          >
            {words.decline}
          </Button>
          <Button
            onClick={() => {
              answer("granted");
            }}
          >
            {words.accept}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** The footer's way back to the choice (shown only where the server counts visits). */
export function ConsentSettings() {
  const { version } = useOrganisms();
  const lang = languageOf(useLocation().path);
  if (!version?.analytics_id) return null;
  return (
    <button
      type="button"
      lang={lang}
      className="button foot__button"
      onClick={() => {
        focusWhenShown = true;
        setConsent(null);
      }}
    >
      {WORDS[lang].settings}
    </button>
  );
}
