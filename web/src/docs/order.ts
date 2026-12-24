// The documentation's pages in the order of its rail, as rows of the table of pages (lib/pages.ts), each with the file of
// its text in this folder (of "Every field" the head alone: its page draws every endpoint from the api's OpenAPI document). A
// page's other words for the search stand under the headings of its text.

export const DOCS_ORDER = [
  {
    page: "docs",
    path: "/docs",
    name: "Docs",
    title: "Start here",
    tab: "Documentation",
    section: "docs",
    description:
      "How to use IDTrack’s web app: a first answer, which page to open for what, the organisms, and the Python package.",
    file: "start.md",
  },
  {
    page: "docs-answers",
    path: "/docs/answers",
    title: "Reading an answer",
    section: "docs",
    description:
      "How to read an answer of IDTrack: its status, the release it was read at, its warnings, what decided it, and its path.",
    file: "answers.md",
  },
  {
    page: "docs-lists",
    path: "/docs/lists",
    title: "Lists and their dates",
    section: "docs",
    description:
      "How IDTrack dates a gene list by its identifiers, converts it, and joins two lists written at different releases.",
    file: "lists.md",
  },
  {
    page: "docs-graph",
    path: "/docs/graph",
    title: "Names, genes and the graph",
    section: "docs",
    description: "What IDTrack’s pages of a name, a gene and an organism show, and the graph behind them.",
    file: "graph.md",
  },
  {
    page: "api",
    path: "/docs/api",
    name: "API",
    title: "The API",
    tab: "API",
    section: "api",
    description:
      "IDTrack over HTTP: convert, date and join gene lists from curl, Python, R or JavaScript, without an account or a key.",
    file: "api.md",
  },
  {
    page: "api-reference",
    path: "/docs/api/reference",
    title: "API reference",
    section: "api",
    description: "Every endpoint of IDTrack’s HTTP API by what it answers, each with a form that sends its request.",
    file: "reference.md",
  },
  {
    page: "api-fields",
    path: "/docs/api/fields",
    title: "Every field",
    section: "api",
    description:
      "IDTrack’s HTTP API on one page: every endpoint’s parameters, its answer field by field, and its errors.",
    file: "fields.md",
  },
  {
    page: "docs-codes",
    path: "/docs/codes",
    title: "Every code",
    section: "docs",
    description:
      "Every code of an answer, a table or a file of IDTrack with its meaning: statuses, warnings, kinds of evidence, classes.",
    file: "codes.md",
  },
  {
    page: "docs-limits",
    path: "/docs/limits",
    title: "Limits",
    section: "docs",
    description:
      "How to use an answer of IDTrack well, what this server takes in one request, and which browsers it works in.",
    file: "limits.md",
  },
  {
    page: "docs-glossary",
    path: "/docs/glossary",
    title: "Glossary",
    section: "docs",
    description: "The words of IDTrack’s web app, each defined once.",
    file: "glossary.md",
  },
] as const;

/** The pages by the name of their route. */
export type DocsPageName = (typeof DOCS_ORDER)[number]["page"];
