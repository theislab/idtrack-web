// The command palette: ⌘K or Ctrl K anywhere, or the masthead's button.
// One field and a list: the conversions this browser opened last; what is typed converted in the organism in view
// (or in the graph whose Ensembl ids it is shaped like), or looked up as a name, and a typed gene id's page; every page and the views the
// addresses name (Method's stages, accuracy and uses; Explore's graphs; each organism, to use it or to open its graph
// and its history; the API's endpoints and their examples in each language; the theme; the citation); a typed year's
// releases, each opening Convert with that release in its field; the journey the home followed in this visit, then the
// showcase's cases of the organism in view (from `GET /organisms/{organism}/showcase/queries`), each with its thread at
// the right of its row (its best path in miniature, from the showcase's answer, asked once the palette is drawn so that
// it opens as fast without it; a case without a path, a retired gene's, draws its gene's life, asked of
// `GET …/lineages?id=` where the answer does not hold it; a typed identifier whose plain conversion is a case, and a
// recent conversion that is one, show its thread too). The pages are named as the masthead names them, their titles beside. Found word by word, each
// word typed the start of a word of an entry's name or of the words it is known by (lib/palette.ts, which orders
// them); a page or view is offered in another organism when a word typed names it ("accuracy mouse"). The entries are
// indexed once per set, and the list follows the field a frame behind while it is drawn, so a keystroke shows at once;
// how many entries match is said once typing pauses. A combobox over a listbox: the arrow keys move, Enter goes,
// Escape closes (with a short fade) and focus returns.
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { api, type ShowcaseResponse } from "../../api/client";
import type { ConversionResult } from "../../api/types";
import { convertHref, plainConversion } from "../../lib/convertParameters";
import { isCaseKind } from "../../lib/home/caseKinds";
import { KIND_TEXT } from "../../lib/home/cases";
import { geneHref, isGeneId } from "../../lib/genePage";
import { docsPage } from "../../lib/links";
import { visitJourneyOf } from "../../lib/hero/visit";
import { anchorOf } from "../../lib/openapi";
import { typedYear, type ReleaseDates } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { commonName, organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { ensemblSpecies, indexed, namedIn, organismWords, ranked } from "../../lib/palette";
import { clearRecent, readRecent, type Recent } from "../../lib/recent";
import { href, navigate } from "../../lib/router";
import { fromShowcase, useShowcaseQueries } from "../../lib/showcase";
import { LANGUAGES } from "../../lib/apiExamples";
import { PathSketch } from "../figure/PathSketch";
import { layoutPath } from "../../lib/path/layout";
import { lifeInFamily, lifeOf, lineageOf, type GeneLife, type Lineage } from "../../lib/path/lineage";
import { stableId } from "../../lib/path/steps";
import { useRequest } from "../../lib/useRequest";
import { requestTheme } from "../../lib/theme";
import { EXIT_MS, exitMoves } from "./useExit";

interface Command {
  id: string;
  group: string;
  label: string;
  /** Words it is also found by. */
  words?: string;
  /** Its words split once (lib/palette.ts, `indexed`). */
  known?: readonly string[];
  detail?: string | undefined;
  /** The answer it opens, where the showcase holds it: its thread is drawn at the right of its row. */
  thread?: ConversionResult | null;
  run: () => void;
}

const go = (to: string) => () => {
  navigate(to);
  if (!to.includes("#")) window.scrollTo({ top: 0 });
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An address with the organism in view added to its query (its fragment kept). */
function withOrganism(to: string, organism: string | null): string {
  const url = new URL(to, "http://local");
  if (organism) url.searchParams.set("organism", organism);
  return url.pathname + url.search + url.hash;
}

/** Each graph's Ensembl species part (lib/palette.ts), read from the Ensembl ids of its showcase's queries: asked of
 *  every graph only once something shaped like an Ensembl id of another graph is typed. */
function useSpecies(organisms: readonly string[], wanted: boolean): Map<string, string> {
  const [species, setSpecies] = useState(() => new Map<string, string>());
  const key = organisms.join(" ");
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    for (const organism of key.split(" ").filter(Boolean))
      api.showcaseQueries(organism, { signal: controller.signal }).then(
        (answer) => {
          const ids = [...answer.data.journeys, ...answer.data.cases].map((q) => q.query.identifier);
          const code = ids.map(ensemblSpecies).find((c) => c !== null);
          if (code) setSpecies((m) => (m.get(code) === organism ? m : new Map(m).set(code, organism)));
        },
        () => undefined,
      );
    return () => {
      controller.abort();
    };
  }, [key, wanted]);
  return species;
}

