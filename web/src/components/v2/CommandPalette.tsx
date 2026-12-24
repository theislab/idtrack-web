// The site's search: ⌘K or Ctrl K anywhere, the masthead's button, or the button over the documentation's contents.
// One field and a list. What it offers and in which order is lib/search.ts and commands.ts beside this file; here are
// the dialog, the field and the keys. The places the build found are fetched once something is typed. The list follows
// the field a frame behind while it is drawn, so a keystroke shows at once; how many entries match is said once typing
// pauses. A combobox over a listbox: the arrow keys move, Enter goes (to an entry of the words typed: pressed before their
// list stands, it waits for it), Escape closes (with a short fade) and focus returns.
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { Find } from "../../lib/docs/types";
import { useExamples } from "../../lib/examples";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { openerNow } from "../../lib/pointer";
import { clearRecent, readRecent, type Recent } from "../../lib/recent";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { answer, commandsOf, openCommands, type Command, type Setting } from "./commands";
import { EXIT_MS, exitMoves } from "./useExit";

type Places = { state: "waiting" | "failed"; finds: null } | { state: "fetched"; finds: readonly Find[] };

/** The places the build found (scripts/docs.ts), fetched once something is typed: the first paint does not wait for
 *  them. */
function usePlaces(wanted: boolean): Places {
  const [places, setPlaces] = useState<Places>({ state: "waiting", finds: null });
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    const told = (next: Places) => {
      if (here) setPlaces(next);
    };
    import("../../generated/docs/search.json").then(
      (m) => {
        told({ state: "fetched", finds: m.default as Find[] });
      },
      () => {
        told({ state: "failed", finds: null });
      },
    );
    return () => {
      here = false;
    };
  }, [wanted]);
  return places;
}

