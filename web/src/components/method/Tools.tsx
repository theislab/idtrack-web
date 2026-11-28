// The other tools asked the same lines (family G of the benchmarks, src/generated/benchmarks.json), the tab "Other
// tools" of How often it is right: first, in the caution's tone, that it is not a ranking; then panel g, each tool
// beside IDTrack on the logarithmic axis of panel f, by the task of the line, with the task's claim under the chips and
// its numbers one row away; under each tool what the reading of a sample of its wrong lines found, and IDTrack's own
// wrong lines on the same row read the same way; then the comparison's limits, when another tool is the better choice
// and where IDTrack was wrong on these lines, as IDTrack's documentation states them (src/generated/idtrack_docs.json).
// Every rate is the repository's, to four decimals; a cell leads with the two rates, their ratio second.
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import {
  BENCHMARKS,
  benchmarkFile,
  comparable,
  idtrackWrongShare,
  organismWord,
  rateText,
  taskClaim,
  taskComparison,
  taskWords,
  toolWrongShare,
  wrongPosition,
  wrongRatio,
  type Tool,
  type ToolCell,
} from "../../lib/benchmarks";
import { groupedInteger } from "../../lib/numbers";
import docs from "../../generated/idtrack_docs.json";
import { Prose, TableFrame } from "../ui";
import { CaptionMore } from "../v2/CaptionMore";
import { Expandable } from "../v2/Expandable";
import { HoverCard } from "../v2/HoverCard";
import { PanelHead } from "./Benchmarks";
import { FigureKey } from "./FigureKey";
import { HistoryKey, TaskHistoryGlyph } from "./HistoryMark";
import { WrongAxis } from "./WrongAxis";

const TASKS = Object.entries(BENCHMARKS.tools.tasks);

/** A rate written as `rateText` writes it (four decimals), with the published text on focus where the two differ:
 *  the wrong lines counted that keep it below 1, or, for IDTrack's published 1 on many lines, that a wrong line could
 *  hide in its last decimal. */
function Rate({
  published,
  counts,
  className,
  bounded = false,
}: {
  published: string;
  counts: { right: number; wrong: number };
  className: string;
  bounded?: boolean;
}) {
  const r = rateText(published, bounded ? { right: 1, wrong: 1 } : counts, 4);
  if (!r.rounded) return <span className={`${className} mono`}>{r.text}</span>;
  return (
    <HoverCard className="bench__rounded" triggerClassName={`${className} bench__rounded-button mono`} trigger={r.text}>
      <span className="bench__rounded-card">
        Published as <span className="mono">{r.published}</span>
        {bounded ? (
          <>; on this many lines a wrong one could hide in its last decimal, so it is written as more than 0.9999</>
        ) : counts.wrong ? (
          <>
            ; <span className="mono">{groupedInteger(counts.wrong)}</span> wrong, so it is written below 1
          </>
        ) : null}
        .
      </span>
    </HoverCard>
  );
}

/** A tool's wrong share beside IDTrack's on the same lines, on the logarithmic axis of panel f. */
function ToolStrip({ cell }: { cell: ToolCell }) {
  const tool = toolWrongShare(cell);
  const ours = idtrackWrongShare(cell);
  const at = (share: number) => wrongPosition(share) ?? 0;
  const a = at(tool);
  // IDTrack's share where none is wrong: at the left end; where a published 1 bounds it only, at that bound.
  const b = ours.share === 0 && ours.bounded ? at(0.5e-4) : at(ours.share);
  return (
    <span className="bench__track tools__strip" aria-hidden="true">
      <WrongAxis />
      <span className="tools__segment" style={{ "--lo": Math.min(a, b), "--hi": Math.max(a, b) } as CSSProperties} />
      <span className="tools__tool" style={{ "--at": a } as CSSProperties} />
      <span
        className={`tools__idtrack${ours.share === 0 ? " tools__idtrack--none" : ""}`}
        style={{ "--at": b } as CSSProperties}
      />
    </span>
  );
}

function Coverage({ cell }: { cell: ToolCell }) {
  return (
    <span className="tools__kept">
      {organismWord(cell.organism)}: kept <span className="mono">{groupedInteger(cell.kept)}</span> of{" "}
      <span className="mono">{groupedInteger(cell.posed)}</span> · coverage{" "}
      <Rate published={cell.coverage} counts={{ right: 0, wrong: 0 }} className="" />
      {cell.notAnswered ? (
        <>
          {" "}
          · unanswered <span className="mono">{groupedInteger(cell.notAnswered)}</span>
        </>
      ) : null}
    </span>
  );
}

