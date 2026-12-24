// Several lists (/join): the genes of lists written at different releases paired, and what a join by name would lose
// (components/join/).
import { JoinFormWaiting } from "../components/join/JoinFormWaiting";
import { JoinView } from "../components/join/JoinView";
import { Ways, WaysHead } from "../components/shell/Ways";
import { useOrganisms } from "../lib/organisms";

/** The page's head, the same in its frame (src/prerender.tsx). */
export function JoinHead() {
  return (
    <WaysHead page="join">
      <p className="lede">Joins two to eight lists of different years by gene, not by name.</p>
    </WaysHead>
  );
}

export function JoinPage() {
  const { current } = useOrganisms();
  return (
    <div className="page page--join">
      {current ? (
        <JoinView key={current.organism} description={current} head={<JoinHead />} over={<Ways page="join" />} />
      ) : (
        <div className="join">
          <JoinHead />
          <JoinFormWaiting />
        </div>
      )}
    </div>
  );
}