/** The showcase of the organism in view, whose answers draw the cases' threads: asked once the palette has been drawn
 *  (two frames after it opens), so that its first paint never waits for it; held for the page session like every
 *  answer (api/client.ts), so that a page that read it already draws the threads in the frame after. Not a wait of the
 *  page: the threads are a detail of the list, which stands without them. */
function useThreads(organism: string | null): ShowcaseResponse | null {
  const [showcase, setShowcase] = useState<{ organism: string; answer: ShowcaseResponse } | null>(null);
  useEffect(() => {
    if (organism === null) return;
    const controller = new AbortController();
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        api.showcase(organism, { signal: controller.signal }).then(
          (answer) => {
            setShowcase({ organism, answer: answer.data });
          },
          () => undefined,
        );
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [organism]);
  return showcase?.organism === organism ? showcase.answer : null;
}

/** The api's endpoints, from its OpenAPI document (asked for once something is typed). */
function useEndpoints(wanted: boolean): { method: string; path: string; summary: string; id: string }[] {
  const [list, setList] = useState<{ method: string; path: string; summary: string; id: string }[]>([]);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    api.openapi({ signal: controller.signal }).then(
      (answer) => {
        const paths = (
          answer.data as { paths?: Record<string, Record<string, { summary?: string; operationId?: string }>> }
        ).paths;
        const out: { method: string; path: string; summary: string; id: string }[] = [];
        for (const [path, item] of Object.entries(paths ?? {}))
          for (const [method, op] of Object.entries(item))
            if (["get", "post", "put", "delete", "patch"].includes(method))
              out.push({ method: method.toUpperCase(), path, summary: op.summary ?? "", id: op.operationId ?? "" });
        setList(out);
      },
      () => undefined,
    );
    return () => {
      controller.abort();
    };
  }, [wanted]);
  return list;
}

/** What is typed, converted in the organism in view (and first in the graph whose Ensembl ids it is shaped like,
 *  where that is another), or looked up as a name; a gene id typed, its page (in the graph it is shaped like, else the
 *  organism in view). */
function conversionCommands(
  typed: string,
  organism: string | null,
  species: Map<string, string>,
  showcase: ShowcaseResponse | null,
): Command[] {
  if (!typed || !organism) return [];
  const out: Command[] = [];
  const code = ensemblSpecies(typed);
  const own = code ? species.get(code) : undefined;
  if (own && own !== organism)
    out.push({
      id: "convert-own",
      group: "Convert",
      label: `Convert ${typed}`,
      detail: `in ${organismName(own)}, whose Ensembl ids it is shaped like`,
      run: go(convertHref(own, plainConversion(typed))),
    });
  // The plain conversion of a case's identifier (from its own release to the last, in any database) is that case: its
  // thread is drawn; any other conversion has none to show.
  const thread = fromShowcase(showcase, { identifier: typed });
  out.push({
    id: "convert",
    group: "Convert",
    label: `Convert ${typed}`,
    detail: `in ${organismName(organism)}, to the graph's last release`,
    ...(thread ? { thread } : {}),
    run: go(convertHref(organism, plainConversion(typed))),
  });
  if (isGeneId(typed)) {
    const graph = own ?? organism;
    out.push({
      id: "gene",
      group: "Convert",
      label: `The page of ${typed}`,
      detail: `in ${organismName(graph)}: its releases, versions, names and Ensembl's events`,
      run: go(geneHref(graph, typed)),
    });
  }
  out.push({
    id: "names",
    group: "Convert",
    label: `The genes named ${typed}`,
    detail: "every database that attaches the name, at which releases",
    run: go(href("/names", { organism, name: typed })),
  });
  return out;
}

