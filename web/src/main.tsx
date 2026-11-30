import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/source-serif-4/wght.css";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import { startTransition, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { firstPageReady, installLinkPreload } from "./lib/pageParts";
import { RootBoundary } from "./components/RootBoundary";
import { installChunkWatch } from "./lib/chunks";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/shell.css";
import "./styles/v2.css";
// The site's own documents are drawn whole in their frames (prerender.tsx), so their style is the entry's, applied at
// the first paint: a style that came with the page's code would move the document when it arrived.
import "./styles/doc.css";
// The head of the Convert page before a conversion is drawn in its frame too (prerender.tsx): its style is the entry's;
// so is an answer's head, whose skeleton its frame draws.
import "./styles/convert-head.css";
import "./styles/answer-head.css";
// So is the page of an address that is no page: the server sends it as its frame, which must stand styled (its figure
// of an ended line drawn, its way back one row) before any script has run, and not move when the page's code arrives.
import "./styles/notfound.css";
// The figure grammar every page with a figure shares (batch, names, the answer, Explore, the 404 page).
import "./styles/figure.css";

installChunkWatch();
installLinkPreload();

// The fit of identifiers to the text's x-height applies once JetBrains Mono is there (app.css, "Faces"): at once when
// it is already loaded, else when it arrives (a face that never arrives leaves the fallback at its fitted width).
const MONO = '1em "JetBrains Mono Variable"';
const fontsReady = () => {
  document.documentElement.classList.add("fonts-ready");
};
if (typeof document.fonts === "undefined" || document.fonts.check(MONO)) fontsReady();
else
  document.fonts.load(MONO).then(
    (faces) => {
      if (faces.some((face) => face.status === "loaded")) fontsReady();
    },
    () => undefined,
  );

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root element.");

/** What names a control for the handoff of the focus: its kind, its address (where it has one) and its words. */
const markOf = (e: Element) => ({ tag: e.tagName, href: e.getAttribute("href"), text: e.textContent.trim() });

/** Hand the focus a control of the frame held on to the same control of the page, once it is drawn: the same kind of
 *  element with the same words (and address, where it has one). It waits for the control to be drawn (a change of the
 *  root's content, not a poll) for at most 10 s, and gives up when the reader moves the focus themselves. */
function handOn(within: HTMLElement, frame: Set<Element>, wanted: ReturnType<typeof markOf>): void {
  const find = () => {
    const candidates = [...within.querySelectorAll<HTMLElement>(wanted.tag)].filter(
      (e) => !frame.has(e) && e.textContent.trim() === wanted.text,
    );
    return candidates.find((e) => e.getAttribute("href") === wanted.href) ?? candidates[0] ?? null;
  };
  const give = () => {
    const now = document.activeElement;
    if (now && now !== document.body && within.contains(now)) return true; // the reader moved it: nothing is due
    const same = find();
    // Handed on from the keyboard, so its ring shows (`focusVisible`, where the browser knows it).
    if (same) same.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    return same !== null;
  };
  if (give()) return;
  const observer = new MutationObserver(() => {
    if (give()) stop();
  });
  const timer = window.setTimeout(() => {
    stop();
  }, 10_000);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
  }
  observer.observe(within, { childList: true, subtree: true });
}

// The root holds the page's frame the server wrote into it (src/prerender.tsx): the masthead and the page's head, drawn
// before any code ran. The app is drawn once the page's own code has arrived (it was fetched beside this entry), so its
// first commit, which replaces the frame, is the page whole. That first drawing is made as a transition, so that the
// browser keeps answering while it is made (React yields every few milliseconds) and the frame stays until the one
// commit that replaces it. A control of the frame that holds the focus when the app replaces the frame (a reader who
// pressed Tab early) hands it on to the same control of the page (`handOn`).
void firstPageReady.then(() => {
  const frame = new Set(root.querySelectorAll("*"));
  let mark: ReturnType<typeof markOf> | null = null;
  const held = (element: Element | null) => {
    if (element && frame.has(element)) mark = markOf(element);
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
    if (mark) handOn(root, frame, mark);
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
