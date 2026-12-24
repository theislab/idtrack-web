// What the search offers (components/v2/CommandPalette.tsx), and in which order (lib/search.ts). With nothing typed: the
// conversions opened last and the pages of the navigation. Typed: every place the build found (the site's pages, the
// sections of the documentation, of About and of the site's own pages, the glossary, the codes: scripts/docs.ts), the
// organisms, the examples, the API's endpoints and the themes, all in one list by one rule; what is typed as a gene to
// convert, where it is one word or a name known here; and where nothing is found, that, over the pages of the
// documentation.
import ENDPOINTS from "../../generated/endpoints.json";
import { REFERENCE } from "../../lib/api/places";
import { shortPath } from "../../lib/api/reference";
import { chooseLanguage, LANGUAGES } from "../../lib/codeLanguage";
import { convertHref, plainConversion } from "../../lib/convertParameters";
import type { Find } from "../../lib/docs/types";
import { parametersOf, type ToldExample } from "../../lib/examples";
import { follow } from "../../lib/follow";
import { geneHref, isGeneId } from "../../lib/genePage";
import { docsPage } from "../../lib/links";
import { commonName, organismName } from "../../lib/organismNames";
import { ensemblSpecies, speciesOf } from "../../lib/otherOrganism";
import { calledAlone, hasOwnAddress, NAV_PAGES, pageNamed, sectionOf, SECTIONS } from "../../lib/pages";
import type { Recent } from "../../lib/recent";
import { longMonthYear, typedYear, type ReleaseDates } from "../../lib/releaseDates";
import { href } from "../../lib/router";
import { idShaped, known, namedIn, organismWords, search, sentenceOf, type Entry, type Known } from "../../lib/search";
import { requestTheme } from "../../lib/theme";

export interface Command extends Entry {
  id: string;
  /** The words over the first of its kind in the list; none: it stands without. */
  group?: string;
  /** What it is, or where it stands, beside its name. */
  detail?: string | undefined;
  /** The sentence of the place that answers what is typed, under its name. */
  sentence?: string;
  lang?: "de" | undefined;
  /** Where it leads, for one that opens a page of the site. */
  to?: string;
  run: () => void;
}

export interface Organism {
  organism: string;
  aliases?: readonly string[];
  releases?: readonly number[];
}

/** What the search knows of the page it stands over. */
export interface Setting {
  organisms: readonly Organism[];
  current: Organism | null;
  choose: (organism: string) => void;
  examples: readonly ToldExample[];
  recent: readonly Recent[];
  dates: ReleaseDates;
}

/** How many of the conversions opened last stand in the list before anything is typed. */
const RECENT_SHOWN = 3;
/** How many answers a query has at most, beside what is typed as a gene. */
const MOST = 10;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A command that opens an address of the site. */
const opening = (command: Omit<Command, "run"> & { to: string }): Command => ({
  ...command,
  run: () => {
    follow(command.to);
  },
});

/** An address with the organism in view added to its query. */
function withOrganism(to: string, organism: string | null): string {
  if (!organism) return to;
  const url = new URL(to, "http://local");
  url.searchParams.set("organism", organism);
  return url.pathname + url.search + url.hash;
}

/** The conversions this browser opened last. */
const recentCommands = (recent: readonly Recent[]): Command[] =>
  recent.map((r, i) => {
    const span = r.from || r.to ? `, ${r.from ?? "its release"} → ${r.to ?? "the last"}` : "";
    return opening({
      id: `recent-${String(i)}`,
      kind: "recent",
      group: "Recent",
      name: r.identifier,
      detail: `${organismName(r.organism)}${span}${r.db ? `, ${r.db}` : ""}`,
      to: href("/convert", { organism: r.organism, id: r.identifier, from: r.from, to: r.to, db: r.db }),
    });
  });

/** Where a place stands, beside its name; nothing where that is its name. */
const standing = (name: string, of: string) => (of === name ? undefined : of);

/** The page of an organism, by the words of the sentence at its head and its name. */
function organismPage({ organism, aliases = [] }: Organism, inView: boolean): Command {
  const page = pageNamed("organism");
  const [common, name] = [commonName(organism), organismName(organism)];
  return opening({
    id: `/organisms/${encodeURIComponent(organism)}`,
    kind: inView ? "page" : "organism",
    name: `${page?.name ? capital(page.name) : ""}, ${name}`,
    // By its names, each a phrase of its own; the one in view by the plain word too.
    also: [
      ...(inView ? ["organism", "this organism"] : []),
      ...[common, name, organism, ...aliases].filter(Boolean),
      "its history and databases, releases, assemblies, tables of whole releases",
    ].join(", "),
    detail: page && sectionOf(page)?.label,
    to: `/organisms/${encodeURIComponent(organism)}`,
  });
}