/** The conversions this browser opened last, and the way to forget them; one that is a case of the showcase of the
 *  organism in view carries its thread, as the case does. */
function recentCommands(
  recent: readonly Recent[],
  forget: (r: Recent[]) => void,
  organism: string | null,
  showcase: ShowcaseResponse | null,
): Command[] {
  if (!recent.length) return [];
  const span = (r: Recent) => (r.from || r.to ? `, ${r.from ?? "its release"} → ${r.to ?? "the last"}` : "");
  return [
    ...recent.map((r, i) => {
      const release = (v: string | null) => (v !== null && /^\d+$/.test(v) ? Number(v) : null);
      const thread =
        r.organism === organism
          ? fromShowcase(showcase, { identifier: r.identifier, from: release(r.from), to: release(r.to), db: r.db })
          : null;
      return {
        id: `recent-${i}`,
        group: "Recent",
        label: r.identifier,
        detail: `${organismName(r.organism)}${span(r)}${r.db ? `, ${r.db}` : ""}`,
        ...(thread ? { thread } : {}),
        run: go(href("/convert", { organism: r.organism, id: r.identifier, from: r.from, to: r.to, db: r.db })),
      };
    }),
    {
      id: "recent-clear",
      group: "Recent",
      label: "Clear recent",
      detail: "forget these conversions in this browser",
      run: () => {
        clearRecent();
        forget([]);
      },
    },
  ];
}

/** The pages, each named as the masthead and the section's tabs name it, with its title as the second line. */
const PAGES: [string, string, string, string | undefined][] = [
  ["/", "Home", "start", undefined],
  ["/convert", "Convert", "one identifier examples", "Convert an identifier"],
  ["/batch", "A list", "batch many examples convert", "Convert a list"],
  ["/names", "Names", "genes symbol synonym", "Names, release by release"],
  ["/organisms", "Explore", "stories cases journeys", "Stories from Ensembl's history"],
  ["/method", "Method", "benchmarks accuracy how", "How IDTrack answers, and how often it is right"],
  ["/developers", "API", "http openapi developers examples", "IDTrack over HTTP"],
];

/** The pages and views that take an organism, in the organism `named` (each found by its name's words too), for a
 *  query that names an organism other than by the entries' own words ("accuracy mouse"). */
function namedCommands(o: { organism: string; aliases?: readonly string[] }): Command[] {
  const words = organismWords(o);
  return [...pageCommands(o.organism, false), ...viewCommands(o.organism, false)].map((c) => ({
    ...c,
    id: `${c.id}@${o.organism}`,
    words: `${c.words ?? ""} ${words}`,
    detail: `in ${organismName(o.organism)}`,
  }));
}

function pageCommands(organism: string | null, withDocs = true): Command[] {
  return [
    ...PAGES.map(([path, label, words, title]) => ({
      id: `page-${path}`,
      group: "Pages",
      label,
      words: `${words} ${title ?? ""}`,
      detail: title,
      run: go(withOrganism(path, organism)),
    })),
    {
      id: "download",
      group: "Pages",
      label: "Download a list's table",
      words: "download export save file tsv csv json table provenance",
      detail: "on A list, once its identifiers are converted",
      run: go(withOrganism("/batch", organism)),
    },
    ...(withDocs ? [docsCommand] : []),
  ];
}

const docsCommand: Command = {
  id: "docs",
  group: "Pages",
  label: "IDTrack's documentation",
  words: "docs readthedocs",
  detail: "another site",
  run: () => {
    window.location.assign(docsPage());
  },
};

