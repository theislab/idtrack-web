// Escape leaves a form that was opened over its answer, as its Cancel does; a menu or a panel that is open takes the key
// first.
import { useEffect } from "react";

export function useEscape(onLeave: (() => void) | null | undefined): void {
  useEffect(() => {
    if (!onLeave) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector(":popover-open, dialog[open]"))
        onLeave();
    };
    document.addEventListener("keydown", leave);
    return () => {
      document.removeEventListener("keydown", leave);
    };
  }, [onLeave]);
}
