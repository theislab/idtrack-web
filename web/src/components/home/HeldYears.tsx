// The second plate as the page the server sent holds it (src/prerender.tsx), kept until its code has come, so that it
// neither goes nor moves in between: the same elements, which only cannot be turned yet.
import { useLayoutEffect, useRef } from "react";
import { useFocusHeld } from "./useFocusHeld";

/** Found as this module runs: before the app's first commit takes the page's frame away. */
const HELD = typeof document === "undefined" ? null : document.getElementById("years");

// It has waited for the first screen once (styles/home.css) and does not go again.
HELD?.classList.remove("years--under");

export function HeldYears() {
  const plate = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (HELD) plate.current?.replaceChildren(HELD.cloneNode(true));
  }, []);
  useFocusHeld(plate);
  return (
    <>
      <div className={HELD ? undefined : "years-room"} ref={plate} />
      <div className="yours-room" />
    </>
  );
}