/** The views the addresses name. */
const VIEWS: [string, string, string][] = [
  ["/method?stage=read", "How IDTrack reads an identifier", "method stage read"],
  ["/method?stage=walk", "How IDTrack walks Ensembl's history", "method stage walk"],
  [
    "/method?stage=link",
    "How IDTrack links two genes through an id they share",
    "method stage link bridge shared identifier",
  ],
  ["/method?stage=decide", "How IDTrack decides among the candidates", "method stage decide statements"],
  ["/method?stage=answer", "How IDTrack gives its answer", "method stage answer tie"],
  [
    "/method#accuracy",
    "How often IDTrack is right, family by family",
    "benchmarks accuracy how often right organisms matrix",
  ],
  ["/method?accuracy=family", "Accuracy: each benchmark family whole", "benchmarks families"],
  [
    "/method?accuracy=family",
    "What each family is judged against",
    "truth benchmarks families accuracy sources judged against",
  ],
  ["/method?accuracy=tools", "Accuracy against other tools", "benchmarks comparison"],
  ["/method?about=limitations", "IDTrack's limitations", "limitations known what it does not do"],
  ["/method?about=data", "The data of this server", "graphs releases"],
  ["/method?about=limits", "The limits of this server", "bounds rate"],
  ["/method#cite", "Cite IDTrack", "citation reference bibtex"],
  ["/organisms?tab=graphs", "Explore: the graphs compared", "assemblies history databases"],
];

function viewCommands(organism: string | null, withSettings = true): Command[] {
  const views = VIEWS.map(([to, label, words]) => ({
    id: `view-${to}-${label}`,
    group: "Views",
    label,
    words,
    run: go(withOrganism(to, organism)),
  }));
  if (!withSettings) return views;
  return [
    ...views,
    ...(["light", "dark", "system"] as const).map((theme) => ({
      id: `theme-${theme}`,
      group: "Views",
      label: theme === "system" ? "Follow the system's theme" : `Switch to the ${theme} theme`,
      words: `theme mode ${theme}`,
      run: () => {
        requestTheme(theme);
      },
    })),
  ];
}

/** Each organism twice over: to use it on this page, and to open its graph (and its history). */
function organismCommands(
  organisms: readonly { organism: string }[],
  organism: string | null,
  choose: (organism: string) => void,
): Command[] {
  return organisms.flatMap((o) => {
    const common = commonName(o.organism);
    const name = organismName(o.organism);
    const short = common ? capital(common) : name;
    const page = `/organisms/${encodeURIComponent(o.organism)}`;
    return [
      {
        id: `organism-${o.organism}`,
        group: "Organisms",
        label: common ? `Use ${short} (${name})` : `Use ${name}`,
        words: `${common ?? ""} ${name} ${o.organism}`,
        detail: o.organism === organism ? "in view" : "on this page",
        run: () => {
          choose(o.organism);
        },
      },
      {
        id: `graph-${o.organism}`,
        group: "Organisms",
        label: `${short}: its graph`,
        words: `${name} ${o.organism} releases assemblies composition`,
        detail: page,
        run: go(page),
      },
      {
        id: `history-${o.organism}`,
        group: "Organisms",
        label: `${short}: its history, every id a line`,
        words: `${name} ${o.organism} lineages history`,
        run: go(`${page}?tab=history`),
      },
    ];
  });
}

function caseCommands(
  cases: readonly {
    kind: string;
    query: {
      identifier: string;
      from_release?: number | null;
      to_release?: number | null;
      final_database?: string | null;
    };
  }[],
  organism: string,
  showcase: ShowcaseResponse | null,
): Command[] {
  return cases.map((c) => ({
    id: `case-${c.kind}-${c.query.identifier}`,
    group: "Cases of this graph",
    label: isCaseKind(c.kind) ? KIND_TEXT[c.kind].title : c.kind,
    words: `${c.kind} ${c.query.identifier}`,
    detail: c.query.identifier,
    // Null until the showcase's answers come: the row keeps the thread's room meanwhile.
    thread: fromShowcase(showcase, {
      identifier: c.query.identifier,
      from: c.query.from_release,
      to: c.query.to_release,
      db: c.query.final_database,
    }),
    run: go(
      convertHref(organism, {
        ...plainConversion(c.query.identifier),
        fromRelease: c.query.from_release ?? null,
        toRelease: c.query.to_release ?? null,
        finalDatabase: c.query.final_database ?? null,
      }),
    ),
  }));
}

