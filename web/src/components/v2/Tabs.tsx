// Tabs (DIRECTION.md, "The disclosure components"): a list of tabs, each with a label and an optional quiet count, a
// sliding indicator under the chosen one, and one panel. The arrow keys move between tabs and choose (automatic
// activation), Home and End go to the ends; Tab leaves to the panel. Only the chosen panel is drawn, and it follows
// the choice a moment later (a deferred value), so the tab answers at once. A tab marked `keep` stays drawn, hidden,
// once it has been chosen (a figure costly to build, such as a WebGL field), so that coming back to it is a paint;
// hidden, it is out of the reading order like any panel not chosen. With `param`, the choice is kept in the page's
// address (`?tab=`), so every view can be linked to and survives a reload; an address that names a tab shows it with
// its context: the page stays at its top unless the tab list would start low in the window (`addressedScroll`). With
// `value`, the page holds the choice (a count that shows its rows chooses the table's tab).
//
// A list wider than its room scrolls sideways and says so: the chosen tab is always brought into view, a fade marks
// each edge with more tabs beyond, and a chevron there moves the list by one tab. A count is given as its number and its
// words apart, so that the number is written whole (grouped as every count is) and never read out of a text; on a
// phone a count shows its number alone (its words stay in the tab's name).
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { groupedInteger } from "../../lib/numbers";
import { navigate, useLocation } from "../../lib/router";
import { addressedScroll, revealIn, useOverflow } from "./overflow";

export interface TabItem {
  id: string;
  label: ReactNode;
  /** A shorter name for a phone's width (420 px and less), where the label would make the row scroll; the tab keeps
   *  its whole name (`label`, a text then) for screen readers, which begins with the short one. */
  short?: string;
  /** A quiet count after the label: its number, and the words that say what it counts (7, "steps"). */
  count?: { n: number; words?: string } | undefined;
  panel: () => ReactNode;
  /** Keep the panel drawn (hidden) after another tab is chosen. */
  keep?: boolean;
  /** Choosing it is one view transition (a drawing of the page carried into the panel's, `nameView`). */
  transition?: boolean;
}

const reduced = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Show the tab list an address names by `addressedScroll`, and keep it so while what stands above it is still being
 *  drawn, until the reader scrolls, presses or types (at most 3 s). */
function showAddressed(element: HTMLElement): () => void {
  let stopped = false;
  const place = () => {
    if (!stopped) window.scrollTo({ top: addressedScroll(element), behavior: "instant" });
  };
  const frame = requestAnimationFrame(place);
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
  observer?.observe(document.body);
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    for (const event of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(event, stop);
  };
  for (const event of ["wheel", "touchstart", "keydown", "pointerdown"])
    window.addEventListener(event, stop, { passive: true });
  const timer = window.setTimeout(stop, 3000);
  return () => {
    window.clearTimeout(timer);
    stop();
  };
}

