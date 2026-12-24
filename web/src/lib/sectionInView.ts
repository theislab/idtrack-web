// The section of a page in view, for the list of its sections beside the text (components/TextFrame.tsx).
import { useEffect, useState } from "react";

/** Of the elements of these ids, the last whose top has passed the upper third of the window; null above the first. */
export function useSectionInView(ids: readonly string[]): string | null {
  const [inView, setInView] = useState<string | null>(null);
  const key = ids.join(" ");
  useEffect(() => {
    const read = () => {
      let current: string | null = null;
      for (const id of key.split(" ").filter(Boolean)) {
        // The section's own edge where the element is its heading: a section far from the window is not laid out
        // (styles/docs.css), and to ask for a place inside it would lay it out.
        const place = document.getElementById(id);
        const box = place?.closest(`section[aria-labelledby="${id}"]`) ?? place;
        if (box && box.getBoundingClientRect().top <= window.innerHeight / 3) current = id;
      }
      setInView(current);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [key]);
  return inView;
}