/** The language the API page shows its examples in (components/api/CodeTabs.tsx keeps it by this key). */
const API_LANGUAGE = "idtrack-api-language";

function endpointCommands(
  endpoints: readonly { method: string; path: string; summary: string; id: string }[],
): Command[] {
  return endpoints.flatMap((e) => {
    const label = `${e.method} ${e.path.replace(/^\/api\/v\d+/, "") || "/"}`;
    const words = `${e.id.replace(/_/g, " ")} ${e.summary}`;
    const anchor = anchorOf(e.method, e.path);
    return [
      {
        id: `endpoint-${e.method}-${e.path}`,
        group: "API endpoints",
        label,
        words: `${words} endpoint`,
        detail: e.summary,
        run: go(`/developers#${anchor}`),
      },
      // Each endpoint's examples, by language: its Examples tab, in that language.
      ...LANGUAGES.map((l) => ({
        id: `examples-${l.key}-${e.method}-${e.path}`,
        group: "API examples",
        label: `Examples in ${l.label}: ${label}`,
        words: `${words} example examples code ${l.label}`,
        detail: e.summary,
        run: () => {
          try {
            window.localStorage.setItem(API_LANGUAGE, l.key);
          } catch {
            // Storage off: the page shows its own first language.
          }
          go(`/developers#${anchor}/examples`)();
        },
      })),
    ];
  });
}

/** A typed year that names no release of the graph: its releases, each opening Convert with that release in its field
 *  (nothing is converted until the visitor asks). */
function yearCommands(
  typed: string,
  organism: string | null,
  releases: readonly number[],
  dates: ReleaseDates,
): Command[] {
  const found = organism ? typedYear(dates, releases, typed) : null;
  if (!found || !organism) return [];
  return found.held.map((release) => ({
    id: `year-${String(release)}`,
    group: `Releases of ${String(found.year)}: ${found.held.join(", ")}`,
    label: `Convert from release ${String(release)}`,
    words: String(found.year),
    detail: `in ${organismName(organism)}, the release in the field, nothing converted yet`,
    run: go(href("/convert", { organism, from: release })),
  }));
}

/** The journey the home followed in this visit, first among the cases of the graph (lib/hero/visit.ts), opening the
 *  showcase's own query of it. */
function visitCommand(organism: string | null, showcase: ShowcaseResponse | null): Command[] {
  const result = visitJourneyOf(organism);
  const query = showcase
    ? [...showcase.journeys, ...showcase.cases].find((j) => j.result === result)?.query
    : undefined;
  if (!result || !organism || !query) return [];
  return [
    {
      id: "visit",
      group: "Cases of this graph",
      label: "This visit's journey",
      words: `this visit home journey ${result.query_id}`,
      detail: result.query_id,
      thread: result,
      run: go(
        convertHref(organism, {
          ...plainConversion(query.identifier),
          fromRelease: query.from_release ?? null,
          toRelease: query.to_release ?? null,
          finalDatabase: query.to_database ?? null,
        }),
      ),
    },
  ];
}

/** The miniature's box: 96 by 20 px, or 160 px wide where 96 is too narrow for the walk's marks to stand apart (the
 *  path grammar's rule for a longer walk); `null` where neither holds them. */
function threadWidth(lineage: Lineage): number | null {
  for (const width of [96, 160]) if (!layoutPath(lineage, { scale: "mini", width, height: 20 }).tight) return width;
  return null;
}

/** The life of the gene of an answer without a path (a retired gene's case), as every miniature draws one: from the
 *  answer where it holds it (`lifeOf`), else from the gene's family, asked once (`GET …/lineages?id=`, shared with the
 *  answer's page); null while it comes, or where neither gives it. */
