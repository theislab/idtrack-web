// What the drawings of the six ways are drawn from (lib/ways/drawn.ts, src/generated/ways.json): one example of each,
// all of one graph, and their counts at every release, so that a drawing and the words beside it can be read at any of
// them without a request. `npm run ways` (scripts/ways.ts) writes it from a server's answers, by the functions here,
// which read an answer as every page does (lib/life/model.ts); e2e/ways.spec.ts asks a server for them again. Pure.
import type {
  ConversionResult,
  DatingResponse,
  GeneLife,
  GenesNamedResponse,
  GraphDescription,
  JoinResponse,
  LayersResponse,
  ReleasesResponse,
} from "../../api/types";
import { sectionOf } from "../explore/section";
import { joinedRuns, lifeOfAnswer, namesOf, without, type Run } from "../life/model";
import { sumOf } from "../list/plate";
import type { DrawnGene, DrawnName, WaysChosen, WaysDrawn } from "./drawn";

const covers = ([from, to]: Run, release: number) => from <= release && release <= to;

/** One name at a time, release by release, as runs. */
function inTurn(releases: readonly number[], at: (release: number) => string | null): DrawnName[] {
  const names: [string, number, number][] = [];
  for (const release of releases) {
    const name = at(release);
    const last = names.at(-1);
    if (last?.[0] === name && last[2] === release - 1) last[2] = release;
    else if (name !== null) names.push([name, release, release]);
  }
  return names;
}

/** The databases that name genes: the naming authority's, whose names are the symbols, then the others that keep names and
 *  their synonyms. An ID, an entry name or the name of a clone is no name a list is written with. */
interface Namers {
  symbols: readonly string[];
  names: readonly string[];
}

/** The name a list of a release gives a gene: its symbol, else the name another database gives it; of several the one it
 *  had the longest. None where nothing names it yet. */
function calledBy(
  { active, names }: Pick<GeneLife, "active" | "names">,
  namers: Namers,
): (release: number) => string | null {
  const from = (databases: readonly string[]) => {
    const held = new Map<string, Set<number>>();
    for (const { name, database, synonym, releases } of names) {
      if (synonym || !databases.includes(database)) continue;
      const at = held.get(name) ?? new Set<number>();
      for (const release of releases) at.add(release);
      held.set(name, at);
    }
    const longest = [...held].sort(([, a], [, b]) => b.size - a.size);
    return (release: number) => longest.find(([, at]) => at.has(release))?.[0] ?? null;
  };
  const [symbol, name] = [from(namers.symbols), from(namers.names)];
  return (release) => (active.some((run) => covers(run, release)) ? (symbol(release) ?? name(release)) : null);
}

/** A gene under one name after another. */
const geneOf = (life: GeneLife, namers: Namers, releases: readonly number[]): DrawnGene => ({
  gene: life.gene,
  names: inTurn(releases, calledBy(life, namers)),
});

/** One identifier, under the symbols its gene had. */
function oneOf(result: ConversionResult): WaysDrawn["one"] {
  const life = lifeOfAnswer(result);
  const lane = life?.lanes[0];
  if (!life?.read || !lane) throw new Error(`${result.query_id} has no life.`);
  const names = lane.names.flatMap(({ name, named }) => named.map(([from, to]): DrawnName => [name, from, to]));
  return { read: life.read.release, gene: lane.gene, names: names.sort((a, b) => a[1] - b[1]) };
}

/** A list: the releases that have each name, the name its gene has now, when it was written, and how many of the names
 *  each release has. */
function listOf(
  { dating, each_identifier }: DatingResponse,
  results: readonly ConversionResult[],
  releases: readonly number[],
): WaysDrawn["list"] {
  const { range, years } = dating;
  if (!range || !years) throw new Error("The list has no date.");
  const now = new Map(results.map((r) => [r.query_id, r.candidates.find((c) => c.best)?.symbol ?? null]));
  const names = (each_identifier ?? []).flatMap(({ identifiers, releases: runs }) =>
    identifiers.map((id) => ({
      id,
      found: runs.map(([from = 0, to = from]): Run => [from, to]),
      now: now.get(id) ?? null,
    })),
  );
  const plate = names.map(({ id, found }, place) => ({ id, found, place, times: 1 }));
  return {
    names: names.map(({ id, found, now: after }) => [id, found, after]),
    written: [range.first, range.last],
    years,
    inUse: sumOf(plate, releases),
  };
}