export function Tabs({
  items,
  label,
  param,
  initial,
  className = "",
  onChange,
  value,
  tools,
}: {
  items: TabItem[];
  /** The tab list's accessible name. */
  label: string;
  /** The address's parameter that keeps the choice; none: the choice is the component's own. */
  param?: string;
  initial?: string;
  className?: string;
  onChange?: (id: string) => void;
  /** The chosen tab, where the page holds the choice (with `onChange`). */
  value?: string;
  /** Controls of the panels that stand after the tab list and before the panel, in the reading order (the page places
   *  them; a batch's Filter and sort on the tab row). */
  tools?: ReactNode;
}) {
  const base = useId().replace(/:/g, "");
  const location = useLocation();
  const fromAddress = param ? location.search.get(param) : null;
  const [own, setOwn] = useState(initial ?? items[0]?.id ?? "");
  const first = initial ?? items[0]?.id ?? "";
  const wanted = value ?? (param ? (fromAddress ?? first) : own);
  const chosen = items.some((t) => t.id === wanted) ? wanted : (items[0]?.id ?? "");
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  // The panel shown: the choice, drawn after the tabs have answered it.
  const shown = useDeferredValue(chosen);
  // The kept tabs shown so far (their panels stay drawn).
  const [kept, setKept] = useState<readonly string[]>([]);
  if (items.some((t) => t.keep && t.id === shown) && !kept.includes(shown)) setKept([...kept, shown]);
  // A choice made by a press of a tab (not by the address).
  const pressed = useRef(false);

  const choose = useCallback(
    (id: string) => {
      pressed.current = true;
      if (param) {
        const search = new URLSearchParams(window.location.search);
        if (id === first) search.delete(param);
        else search.set(param, id);
        const text = search.toString();
        navigate(`${window.location.pathname}${text ? `?${text}` : ""}`, {
          replace: true,
          transition: items.find((t) => t.id === id)?.transition === true,
        });
      } else if (value === undefined) setOwn(id);
      onChange?.(id);
    },
    [param, first, onChange, value, items],
  );

  // The indicator follows the chosen tab (measured after layout; it slides where motion is allowed), and the chosen
  // tab stands in the list's view.
  useLayoutEffect(() => {
    const element = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!element || !list.current) return;
    revealIn(list.current, element);
    const measure = () => {
      setBar({ left: element.offsetLeft, width: element.offsetWidth });
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
    };
  }, [chosen, items.length]);

  // An address that names a tab (a shared link, a reload, a way in from elsewhere; the first tab too) shows it by one
  // rule (`addressedScroll`): the list is brought up only where it would start low in the window. A press of a tab
  // moves nothing.
  useEffect(() => {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    if (!param || fromAddress === null || !root.current) return;
    return showAddressed(root.current);
  }, [param, fromAddress]);

  const edges = useOverflow(list, [items.length]);
  const step = (direction: 1 | -1) => {
    const element = list.current;
    if (!element) return;
    const tabs = [...element.querySelectorAll<HTMLElement>('[role="tab"]')];
    const view = { left: element.scrollLeft, right: element.scrollLeft + element.clientWidth };
    // A tab's offset is from the list's own box (the list is its offset parent), whatever the list's scroll.
    const target =
      direction > 0
        ? tabs.find((t) => t.offsetLeft + t.offsetWidth > view.right + 1)
        : [...tabs].reverse().find((t) => t.offsetLeft < view.left - 1);
    if (!target) return;
    const left = target.offsetLeft;
    element.scrollTo({
      left: direction > 0 ? left + target.offsetWidth - element.clientWidth + 32 : left - 32,
      behavior: reduced() ? "instant" : "smooth",
    });
  };

  const current = items.find((t) => t.id === shown) ?? items.find((t) => t.id === chosen);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = items.findIndex((t) => t.id === chosen);
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % items.length
        : event.key === "ArrowLeft"
          ? (index - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    const id = items[next]?.id;
    if (!id) return;
    choose(id);
    list.current?.querySelector<HTMLElement>(`#${base}-tab-${id}`)?.focus();
  };

  return (
    <div className={`tabs ${className}`} ref={root}>
      <div className={`tabs__rail${edges.start ? " tabs__rail--start" : ""}${edges.end ? " tabs__rail--end" : ""}`}>
        <div className="tabs__list" role="tablist" aria-label={label} ref={list}>
          {items.map((t) => {
            const selected = t.id === chosen;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`${base}-tab-${t.id}`}
                aria-selected={selected}
                aria-controls={`${base}-panel-${t.id}`}
                aria-label={t.short && typeof t.label === "string" && !t.count ? t.label : undefined}
                tabIndex={selected ? 0 : -1}
                className="tabs__tab"
                onClick={() => {
                  choose(t.id);
                }}
                onKeyDown={onKeyDown}
              >
                {t.short ? (
                  <span className="tabs__label tabs__label--has-short">
                    <span className="tabs__label-long">{t.label}</span>
                    <span className="tabs__label-short">{t.short}</span>
                  </span>
                ) : (
                  <span className="tabs__label">{t.label}</span>
                )}
                {t.count ? (
                  <span className="tabs__count">
                    <span className="tabs__count-number">{groupedInteger(t.count.n)}</span>
                    {t.count.words ? <span className="tabs__count-words"> {t.count.words}</span> : null}
                  </span>
                ) : null}
              </button>
            );
          })}
          {bar ? <span className="tabs__bar" aria-hidden="true" style={{ left: bar.left, width: bar.width }} /> : null}
        </div>
        {/* For the pointer: the keyboard moves by the arrow keys, and the tabs are in the list's name. */}
        {edges.start ? (
          <button
            type="button"
            className="tabs__more tabs__more--start"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => {
              step(-1);
            }}
          />
        ) : null}
        {edges.end ? (
          <button
            type="button"
            className="tabs__more tabs__more--end"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => {
              step(1);
            }}
          />
        ) : null}
      </div>
      {tools}
      {items
        .filter((t) => t === current || (t.keep && kept.includes(t.id)))
        .map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`${base}-panel-${t.id}`}
            aria-labelledby={`${base}-tab-${t.id}`}
            className="tabs__panel"
            tabIndex={0}
            hidden={t !== current}
          >
            {t.panel()}
          </div>
        ))}
    </div>
  );
}
