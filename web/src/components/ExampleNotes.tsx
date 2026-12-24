// The site's examples in words (lib/examples.ts), in one form on every page that offers them: a small title, then each
// example with its control and its sentences. The control says what its press does: a link opens the example's answer, a
// button fills the page's fields or asks its question. They stand open, in three columns or four, whichever their
// number fills better, and fewer where the width asks it; nothing of them waits behind a menu.
import { useId, type MouseEvent } from "react";
import { Button } from "./ui";
import "../styles/examples.css";

export interface ExampleNote {
  key: string;
  /** What the control says: a label, or the identifier itself (`code`). */
  label: string;
  code?: boolean;
  /** The identifier beside a label. */
  identifier?: string;
  text: string;
  /** The address the example opens (none: its press acts on the page). */
  href?: string;
}

export function ExampleNotes({
  title,
  notes,
  onPick,
}: {
  title: string;
  notes: readonly ExampleNote[];
  /** A press of an example; of a link, only one that this page opens in place. */
  onPick: (key: string) => void;
}) {
  const id = useId();
  if (!notes.length) return null;
  const follow = (event: MouseEvent, key: string) => {
    // A link opened in another tab or window is the browser's; here the page opens it in place.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onPick(key);
  };
  // Four columns where the width allows, or three where four would leave one example alone on its row.
  const columns = notes.length % 3 && notes.length % 4 !== 1 ? "four" : "three";
  return (
    <div className="examples" role="group" aria-labelledby={`${id}-title`}>
      <p className="examples__title" id={`${id}-title`}>
        {title}
      </p>
      <ul className={`examples__list examples__list--${notes.length === 1 ? "one" : columns}`}>
        {notes.map((note) => {
          const label = note.code ? <bdi className="mono">{note.label}</bdi> : note.label;
          const described = `${id}-${note.key}`;
          return (
            <li key={note.key} data-example={note.key}>
              {note.href === undefined ? (
                <Button
                  className="examples__button"
                  aria-describedby={described}
                  onClick={() => {
                    onPick(note.key);
                  }}
                >
                  {label}
                </Button>
              ) : (
                <a
                  className="examples__link"
                  href={note.href}
                  aria-describedby={described}
                  onClick={(event) => {
                    follow(event, note.key);
                  }}
                >
                  {label}
                </a>
              )}
              {note.identifier ? (
                <>
                  {" "}
                  <bdi className="examples__id mono">{note.identifier}</bdi>
                </>
              ) : null}
              <p className="examples__text" id={described}>
                {note.text}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
