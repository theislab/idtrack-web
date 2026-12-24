// A choice from a list too long for a row of buttons (web/DESIGN.md, "One of each control"): a release, a database. Its
// button is a menu's, a box that ends in ▾, and says what is chosen. A press opens the list with a field over it: what
// is typed narrows the list, and where the choice takes a value of its own (a range of releases, a year) the list says
// what the typed text is before it is taken. ↑ and ↓ move in the list, Enter takes the option in hand, Escape leaves the
// choice as it was. Opened by a finger, or a sheet on a phone, its field takes the focus only when it is pressed, so that
// the keyboard does not cover the list.
//
// To a screen reader the field is a combobox and the list its listbox: the option in hand is read as the arrow keys
// move, while the focus stays in the field.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PickGroup, PickOption } from "../../lib/pick";
import { byFinger } from "../../lib/pointer";
import { Caret } from "./Menu";
import { Surface } from "./Surface";

/** How many options PageUp and PageDown pass. */
const PAGE = 8;

export function Picker({
  id,
  label,
  labelledBy,
  value,
  shown,
  field,
  groups,
  none,
  onChoose,
  describedBy,
  invalid = false,
  quiet = false,
  className = "",
}: {
  /** The button's id (a label's `htmlFor`, an (i)'s `under`). */
  id: string;
  /** What is chosen here, in the page's words ("Written at"). */
  label: string;
  /** The id of the words of the page that say so; without one the button says `label` to a screen reader itself. */
  labelledBy?: string | undefined;
  /** The value chosen now. */
  value: string;
  /** The value chosen, as the button says it. */
  shown: ReactNode;
  /** The field's name and an example of what it takes. */
  field: { label: string; placeholder: string };
  /** The options for what is typed. */
  groups: (typed: string) => readonly PickGroup[];
  /** What is said where no option holds what is typed. */
  none: (typed: string) => ReactNode;
  onChoose: (value: string) => void;
  describedBy?: string | undefined;
  invalid?: boolean;
  /** Nothing is chosen: the button says so in the quiet ink. */
  quiet?: boolean;
  className?: string;
}) {
  return (
    <Surface
      className={`picker ${className}`}
      label={label}
      title={label}
      focus={(surface, { sheet }) => (sheet || byFinger() ? surface : surface.querySelector("input"))}
      button={(props) => (
        <button
          type="button"
          {...props}
          id={id}
          className={`menu__trigger picker__button${quiet ? " picker__button--quiet" : ""}`}
          aria-haspopup="dialog"
          // Its name begins with what it chooses, and holds every word the button shows.
          aria-labelledby={`${labelledBy ?? `${id}-label`} ${id}-value`}
          aria-describedby={describedBy}
          data-invalid={invalid ? "" : undefined}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" || props["aria-expanded"]) return;
            event.preventDefault();
            event.currentTarget.click();
          }}
        >
          {labelledBy ? null : (
            <span id={`${id}-label`} className="visually-hidden">
              {label}
            </span>
          )}
          <span id={`${id}-value`} className="picker__value">
            {shown}
          </span>
          <Caret />
        </button>
      )}
    >
      {({ close }) => (
        <PickList
          value={value}
          field={field}
          groups={groups}
          none={none}
          onChoose={(chosen) => {
            onChoose(chosen);
            close();
          }}
        />
      )}
    </Surface>
  );
}

/** The field and its list, made anew each time the choice opens. */
function PickList({
  value,
  field,
  groups: groupsOf,
  none,
  onChoose,
}: {
  value: string;
  field: { label: string; placeholder: string };
  groups: (typed: string) => readonly PickGroup[];
  none: (typed: string) => ReactNode;
  onChoose: (value: string) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const groups = groupsOf(typed);
  const options = groups.flatMap((g) => g.options);
  // Where each group begins in the one count of the options.
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((n, before) => n + before.options.length, 0));
  // The option in hand: the one chosen now while nothing is typed, else the first that holds what is typed.
  const chosen = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [moved, setMoved] = useState<number | null>(null);
  const at = Math.min(moved ?? (typed ? 0 : chosen), options.length - 1);
  const list = useRef<HTMLDivElement>(null);
  const optionId = (i: number) => `${id}-option-${String(i)}`;

  // The option in hand stands in the list's view; as the list opens, in its middle.
  const opened = useRef(false);
  useLayoutEffect(() => {
    const box = list.current;
    const option = box?.querySelector<HTMLElement>('[data-in-hand="true"]');
    if (!box || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (!opened.current) box.scrollTop = top - (box.clientHeight - option.offsetHeight) / 2;
    else if (top < box.scrollTop) box.scrollTop = at === 0 ? 0 : top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [at, options]);
  useEffect(() => {
    opened.current = true;
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[event.key];
    if (step !== undefined && options.length) {
      event.preventDefault();
      // One step goes round at the ends; a page stops there.
      const next = at + step;
      setMoved(
        Math.abs(step) === 1
          ? (next + options.length) % options.length
          : Math.max(0, Math.min(options.length - 1, next)),
      );
    } else if (event.key === "Enter") {
      // It takes the option; it never sends the form around it.
      event.preventDefault();
      const option = options[at];
      if (option) onChoose(option.value);
    }
  };
  return (
    <div className="picker__body">
      <input
        type="text"
        className="input picker__field"
        role="combobox"
        aria-label={field.label}
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={options.length ? optionId(at) : undefined}
        placeholder={field.placeholder}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setMoved(null);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="picker__list" id={`${id}-list`} role="listbox" aria-label={field.label} ref={list}>
        {groups.map((group, g) => (
          <div
            key={group.title ?? `group-${String(g)}`}
            role="group"
            className="picker__group"
            aria-label={group.title}
          >
            {group.title ? (
              <p className="picker__group-title" aria-hidden="true">
                {group.title}
              </p>
            ) : null}
            {group.options.map((option, o) => {
              const i = (starts[g] ?? 0) + o;
              return (
                <Option
                  key={option.value}
                  id={optionId(i)}
                  option={option}
                  chosen={option.value === value}
                  inHand={i === at}
                  onPoint={() => {
                    setMoved(i);
                  }}
                  onChoose={onChoose}
                />
              );
            })}
          </div>
        ))}
      </div>
      {options.length ? null : (
        <p className="picker__none" role="status">
          {none(typed)}
        </p>
      )}
    </div>
  );
}

function Option({
  id,
  option,
  chosen,
  inHand,
  onPoint,
  onChoose,
}: {
  id: string;
  option: PickOption;
  chosen: boolean;
  inHand: boolean;
  onPoint: () => void;
  onChoose: (value: string) => void;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- the focus stays in the combobox, whose keys choose (the WAI-ARIA listbox popup)
    <div
      id={id}
      role="option"
      aria-selected={chosen}
      data-in-hand={inHand ? "true" : undefined}
      className="picker__option"
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" && !inHand) onPoint();
      }}
      onPointerDown={(event) => {
        // The focus stays in the field.
        event.preventDefault();
      }}
      onClick={() => {
        onChoose(option.value);
      }}
    >
      <span className={`picker__label${option.mono ? " mono" : ""}`}>{option.label}</span>
      {option.detail ? <span className="picker__detail">{option.detail}</span> : null}
    </div>
  );
}
