// Whether a part of the page has come near the window: what it needs is asked then, not when the page opens. Once near,
// it stays so.
import { useCallback, useState } from "react";
import { useStays } from "./place";

/** How far under the window a part is already near: its answer has mostly come when the reader reaches it. */
const AHEAD = "600px 0px";

/** `part`: the part's name, alone of its kind on its page. */
export function useNear(part: string): {
  near: boolean;
  ref: (element: Element | null) => (() => void) | undefined;
} {
  // Where nothing observes (a test, an old browser) every part is near.
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const stays = useStays(`near-${part}`, near);
  const ref = useCallback((element: Element | null) => {
    if (!element || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: AHEAD },
    );
    observer.observe(element);
    // A page about to be printed shows every part, wherever the window stands.
    const all = () => {
      setNear(true);
    };
    window.addEventListener("beforeprint", all);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", all);
    };
  }, []);
  return { near: stays, ref };
}
