// How the site's code is cut into files (vite.config.ts). Left alone, the bundler makes a file of every set of modules
// that the same parts of the site need, so that an answer opened by its address was forty scripts, half of them under
// 2 KB, each a request with its headers and its turn. Here what is loaded together is one file, by who needs it: a part
// is what is loaded on its own (the entry, a page, what a page opens later).
//
//   site    what the entry needs, which every page loads; and the small modules that the home's rings and the search,
//           which follow it, share with the pages: neither then fetches a file made for pages
//   ways    what the masthead's panel and the home's second plate, which follow a first screen, share with the pages: the
//           keys and the drawings of the ways of working
//   plate   what most pages draw and say with, the page of a wrong address among them, which needs no more than this
//   life    what most of the other pages draw and say with
//   answer  the small modules beside these that an answer needs, so that it carries nothing that it does not use
//
// Every other module goes with its part, or into a file of the parts that share it. scripts/build-size.ts holds how
// many requests an answer and the home are, and what they weigh.

/** What the bundler tells of a module (rolldown, `ModuleInfo`). */
interface Module {
  isEntry: boolean;
  code: string | null;
  importers: string[];
  dynamicImporters: string[];
  importedIds: string[];
}
interface Graph {
  getModuleInfo: (id: string) => Module | null;
}
const NAMES = ["site", "ways", "plate", "life", "answer"] as const;
type Name = (typeof NAMES)[number];

/** As many parts as make a module one of most pages. */
const MOST = 6;
/** A small module, in characters of its source: one that goes with every page, and one that goes with an answer. */
const SMALL = { site: 2500, answer: 9000 } as const;

const AFTER_HOME = ["components/hero/Rings.tsx", "components/v2/CommandPalette.tsx"];
const WAYS = ["components/ways/WaysPanel.tsx", "components/home/Years.tsx"];
const NO_PAGE = ["components/NotFound.tsx"];
const ANSWER = ["pages/ConvertPage.tsx", "components/answer/AnswerView.tsx"];

/** The files of the build, by the module graph of one build. */
export function chunkGroups() {
  const parts = new Map<string, ReadonlySet<string>>();
  const names = new Map<string, Name | null>();

  /** The parts that need a module, by their files; "" is the entry. */
  function partsOf(id: string, graph: Graph): ReadonlySet<string> {
    const known = parts.get(id);
    if (known) return known;
    const found = new Set<string>();
    const seen = new Set<string>();
    const climb = (at: string) => {
      const module = graph.getModuleInfo(at);
      if (!module || seen.has(at)) return;
      seen.add(at);
      if (module.isEntry) found.add("");
      else if (module.dynamicImporters.length) found.add(at);
      module.importers.forEach(climb);
    };
    climb(id);
    parts.set(id, found);
    return found;
  }

  function nameOf(id: string, graph: Graph): Name | null {
    const known = names.get(id);
    if (known !== undefined) return known;
    names.set(id, null); // of a circle, until it is known
    const module = graph.getModuleInfo(id);
    const by = partsOf(id, graph);
    const of = (files: readonly string[]) =>
      [...by].some((part) => files.some((file) => part.endsWith(`/src/${file}`)));
    /** Small, and with nothing behind it that is not in a file it may ask for: a group takes what its modules import. */
    const small = (name: keyof typeof SMALL, beside: readonly Name[]) =>
      (module?.code?.length ?? 0) <= SMALL[name] &&
      (module?.importedIds ?? []).every((next) => {
        const there = nameOf(next, graph);
        return there !== null && beside.includes(there);
      });
    const name = (): Name | null => {
      if (by.has("")) return "site";
      if (!module || module.dynamicImporters.length || by.size < 2) return null;
      if (of(AFTER_HOME) && small("site", ["site"])) return "site";
      if (of(WAYS)) return "ways";
      if (by.size >= MOST) return of(NO_PAGE) ? "plate" : "life";
      if (of(ANSWER) && !of(AFTER_HOME) && !of(NO_PAGE) && small("answer", NAMES)) return "answer";
      return null;
    };
    const found = name();
    names.set(id, found);
    return found;
  }

  // The file that most need first: what a module imports is needed by at least as many parts as the module, so it
  // has its place already.
  return NAMES.map((name, i) => ({
    name: (id: string, graph: Graph) => (nameOf(id, graph) === name ? name : null),
    priority: NAMES.length - i,
  }));
}
