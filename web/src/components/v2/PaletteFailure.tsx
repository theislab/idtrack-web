// The command palette's own frame when its code could not be fetched: the same dialog, centred over the dimmed page,
// holding the statement of what failed and Try again (components/ErrorBoundary.tsx), so that a failure shows where the
// palette would have opened and moves nothing on the page. Escape, Close or a press beside it closes it.
import { useEffect, useEffectEvent, useId, useRef } from "react";
import type { Statement } from "../ErrorBoundary";
import { Button } from "../ui";

export function PaletteFailure({ title, text, retry, onClose }: Statement & { onClose: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const element = dialog.current;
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
      document.querySelector<HTMLElement>(".mast__palette")?.focus();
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
          <Button onClick={retry}>Try again</Button>{" "}
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}
