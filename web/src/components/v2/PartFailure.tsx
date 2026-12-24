// What stands over the page in place of a part whose code could not be fetched (the search): the search's own
// dialog, centred over the dimmed page, holding the statement of what failed and Try again
// (components/ErrorBoundary.tsx), so that a failure shows where the part would have opened and moves nothing on the
// page. Escape, Close or a press beside it closes it, and the focus goes back to what asked.
import { useEffect, useEffectEvent, useId, useRef } from "react";
import { openerNow } from "../../lib/pointer";
import type { Statement } from "../ErrorBoundary";
import { Button } from "../ui";

export function PartFailure({ title, text, retry, onClose }: Statement & { onClose: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const element = dialog.current;
    const opener = openerNow();
    if (element && typeof element.showModal === "function" && !element.open) element.showModal();
    const onClick = (event: MouseEvent) => {
      if (event.target === element) close();
    };
    const onClosed = () => {
      close();
    };
    element?.addEventListener("click", onClick);
    element?.addEventListener("close", onClosed);
    return () => {
      element?.removeEventListener("click", onClick);
      element?.removeEventListener("close", onClosed);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="palette" aria-labelledby={`${id}-title`}>
      <div className="palette__sheet palette__sheet--failure" role="alert">
        <h2 id={`${id}-title`} className="notice__title">
          {title}
        </h2>
        <p>{text}</p>
        <div className="notice__actions">
          <Button onClick={retry}>Try again</Button> <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </dialog>
  );
}
