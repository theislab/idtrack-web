// The one frame of an answer's drawing (DESIGN.md, "A change of page is one view transition"): an example's sketch
// grows into it, so it must be one element from the first commit of the answer's page through its waiting state to
// the drawing, only its children replaced. The Convert page holds the element (`PathFrameHolder`); the skeleton's
// drawing and the answer's drawing each set it in their place (`PathFrame`) and draw into it, so the element that
// carries the view transition's `path` never changes while the page goes from waiting to drawn.
import { createContext, use, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useViewName } from "../lib/router";

const FrameContext = createContext<HTMLDivElement | null>(null);

const NO_CHANGE = () => () => undefined;
const ON_CLIENT = () => true;
const ON_SERVER = () => false;

/** The page's one frame of the answer's drawing, made once (none where there is no document: the frame's render). */
export function PathFrameHolder({ children }: { children: ReactNode }) {
  // Made on the client alone (a server's render, the page's frame, draws no portal).
  const client = useSyncExternalStore(NO_CHANGE, ON_CLIENT, ON_SERVER);
  const frame = useMemo(() => (client ? document.createElement("div") : null), [client]);
  return <FrameContext value={frame}>{children}</FrameContext>;
}

/** The answer's drawing frame in this place, holding `children`; carries `path` while it stands. Without a holder (a
 *  page that shows no example's answer) it is a frame of its own. */
export function PathFrame({ className, children }: { className: string; children: ReactNode }) {
  const frame = use(FrameContext);
  const slot = useRef<HTMLDivElement>(null);
  const name = useViewName("path");
  useLayoutEffect(() => {
    const host = slot.current;
    if (!frame || !host) return;
    frame.setAttribute("class", className);
    host.appendChild(frame);
    return name(frame);
  }, [frame, className, name]);
  if (!frame)
    return (
      <div className={className} ref={name}>
        {children}
      </div>
    );
  return (
    <div ref={slot} className="path-frame">
      {createPortal(children, frame)}
    </div>
  );
}