function useLife(result: ConversionResult | null, lineage: Lineage | null, organism: string | null): GeneLife | null {
  const held = result && !lineage ? lifeOf(result) : null;
  const gene = result && !lineage && !held && result.graph_id !== null ? stableId(result.graph_id) : null;
  const family = useRequest(organism && gene ? `lineage:${organism}:${gene}` : null, (signal, fresh) =>
    api.lineageOf(organism ?? "", gene ?? "", { signal, fresh }),
  );
  if (held) return held;
  return gene && family.state === "done" ? lifeInFamily(family.answer.data, gene) : null;
}

/** An entry's thread at the right of its row: the answer's best path in miniature, drawn by the path engine as every
 *  miniature of the site is, in ink (the entry in hand as the others); its room (160 px, the longer walk's) held while
 *  the showcase's answers come, so that nothing moves when they arrive; a shorter walk stands at its right.
 *  Its words are the row's: the sketch is hidden from a screen reader. Not on a phone, where the row's words take its
 *  width (palette's stylesheet). */
function Thread({ result, organism }: { result: ConversionResult | null; organism: string | null }) {
  const lineage = result ? lineageOf(result) : null;
  const life = useLife(result, lineage, organism);
  const width = lineage ? threadWidth(lineage) : life ? 96 : null;
  return (
    <span className="palette__thread">
      {result && width !== null ? (
        <PathSketch result={result} width={width} height={20} {...(life ? { life } : {})} />
      ) : null}
    </span>
  );
}