/** A comparable cell: the two rates first, then the strip, then the ratio of the wrong shares. */
function ToolValues({ cell }: { cell: ToolCell }): ReactNode {
  const tool = toolWrongShare(cell);
  const ours = idtrackWrongShare(cell);
  const ratio = wrongRatio(tool, ours.share);
  return (
    <>
      <span className="tools__values">
        <Rate
          published={cell.rate}
          counts={{ right: cell.right, wrong: cell.wrong + cell.error }}
          className="tools__tool-rate"
        />
        <span className="tools__vs"> · IDTrack </span>
        <Rate
          published={cell.idtrack}
          counts={{ right: 1, wrong: 0 }}
          bounded={ours.bounded}
          className="tools__idtrack-rate"
        />
      </span>
      <ToolStrip cell={cell} />
      <span className="bench__axis-phone" aria-hidden="true">
        <WrongAxis labels />
      </span>
      <span className="tools__ratio">
        {ours.share === 0
          ? ours.bounded
            ? "IDTrack's wrong share under 1 in 10 000"
            : "IDTrack: none wrong"
          : ratio
            ? `wrong share ${ratio} IDTrack's`
            : "the tool: none wrong"}
      </span>
    </>
  );
}

/** A cell that cannot be set beside IDTrack's: no kept line has an answer. */
function NotComparable({ cell }: { cell: ToolCell }) {
  return (
    <>
      <span className="tools__apart">
        Not compared: no kept line has an answer, so its right lines (
        <Rate published={cell.rate} counts={{ right: cell.right, wrong: cell.wrong + cell.error }} className="" />) are
        those whose truth is nothing.{" "}
        <a href={benchmarkFile(BENCHMARKS.tools.readingSource)}>Why, in the family&apos;s reading</a>
      </span>
    </>
  );
}

/** A tool's lines, one gesture from its name: per organism the lines kept of those posed, the coverage and the lines
 *  the service did not answer; what the family's reading of a sample of its wrong lines found (every organism
 *  together), and beside it IDTrack's wrong lines on the same row read the same way (how many, and how many of them a
 *  limitation IDTrack states). */
function ToolLines({ tool }: { tool: Tool }) {
  const r = tool.reading;
  const pc = (n: number) => `${String(n)}\u00a0%`;
  return (
    <HoverCard className="tools__read" triggerClassName="tools__read-button" trigger={<>Its lines, read</>}>
      <span className="accuracy__judged-card">
        <span className="tools__reading">
          Lines kept of those posed, coverage (kept lines with an answer) and lines the service did not answer:
        </span>
        {tool.cells.map((c) => (c ? <Coverage key={c.organism} cell={c} /> : null))}
        {r ? (
          <>
            <span className="tools__reading">
              Of <span className="mono">{groupedInteger(r.read)}</span> sampled wrong lines (weighted shares, every
              organism): {pc(r.truly)} truly wrong, {pc(r.another)} right under another reading, {pc(r.notClaimed)} not
              a question it claims{r.failed ? `, ${pc(r.failed)} the service failed` : ""}.
            </span>
            <span className="tools__reading tools__reading--idtrack">
              IDTrack on these lines:{" "}
              {r.idtrackRead ? (
                <>
                  <span className="mono">{groupedInteger(r.idtrackRead)}</span> wrong lines read,{" "}
                  {r.idtrackKnown === null ? "none" : pc(r.idtrackKnown)} a stated{" "}
                  <a href={docs.comparison.wrongSource}>known limitation</a>.
                </>
              ) : (
                "no wrong line."
              )}
            </span>
          </>
        ) : null}
      </span>
    </HoverCard>
  );
}

/** That family G is no ranking of the tools, and why: said first, before any comparison. */
export function NotRanking() {
  return (
    <p className="bench-caveat bench-caveat--first" role="note">
      <strong>Not a ranking of the tools.</strong> The lines ask what IDTrack answers: a string as the release it was
      read at named it. Most tools read today&apos;s tables, so many of their disagreements with the truth are questions
      they do not claim to answer; under each tool, the family&apos;s reading of a sample of them says how many (
      <a href={benchmarkFile(BENCHMARKS.tools.readingSource)}>the reading of the disagreements</a>).
    </p>
  );
}

