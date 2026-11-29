// The verdict's top line where an answer is one of the cases of the graph's showcase: one row at every width, which
// case this is ("Case 4 of 14 · A split") and one link to the next case, by the kind of the case it leads to;
// after the last case the arrow leads to the stories of the graph. The left and right arrow keys step back and on
// through the cases while no field or other control that uses them has the focus (the previous case is also Back). It reads the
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

/** The tour's one way on: a link that says where it leads ("A replacement →"), a 44 px target. */
function Next({ to, name, words }: { to: string; name: string; words: string }) {
  return (
    <Link to={to} className="case-tour__next" label={name} transition>
      <span className="case-tour__next-words" aria-hidden="true">
        {words}
      </span>
      <span aria-hidden="true"> →</span>
    </Link>
  );
}

/** The line: "Case 4 of 14 · A split", and the next case's arrow. */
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
      <p className="case-tour__here">
        Case <span className="mono">{at + 1}</span> of <span className="mono">{cases.length}</span> ·{" "}
        <strong>{KIND_TEXT[here.kind].title}</strong>
      </p>
      <Next
        to={nextHref}
        name={after ? `Next case: ${KIND_TEXT[after.kind].title}` : "Next: the stories of this graph"}
        words={after ? KIND_TEXT[after.kind].title : "The stories of this graph"}
      />
    </nav>
  );
}