/** A name and the two genes it has named, first the one that had it first: where it stood for the gene, and the gene's
 *  other symbols before and after. A name that any database gave to more gene IDs is no example of the way. */
function nameOf({ arguments: { name }, lives, genes }: GenesNamedResponse): WaysDrawn["name"] {
  const nowOf = (gene: string) => genes.find((g) => g.gene === gene)?.genes[0]?.symbol ?? null;
  const named = lives
    .map((life) => {
      const runs = namesOf(life, name, null);
      const asked = joinedRuns(runs.filter((n) => n.asked && !n.synonym).map(({ from, to }): Run => [from, to]));
      const others = runs
        .filter((n) => !n.asked)
        .flatMap((n) => without(n.named, asked).map(([from, to]): DrawnName => [n.name, from, to]));
      const first = asked[0]?.[0] ?? Infinity;
      return { gene: life.gene, active: [...life.active], now: nowOf(life.gene), asked, others, first };
    })
    .filter(({ asked }) => asked.length)
    .sort((a, b) => a.first - b.first)
    .map(({ gene, active, now, asked, others }) => ({ gene, active, now, asked, others }));
  if (lives.length !== 2 || named.length !== 2) throw new Error(`${name} is no name of two gene IDs.`);
  return { name, genes: named };
}

/** An organism's gene IDs: how many each release lists, and how many listed before are gone; and the edges between its
 *  layers, one for every thirty-second part of all IDs, so that a line stands for about as many of them anywhere. */
export function organismOf(answer: LayersResponse): WaysDrawn["organism"] {
  const { genes, layers, listed, gone } = sectionOf(answer);
  const edges: WaysDrawn["organism"]["edges"][number][] = [];
  let since = 0;
  layers.forEach((layer, i) => {
    since += layer.created;
    if (i && since < genes / 32) return;
    since = 0;
    const upTo = layers.slice(0, i + 1);
    edges.push({
      from: i,
      created: upTo.reduce((sum, l) => sum + l.created, 0),
      listed: answer.releases.slice(i).map((_, j) => upTo.reduce((sum, l) => sum + (l.listed[i + j] ?? 0), 0)),
    });
  });
  return { listed, gone, edges };
}

/** A gene ID that split once, and the IDs it became, in the order of the answer. */
function changeOf(result: ConversionResult): WaysDrawn["change"] {
  const life = lifeOfAnswer(result);
  const lanes = life?.lanes.filter(({ role }) => role === "path") ?? [];
  const ids = lanes.map(({ gene, active, names }) => {
    const [from, to] = [active[0]?.[0] ?? 0, active.at(-1)?.[1] ?? 0];
    return { gene, name: names.find((n) => n.named.some((run) => covers(run, to)))?.name ?? null, from, to };
  });
  const [own, ...into] = ids;
  if (!own || into.length < 2 || into.some(({ from }) => from !== own.to + 1))
    throw new Error(`${result.query_id} is no ID that split once.`);
  return { ids: [own, ...into] };
}

export const datesOf = ({ releases }: ReleasesResponse, held: readonly number[]): WaysDrawn["dates"] =>
  held.map((release) => {
    const date = releases.find((r) => r.release === release);
    if (!date) throw new Error(`Release ${String(release)} has no date.`);
    return [date.year, date.month];
  });

/** The assemblies of a graph, each with the first release it serves. */
const assembliesOf = ({ assemblies }: GraphDescription): WaysDrawn["assemblies"] =>
  assemblies
    .flatMap(({ name, assembly, serves: [first] }): [string, number][] =>
      first === undefined ? [] : [[name ?? String(assembly), first]],
    )
    .sort((a, b) => a[1] - b[1]);

/** What a join of `named` names finds: the pairs equal names make and those of them that join two genes, and the pairs
 *  the history makes. */
