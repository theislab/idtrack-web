import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import { startTransition, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { firstAnswersReady } from "./api/client";
import { App } from "./App";
import { firstPageReady, firstPageStands, installLinkPreload } from "./lib/pageParts";
import { RootBoundary } from "./components/RootBoundary";
import { installChunkWatch } from "./lib/chunks";
import { isRecord, readDraft, writeDraft } from "./lib/drafts";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/controls.css";
import "./styles/shell.css";
import "./styles/v2.css";
// The head of the Convert page before a conversion is drawn in its frame (prerender.tsx), so its style is the entry's,
// applied at the first paint: a style that came with the page's code would move the page when it arrived; so is an
// answer's head, whose skeleton its frame draws.
import "./styles/ways.css";
import "./styles/way-drawing.css";
import "./styles/dial.css";
import "./styles/home.css";
import "./styles/answer-head.css";
// So is the page of an address that is no page: the server sends it as its frame, which must stand styled (its figure
// of an ended line drawn, its way back one row) before any script has run, and not move when the page's code arrives.
import "./styles/notfound.css";
// The figure grammar every page with a figure shares (batch, names, the answer, Explore, the 404 page).
import "./styles/figure.css";
// So are the forms of a list and of two lists, whose fields its frames hold.
import "./styles/list-form.css";
import "./styles/print.css";

installChunkWatch();
installLinkPreload();

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root element.");

type TextField = HTMLInputElement | HTMLTextAreaElement;
const isField = (e: Element): e is TextField =>
  e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && e.type === "text");

/** The control of the page that a control of the frame has become: of the same kind and the same field's name, with the
 *  same words (the text in a field is what it holds and names nothing), of several the one most like it. Words can be
 *  another machine's (the search's key on a Mac): then it is the one control drawn as it is, there and here. */
function sameOf(within: HTMLElement, frame: Set<Element>, held: Element): HTMLElement | undefined {
  const agree = (e: Element, ...names: string[]) =>
    names.filter((name) => e.getAttribute(name) === held.getAttribute(name)).length;
  const textOf = (e: Element) => (isField(e) ? "" : e.textContent.trim());
  const all = [...within.querySelectorAll<HTMLElement>(held.tagName)].filter((e) => !frame.has(e) && agree(e, "name"));
  const like = (e: Element) => agree(e, "href", "aria-label", "class");
  const [best] = all.filter((e) => textOf(e) === textOf(held)).sort((a, b) => like(b) - like(a));
  const drawn = all.filter((e) => agree(e, "class"));
  const alone = drawn.length === 1 && [...frame].filter((e) => agree(e, "class")).length === 1;
  return best ?? (alone ? drawn[0] : undefined);
}

/** Do something as soon as the page has drawn what it needs (`act` returns whether it had it): at once, or at a change
 *  of the root's content (not a poll), while the reader stays on the page and for at most `ms`, where that is given. */
function onceDrawn(within: HTMLElement, act: () => boolean, ms?: number): void {
  if (act()) return;
  const page = window.location.pathname;
  const observer = new MutationObserver(() => {
    if (window.location.pathname !== page || act()) stop();
  });
  const timer = ms === undefined ? undefined : window.setTimeout(stop, ms);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
  }
  observer.observe(within, { childList: true, subtree: true });
}

/** A focus or a press handed on later than this (ms) would take the reader from what they do by then. */
const HANDED_WITHIN_MS = 10_000;

/** Hand the focus a control of the frame held on to the same control of the page. It gives up when the reader moves the
 *  focus themselves. */
function handOn(within: HTMLElement, frame: Set<Element>, held: Element): void {
  onceDrawn(
    within,
    () => {
      const now = document.activeElement;
      if (now && now !== document.body && within.contains(now)) return true; // the reader moved it: nothing is due
      const same = sameOf(within, frame, held);
      // Handed on from the keyboard, so its ring shows (`focusVisible`, where the browser knows it).
      same?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
      // In a field the caret stands where it stood. A text of the page's own that came back into it (an earlier list) is
      // selected: who began in an empty field then writes over it, not behind its last line.
      if (same && isField(same)) {
        const kept = isField(held) && held.value === same.value;
        same.setSelectionRange(kept ? held.selectionStart : 0, kept ? held.selectionEnd : same.value.length);
        if (kept) same.scrollTo(held.scrollLeft, held.scrollTop);
      }
      return same !== undefined;
    },
    HANDED_WITHIN_MS,
  );
}

/** Do what was pressed in the frame and could not be answered there: a press on one of its buttons (its links and forms
 *  work without the page's code), and the press under way as the page replaces the frame, a link's too, if it ends on
 *  the same control. */