/** The chips of the tasks, each with the mark of a truth that walks Ensembl's history. */
function TaskChips({ task, onChange }: { task: string; onChange: (task: string) => void }) {
  return (
    <div className="tool-tasks" role="radiogroup" aria-label="The task of the lines">
      {TASKS.map(([code, words]) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={task === code}
          className={`tool-tasks__item${task === code ? " tool-tasks__item--on" : ""}`}
          onClick={() => {
            onChange(code);
          }}
        >
          <span className="mono">{code}</span> {words}
          <TaskHistoryGlyph task={code} />
        </button>
      ))}
    </div>
  );
}

/** The table of the tools of one task: per tool its reading under its name, per organism its cell. */
function ToolsTable({ task, captionId }: { task: string; captionId: string }) {
  const tools = BENCHMARKS.tools;
  const rows = tools.tools.filter((t) => t.task === task);
  return (
    <TableFrame label="Tools against IDTrack on the same lines" className="bench-frame table-frame--cards">
      <table className="tools table--cards" aria-describedby={captionId}>
        <thead>
          <tr>
            <th scope="col">Tool</th>
            {tools.organisms.map((o) => (
              <th key={o} scope="col">
                {organismWord(o)}
              </th>
            ))}
          </tr>
          <tr className="bench__axis-row">
            <td>
              <span className="accuracy__axis-name">Wrong / judged, log scale</span>
            </td>
            {tools.organisms.map((o) => (
              <td key={o}>
                <WrongAxis labels />
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.subject}>
              <th scope="row" className="tools__name">
                <span className="tools__tool-name">
                  <Prose text={r.tool} />
                </span>
                <ToolLines tool={r} />
              </th>
              {r.cells.map((c, i) =>
                c ? (
                  <td key={c.organism} className="tools__cell" data-label={organismWord(c.organism)}>
                    {comparable(c) ? <ToolValues cell={c} /> : <NotComparable cell={c} />}
                  </td>
                ) : (
                  <td
                    key={tools.organisms[i]}
                    className="tools__cell tools__cell--none"
                    data-label={organismWord(tools.organisms[i] ?? "")}
                  >
                    <span className="muted">not posed: the tool cannot ask it for this organism</span>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** Panel g's caption: its claim, the rest on a press, and its key. */
function ToolsCaption({ id }: { id: string }) {
  const tools = BENCHMARKS.tools;
  return (
    <div className="fig-caption bench-caption" id={id}>
      <p>
        <CaptionMore
          lead={
            <>
              <strong>g</strong> The rate of right answers of each tool and IDTrack&apos;s on the same kept lines, and
              their wrong shares on the axis of panel f.
            </>
          }
        >
          The reading of the input <span className="mono">best</span>, the view <span className="mono">all</span> (in
          the document&apos;s words, <Prose text={tools.viewAll} />
          ), from{" "}
          <a href={benchmarkFile(tools.source)}>
            <span className="mono">{tools.source}</span>
          </a>{" "}
          as the family&apos;s document shows it, every rate to 4 decimals as published; drawn as the wrong share (one
          minus the rate), the tool&apos;s from its counts, IDTrack&apos;s from its published rate. Their ratio is the
          range that half a unit of IDTrack&apos;s last decimal leaves, or one value (&quot;about&quot;) where that
          range is narrow. Coverage, in the document&apos;s words: <Prose text={tools.coverage} />; a right line may
          hold no answer where the truth is nothing, so a tool whose kept lines hold no answer is not compared. The
          lines kept of those posed, the coverage and the lines the service did not answer are under each tool's name.
          The lines a service did not answer on the dates asked are never scored. &quot;Not posed&quot;: the tool cannot
          pose the task for the organism. In the repository&apos;s words: <Prose text={tools.reading} />
        </CaptionMore>{" "}
        <FigureKey what="reading panel g">
          <ul className="fig-legend" aria-label="The marks of panel g">
            <li>The numbers: right / judged, the tool&apos;s · IDTrack&apos;s, to four decimals</li>
            <li>
              <span className="bench__track bench__track--legend" aria-hidden="true">
                <WrongAxis />
                <span className="tools__tool" style={{ "--at": 0.5 } as CSSProperties} />
              </span>
              The tool&apos;s wrong share (an open circle)
            </li>
            <li>
              <span className="bench__track bench__track--legend" aria-hidden="true">
                <WrongAxis />
                <span className="tools__idtrack" style={{ "--at": 0.5 } as CSSProperties} />
              </span>
              IDTrack&apos;s on the same lines (a filled dot)
            </li>
            <li>
              <span className="bench__track bench__track--legend" aria-hidden="true">
                <WrongAxis />
                <span className="tools__idtrack tools__idtrack--none" style={{ "--at": 0 } as CSSProperties} />
              </span>
              IDTrack with no wrong answer (a ring at the left end); where a published 1 only bounds it, the ring stands
              at that bound
            </li>
            <li>
              <HistoryKey /> (after a task: of the families its lines are drawn from)
            </li>
          </ul>
        </FigureKey>
      </p>
    </div>
  );
}

export function ToolsPanel() {
  const [task, setTask] = useState(TASKS.find(([t]) => t === "c")?.[0] ?? TASKS[0]?.[0] ?? "a");
  const captionId = useId();
  const tools = BENCHMARKS.tools;
  const c = taskComparison(task);
  return (
    <section className="panel method-panel" aria-labelledby="method-tools">
      <PanelHead
        letter="g"
        id="method-tools"
        title="The same lines asked of other tools"
        href={benchmarkFile(tools.table)}
      />
      <TaskChips task={task} onChange={setTask} />
      <p className="tools__claim" aria-live="polite">
        {taskClaim(c)}
      </p>
      <Expandable summary="The numbers" className="tools__numbers">
        <p className="tools__task-words">{taskWords(c)}</p>
        <p className="small">
          Family G asks the tools people use the same questions on the same lines, judged by the same truth and the same
          scorer as IDTrack, from their responses as fetched and stored; each tool&apos;s wrong share is drawn beside
          IDTrack&apos;s on the lines the tool could be asked and the rule of equal truth kept.
        </p>
      </Expandable>
      <ToolsTable task={task} captionId={captionId} />
      <ToolsCaption id={captionId} />
    </section>
  );
}

/** What IDTrack's documentation says of the comparison, where the comparison is shown: its limits, when another tool
 *  is the better choice, and where IDTrack was wrong on these lines (the table of causes). */
export function ComparisonLimits() {
  const c = docs.comparison;
  return (
    <div className="tools-limits">
      <Expandable summary="The limits of this comparison" meta={`${String(c.limits.length + 1)} items`}>
        <p className="small muted">In IDTrack&apos;s documentation:</p>
        <ul className="tools-limits__list">
          <li>
            <Prose text={c.asked} />
          </li>
          {c.limits.map((item) => (
            <li key={item}>
              <Prose text={item} />
            </li>
          ))}
        </ul>
        <a className="small" href={c.limitsSource}>
          The limits of the comparison, in IDTrack&apos;s documentation
        </a>
      </Expandable>
      <Expandable summary="When another tool is the better choice" meta={`${String(c.better.items.length)} cases`}>
        <p className="small muted">In IDTrack&apos;s documentation:</p>
        <ul className="tools-limits__list">
          {c.better.items.map((item) => (
            <li key={item}>
              <Prose text={item} />
            </li>
          ))}
        </ul>
        {c.better.after ? (
          <p>
            <Prose text={c.better.after} />
          </p>
        ) : null}
        <a className="small" href={c.betterSource}>
          When another tool is the better choice, in IDTrack&apos;s documentation
        </a>
      </Expandable>
      <Expandable
        summary="Where IDTrack was wrong on these lines"
        meta={`${groupedInteger(c.wrong.causes.reduce((t, x) => t + x.lines, 0))} lines`}
      >
        <p className="small muted">In IDTrack&apos;s documentation:</p>
        <p>
          <Prose text={c.wrong.lead} />
        </p>
        <TableFrame label="The causes of IDTrack's wrong lines" className="tools-limits__frame">
          <table className="table tools-limits__table">
            <thead>
              <tr>
                <th scope="col">Cause</th>
                <th scope="col" className="num">
                  Lines
                </th>
                <th scope="col">Where IDTrack states it</th>
              </tr>
            </thead>
            <tbody>
              {c.wrong.causes.map((x) => (
                <tr key={x.cause}>
                  <td>
                    <Prose text={x.cause} />
                  </td>
                  <td className="num mono">{groupedInteger(x.lines)}</td>
                  <td>
                    <Prose text={x.stated} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
        {c.wrong.after ? (
          <p>
            <Prose text={c.wrong.after} />
          </p>
        ) : null}
        <a className="small" href={c.wrongSource}>
          Where IDTrack was wrong on these lines, in IDTrack&apos;s documentation
        </a>
      </Expandable>
    </div>
  );
}
