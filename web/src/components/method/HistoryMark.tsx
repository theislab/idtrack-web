// The mark of a truth that walks Ensembl's history (the benchmark generator's flag, per part where a family's truth
// names its parts): one keyed glyph after a family's or a task's name, a full dot where the whole truth walks the
// history, a half dot where only some of its parts do. The key stands once beside the figure (`HistoryKey`); a screen
// reader hears the mark's words with the name.
import { historyOf, taskHistory, type Family } from "../../lib/benchmarks";

function Glyph({ reads, words }: { reads: "all" | "some"; words: string }) {
  return (
    <span className={`history-mark history-mark--${reads}`}>
      <span className="history-mark__dot" aria-hidden="true" />
      <span className="visually-hidden">{words}</span>
    </span>
  );
}

/** A family's mark: its truth walks Ensembl's history, wholly or in the parts named. */
export function HistoryGlyph({ family }: { family: Family }) {
  const h = historyOf(family);
  if (!h.reads) return null;
  return (
    <Glyph
      reads={h.reads}
      words={
        h.reads === "all"
          ? "; its truth walks Ensembl's history"
          : `; its truth walks Ensembl's history in ${h.history.join(" and ")}`
      }
    />
  );
}

/** A task's mark: the families (and parts) its lines are drawn from judge them by Ensembl's history, all or some. */
export function TaskHistoryGlyph({ task }: { task: string }) {
  const reads = taskHistory(task);
  if (!reads) return null;
  return (
    <Glyph
      reads={reads}
      words={
        reads === "all"
          ? "; its truth walks Ensembl's history"
          : "; the truth of some of its lines walks Ensembl's history"
      }
    />
  );
}

/** The key of the marks, once beside the figure that carries them. */
export function HistoryKey({ some = true }: { some?: boolean }) {
  return (
    <span className="history-key">
      <span className="history-mark history-mark--all" aria-hidden="true">
        <span className="history-mark__dot" />
      </span>{" "}
      truth from Ensembl&apos;s history
      {some ? (
        <>
          {" · "}
          <span className="history-mark history-mark--some" aria-hidden="true">
            <span className="history-mark__dot" />
          </span>{" "}
          in some of its parts
        </>
      ) : null}
    </span>
  );
}