export function countsOf({ join }: JoinResponse, named: number): WaysDrawn["two"]["joined"][number] {
  const counted = (way: string) =>
    (join.summary.methods[way]?.["a"] ?? {}) as Record<string, { features: number } | undefined>;
  const [name, history] = [counted("by_symbol"), counted("history")];
  const wrong = name["another_gene"]?.features ?? 0;
  return [named, (name["kept"]?.features ?? 0) + wrong, wrong, history["kept"]?.features ?? 0];
}

/** A question to a server: the path, and the body of a `POST`. */
type Ask = <T>(path: string, body?: unknown) => Promise<T>;

/** The whole record, asked of a server that holds the graph of the examples. */
export async function waysOf(ask: Ask, examples: WaysChosen): Promise<WaysDrawn> {
  const of = `/organisms/${examples.organism_name}`;
  const convert = ({ identifier, from_release, to_release, to_database }: WaysChosen["one"]) => {
    const query = new URLSearchParams({ identifier, explain: "true" });
    for (const [name, value] of Object.entries({ from_release, to_release, to_database }))
      if (value !== null) query.set(name, String(value));
    return ask<ConversionResult>(`${of}/convert?${query.toString()}`);
  };
  const graph = await ask<GraphDescription>(of);
  if (graph.content_digest !== examples.checked_on)
    throw new Error(`The server does not hold the graph the examples were checked on (${examples.checked_on}).`);
  const { releases } = graph;
  const last = releases.at(-1) ?? 0;

  const dated = await ask<DatingResponse>(`${of}/dating`, { identifiers: examples.list, each_identifier: true });
  const { range } = dated.dating;
  const read = range ? `${String(range.first)}-${String(range.last)}` : null;
  const converted = await ask<{ results: ConversionResult[] }>(`${of}/convert/batch`, {
    identifiers: examples.list,
    from_release: read,
  });

  // The genes of the two lists, in the order of the first, each with its name at every release; then the two joined, as
  // each release names them and as the last does.
  const { a, b, from_release_a, from_release_b } = examples.two;
  const { join } = await ask<JoinResponse>(`${of}/join`, { a, b, from_release_a, from_release_b });
  const lives: GeneLife[] = [];
  for (const { side, gene } of join.table)
    if (side === "a") lives.push(await ask<GeneLife>(`${of}/genes/${gene.replace(/\.\d+$/, "")}`));
  const namers = { symbols: examples.symbols, names: graph.synonym_databases };
  const called = lives.map((life) => calledBy(life, namers));
  const namesAt = (release: number) => called.map((at) => at(release)).filter((name) => name !== null);
  const joined: WaysDrawn["two"]["joined"][number][] = [];
  for (const release of releases) {
    const then = namesAt(release);
    const lists = { a: then, b: namesAt(last), from_release_a: release, from_release_b: last };
    joined.push(countsOf(await ask<JoinResponse>(`${of}/join`, lists), then.length));
  }

  return {
    organism_name: examples.organism_name,
    checked_on: examples.checked_on,
    releases,
    dates: datesOf(await ask<ReleasesResponse>("/releases"), releases),
    assemblies: assembliesOf(graph),
    one: oneOf(await convert(examples.one)),
    list: listOf(dated, converted.results, releases),
    two: { read: [from_release_a, from_release_b], genes: lives.map((life) => geneOf(life, namers, releases)), joined },
    name: nameOf(await ask<GenesNamedResponse>(`${of}/genes-named?name=${encodeURIComponent(examples.name)}`)),
    organism: organismOf(await ask<LayersResponse>(`${of}/layers`)),
    change: changeOf(await convert(examples.change)),
  };
}

const stable = (id: string) => id.replace(/\.\d+$/, "");

/** Where a drawing says something else at a release than a server answers for that release: each such place in a line,
 *  none where the record is true at every release. */