/** The pages of the navigation, each in the organism in view, or in one that is `named` in what is typed. */
const pageCommands = (organism: string | null, named?: Organism): Command[] =>
  NAV_PAGES.map((page) => {
    const { path, words } = page;
    const [name, section] = [calledAlone(page), sectionOf(page)?.label ?? ""];
    return opening({
      id: `${path}${named ? `@${named.organism}` : ""}`,
      kind: "page",
      name,
      also: [section, page.name, words, named && organismWords(named)].filter(Boolean).join(", "),
      detail: named ? `in ${organismName(named.organism)}` : standing(name, section),
      to: withOrganism(path, named?.organism ?? organism),
    });
  });

/** The places the build found; a page of the navigation opens in the organism in view, as its word there does. */
function placeCommands(finds: readonly Find[], organism: string | null): Command[] {
  const nav = new Set(NAV_PAGES.map((page) => page.path));
  return finds.map(({ to, title, of, kind, text, also, lang }) =>
    opening({
      id: to,
      kind,
      name: title,
      // The section of a page is another word for it.
      also: [...(kind === "page" ? [of] : []), ...(also ? [also] : [])].join(", "),
      of,
      text,
      lang,
      detail: standing(title, of),
      to: nav.has(to) ? withOrganism(to, organism) : to,
    }),
  );
}

/** Each organism: its own page, and to use it on this page. */
const organismCommands = ({ organisms, current, choose }: Setting): Command[] =>
  organisms.flatMap((o) => {
    const [common, name] = [commonName(o.organism), organismName(o.organism)];
    const short = common ? capital(common) : name;
    const also = `${short}, ${organismWords(o)}`;
    return [
      ...(o.organism === current?.organism
        ? []
        : [
            {
              id: `organism-${o.organism}`,
              kind: "organism" as const,
              name: common ? `Use ${short} (${name})` : `Use ${name}`,
              also,
              detail: "on this page",
              run: () => {
                choose(o.organism);
              },
            },
          ]),
      organismPage(o, o.organism === current?.organism),
    ];
  });

/** The examples of the organism in view, each opening its answer. */
const exampleCommands = (examples: readonly ToldExample[], organism: string): Command[] =>
  examples.map((example) =>
    opening({
      id: `example-${example.key}`,
      kind: "example",
      name: example.label,
      also: `${example.identifier}, example`,
      text: example.text,
      detail: `an example: ${example.identifier}`,
      to: convertHref(organism, parametersOf(example)),
    }),
  );

const THEMES: Command[] = (["light", "dark", "system"] as const).map((theme) => ({
  id: `theme-${theme}`,
  kind: "view",
  name: theme === "system" ? "Follow the system’s theme" : `Switch to the ${theme} theme`,
  also: `theme, ${theme} mode, ${theme}`,
  run: () => {
    requestTheme(theme);
  },
}));

/** The API: each endpoint's page of the reference, and the guide with its examples in each language. */
const API: Command[] = [
  ...ENDPOINTS.map((e) =>
    opening({
      id: `${REFERENCE}/${e.slug}`,
      kind: "endpoint",
      name: `${e.method} ${shortPath(e.path)}`,
      also: `${e.title}, ${e.operation.replaceAll("_", " ")} endpoint`,
      detail: e.title,
      to: `${REFERENCE}/${e.slug}`,
    }),
  ),
  ...LANGUAGES.map(({ key, label }) => ({
    id: `examples-${key}`,
    kind: "example" as const,
    name: `The API’s examples in ${label}`,
    also: label,
    detail: "API",
    to: "/docs/api",
    run: () => {
      chooseLanguage(key);
      follow("/docs/api");
    },
  })),
];

const PACKAGE: Command = {
  id: "package-docs",
  kind: "page",
  name: "The Python package’s documentation",
  also: "idtrack docs, Read the Docs, package documentation, pip install idtrack",
  detail: "another site",
  run: () => {
    window.location.assign(docsPage());
  },
};

/** Everything a query can find beside what it names itself, its words split once per setting; `finds` is null until the
 *  places have been fetched: the pages of the navigation then stand for them. */
export function commandsOf(setting: Setting, finds: readonly Find[] | null): Known<Command>[] {
  const organism = setting.current?.organism ?? null;
  return known([
    ...(finds ? placeCommands(finds, organism) : pageCommands(organism)),
    PACKAGE,
    ...organismCommands(setting),
    ...THEMES,
    ...API,
    ...(organism ? exampleCommands(setting.examples, organism) : []),
    ...recentCommands(setting.recent),
  ]);
}

/** The pages in the order of the navigation, the organism's own at its place among them. */
function navigation(current: Organism | null): Command[] {
  const pages = new Map(pageCommands(current?.organism ?? null).map((page) => [page.id, page]));
  return SECTIONS.flatMap((section) => section.pages).flatMap((page) => {
    const command = hasOwnAddress(page) ? pages.get(page.path) : current && organismPage(current, true);
    return command ? [command] : [];
  });
}