/** How long typing pauses before the count of the entries that match is said. */
const ANNOUNCE_AFTER_MS = 400;

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const id = useId();
  const { organisms, current, choose } = useOrganisms();
  const examples = useExamples(current);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<Recent[]>(readRecent);
  const [closing, setClosing] = useState(false);
  const exitTimer = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  /** The words Enter was pressed on before their list stood. */
  const awaited = useRef<string | null>(null);
  const typed = text.trim();
  // The list follows the field a frame behind while it is drawn: a keystroke shows in the field at once.
  const query = useDeferredValue(typed);
  const places = usePlaces(typed.length > 0);
  const { dates } = useReleaseDates();

  useEffect(() => {
    opener.current ??= openerNow();
    const element = dialog.current;
    if (element && typeof element.showModal === "function" && !element.open) element.showModal();
    field.current?.focus();
    return () => {
      // An entry that led to a place (a page's heading, a section) has moved the focus there already: it stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      // The focus goes back where it was; opened from the page itself (the shortcut), to the palette's button.
      const back =
        opener.current instanceof HTMLElement && opener.current !== document.body
          ? opener.current
          : document.querySelector<HTMLElement>(".mast__palette");
      back?.focus();
    };
  }, []);

  /** Close with the exit's fade (at once under reduced motion). */
  const leave = () => {
    if (closing) return;
    if (!exitMoves()) {
      onClose();
      return;
    }
    setClosing(true);
    exitTimer.current = window.setTimeout(onClose, EXIT_MS);
  };
  const onPressBeside = useEffectEvent(leave);
  const onClosedByBrowser = useEffectEvent(onClose);
  // A press on the dimmed page (the dialog's own box, outside its sheet) closes it.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const onClick = (event: MouseEvent) => {
      if (event.target === element) onPressBeside();
    };
    // A dialog the browser closed by itself (a close request it does not let the page hold) is gone for the page too.
    const onClosed = () => {
      onClosedByBrowser();
    };
    element.addEventListener("click", onClick);
    element.addEventListener("close", onClosed);
    return () => {
      element.removeEventListener("click", onClick);
      element.removeEventListener("close", onClosed);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(exitTimer.current), []);

  const setting = useMemo<Setting>(
    () => ({ organisms, current, choose, examples: examples.explore, recent, dates }),
    [organisms, current, choose, examples, recent, dates],
  );
  // Every entry's words split once per setting, not at each keystroke, and not before something is typed.
  const asked = query !== "";
  const index = useMemo(() => (asked ? commandsOf(setting, places.finds) : []), [asked, setting, places]);
  const { commands, count } = useMemo(() => {
    if (query) return answer(query, setting, index, places.state === "fetched");
    const open = openCommands(setting, () => {
      clearRecent();
      setRecent([]);
    });
    return { commands: open, count: open.length };
  }, [query, setting, index, places]);

  // How many entries match, said once typing pauses (not at each keystroke, nor on opening).
  const [said, setSaid] = useState({ query: "", text: "" });
  useEffect(() => {
    if (!query) return;
    const timer = window.setTimeout(() => {
      setSaid({
        query,
        text: count
          ? `${String(count)} ${count === 1 ? "result" : "results"}`
          : `Nothing found.${commands.length ? " The pages of the documentation follow." : ""}`,
      });
    }, ANNOUNCE_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, count, commands]);

  const at = Math.min(active, Math.max(0, commands.length - 1));
  const run = (c: Command | undefined) => {
    if (!c) return;
    // "Clear recent" keeps the palette open on what remains.
    if (c.id === "recent-clear") {
      c.run();
      setActive(0);
      return;
    }
    c.run();
    leave();
  };
  // The list is the one of the words typed, with the places the build found among them.
  const listed = query === typed && (typed === "" || places.state !== "waiting");
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + commands.length) % Math.max(1, commands.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (listed) run(commands[at]);
      else awaited.current = typed;
    }
  };
  const onListed = useEffectEvent(() => {
    if (!listed || awaited.current !== query) return;
    awaited.current = null;
    run(commands[at]);
  });
  useEffect(() => {
    onListed();
  }, [query, listed]);
  useEffect(() => {
    document.getElementById(`${id}-option-${at}`)?.scrollIntoView({ block: "nearest" });
  }, [at, id]);

  const species = useMemo(() => organisms.map((o) => organismName(o.organism)), [organisms]);
  // A group's name before its first entry, where the list holds more than one group, or nothing that answers.
  const named = count === 0 || new Set(commands.map((c) => c.group)).size > 1;
  const heads = commands.map((c, i) => (named && (i === 0 || commands[i - 1]?.group !== c.group) ? c.group : null));
  return (
    <dialog
      ref={dialog}
      className={`palette${closing ? " palette--closing" : ""}`}
      aria-label="Search"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <div className="palette__sheet">
        <div className="palette__field">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.6 10.6L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={field}
            className="palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={commands.length ? `${id}-option-${at}` : undefined}
            aria-autocomplete="list"
            aria-label="Search: a gene to convert, a page, or a question to the docs"
            placeholder="Search genes, pages and the docs"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setActive(0);
              awaited.current = null;
            }}
            onKeyDown={onKeyDown}
          />
          <kbd className="palette__esc">esc</kbd>
        </div>
        <div className="palette__list" role="listbox" id={`${id}-list`} aria-label="Results">
          {commands.map((c, i) => {
            const head = heads[i];
            return (
              <div key={c.id} role="presentation">
                {head ? (
                  <span className="palette__group" aria-hidden="true">
                    {head}
                  </span>
                ) : null}
                <div
                  id={`${id}-option-${i}`}
                  role="option"
                  aria-selected={i === at}
                  tabIndex={-1}
                  className="palette__option"
                  onPointerMove={() => {
                    if (i !== at) setActive(i);
                  }}
                  onClick={() => {
                    run(c);
                  }}
                  onKeyDown={() => undefined}
                >
                  <span className={`palette__label${c.kind === "recent" && c.to ? " mono" : ""}`} lang={c.lang}>
                    <WithSpecies text={c.name} species={species} />
                  </span>
                  {c.detail ? (
                    <span className="palette__detail">
                      <WithSpecies text={c.detail} species={species} />
                    </span>
                  ) : null}
                  {c.sentence ? <span className="palette__sentence">{c.sentence}</span> : null}
                </div>
              </div>
            );
          })}
          {commands.length || !listed ? null : <p className="palette__none">Nothing found.</p>}
        </div>
        <span className="visually-hidden" role="status">
          {query && said.query === query ? said.text : ""}
        </span>
      </div>
    </dialog>
  );
}

/** A line of the list, the scientific name of an organism in it in italics, as everywhere. */
function WithSpecies({ text, species }: { text: string; species: readonly string[] }) {
  const name = species.find((s) => text.includes(s));
  if (name === undefined) return text;
  const at = text.indexOf(name);
  return (
    <>
      {text.slice(0, at)}
      <em>{name}</em>
      {text.slice(at + name.length)}
    </>
  );
}
