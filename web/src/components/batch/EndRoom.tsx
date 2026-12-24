// The room that a long list's answer will take over its plate, held from the start, so that no row moves as the list
// ends: what will stand there, with the most it can say of this list, laid out in the same measures and seen by nobody.
// Its words are drawn by the style alone (`data-text`), so that nothing finds them in the page either.
import { otherRange, yearsWords } from "../../lib/list/date";
import { noGenesIn } from "../../lib/list/noGenes";
import { countsOf, KINDS, otherDatabase, unanswered, type Answered, type Counts } from "../../lib/list/outcome";
import type { ListRun } from "../../lib/list/run";
import { idsWords, kindWords, ledeOf, NAMED_AT_MOST, nounOf, titleOf } from "../../lib/list/words";
import { groupedInteger } from "../../lib/numbers";
import type { ReleaseDates } from "../../lib/releaseDates";
import { inPieces } from "../../lib/typeset";

/** Counts of a list of so many names that bring every sentence about them, each number as long as it can be beside the
 *  others. What a fault of the server leaves is not among them: nobody can foresee it. */
function mostOf(run: ListRun, noun: { one: string }): Counts {
  const apart = Object.values(noGenesIn(new Set(run.list.identifiers))).reduce((sum, count) => sum + count, 0);
  const all = Math.max(2, run.different - apart);
  const [near, half] = [all - 1, Math.ceil(all / 2)];
  // A list of gene IDs alone holds no other names of genes.
  const named = noun.one === "ID" ? 0 : half;
  const { kinds, ...none } = countsOf([], {});
  return {
    ...none,
    all,
    one: near,
    open: half,
    decide: half,
    know: half,
    ties: half,
    lost: near,
    proposed: half,
    ids: { one: half, several: half, none: half },
    settledIds: { one: half, several: half, none: half },
    kinds: {
      ...kinds,
      same: near,
      renamed: named && near,
      other: named,
      moved: half,
      unnamed: half,
      found: named,
      tie: half,
      lost: half,
      apart,
    },
  };
}

/** The rows a result names at its head, as many as it names and each the longest it can be: ties of two genes, and names
 *  without one. */
function rowsNamed(run: ListRun): Answered[] {
  const longest = [...new Set(run.list.identifiers)].sort((a, b) => b.length - a.length).slice(0, NAMED_AT_MOST);
  const gene = (name: string) => ({ gene: name, name, official: true, ids: [] });
  const certainty = { code: "to_decide", because: [], rivals: [] };
  return longest.flatMap((id): Answered[] => {
    const row = unanswered(id, "");
    return [
      { ...row, kind: "tie", status: "tie", best: [gene("MIR1302-2HG"), gene("MIR1302-9HG")], certainty },
      { ...row, kind: "lost", status: "not_found" },
    ];
  });
}

const Text = ({ text }: { text: string }) =>
  inPieces(text).map((piece, i) => <span key={i} className={i % 2 ? "line__whole" : undefined} data-text={piece} />);

export function EndRoom({ run, to, last, dates }: { run: ListRun; to: number; last: number; dates: ReleaseDates }) {
  const noun = nounOf(run.list.identifiers);
  const counts = mostOf(run, noun);
  const at = { to, last, dates };
  const other = run.date ? otherRange(run.date, to) : null;
  const database = otherDatabase(run);
  const half = counts.decide;
  const named = { ...counts, decide: NAMED_AT_MOST, lost: NAMED_AT_MOST, proposed: 0 };
  const chips: [number, string][] = [
    [counts.all, "in all"],
    [half, "to decide"],
    [half, "good to know"],
    ...KINDS.filter((kind) => counts.kinds[kind]).map((kind): [number, string] => [
      counts.kinds[kind],
      kindWords(kind, noun),
    ]),
    ...(database === null
      ? []
      : (["several", "none"] as const).map((there): [number, string] => [half, idsWords(there, database)])),
    [half, "share a gene"],
  ];
  return (
    <div className="end-room" aria-hidden="true">
      <div className="page-head list-result__head">
        <p className="end-room__title list-result__title">
          <Text text={titleOf({ ...run, state: "done", waiting: null }, counts, at)} />
        </p>
        <p className="lede">
          <Text text={ledeOf(run, named, at, rowsNamed(run)).join(" ")} />
        </p>
        {other ? <span className="button" data-text={`Read it at ${yearsWords(other, dates)}`} /> : null}
      </div>
      <div className="list-result__do">
        {["Copy", "Download", "Add a column"].map((label) => (
          <span key={label} className="button end-room__menu" data-text={label} />
        ))}
        <span className="end-room__info" />
        <span className="list-result__apart" />
        <span className="button end-room__menu" data-text="As an API call" />
        <span className="button" data-text="Edit" />
      </div>
      <div className="list-result__views">
        <div className="list-filters">
          {chips.map(([count, words]) => (
            <span key={words} className="chip">
              <strong data-text={groupedInteger(count)} /> <span data-text={words} />
            </span>
          ))}
        </div>
      </div>
      {/* The names that were another gene's then, of a list that is read as today. */}
      {other ? (
        <div className="list-result__at-once">
          <div className="list-dates">
            <p
              data-text={`${groupedInteger(half)} ${noun.many} were another gene’s in ${yearsWords(other, dates)}: NAME was GENE1’s.`}
            />
            <span className="button" data-text="Keep today’s genes" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
