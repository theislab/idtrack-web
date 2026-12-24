// The documentation's running text as the pages and the (i)'s panels draw it: paragraphs, lists and notes, with their
// marks, their links and the server's own bounds. The page's other blocks (tables, figures, code) are Blocks.tsx's, so
// that a panel brings none of them.
import { Fragment, type ReactNode } from "react";
import type { DocBlock, DocInline } from "../../lib/docs/types";
import { limitWords } from "../../lib/docs/words";
import { docsPage } from "../../lib/links";
import { useLimits } from "../../lib/vocabularyContext";
import { Line } from "../Line";
import { Link, OutLink } from "../ui";

/** A bound of the server that answers, read from it; the recorded one until then. */
function Bound({ name, recorded }: { name: string; recorded: string }) {
  const limits = useLimits();
  const value = (limits as Record<string, unknown> | null)?.[name];
  if (limits === null || typeof value !== "number") return recorded;
  // An allowance of an address holds only where the server enforces them.
  if (!limits.allowances_enforced && limits.allowance_fields?.includes(name)) return "no limit";
  return limitWords(name, value);
}

/** The address of a link and whether it leaves the site (`idtrack:joining.html` is the Python package's documentation,
 *  where the server names it). */
function addressOf(to: string): { href: string; leaves: boolean } {
  if (to.startsWith("idtrack:")) return { href: docsPage(to.slice("idtrack:".length)), leaves: true };
  return { href: to, leaves: to.startsWith("https:") };
}

/** A link of the documentation: within the site it turns the page or goes to its place; one that leaves ends in ↗. */
export function DocsLink({ to, children }: { to: string; children: ReactNode }) {
  const { href, leaves } = addressOf(to);
  return leaves ? <OutLink href={href}>{children}</OutLink> : <Link to={href}>{children}</Link>;
}

/** An address in code, whose line may end after each `/` and nowhere within a word of it. */
export function Path({ text }: { text: string }) {
  return text.split(/(?<=\/)/).map((part, i) => (
    <Fragment key={i}>
      {i ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}

/** The longest code that keeps to one line: an option with its value (`--from-release 84`), a request by its short path
 *  (`GET /api/v1/vocabulary`), which a break after a hyphen or a space would make two things. */
const WHOLE = 24;

/** A code in running text. */
export function CodeWords({ text }: { text: string }) {
  return (
    <code className={text.length <= WHOLE ? "mono line__whole" : "mono"}>
      <Path text={text} />
    </code>
  );
}

function Piece({ piece }: { piece: DocInline }) {
  if (typeof piece === "string") return <Line text={piece} />;
  switch (piece.kind) {
    case "code":
      return <CodeWords text={piece.text} />;
    case "strong":
      return (
        <strong>
          <Run content={piece.content} />
        </strong>
      );
    case "em":
      return (
        <em>
          <Run content={piece.content} />
        </em>
      );
    case "link":
      return (
        <DocsLink to={piece.to}>
          <Run content={piece.content} />
        </DocsLink>
      );
    case "limit":
      return <Bound name={piece.name} recorded={piece.recorded} />;
  }
}

/** A run of text with its marks. */
export function Run({ content }: { content: readonly DocInline[] }) {
  return content.map((piece, i) => (
    <Fragment key={i}>
      <Piece piece={piece} />
    </Fragment>
  ));
}

/** A block of running text, or null for a block of another kind. */
export function TextBlock({ block }: { block: DocBlock }) {
  if (block.kind === "text") {
    return (
      <p>
        <Run content={block.content} />
      </p>
    );
  }
  if (block.kind === "list") {
    const items = block.items.map((item, i) => (
      <li key={i}>
        <Run content={item} />
      </li>
    ));
    return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
  }
  return null;
}
