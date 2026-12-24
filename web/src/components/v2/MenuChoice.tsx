// A choice of a menu of things to take along (components/batch/TakeAway.tsx, components/join/JoinTakeAway.tsx): what it
// gives and, quieter, in what form. A thing copied says so in its own place for a moment, and its menu closes.
import { useEffect, useRef, useState } from "react";
import { announce } from "../../lib/announce";
import { copyText } from "../../lib/clipboard";
import "../../styles/list.css";

export function MenuChoice({ label, note, onPress }: { label: string; note?: string; onPress: () => void }) {
  return (
    <button type="button" className="list-choice" onClick={onPress}>
      <span>{label}</span>
      {note ? <span className="list-choice__note">{note}</span> : null}
    </button>
  );
}

export function CopyChoice({
  label,
  note,
  text,
  close,
}: {
  label: string;
  note?: string;
  text: () => string | Promise<string>;
  close: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  // A menu closed before its time is not closed again: that would close, or take the focus from, what is open next.
  const closing = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(closing.current);
    },
    [],
  );
  return (
    <MenuChoice
      label={state === "copied" ? "Copied" : state === "failed" ? "The browser did not allow the copy" : label}
      {...(note ? { note } : {})}
      onPress={() => {
        window.clearTimeout(closing.current);
        // The text may still be written: it is handed over within the press (lib/clipboard.ts).
        copyText(text()).then(
          () => {
            setState("copied");
            announce(`${label} copied.`);
            closing.current = window.setTimeout(close, 600);
          },
          () => {
            setState("failed");
            announce("The browser did not allow the copy.");
          },
        );
      }}
    />
  );
}
