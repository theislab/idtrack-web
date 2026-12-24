// The documentation as data: what scripts/docs.ts makes of the texts of src/docs/ and the pages draw. The parser stays
// in the build; a browser receives these shapes alone.
import type { PinnedData } from "../api/pinned.ts";
import type { Shown } from "../api/cut.ts";
import type { ApiRequest } from "../api/request.ts";
import type { ChangesResponse } from "../../api/types.ts";

/** A run of text: plain words, or a piece with a meaning of its own. */
export type DocInline =
  | string
  | { kind: "code"; text: string }
  | { kind: "strong" | "em"; content: DocInline[] }
  /** A link: a page or a place of the site (`/docs/lists#dating`), a page of the Python package's documentation
   *  (`idtrack:joining.html`, resolved by lib/links.ts) or an address of another site. `term` marks the first use of a
   *  word of the glossary on a page. */
  | { kind: "link"; to: string; content: DocInline[]; term?: true }
  /** A bound of the server that answers, by its name in `GET /api/v1/limits` and read from there; `recorded` is its
   *  value, in words, where the server is not asked. */
  | { kind: "limit"; name: string; recorded: string };

/** A row of a table; its `id` makes it a place a link can lead to (`/docs/codes#note-contested`). */
export interface DocRow {
  id?: string;
  cells: DocInline[][];
}

export type DocBlock =
  | { kind: "text"; content: DocInline[] }
  | { kind: "list"; ordered: boolean; items: DocInline[][] }
  /** A part of a section, with its place. */
  | { kind: "heading"; id: string; title: string }
  /** A table; where its first column is codes of the api (set in the mono face, each row a place), `codes` says where
   *  the api itself gives them; `addresses` where it is the endpoints', which need the room of a whole address. */
  | { kind: "table"; head: string[]; rows: DocRow[]; codes?: string | null; addresses?: true }
  /** A note beside the text (a quotation of the source). */
  | { kind: "note"; blocks: DocBlock[] }
  /** One piece of code in one or several languages. */
  | { kind: "code"; samples: { language: "bash" | "python" | "r" | "json"; label: string; text: string }[] }
  /** A request of the API, written in every language where the page is read (lib/api/code.ts), and its answer as
   *  recorded, cut to what the text speaks of; a press asks the server. */
  | { kind: "request"; request: ApiRequest; shown: Shown }
  /** The programs the API serves for a list of any length (lib/api/code.ts, `programCode`). */
  | { kind: "programs" }
  /** The lines that make the same table again, by a program of the API and by the package (lib/api/pinned.ts): they name the version and the graph of the server that sent the page, else those recorded. */
  | { kind: "pinned"; recorded: PinnedData }
  /** How IDTrack is cited: the reference with its copies. */
  | { kind: "cite" }
  /** What v1 of the API promises, and its changes by day; `recorded` is the answer where the server is not asked. */
  | { kind: "changes"; recorded: ChangesResponse }
  /** A conversion written in the text and drawn from an answer: `recorded` is the one of `graph` (what a
   *  drawing needs of it: lib/life/model.ts, `LifeGraph`), drawn until a server with another graph gives its own, and
   *  where a server gives none. */
  | { kind: "answer"; request: DocRequest; caption: DocInline[]; graph: unknown; recorded: unknown }
  /** A name with the genes it has named over the releases, drawn from the recorded answer as a conversion is; the
   *  caption is what the drawing says. */
  | { kind: "named"; name: DocName; caption: DocInline[]; graph: unknown; recorded: unknown }
  /** A list of the site's examples (src/generated/examples.json) with its date, drawn from the recorded answer. */
  | { kind: "dated"; list: DocList; caption: DocInline[]; graph: unknown; recorded: unknown }
  /** A few names read at one release, each at its bar with what its gene is called now, as an answered list has them. */
  | { kind: "converted"; list: DocNames; caption: DocInline[]; graph: unknown; recorded: unknown }
  /** Two short lists joined, drawn as the page of two lists draws them. */
  | { kind: "joined"; a: DocNames; b: DocNames; caption: DocInline[]; graph: unknown; recorded: unknown }
  /** The home's rings of an organism, drawn from the answers of the server that is asked. */
  | { kind: "rings"; organism: string; caption: DocInline[] }
  /** Words with their meanings, each a place. */
  | { kind: "terms"; items: { id: string; term: string; content: DocInline[] }[] }
  /** The assemblies of each graph the server holds, with the releases read on each; `recorded` is the table where the
   *  server is not asked. */
  | { kind: "assemblies"; recorded: DocAssembly[] };

/** One assembly of an organism's graph and the releases it serves, first to last. */
export interface DocAssembly {
  organism: string;
  assembly: string;
  first: number;
  last: number;
}

/** A conversion a text shows: the fields of `GET /api/v1/organisms/{organism}/convert`. */
export interface DocRequest {
  organism: string;
  identifier: string;
  from_release?: string;
  to_release?: string;
  to_database?: string;
}

/** A name a text shows: the fields of `GET /api/v1/organisms/{organism}/genes-named`. */
export interface DocName {
  organism: string;
  name: string;
}

/** A list of the site's examples: its key, and the identifiers it is dated from. */
export interface DocList {
  organism: string;
  key: string;
  identifiers: string[];
}

/** Names a text draws, and the release they are read at. */
export interface DocNames {
  organism: string;
  identifiers: string[];
  from_release: number;
}

export interface DocSection {
  id: string;
  title: string;
  blocks: DocBlock[];
}

/** One page of the documentation: its lede under the title, the drawing of what the lede speaks of where it has one, then
 *  its sections. */
export interface DocPage {
  page: string;
  path: string;
  title: string;
  lede: DocInline[];
  figure?: DocBlock;
  sections: DocSection[];
}

/** The text of one (i): its title, its paragraphs, and the section of the documentation that says more. */
export interface DocInfo {
  title: string;
  body: DocBlock[];
  to: string;
  more: string;
}

/** A place the site's search finds, of the documentation or of another page (scripts/docs/search.ts, scripts/docs/site.ts;
 *  lib/search.ts orders them). */
export interface Find {
  to: string;
  title: string;
  /** Where it stands: the task of a page, the page of a section or a term, the section of a code or a column. */
  of: string;
  kind: "page" | "section" | "term" | "code" | "column";
  text: string;
  /** The other words a reader uses for it, phrases between commas: it is found by them, and they are never shown. */
  also?: string;
  /** Its language where it is not English. */
  lang?: "de";
}
