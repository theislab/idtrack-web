// The verdict's top line where an answer is one of the cases of the graph's showcase: one row at every width, the
// previous case's arrow, which case this is ("Case 4 of 14 · A split"), and the next case's arrow, each arrow named by
// the kind of the case it leads to; after the last case the next arrow leads to the stories of the graph. The left and
// right arrow keys step through the cases while no field or other control that uses them has the focus. It reads the
// showcase's queries alone (`GET .../showcase/queries`: each case's query and kind, a small answer held for the page
// session); every case of the showcase is in the tour, whatever its kind. The page draws the answer once the queries
// are known (or refused), so the line never arrives under a drawn verdict; an answer that is no case has no line.
import { useEffect } from "react";
import type { CaseTourPlace } from "../../lib/home/caseTour";
import { KIND_TEXT } from "../../lib/home/cases";
import { caseHref, caseQueryOf } from "../../lib/home/links";
import { href, navigate } from "../../lib/router";
import { Link } from "../ui";

/** Where the focus leaves the arrow keys to the tour: nothing focused, the tour itself, or the answer's heading the
 *  page focuses when an answer arrives. Every other place (a field, the tabs, a drawing, a menu) uses them itself. */
function arrowsStepCases(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target === document.body || target === document.documentElement) return true;
  if (target.closest(".case-tour")) return true;
  return target.matches("h1, h2") && target.closest(".result-area") !== null;
}

/** An arrow of the tour: a 44 px target, named by where it leads; the next case arrives in a view transition, as
 *  another page does (lib/router.ts). */
function Arrow({ to, rel, name }: { to: string; rel: "prev" | "next"; name: string }) {
  return (
    <Link to={to} className={`case-tour__arrow case-tour__arrow--${rel}`} label={name} transition>
      <span aria-hidden="true" title={name}>
        {rel === "prev" ? "←" : "→"}
      </span>
    </Link>
  );
}

/** The line: the previous case's arrow, "Case 4 of 14 · A split", the next case's arrow. */
export function CaseTour({ place }: { place: CaseTourPlace }) {
  const { organism, cases, at } = place;
  const here = cases[at];
  const before = cases[at - 1];
  const after = cases[at + 1];
  const prevHref = before ? caseHref(caseQueryOf(organism, before.query)) : null;
  // After the last case the tour goes on to the graph's stories (Explore).
  const nextHref = after ? caseHref(caseQueryOf(organism, after.query)) : href("/organisms", { organism });
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (!arrowsStepCases(event.target) || document.querySelector("dialog[open]")) return;
      const to = event.key === "ArrowLeft" ? prevHref : nextHref;
      if (!to) return;
      event.preventDefault();
      navigate(to, { transition: true });
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  }, [prevHref, nextHref]);
  if (!here) return null;
  return (
    <nav className="case-tour" aria-label="The cases of this graph">
      {prevHref && before ? (
        <Arrow to={prevHref} rel="prev" name={`Previous case: ${KIND_TEXT[before.kind].title}`} />
      ) : (
        <span className="case-tour__arrow case-tour__arrow--prev case-tour__arrow--none" aria-hidden="true">
          ←
        </span>
      )}
      <p className="case-tour__here">
        Case <span className="mono">{at + 1}</span> of <span className="mono">{cases.length}</span> ·{" "}
        <strong>{KIND_TEXT[here.kind].title}</strong>
      </p>
      <Arrow
        to={nextHref}
        rel="next"
        name={after ? `Next case: ${KIND_TEXT[after.kind].title}` : "Next: the stories of this graph"}
      />
    </nav>
  );
}
