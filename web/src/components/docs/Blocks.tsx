// The blocks of a section of the documentation, each in its place on the page's columns (styles/docs.css): running text
// from the axis of the drawings' rule, a note in the margin beside it, a table or a figure over the whole width, and a
// request of the API beside the words it belongs to.
import type { ReactNode } from "react";
import type { DocAssembly, DocBlock } from "../../lib/docs/types";
import { columnsOf } from "../../lib/docs/table";
import { wordsOf } from "../../lib/docs/words";
import { organismName } from "../../lib/organismNames";
import { comingInWords } from "../../lib/site/coming";
import { useOrganisms } from "../../lib/organisms";
import { Changes } from "../api/Changes";
import { CodeSample } from "../api/CodeSample";
import { Pinned, Programs, RequestSample } from "../api/Sample";
import { Reference } from "../Cite";
import { Line } from "../Line";
import { Converted, Joined } from "./Converted";
import { DatedList } from "./DatedList";
import { Example, Named } from "./Example";
import { Heading, PlaceMark } from "./PlaceMark";
import { RingsPlate } from "./RingsPlate";
import { Run, TextBlock } from "./Text";

type TableBlock = Extract<DocBlock, { kind: "table" }>;

/** A table: open, with horizontal rules alone; a row of a table of codes leads with the code, what it is called under
 *  it. On a phone a table too wide for it is read row by row, each row a term with its text under it; where a row has
 *  more than one text, each is named by its column's head. */
function Table({ block }: { block: TableBlock }) {
  const { head, rows } = block;
  const codes = block.codes !== undefined;
  const { short, long, kept } = columnsOf(head, rows);
  const kinds = [
    codes ? "codes" : null,
    block.addresses ? "addresses" : null,
    head.length > 2 ? "wide" : null,
    long ? "long" : null,
    kept && !codes ? "kept" : null,
  ];
  return (
    <table className={["docs-table", ...kinds.flatMap((kind) => (kind ? [`docs-table--${kind}`] : []))].join(" ")}>
      <thead>
        <tr>
          {head.map((h, j) => (
            <th key={h} scope="col" data-short={j > 0 && short[j] ? "" : undefined}>
              {codes && head.length === 2 ? <span className="visually-hidden">{h}</span> : h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.id ?? i} id={row.id}>
            {row.cells.map((cell, j) =>
              j === 0 ? (
                <th key={head[j]} scope="row">
                  <Run content={codes ? cell.slice(0, 1) : cell} />
                  {row.id === undefined ? null : <PlaceMark id={row.id} name={wordsOf(cell.slice(0, 1))} />}
                  {codes && cell.length > 1 ? (
                    <span className="docs-table__called">
                      <Run content={cell.slice(1)} />
                    </span>
                  ) : null}
                </th>
              ) : (
                <td
                  key={head[j]}
                  data-head={head.length > 2 && !codes ? head[j] : undefined}
                  data-short={short[j] ? "" : undefined}
                >
                  <Run content={cell} />
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Words with their meanings, each with its place. */
function Terms({ items }: { items: { id: string; name: string; title: ReactNode; text: ReactNode }[] }) {
  return (
    <dl className="docs-terms">
      {items.map((item) => (
        <div key={item.id} id={item.id}>
          <dt>
            {item.title}
            <PlaceMark id={item.id} name={item.name} />
          </dt>
          <dd>{item.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The assemblies of every graph the server holds and the releases read on each, a row an organism; the recorded table
 *  until it answers. */
function Assemblies({ recorded }: { recorded: DocAssembly[] }) {
  const { organisms } = useOrganisms();
  const rows = organisms.length
    ? organisms.flatMap((o) =>
        o.assemblies
          .filter((a) => a.serves.length > 0)
          .map((a) => ({
            organism: o.organism,
            assembly: a.name,
            first: Math.min(...a.serves),
            last: Math.max(...a.serves),
          }))
          .sort((a, b) => a.first - b.first),
      )
    : recorded;
  const coming = comingInWords(rows);
  const names = [...new Set(rows.map(({ organism }) => organism))];
  return (
    <>
      <table className="docs-table docs-table--kept">
        <thead>
          <tr>
            <th scope="col">Organism</th>
            <th scope="col">Releases on each assembly</th>
          </tr>
        </thead>
        <tbody>
          {names.map((name) => (
            <tr key={name}>
              <th scope="row">
                <em>{organismName(name)}</em>
              </th>
              <td>
                <Line
                  text={rows
                    .filter(({ organism }) => organism === name)
                    .map((a) => `${String(a.first)} to ${String(a.last)} on ${a.assembly}`)
                    .join(", ")}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {coming ? (
        <p>
          <Line text={coming} />
        </p>
      ) : null}
    </>
  );
}

function Block({ block }: { block: DocBlock }): ReactNode {
  switch (block.kind) {
    case "text":
    case "list":
      return <TextBlock block={block} />;
    case "heading":
      return <Heading level={3} id={block.id} title={block.title} />;
    case "note":
      return (
        <aside className="docs-note">
          {block.blocks.map((b, i) => (
            <TextBlock key={i} block={b} />
          ))}
        </aside>
      );
    case "table":
      return <Table block={block} />;
    case "code":
      return (
        <CodeSample samples={block.samples.map((s) => ({ ...s, key: s.language === "bash" ? "curl" : s.language }))} />
      );
    case "request":
      return <RequestSample request={block.request} shown={block.shown} />;
    case "programs":
      return <Programs />;
    case "pinned":
      return <Pinned recorded={block.recorded} />;
    case "cite":
      return <Reference />;
    case "changes":
      return <Changes recorded={block.recorded} />;
    case "answer":
      return <Example block={block} />;
    case "named":
      return <Named block={block} />;
    case "dated":
      return <DatedList block={block} />;
    case "converted":
      return <Converted block={block} />;
    case "joined":
      return <Joined block={block} />;
    case "rings":
      return <RingsPlate block={block} />;
    case "terms":
      return (
        <Terms
          items={block.items.map((i) => ({
            id: i.id,
            name: i.term,
            title: i.term,
            text: <Run content={i.content} />,
          }))}
        />
      );
    case "assemblies":
      return <Assemblies recorded={block.recorded} />;
  }
}

/** Running text and the request it speaks of, side by side where the window has room for both. */
interface Step {
  words: DocBlock[];
  code: DocBlock;
}

/** The blocks with each request (or other code to run) joined to the running text before it. */
function stepsOf(blocks: readonly DocBlock[]): (DocBlock | Step)[] {
  const out: (DocBlock | Step)[] = [];
  let words: DocBlock[] = [];
  for (const block of blocks) {
    if (block.kind === "text" || block.kind === "list") {
      words.push(block);
      continue;
    }
    if (block.kind === "request" || block.kind === "programs" || block.kind === "pinned")
      out.push({ words, code: block });
    else out.push(...words, block);
    words = [];
  }
  return [...out, ...words];
}

/** The blocks of one section, in order. */
export function Blocks({ blocks }: { blocks: readonly DocBlock[] }) {
  return stepsOf(blocks).map((part, i) =>
    "words" in part ? (
      <div key={i} className="docs-step">
        <div className="docs-step__words">
          {part.words.map((block, j) => (
            <Block key={j} block={block} />
          ))}
        </div>
        <Block block={part.code} />
      </div>
    ) : (
      <Block key={i} block={part} />
    ),
  );
}
