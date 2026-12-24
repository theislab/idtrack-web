// A sentence of a page: no line of it ends between a number and the word it belongs to, nor within a range of releases
// (lib/typeset.ts). The style alone keeps them together, so what is copied from the page is as it was written.
import { useLayoutEffect, useState, type ReactNode } from "react";
import { inPieces } from "../lib/typeset";
import { useWidth } from "../lib/useWidth";

export function Line({ text }: { text: string }) {
  return inPieces(text).map((piece, i) =>
    i % 2 ? (
      <span key={i} className="line__whole">
        {piece}
      </span>
    ) : (
      piece
    ),
  );
}

/** What a page's head says once its answer is in: of the sentences that say it, from the fullest to the shortest, the
 *  first that fits the room its paragraph has held for it (`min-height`), so that nothing under it moves; `children`
 *  draws the one of that place, where it is more than its text. */
export function Fitting({ texts, children }: { texts: readonly string[]; children?: (at: number) => ReactNode }) {
  const { ref, width } = useWidth<HTMLSpanElement>();
  const asked = `${String(width)} ${texts.join(" ")}`;
  const [tried, setTried] = useState({ asked, at: 0 });
  const at = tried.asked === asked ? tried.at : 0;
  useLayoutEffect(() => {
    const said = ref.current;
    const room = said?.parentElement ? parseFloat(getComputedStyle(said.parentElement).minHeight) : NaN;
    if (said && at < texts.length - 1 && said.offsetHeight > room + 1) setTried({ asked, at: at + 1 });
  }, [ref, asked, at, texts.length]);
  return (
    <span className="line__said" ref={ref}>
      {children ? children(at) : <Line text={texts[at] ?? ""} />}
    </span>
  );
}

/** A text with an (i) after its last word, which no end of a line parts from it. */
export function Ending({ text, children }: { text: string; children: ReactNode }) {
  const last = text.lastIndexOf(" ") + 1;
  return (
    <>
      {text.slice(0, last)}
      <span className="line__whole">
        {text.slice(last)}
        {children}
      </span>
    </>
  );
}
