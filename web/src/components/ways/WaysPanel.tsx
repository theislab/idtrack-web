// What the masthead opens (components/shell/Masthead.tsx): under *Convert* and *Explore* the section's three keys, at the
// places they have at the head of its pages, so that the hand that presses a key there finds it here; on a phone one
// sheet with all six, a row each, then the site's other pages. The arrow keys go among the keys, Home and End to the
// ends, and Tab goes through and out.
import { useEffect, useRef, type ReactNode } from "react";
import { waysOf, type PageName, type Section, type WayPage } from "../../lib/pages";
import { useTurnAsked } from "../../lib/router";
import { useQuiet } from "../../lib/waits";
import { withInHand, type InHand } from "../../lib/ways/inHand";
import { useWays } from "../../lib/ways/useWays";
import { WayKey } from "./WayKey";
import "../../styles/ways-panel.css";

const STEPS: Record<string, (at: number, count: number) => number> = {
  ArrowRight: (at, count) => (at + 1) % count,
  ArrowDown: (at, count) => (at + 1) % count,
  ArrowLeft: (at, count) => (at <= 0 ? count : at) - 1,
  ArrowUp: (at, count) => (at <= 0 ? count : at) - 1,
  Home: () => 0,
  End: (_, count) => count - 1,
};

/** The arrow keys among the choices of a panel. */
function useArrows(panel: { readonly current: HTMLElement | null }) {
  useEffect(() => {
    const own = panel.current;
    if (!own) return;
    const onKey = (event: KeyboardEvent) => {
      const step = STEPS[event.key];
      if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
      const all = [...own.querySelectorAll<HTMLElement>("a[href], button")];
      event.preventDefault();
      all[step(all.indexOf(document.activeElement as HTMLElement), all.length)]?.focus();
    };
    own.addEventListener("keydown", onKey);
    return () => {
      own.removeEventListener("keydown", onKey);
    };
  }, [panel]);
}

export function WaysPanel({
  id,
  sections,
  page,
  hand,
  keyed,
  still,
  closing,
  onDone,
  children,
}: {
  id: string;
  /** Whose keys it shows: one section's in the masthead, both on a phone. */
  sections: readonly Section[];
  /** The page in view. */
  page: PageName | undefined;
  hand: InHand | null;
  /** Opened from the keyboard: it takes the focus, at the way in use or the first. */
  keyed: boolean;
  /** It takes the place of the other section's: nothing arrives. */
  still: boolean;
  closing: boolean;
  /** It has nothing more to do: the page in view was asked for. A link to another page asks for nothing: the panel stands
   *  until that page does, so that its keys go on as the page's own. */
  onDone: () => void;
  /** What a phone's sheet has under the ways. */
  children?: ReactNode;
}) {
  const { organism, to } = useWays();
  const panel = useRef<HTMLElement>(null);
  const sheet = children !== undefined;
  // A page long on its way is said under the masthead, where the panel lies.
  const late = useQuiet(useTurnAsked());
  useArrows(panel);
  useEffect(() => {
    if (late) onDone();
  }, [late, onDone]);
  useEffect(() => {
    const own = panel.current;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link?.href === window.location.origin + window.location.pathname + window.location.search) onDone();
    };
    own?.addEventListener("click", onClick);
    return () => {
      own?.removeEventListener("click", onClick);
    };
  }, [onDone]);
  useEffect(() => {
    if (!keyed) return;
    const own = panel.current;
    (own?.querySelector<HTMLElement>("[aria-current]") ?? own?.querySelector<HTMLElement>("a[href]"))?.focus();
  }, [keyed, id]);
  // A gene's page is what *A gene or name* opens.
  const inUse = page === "gene" ? "names" : page;
  const keyOf = (way: WayPage) => {
    const taken = withInHand(way, hand, organism);
    return (
      <WayKey
        key={way.path}
        way={way}
        to={taken ?? to(way)}
        line={way.way.line}
        current={way.page === inUse}
        hand={taken === null ? undefined : hand?.text}
      />
    );
  };
  // In the masthead it is a part of the site's navigation already.
  const Part = sheet ? "nav" : "div";
  return (
    <Part
      id={id}
      ref={(element: HTMLElement | null) => {
        panel.current = element;
      }}
      aria-label={sheet ? "Menu" : undefined}
      className={`ways-panel${sheet ? " ways-panel--sheet" : ""}`}
      data-still={still || undefined}
      data-closing={closing || undefined}
    >
      <div className="ways-panel__inner">
        {sections.map((section) => (
          <div
            key={section.path}
            role="group"
            aria-label={section.label}
            className={`way-keys${sheet ? " way-keys--rows" : ""}`}
          >
            {sheet ? (
              <span className="ways-panel__section" aria-hidden="true">
                {section.label}
              </span>
            ) : null}
            {waysOf(section).map(keyOf)}
          </div>
        ))}
        {children}
      </div>
    </Part>
  );
}