/** How long typing pauses before the count of the entries that match is said. */
const ANNOUNCE_AFTER_MS = 400;

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const id = useId();
  const { organisms, current, choose } = useOrganisms();
  const queries = useShowcaseQueries(current?.organism ?? null);
  const showcase = useThreads(current?.organism ?? null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<Recent[]>(readRecent);
  const [closing, setClosing] = useState(false);
  const exitTimer = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const typed = text.trim();
  // The list follows the field a frame behind while it is drawn: a keystroke shows in the field at once.
  const query = useDeferredValue(typed);
  const species = useSpecies(
    organisms.map((o) => o.organism),
    ensemblSpecies(typed) !== null,
  );
  const endpoints = useEndpoints(typed.length > 0);

  useEffect(() => {
    opener.current = document.activeElement;
    const element = dialog.current;
    if (element && typeof element.showModal === "function" && !element.open) element.showModal();
    field.current?.focus();
    return () => {
      // The focus goes back where it was; opened from the page itself (the shortcut), to the palette's button.
      const back =
        opener.current instanceof HTMLElement && opener.current !== document.body
          ? opener.current
          : document.querySelector<HTMLElement>(".mast__palette");
      back?.focus();
    };
  }, []);

  /** Close with the exit's fade (at once under reduced motion). */
  const leave = () => {
    if (closing) return;
    if (!exitMoves()) {
      onClose();
      return;
    }
    setClosing(true);
    exitTimer.current = window.setTimeout(onClose, EXIT_MS);
  };
  const onPressBeside = useEffectEvent(leave);
  const onClosedByBrowser = useEffectEvent(onClose);
  // A press on the dimmed page (the dialog's own box, outside its sheet) closes it.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const onClick = (event: MouseEvent) => {
      if (event.target === element) onPressBeside();
    };
    // A dialog the browser closed by itself (a close request it does not let the page hold) is gone for the page too.
    const onClosed = () => {
      onClosedByBrowser();
    };
    element.addEventListener("click", onClick);
    element.addEventListener("close", onClosed);
    return () => {
      element.removeEventListener("click", onClick);
      element.removeEventListener("close", onClosed);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(exitTimer.current), []);

  // The index: every entry's words split once per set of entries, not at each keystroke.
  const entries = useMemo<Command[]>(() => {
    const organism = current?.organism ?? null;
    return indexed([
      ...pageCommands(organism),
      ...viewCommands(organism),
      ...organismCommands(organisms, organism, choose),
      ...visitCommand(organism, showcase),
      ...(queries.state === "done" && organism ? caseCommands(queries.answer.data.cases, organism, showcase) : []),
      ...endpointCommands(endpoints),
    ]);
  }, [current, organisms, queries, choose, endpoints, showcase]);
  const named = useMemo(() => new Map(organisms.map((o) => [o.organism, indexed(namedCommands(o))])), [organisms]);
  const recentEntries = useMemo(
    () => recentCommands(recent, setRecent, current?.organism ?? null, showcase),
    [recent, current, showcase],
  );
  const { dates } = useReleaseDates();

  const commands = useMemo<Command[]>(() => {
    const organism = current?.organism ?? null;
    if (!query) return [...recentEntries, ...entries];
    // A query that names an organism offers the pages and views in it first, found by its other words.
    const asked = namedIn(query, organisms);
    const inNamed = asked.organisms.flatMap((o) => named.get(o) ?? []);
    return [
      ...yearCommands(query, organism, current?.releases ?? [], dates),
      ...ranked(inNamed, [], asked.rest),
      ...ranked(entries, conversionCommands(query, organism, species, showcase), query),
    ];
  }, [query, current, organisms, named, entries, recentEntries, species, showcase, dates]);

  // How many entries match, said once typing pauses (not at each keystroke, nor on opening).
  const [said, setSaid] = useState({ query: "", text: "" });
  useEffect(() => {
    if (!query) return;
    const n = commands.length;
    const timer = window.setTimeout(() => {
      setSaid({ query, text: n ? `${String(n)} ${n === 1 ? "result" : "results"}` : "Nothing matches." });
    }, ANNOUNCE_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, commands.length]);

  const index = Math.min(active, Math.max(0, commands.length - 1));
  const run = (c: Command | undefined) => {
    if (!c) return;
    // "Clear recent" keeps the palette open on what remains.
    if (c.id === "recent-clear") {
      c.run();
      setActive(0);
      return;
    }
    c.run();
    leave();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index + step + commands.length) % Math.max(1, commands.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(commands[index]);
    }
  };
  useEffect(() => {
    document.getElementById(`${id}-option-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index, id]);

  // A group's name before its first entry.
  const heads = commands.map((c, i) => (i === 0 || commands[i - 1]?.group !== c.group ? c.group : null));
  return (
    <dialog
      ref={dialog}
      className={`palette${closing ? " palette--closing" : ""}`}
      aria-label="Search"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <div className="palette__sheet">
        <div className="palette__field">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.6 10.6L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={field}
            className="palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={commands.length ? `${id}-option-${index}` : undefined}
            aria-autocomplete="list"
            aria-label="Search: a page, a view, an organism, or what to convert"
            placeholder="A gene id or name, a page, an organism…"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <kbd className="palette__esc">esc</kbd>
        </div>
        <div className="palette__list" role="listbox" id={`${id}-list`} aria-label="Results">
          {commands.map((c, i) => {
            const head = heads[i];
            return (
              <div key={c.id} role="presentation">
                {head ? (
                  <span className="palette__group" aria-hidden="true">
                    {head}
                  </span>
                ) : null}
                <div
                  id={`${id}-option-${i}`}
                  role="option"
                  aria-selected={i === index}
                  tabIndex={-1}
                  className="palette__option"
                  onPointerMove={() => {
                    if (i !== index) setActive(i);
                  }}
                  onClick={() => {
                    run(c);
                  }}
                  onKeyDown={() => undefined}
                >
                  <span className="palette__label">{c.label}</span>
                  {c.detail ? <span className="palette__detail">{c.detail}</span> : null}
                  {c.thread !== undefined ? <Thread result={c.thread} organism={current?.organism ?? null} /> : null}
                </div>
              </div>
            );
          })}
          {commands.length ? null : <p className="palette__none">Nothing matches.</p>}
        </div>
        <span className="visually-hidden" role="status">
          {query && said.query === query ? said.text : ""}
        </span>
      </div>
    </dialog>
  );
}