/** Before anything is typed: the conversions opened last with the way to forget them, and the pages. */
export function openCommands({ recent, current }: Setting, forget: () => void): Command[] {
  return [
    ...recentCommands(recent.slice(0, RECENT_SHOWN)),
    ...(recent.length
      ? [
          {
            id: "recent-clear",
            kind: "recent" as const,
            group: "Recent",
            name: "Clear recent",
            detail: "in this browser",
            run: forget,
          },
        ]
      : []),
    ...navigation(current).map((page) => ({ ...page, group: "Pages" })),
  ];
}

/** What is typed as a gene: converted in the organism in view (and first in the graph whose Ensembl IDs it is shaped
 *  like, where that is another), a gene ID's page, or looked up as a name. */
function geneCommands(typed: string, { organisms, current }: Setting): Command[] {
  if (!current) return [];
  const { organism } = current;
  const code = ensemblSpecies(typed);
  const own = code ? speciesOf(organisms.map((o) => o.organism)).get(code) : undefined;
  const command = (id: string, name: string, detail: string, to: string) =>
    opening({ id, kind: "gene", group: "As a gene", name, detail, to });
  const convert = (id: string, graph: string, detail: string) =>
    command(id, `Convert ${typed}`, detail, convertHref(graph, plainConversion(typed)));
  const graph = own ?? organism;
  return [
    ...(own && own !== organism
      ? [convert("convert-own", own, `in ${organismName(own)}, whose Ensembl IDs it is shaped like`)]
      : []),
    convert("convert", organism, `in ${organismName(organism)}`),
    ...(isGeneId(typed)
      ? [
          command(
            "gene",
            `The page of ${typed}`,
            `in ${organismName(graph)}, over its releases`,
            geneHref(graph, typed),
          ),
        ]
      : []),
    command("names", `The genes named ${typed}`, "in every database", href("/names", { organism, name: typed })),
  ];
}

/** The releases a query names, by a year ("2012") or by their number ("release 84"), each with the month it came and
 *  the way to Convert with it in the field (nothing is converted until the visitor asks). */
function releaseCommands(typed: string, { current, dates }: Setting): Command[] {
  if (!current) return [];
  const { organism, releases = [] } = current;
  const year = typedYear(dates, releases, typed);
  const number = Number(/\brelease\s+(\d{1,3})\b/i.exec(typed)?.[1]);
  const named = year ? year.held : releases.includes(number) ? [number] : [];
  return named.map((release) => {
    const date = dates.get(release);
    return opening({
      id: `release-${String(release)}`,
      kind: "example",
      group: year ? `Releases of ${String(year.year)}: ${named.join(", ")}` : "Releases",
      name: `Release ${String(release)}${date ? `, ${longMonthYear(date)}` : ""}`,
      detail: `Convert from it, in ${organismName(organism)}`,
      to: href("/convert", { organism, from: release }),
    });
  });
}

/** The places whose text says something itself: the sentence that answers stands under their names. */
const SAYS: ReadonlySet<Command["kind"]> = new Set(["section", "term", "code", "column"]);

/** What a query is answered with. */
export interface Answered {
  commands: Command[];
  /** How many of them answer it: the pages under "Nothing found" are none. */
  count: number;
}

export function answer(
  typed: string,
  setting: Setting,
  index: readonly Known<Command>[],
  /** Whether the places the build found are there: only then can it be said that none answers. */
  whole: boolean,
): Answered {
  // The pages in an organism that is named beside other words ("names mouse").
  const inNamed = known(namedIn(typed, setting.organisms).flatMap((o) => pageCommands(null, o)));
  const found = search([...inNamed, ...index], typed).slice(0, MOST);
  const matches = found.map(({ entry }) =>
    entry.text && SAYS.has(entry.kind) ? { ...entry, sentence: sentenceOf(entry.text, typed) } : entry,
  );
  // One word can be a gene's name, and so can what an example or a conversion opened before calls one.
  const names = [...setting.examples, ...setting.recent].map((e) => e.identifier.toLowerCase());
  const before = names.includes(typed.toLowerCase());
  const genes = !/\s/.test(typed) || before ? geneCommands(typed, setting) : [];
  // Shaped like an identifier, or converted before, it is converted first, unless a place is named exactly so ("hg19",
  // "429").
  const place = found.some((f) => f.exact && f.entry.kind !== "recent" && f.entry.kind !== "example");
  const geneFirst = matches.length === 0 || ((before || idShaped(typed)) && !place);
  const answers = [
    ...releaseCommands(typed, setting),
    ...(geneFirst ? genes : []),
    ...matches.map((m) => ({ ...m, group: "On this site" })),
    ...(geneFirst ? [] : genes),
  ];
  const nothing = whole && !matches.length && !idShaped(typed);
  return {
    commands: nothing ? [...answers, ...documentation(index, `Nothing found for “${typed}”.`)] : answers,
    count: answers.length,
  };
}

/** The pages of the documentation in their order, under the words `group`. */
const documentation = (index: readonly Known<Command>[], group: string): Command[] =>
  index
    .filter(({ entry }) => entry.kind === "page" && entry.to?.startsWith("/docs"))
    .map(({ entry }) => ({ ...entry, group, detail: undefined }));