function pressAgain(within: HTMLElement, frame: Set<Element>): void {
  const { on, ended, at, stop } = window.idtrackPress ?? {};
  stop?.abort();
  if (!on || !frame.has(on) || Date.now() - (at ?? 0) > HANDED_WITHIN_MS) return;
  const press = (ends: (same: HTMLElement) => boolean = () => true) => {
    onceDrawn(
      within,
      () => {
        const same = sameOf(within, frame, on);
        if (same && ends(same)) {
          same.focus({ preventScroll: true });
          same.click();
        }
        return same !== undefined;
      },
      HANDED_WITHIN_MS,
    );
  };
  if (ended) {
    if (on.matches("button:not([type=submit])")) press();
    return;
  }
  const over = new AbortController();
  const once = { capture: true, signal: over.signal };
  window.addEventListener(
    "pointerup",
    ({ clientX, clientY }) => {
      over.abort();
      // After the browser's own words for this press, which would close what it opens. Where the press ended is measured:
      // asked for what stands there, Safari names the root until it has drawn the page that came.
      window.setTimeout(() => {
        press((same) => {
          const { left, right, top, bottom } = same.getBoundingClientRect();
          return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
        });
      });
    },
    once,
  );
  // It ended elsewhere, or was a scroll.
  for (const type of ["pointerdown", "pointercancel"])
    window.addEventListener(
      type,
      () => {
        over.abort();
      },
      once,
    );
}

/** What was typed into the fields of the frame and has no field of the page yet, by the fields' names. The page says
 *  meanwhile that it is kept (components/ErrorBoundary.tsx): however long the page's code takes, a line that is gone
 *  included, and over a reload, for the page that is then drawn at the same address. */
const typed = new Map<string, string>();
const TYPED = `typed:${window.location.pathname}`;

/** Type it into the same field of the page, as an input of the reader's, so that the page reads it as typed. */
function typeAgain(within: HTMLElement, frame: Set<Element>, name: string, text: string): void {
  typed.set(name, text);
  onceDrawn(within, () => {
    const field = [...within.querySelectorAll<HTMLElement>("input, textarea")].find(
      (e): e is TextField => !frame.has(e) && isField(e) && e.name === name,
    );
    if (!field) return false;
    typed.delete(name);
    // The element's own setter: React's, on the element, would take the change for one of its own.
    const own = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(own.prototype, "value")?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  });
}

// The root holds the page's frame the server wrote into it (src/prerender.tsx): the masthead and the page's head, drawn
// before any code ran. The app is drawn once the page's own code and the answers served beside the page have arrived
// (they were fetched beside this entry), so its first commit, which replaces the frame, is the page whole. That first
// drawing is made as a transition, so that the browser keeps answering while it is made (React yields every few
// milliseconds) and the frame stays until the one commit that replaces it. A control of the frame that holds the focus
// when the app replaces the frame (a reader who pressed Tab early) hands it on to the same control of the page
// (`handOn`), what was typed into a field of the frame is typed into the page's (`typeAgain`), and what was pressed there
// is pressed (`pressAgain`).
void Promise.all([firstPageReady, firstAnswersReady().then(firstPageStands)]).then(() => {
  const frame = new Set(root.querySelectorAll("*"));
  let mark: Element | null = null;
  const held = (element: Element | null) => {
    if (element && frame.has(element)) mark = element;
  };
  held(document.activeElement);
  const onFocusIn = (event: FocusEvent) => {
    held(event.target instanceof Element ? event.target : null);
  };
  root.addEventListener("focusin", onFocusIn);
  // The app's first commit takes the frame's own elements out of the root: the focus is handed on then.
  const tops = [...root.children];
  const replaced = new MutationObserver(() => {
    if (tops.some((e) => root.contains(e))) return;
    replaced.disconnect();
    root.removeEventListener("focusin", onFocusIn);
    const kept = readDraft(TYPED, isRecord) ?? {};
    writeDraft(TYPED, undefined);
    for (const e of frame) {
      if (!isField(e) || !e.name) continue;
      const text = e.value === e.defaultValue ? kept[e.name] : e.value;
      if (typeof text === "string") typeAgain(root, frame, e.name, text);
    }
    window.addEventListener("pagehide", () => {
      if (typed.size) writeDraft(TYPED, Object.fromEntries(typed));
    });
    if (mark) handOn(root, frame, mark);
    pressAgain(root, frame);
  });
  replaced.observe(root, { childList: true });
  startTransition(() => {
    createRoot(root).render(
      <StrictMode>
        <RootBoundary>
          <App />
        </RootBoundary>
      </StrictMode>,
    );
  });
});
