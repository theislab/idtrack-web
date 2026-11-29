// The home's picture menu (DIRECTION.md, "The home"): a small button in the masthead's tools, on the home only, named
// by the picture shown, that opens a menu of the three pictures, each with a small sketch of its drawing, the one shown
// checked. A menu of radio items: the arrow keys, Home and End move; Enter or Space chooses; Escape closes and returns
// the focus to the button; Tab closes. The button stands first in the masthead's tools, so that the tools after it keep
// their places on every page; on a phone the menu spans the masthead's width inside its 16 px edges. Below 360 px the
// choice is in the drawer of the sections instead (Masthead.tsx), the same thumbnails in a row.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { chooseHero, HERO_CHOICES, useHeroChoice, type HeroChoice } from "../../lib/hero/choice";
import { THUMB, useThumbnails } from "../../lib/hero/thumbnails";
import type { GraphDescription } from "../../api/types";
import { useExit } from "../v2/useExit";

/** A sketch of each picture's drawing (not its data): lines over the releases, rings, knotted cords hanging from a
 *  line; or, where `still` is given, the picture's still of the graph in view (lib/hero/thumbnails.ts). */
export function Sketch({ picture, still }: { picture: HeroChoice; still?: string | undefined }) {
  if (still) return <img className="hero-menu__sketch" src={still} width={THUMB.width} height={THUMB.height} alt="" />;
  return (
    <svg className="hero-menu__sketch" viewBox="0 0 44 28" width="44" height="28" aria-hidden="true" focusable="false">
      {picture === "lineages" ? (
        <g fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
          <path d="M4 20h14c6 0 8-8 14-8h8" opacity="0.9" />
          <path d="M4 14h36" opacity="0.55" />
          <path d="M10 8h12c5 0 7 6 12 6" opacity="0.7" />
          <path d="M16 23h24" opacity="0.4" />
          <circle cx="18" cy="20" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="22" cy="8" r="1.4" fill="currentColor" stroke="none" />
        </g>
      ) : picture === "rings" ? (
        <g fill="none" stroke="currentColor" strokeWidth="1">
          <circle cx="22" cy="14" r="3" opacity="0.9" />
          <circle cx="22" cy="14" r="6.5" opacity="0.7" />
          <circle cx="22" cy="14" r="10" opacity="0.5" />
          <circle cx="22" cy="14" r="13" opacity="0.35" />
          <path d="M22 1v3M33 8l-2 1.5M35 18l-3-.5" strokeLinecap="round" />
        </g>
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
          <path d="M4 3.5h36" opacity="0.9" />
          <path d="M11 4v20M19 4v13M27 4v22M35 4v16" opacity="0.6" />
          <ellipse cx="11" cy="11" rx="1.6" ry="2" fill="currentColor" stroke="none" />
          <ellipse cx="19" cy="14" rx="1.6" ry="2" fill="currentColor" stroke="none" />
          <ellipse cx="27" cy="9" rx="1.6" ry="2" fill="currentColor" stroke="none" />
          <ellipse cx="27" cy="18" rx="1.6" ry="2" fill="currentColor" stroke="none" />
          <ellipse cx="35" cy="13" rx="1.6" ry="2" fill="currentColor" stroke="none" />
          <path d="M27 18.5l3 3M11 11.5l-3 3" opacity="0.6" />
        </g>
      )}
    </svg>
  );
}

/** The menu; `description`, the graph in view, whose stills are its thumbnails (none given: the sketches). */
export function HeroMenu({ description = null }: { description?: GraphDescription | null }) {
  const id = useId();
  const choice = useHeroChoice();
  const [open, setOpen] = useState(false);
  const { shown, closing } = useExit(open);
  // The thumbnails: the stills of the graph in view, drawn once the menu is first opened.
  const stills = useThumbnails(description, open);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  const close = (focus: boolean) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      event.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(items.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") close(false);
  };
  return (
    <div className="hero-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="hero-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={`Home page picture: ${HERO_CHOICES.find((c) => c.value === choice)?.label.toLowerCase() ?? ""}; choose another`}
        title="Choose the home page picture"
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
          <rect x="1.8" y="2.6" width="12.4" height="10.8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2.4 11.6l3.6-3.4 2.6 2.4 2-1.8 3 2.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="10.6" cy="5.8" r="1.2" fill="currentColor" />
        </svg>
      </button>
      {shown ? (
        <div
          ref={menu}
          id={`${id}-menu`}
          role="menu"
          aria-label="Home page picture"
          className={`hero-menu__list${closing ? " hero-menu__list--closing" : ""}`}
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          {HERO_CHOICES.map((c) => (
            <div
              key={c.value}
              role="menuitemradio"
              aria-checked={c.value === choice}
              tabIndex={-1}
              className="hero-menu__item"
              onClick={() => {
                chooseHero(c.value);
                close(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  chooseHero(c.value);
                  close(true);
                }
              }}
            >
              <span className="hero-menu__check" aria-hidden="true">
                {c.value === choice ? (
                  <svg viewBox="0 0 16 16" width="14" height="14" focusable="false">
                    <path
                      d="M3 8.5l3.2 3L13 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : null}
              </span>
              <Sketch picture={c.value} still={stills[c.value]} />
              {c.label}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