export async function untrueIn(ask: Ask, drawn: WaysDrawn): Promise<string[]> {
  const of = `/organisms/${drawn.organism_name}`;
  const convert = (identifier: string, from: number, to: number) =>
    ask<ConversionResult>(
      `${of}/convert?${new URLSearchParams({ identifier, from_release: String(from), to_release: String(to) }).toString()}`,
    );
  /** Every identifier as a release reads it. */
  const readAt = async (identifiers: readonly string[], release: number) =>
    (
      await ask<{ results: ConversionResult[] }>(`${of}/convert/batch`, {
        identifiers,
        from_release: release,
        to_release: release,
      })
    ).results;
  const answered = ({ candidates }: ConversionResult) =>
    candidates.filter(({ best }) => best).map(({ target }) => stable(target));
  const symbolsOf = ({ symbols }: ConversionResult) =>
    Object.entries(symbols).map(([id, symbol]) => [stable(id), symbol] as const);
  const at = (names: readonly DrawnName[], release: number) =>
    names.filter(([, from, to]) => covers([from, to], release)).map(([name]) => name);

  const { one, list, two, name, change, organism, releases } = drawn;
  const found: string[] = [];
  const same = (way: string, release: number, says: Iterable<string>, answers: Iterable<string>) => {
    const [here, there] = [new Set(says), new Set(answers)];
    const drawnAlone = [...here].filter((one) => !there.has(one));
    const answeredAlone = [...there].filter((one) => !here.has(one));
    if (drawnAlone.length) found.push(`${way} at ${String(release)}: drawn and not answered: ${drawnAlone.join(", ")}`);
    if (answeredAlone.length)
      found.push(`${way} at ${String(release)}: answered and not drawn: ${answeredAlone.join(", ")}`);
  };
  const [first] = change.ids;
  if (!first) throw new Error("The drawing of a change has no ID.");
  const history = await ask<{ releases: { release: number; genes_active: number }[] }>(`${of}/history`);
  const listed = new Map(history.releases.map((r) => [r.release, r.genes_active]));

  for (const [i, release] of releases.entries()) {
    const [followed, named, became, names, genes] = await Promise.all([
      convert(one.names.find(([, from, to]) => covers([from, to], one.read))?.[0] ?? "", one.read, release),
      ask<GenesNamedResponse>(`${of}/genes-named?name=${encodeURIComponent(name.name)}&release=${String(release)}`),
      convert(first.gene, first.from, release),
      readAt(
        list.names.map(([id]) => id),
        release,
      ),
      readAt(
        two.genes.map(({ gene }) => gene),
        release,
      ),
    ]);
    same(
      "one",
      release,
      at(one.names, release).map((symbol) => `${one.gene} ${symbol}`),
      symbolsOf(followed).map(([gene, symbol]) => `${gene} ${symbol}`),
    );
    same(
      "list",
      release,
      list.names.filter(([, runs]) => runs.some((run) => covers(run, release))).map(([id]) => id),
      names.filter((r) => !r.read_at_fallback && !r.match?.startsWith("synonym")).map((r) => r.query_id),
    );
    // A name of the two lists leads to its gene there, and is its symbol where the gene has one (else another database's).
    const symbols = new Map(genes.flatMap(symbolsOf));
    const pairs = two.genes.flatMap(({ gene, names: own }) => at(own, release).map((called) => ({ gene, called })));
    const read = await readAt(
      pairs.map(({ called }) => called),
      release,
    );
    same(
      "two",
      release,
      pairs.map(({ gene, called }) => `${gene} ${called}`),
      pairs.flatMap(({ gene, called }, k) => {
        const answer = read[k];
        const leads = answer && !answer.read_at_fallback && answered(answer).includes(gene);
        const symbol = symbols.get(gene);
        return leads && (!symbol || symbol.split(",").includes(called)) ? [`${gene} ${called}`] : [];
      }),
    );
    same(
      "name",
      release,
      name.genes.filter(({ asked }) => asked.some((run) => covers(run, release))).map(({ gene }) => gene),
      named.matches.filter(({ synonym }) => !synonym).map(({ gene }) => stable(gene)),
    );
    same("organism", release, [String(organism.listed[i])], [String(listed.get(release))]);
    same(
      "change",
      release,
      change.ids.filter(({ from, to }) => covers([from, to], release)).map(({ gene }) => gene),
      answered(became),
    );
  }
  return found;
}
