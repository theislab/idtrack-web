// The other tools asked the same lines (family G of the benchmarks, src/generated/benchmarks.json), the tab "Other
// tools" of How often it is right: first, in the caution's tone, that it is not a ranking and why; then panel g, one
// sentence over every task, and the tasks a to e as five rows that open, each to its claim, its numbers and its table:
// each tool beside IDTrack on the logarithmic axis of panel f. What is measured is a disagreement with the truth, for
// IDTrack as for the tools ("disagreement share"), since the family's reading finds many of a tool's disagreements
// right under another reading; under each tool's name what that reading found truly wrong, and one gesture away its
// lines and IDTrack's own wrong lines on the same row read the same way; then the comparison's limits, when another
// tool is the better choice and where IDTrack was wrong on these lines, as IDTrack's documentation states them
// (src/generated/idtrack_docs.json). Every rate is the repository's, to four decimals; a cell leads with the two
// rates, their ratio second.
import { useId, type CSSProperties, type ReactNode } from "react";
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
            ? "IDTrack's disagreement share under 1 in 10 000"
            : "IDTrack: no disagreement"
          : ratio
            ? `disagreement share ${ratio} IDTrack's`
            : "the tool: no disagreement"}
      </span>
    </>
  );
}

/** A cell that cannot be set beside IDTrack's: no kept line has an answer. */
function NotComparable({ cell }: { cell: ToolCell }) {
  return (
    <span className="tools__apart">
      Not compared: no kept line has an answer, so its right lines (
      <Rate published={cell.rate} counts={{ right: cell.right, wrong: cell.wrong + cell.error }} className="" />) are
      those whose truth is nothing.{" "}
      <a href={benchmarkFile(BENCHMARKS.tools.readingSource)}>Why, in the family&apos;s reading</a>
    </span>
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
                  {r.idtrackKnown === null ? "none" : pc(r.idtrackKnown)} a stated known limitation.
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
      <strong>Not a ranking of the tools.</strong> They were asked ids without versions and mostly answer for today; a
      tool built on NCBI, HGNC or UniProt counts as disagreeing where its authority differs from Ensembl&apos;s records.
    </p>
  );
}

/** A task's name as its row writes it: its letter, its words and the mark of a truth that walks Ensembl's history. */
function TaskName({ code, words }: { code: string; words: string }) {
  return (
    <>
      <span className="mono tool-tasks__code">{code}</span> {words}
      <TaskHistoryGlyph task={code} />
    </>
  );
}

/** One sentence over every task: of all comparisons of a tool with IDTrack on the same lines (every task and
 *  organism), how many find the tool disagreeing with the truth more often; those not compared said apart. */
export function toolsHeadline(): string {
  const all = TASKS.map(([code]) => taskComparison(code));
  const sum = (f: (c: (typeof all)[number]) => number) => all.reduce((t, c) => t + f(c), 0);
  const [more, compared, apart] = [sum((c) => c.more), sum((c) => c.compared), sum((c) => c.apart)];
  const lead =
    more === compared
      ? `In all ${groupedInteger(compared)} comparisons made`
      : `In ${groupedInteger(more)} of ${groupedInteger(compared)} comparisons`;
  const rest = apart ? `; ${apart === 1 ? "one pair" : `${groupedInteger(apart)} pairs`} could not be compared` : "";
  return `${lead}, the tool disagrees with the truth more often than IDTrack${rest}.`;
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
              <span className="accuracy__axis-name">Disagrees / judged, log scale</span>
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
                {r.reading ? (
                  <span className="tools__truly">of these, {String(r.reading.truly)}&nbsp;% truly wrong</span>
                ) : null}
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
              their disagreement shares on the axis of panel f.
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
          minus the rate: the disagreement share), the tool&apos;s from its counts, IDTrack&apos;s from its published
          rate. Their ratio is the range that half a unit of IDTrack&apos;s last decimal leaves, or one value
          (&quot;about&quot;) where that range is narrow. Coverage, in the document&apos;s words:{" "}
          <Prose text={tools.coverage} />; a right line may hold no answer where the truth is nothing, so a tool whose
          kept lines hold no answer is not compared. The lines kept of those posed, the coverage and the lines the
          service did not answer are under each tool's name. The lines a service did not answer on the dates asked are
          never scored. &quot;Not posed&quot;: the tool cannot pose the task for the organism. In the repository&apos;s
          words: <Prose text={tools.reading} />
        </CaptionMore>{" "}
        <FigureKey what="reading panel g">
          <ul className="fig-legend" aria-label="The marks of panel g">
            <li>The numbers: right / judged, the tool&apos;s · IDTrack&apos;s, to four decimals</li>
            <li>
              <span className="bench__track bench__track--legend" aria-hidden="true">
                <WrongAxis />
                <span className="tools__tool" style={{ "--at": 0.5 } as CSSProperties} />
              </span>
              The tool&apos;s disagreement share (an open circle)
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
              IDTrack with no disagreement (a ring at the left end); where a published 1 only bounds it, the ring stands
              at that bound
            </li>
            <li>
              Under a tool&apos;s name: of its disagreements read, the share the family&apos;s reading finds truly wrong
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

/** One task's row, opened: its claim, its numbers in words and its table. */
function TaskBody({ task, captionId }: { task: string; captionId: string }) {
  const c = taskComparison(task);
  return (
    <div className="tool-tasks__body">
      <p className="tools__claim">{taskClaim(c)}</p>
      <p className="tools__task-words small">{taskWords(c)}</p>
      <ToolsTable task={task} captionId={captionId} />
    </div>
  );
}

export function ToolsPanel() {
  const captionId = useId();
  const tools = BENCHMARKS.tools;
  return (
    <section className="method-panel" aria-labelledby="method-tools">
      <PanelHead
        letter="g"
        id="method-tools"
        title="The same lines asked of other tools"
        href={benchmarkFile(tools.table)}
      />
      <p className="tools__headline">{toolsHeadline()}</p>
      <ul className="tool-tasks" aria-label="The tasks of the lines">
        {TASKS.map(([code, words]) => (
          <li key={code}>
            <Expandable summary={<TaskName code={code} words={words} />} className="tool-tasks__row">
              <TaskBody task={code} captionId={captionId} />
            </Expandable>
          </li>
        ))}
      </ul>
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
