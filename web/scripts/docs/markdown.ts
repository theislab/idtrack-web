// The documentation as one Markdown text, for a reader that is a program: the api sends it in /llms-full.txt
// (api/idtrack_web_api/documentation.md, read by its docs.py, which writes the site's address into the links). The same
// pages in the same order; a table the api itself answers with is named by its request, not repeated.
import { pinnedCode } from "../../src/lib/api/pinned.ts";
import type { Shown } from "../../src/lib/api/cut.ts";
import { sentBody, urlOf, type ApiRequest } from "../../src/lib/api/request.ts";
import type { DocBlock, DocInline, DocName, DocPage, DocRequest } from "../../src/lib/docs/types.ts";

/** A run of text as Markdown. A bound is named, since every server has its own (`GET /api/v1/limits`). */
function run(content: readonly DocInline[]): string {
  return content
    .map((piece) => {
      if (typeof piece === "string") return piece;
      switch (piece.kind) {
        case "code":
          return `\`${piece.text}\``;
        case "strong":
          return `**${run(piece.content)}**`;
        case "em":
          return `*${run(piece.content)}*`;
        case "limit":
          return `\`${piece.name}\``;
        case "link":
          // A word's way to the glossary is the glossary itself, in the same text.
          return piece.term ? run(piece.content) : `[${run(piece.content)}](${piece.to})`;
      }
    })
    .join("");
}

function requestOf({ organism, ...query }: DocRequest): string {
  return `GET /api/v1/organisms/${organism}/convert?${new URLSearchParams({ ...query, explain: "true" }).toString()}`;
}

const nameOf = ({ organism, name }: DocName) =>
  `GET /api/v1/organisms/${organism}/genes-named?${new URLSearchParams({ name }).toString()}`;

/** A request of the API in words, and what the text shows of its answer. */
function sampleLines(request: ApiRequest, shown: Shown): string[] {
  const body = sentBody(request);
  const asked = `\`${request.method} ${urlOf("", request)}\``;
  const sent = body
    ? [`${asked} with a body of \`${body.type}\`:`, "```", body.text, "```", "answers"]
    : [asked, "answers"];
  if (shown.kind === "json") return [...sent, "```json", shown.text, "```"];
  return [...sent, "```", shown.columns.join("\t"), ...shown.rows.map((r) => r.join("\t")), "```"];
}

function linesOf(block: DocBlock): string[] {
  switch (block.kind) {
    case "text":
      return [run(block.content)];
    case "list":
      return block.items.map((item, i) => `${block.ordered ? `${String(i + 1)}.` : "-"} ${run(item)}`);
    case "heading":
      return [`#### ${block.title}`];
    case "note":
      return block.blocks.flatMap((b) => linesOf(b));
    case "table":
      if (block.codes) return [`${block.head[0] ?? ""}s: ${block.codes}.`];
      return [
        block.head,
        block.head.map(() => "---"),
        ...block.rows.map((r) => r.cells.map((c) => run(c).replaceAll("|", "\\|"))),
      ].map((cells) => `| ${cells.join(" | ")} |`);
    case "code":
      return block.samples.flatMap((s) => [`\`\`\`${s.language}`, ...s.text.split("\n"), "```"]);
    case "request":
      return sampleLines(block.request, block.shown);
    case "programs":
      return [
        "- [`idtrack_list.py`](/clients/idtrack_list.py): Python 3.8 or later, nothing else.",
        "- [`idtrack_list.R`](/clients/idtrack_list.R): R 4.1 or later, with httr2 and jsonlite.",
        "- [`idtrack_list.nf`](/clients/idtrack_list.nf): a Nextflow process around the Python program.",
      ];
    case "pinned":
      return Object.values(pinnedCode(block.recorded)).flatMap((text) => ["```bash", ...text.split("\n"), "```", ""]);
    case "cite":
      return ["The reference and its BibTeX entry stand at the head of this text."];
    case "changes":
      return ["What v1 promises and its changes by day: `GET /api/v1/changes`."];
    case "answer":
      return [`\`${requestOf(block.request)}\`: ${run(block.caption)}`];
    case "named":
      return [`\`${nameOf(block.name)}\`: ${run(block.caption)}`];
    case "dated":
      return [`A list of ${String(block.list.identifiers.length)}: ${run(block.caption)}`];
    case "converted":
      return [
        `${block.list.identifiers.join(", ")}, read at ${String(block.list.from_release)}: ${run(block.caption)}`,
      ];
    case "joined":
      return [
        `${[block.a, block.b].map((l) => `${l.identifiers.join(", ")} (read at ${String(l.from_release)})`).join(" and ")}: ${run(block.caption)}`,
      ];
    case "rings":
      return [run(block.caption)];
    case "terms":
      return block.items.map((i) => `- **${i.term}**: ${run(i.content)}`);
    case "assemblies":
      return ["Assemblies: `assemblies` of each organism of `GET /api/v1/organisms`, with the releases each `serves`."];
  }
}

/** The pages as Markdown: a page a section of the text that holds them (`##`). */
export function markdownOf(pages: readonly DocPage[]): string {
  const parts = pages.flatMap((page) => [
    [`## Documentation: [${page.title}](${page.path})`],
    [run(page.lede)],
    ...(page.figure ? [linesOf(page.figure)] : []),
    ...page.sections.flatMap((s) => [[`### ${s.title}`], ...s.blocks.map((b) => linesOf(b))]),
  ]);
  return `${parts.map((lines) => lines.join("\n")).join("\n\n")}\n`;
}
