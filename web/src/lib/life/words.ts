// The words of a life (DESIGN.md, "The life line"): its headline, its sentences ("In words", and what a reader hears
// who cannot see the drawing), its caption, and the note of each mark. All are made from the model the drawing is laid
// out from (model.ts), so the picture and the words cannot differ.
import { databaseLabel } from "../databases";
import type { LifePoint } from "./layout";
import { without, type LifeLane, type LifeLink, type LifeModel, type LifeNode, type NameRun, type Run } from "./model";
import type { Note } from "../note";
import { groupedInteger, inWords } from "../numbers";
import type { Walk } from "./walk";

export const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1] ?? ""}`;

/** Runs of releases as written: "48–75, 80". */
export function runsText(runs: readonly Run[]): string {
  return runs.map(([a, b]) => (a === b ? String(a) : `${String(a)}–${String(b)}`)).join(", ");
}

/** The same within a sentence: "48 to 75 and 80". */
export const runsSaid = (runs: readonly Run[]): string =>
  listed(runs.map(([a, b]) => (a === b ? String(a) : `${String(a)} to ${String(b)}`)));

/** Runs in a sentence with their noun: "release 80", "releases 48 to 75 and 80". */
export const releases = (runs: readonly Run[]): string =>
  `${runs.length === 1 && runs[0]?.[0] === runs[0]?.[1] ? "release" : "releases"} ${runsSaid(runs)}`;

/** A name with the releases it is the gene's name at. */
const nameText = (run: NameRun) => `${run.name} (${runsText(run.named)})`;

const nameOf = (lane: LifeLane | undefined): string | null => lane?.names.find((n) => n.now)?.name ?? null;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What the plate of a name draws, known before its answer comes. */
export const nameTitle = (name: string): string => `Which gene ${name} meant, release by release`;

/** What a life says, as the headline of its picture: "MEG8, read at release 80, is two genes at 116"; read at the
 *  release asked, each is said once: "GNB2L1 is RACK1 at release 116". */
export function lifeTitle(life: LifeModel): string {
  if (!life.read || life.asked === null) {
    const own = life.lanes.find((l) => l.role === "path");
    if (!own) return nameTitle(life.query);
    const name = nameOf(own);
    return `${name === null ? life.query : `${name}, ${life.query}`}, in ${releases(own.active)}`;
  }
  const here = life.read.label === String(life.asked);
  const head = here ? life.query : `${life.query}, read at release ${life.read.label},`;
  const at = here ? `at release ${life.read.label}` : `at ${String(life.asked)}`;
  if (!life.returned) return `${head} has no gene ${at}`;
  if (!life.entries) return `${head} has no entry in the database asked ${at}`;
  if (life.database !== null) {
    const where = databaseLabel(life.database);
    if (life.entries > 1) return `${head} is ${inWords(life.entries)} entries in ${where} ${at}`;
    const entry = life.lanes.find((l) => l.ends.length)?.ends[0]?.target ?? "one entry";
    if (entry === life.query) return `${head}${here ? "" : ` is still ${entry}`} in ${where} ${at}`;
    return `${head} is ${entry} in ${where} ${at}`;
  }
  if (life.returned > 1) return `${head} is ${inWords(life.returned)} genes ${at}`;
  const lane = life.lanes.find((l) => l.ends.length);
  const now = nameOf(lane) ?? lane?.gene ?? "";
  if (now === life.query) return here ? `${head} ${at}` : `${head} is still ${now} ${at}`;
  if (lane?.asked && here && now === lane.gene) return `${head} ${at}`;
  if (lane?.asked) return `${head} is ${now === lane.gene ? "listed" : now} ${at}`;
  return `${head} is ${now} ${at}`;
}

/** What joins two genes, by its name in the documentation. */
export function linkTitle(link: Pick<LifeLink, "kind" | "of">): string {
  if (link.kind === "recorded") return "Recorded link";
  if (link.kind === "transcripts") return `Successor by ${link.of}`;
  return "Inferred link";
}

const others = (n: number) => `${inWords(n)} other gene ${n === 1 ? "ID" : "IDs"}`;

/** A split and a merge in words, in Ensembl's direction. */
export function eventText({ splits, merges }: Pick<LifeLink, "splits" | "merges">): string {
  return [
    splits ? `a split: the earlier ID also passed to ${others(splits)}` : "",
    merges ? `a merge: ${others(merges)} also passed to the later ID` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

const beside = (n: number) => `, ${String(n)} ${n === 1 ? "other" : "others"}`;

/** An event in a line of words: "split, 2 others; merge, 1 other". */
const eventWords = (splits: number, merges: number): string =>
  [splits ? `split${beside(splits)}` : "", merges ? `merge${beside(merges)}` : ""].filter(Boolean).join("; ");

/** What an event is at its gene: a split or a merge of so many genes, or one ID after another. */
export const nodeWords = ({ side, into }: Pick<LifeNode, "side" | "into">): string => {
  if (into !== null && into < 2) return side === "split" ? "its next ID" : "its earlier ID";
  const count = into === null ? "" : ` ${side === "split" ? "into" : "of"} ${groupedInteger(into)}`;
  return side + count;
};

/** What the drawing writes beside an event, the shorter where the first has no room: the genes of it that a press adds;
 *  that a press joins it to genes that all stand in the drawing; or, once all is drawn, what it is. */
export function nodeForms(node: Pick<LifeNode, "side" | "into" | "more" | "open" | "whose">): string[] {
  const { side, into, more, open, whose } = node;
  if (!open) return [nodeWords(node), side];
  if (into !== null && into < 2) return [nodeWords(node)];
  if (more === 0) return [`show this ${side}`, "show"];
  const count = more === null ? "" : `${groupedInteger(more)} `;
  return [
    ...(whose === null ? [] : [`${count}more from the split of ${whose}`]),
    `${count}more ${side === "split" ? "from this split" : "merged here"}`,
    `${count}more`,
  ];
}

/** What joins the two genes of a step, with the counts of its event or of its transcripts. */
export function joinedBy(link: LifeLink): string {
  const share = link.content ? `, ${String(link.content[0])} of ${String(link.content[1])}` : "";
  const through = link.through === null ? "" : `, ${link.through}`;
  const event = eventWords(link.splits, link.merges);
  return `${linkTitle(link).toLowerCase()}${share}${through}${event ? `: ${event}` : ""}`;
}

/** What a link says, in one sentence, whichever way it is followed. */
function linkSentence(
  link: { kind: LifeLink["kind"]; from: string; to: string } & Omit<
    LifeLink,
    "kind" | "from" | "to" | "steps" | "followed"
  >,
  asked: number | null,
): string {
  const { from, to, left, entered } = link;
  if (link.kind === "recorded") {
    const back = entered < left;
    const [old, next] = back ? [to, from] : [from, to];
    const [a, b] = back ? [entered, left] : [left, entered];
    const event = eventText(link);
    return `Ensembl’s record passes ${old} to ${next} between releases ${String(a)} and ${String(b)}${back ? ", followed here from the later to the earlier" : ""}${event ? ` (${event})` : ""}.`;
  }
  const at = asked === null ? "" : ` at release ${String(asked)}`;
  if (link.kind === "transcripts")
    return link.content
      ? `${to} has ${String(link.content[0])} of the ${String(link.content[1])} ${link.of} of ${from}${at}: a successor by ${link.of}.`
      : `${to} has ${link.of} of ${from}${at}: a successor by ${link.of}.`;
  if (link.kind === "place") return `${to} lies at the identical place${at}: an inferred link.`;
  return `${link.through ?? "An identifier"} was an identifier of ${from} at release ${String(left)} and of ${to} at release ${String(entered)}: an inferred link.`;
}

/** The entries of one gene a sentence names; more are counted, since the answer lists them. */
const ENTRIES_NAMED = 3;

/** The sentences of one path followed: where the identifier is read, what joins each gene to the next, where it ends:
 *  at every entry it gives, when it gives one gene several in the database asked (`targets`). */
export function walkSentences(life: LifeModel, walk: Walk, targets: readonly string[] = [walk.target]): string[] {
  const first = walk.stays[0];
  const last = walk.stays[walk.stays.length - 1];
  if (!first || !last || !life.read) return [];
  const lane = life.lanes.find((l) => l.gene === last.gene);
  const name = nameOf(lane);
  const read =
    first.gene === life.query || life.lanes.some((l) => l.asked && l.gene === first.gene)
      ? `${first.gene} is read at release ${String(first.from)}.`
      : `${life.query} is read at release ${String(first.from)} on ${first.gene}.`;
  const where =
    life.database === null
      ? ""
      : targets.length > ENTRIES_NAMED
        ? `, and has ${inWords(targets.length)} entries in ${databaseLabel(life.database)}`
        : `, ${listed(targets)} in ${databaseLabel(life.database)}`;
  const id = life.database === null ? walk.target : last.gene;
  const none = life.entries ? "" : ", which has no entry in the database asked";
  const end = `At release ${String(last.to)} it is ${id}${name === null || name === id ? "" : `, named ${name}`}${where}${none}.`;
  return [read, ...walk.links.map((link) => linkSentence(link, life.asked)), end];
}

const within = (runs: readonly Run[], release: number) => runs.some(([a, b]) => a <= release && release <= b);

/** The sentence of a gene no path follows further. */
export function laneSentence(life: Pick<LifeModel, "asked">, lane: LifeLane): string {
  const names = lane.names.filter((n) => n.named.length).map(nameText);
  const called = names.length ? `, named ${listed(names)}` : "";
  const synonym = lane.names.filter((n) => n.synonym);
  const beside = synonym.length
    ? `; ${synonym[0]?.name ?? ""} is only a synonym of it in ${releases(synonym.map((n): Run => [n.from, n.to]))}`
    : "";
  if (lane.aside)
    return `Not taken: ${lane.gene}${called}, rank ${String(lane.aside.rank)} by IDTrack (${lane.aside.evidence}).`;
  const gone =
    life.asked !== null && !within(lane.active, life.asked) ? `, and not at release ${String(life.asked)}` : "";
  return `${lane.gene}${called} is listed in ${releases(lane.active)}${gone}${beside}.`;
}

/** The whole life in sentences: each gene returned, then what is not taken and what the drawing leaves out. */
export function lifeSentences(life: LifeModel): string[] {
  const out: string[] = [];
  if (life.entries > 1)
    out.push(
      life.returned > 1
        ? `A tie: IDTrack returns ${inWords(life.returned)} genes.`
        : `IDTrack returns ${inWords(life.entries)} entries of one gene.`,
    );
  const drawn = new Set(life.lanes.flatMap((l) => l.ends.map((e) => e.candidate)));
  // The paths to several entries of one gene are one path: said once, with every entry at its end.
  const paths = new Map<string, Walk[]>();
  for (const walk of life.walks.filter((w) => drawn.has(w.candidate))) {
    const said = walkSentences(life, walk, [""]).join(" ");
    paths.set(said, [...(paths.get(said) ?? []), walk]);
  }
  for (const walks of paths.values())
    if (walks[0]) out.push(...walkSentences(life, walks[0], [...new Set(walks.map((w) => w.target))]));
  for (const lane of life.lanes) if (lane.aside || !life.returned) out.push(laneSentence(life, lane));
  if (!life.read)
    for (const link of life.links) {
      const from = life.lanes[link.from]?.gene;
      const to = life.lanes[link.to]?.gene;
      if (from !== undefined && to !== undefined) out.push(linkSentence({ ...link, from, to }, null));
    }
  if (life.read && !life.returned) out.push(`IDTrack finds no gene for it at release ${String(life.asked ?? "")}.`);
  const left = leftOut(life);
  if (left) out.push(`${capital(left)}.`);
  return [...new Set(out)];
}

/** What the drawing leaves out: what, and how many. */
export function leftOut({ more }: Pick<LifeModel, "more">): string {
  const parts = [
    more.tied ? `${String(more.tied)} more tied` : "",
    more.aside ? `${String(more.aside)} more not taken` : "",
    more.kin ? `${String(more.kin)} more gene ${more.kin === 1 ? "ID" : "IDs"}` : "",
  ].filter(Boolean);
  return parts.length ? `and ${listed(parts)}` : "";
}

/** The caption a scientist sets under the picture: what was asked of what, and `marks`, what each stroke of it is, in
 *  the words of its Key (key.ts, `captionOf`). */
export function lifeCaption(
  life: LifeModel,
  { organism, idtrack, marks }: { organism: string; idtrack: string | null; marks: string },
): string {
  const by = `IDTrack${idtrack === null ? "" : ` ${idtrack}`}`;
  const content = life.links.filter((l) => l.kind === "transcripts");
  const [only] = content;
  return [
    life.read && life.asked !== null
      ? `${life.query} (${organism}) read at Ensembl release ${life.read.label} and followed to release ${String(life.asked)} with ${by}.`
      : `${life.query} (${organism}) in the releases of Ensembl, from the graph of ${by}.`,
    "Each row is an Ensembl gene ID, drawn over the releases that list it.",
    marks,
    only?.content && content.length === 1
      ? `The successor has ${String(only.content[0])} of its ${String(only.content[1])} ${only.of}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const NO_NOTE: Note = { title: "", lines: [] };

function readNote(life: LifeModel, lane: LifeLane): Note {
  const at = String(lane.read ?? "");
  return {
    title: `Read at release ${at}`,
    lines: [
      lane.asked ? "The gene ID itself." : `${life.query} is on ${lane.gene}.`,
      life.read && life.read.label !== at ? `One of the releases ${life.read.label} it is read at.` : "",
    ],
  };
}

/** The most versions a note gives one by one. */
const VERSIONS_SAID = 6;

/** The versions of a gene ID with the release each began at: "Version 8 from release 48, 9 from 50 and 11 from 56." */
function versionsText(lane: LifeLane): string {
  const all = lane.versions
    .flatMap(({ version, active: [run] }): [number, number][] => (run ? [[version, run[0]]] : []))
    .sort((a, b) => a[1] - b[1]);
  const [first, ...later] = all;
  const last = later[later.length - 1];
  if (!first) return "";
  if (!last) return `Version ${String(first[0])} throughout.`;
  if (all.length > VERSIONS_SAID)
    return `${String(all.length)} versions, from ${String(first[0])} to ${String(last[0])}, which began at release ${String(last[1])}.`;
  return `Version ${String(first[0])} from release ${String(first[1])}, ${listed(later.map(([v, from]) => `${String(v)} from ${String(from)}`))}.`;
}

function laneNote(lane: LifeLane): Note {
  const symbols = lane.names.filter((n) => n.named.length);
  return {
    title: lane.gene,
    lines: [
      `Listed in ${releases(lane.active)}.`,
      versionsText(lane),
      symbols.length ? `Named ${listed(symbols.map(nameText))}.` : "",
    ],
  };
}

function runNote(lane: LifeLane, run: NameRun): Note {
  const beside = without([[run.from, run.to]], run.named);
  const source = run.database === null ? "" : ` (${databaseLabel(run.database)})`;
  return {
    title: run.name,
    lines: [
      run.asked ? "The identifier asked." : "",
      run.named.length ? `The symbol of ${lane.gene} in ${releases(run.named)}${source}.` : "",
      run.synonym
        ? `Only a synonym of ${lane.gene} in ${releases(beside)}.`
        : beside.length
          ? `A name or an ID of ${lane.gene}, not its symbol, in ${releases(beside)}.`
          : "",
    ],
  };
}

function endNote(life: LifeModel, lane: LifeLane): Note {
  if (lane.aside)
    return {
      title: lane.aside.target,
      lines: [`Not taken: rank ${String(lane.aside.rank)} by IDTrack, ${lane.aside.evidence}.`],
    };
  const name = nameOf(lane);
  const called = name === null ? "" : `, named ${name}`;
  return {
    title: endName(lane),
    lines: [
      `${life.entries > 1 ? "Returned with the others of the tie" : "The answer"} at release ${String(life.asked ?? "")}${called}.`,
      life.database === null ? "" : `In ${databaseLabel(life.database)}, for ${lane.gene}.`,
      life.entries ? "" : "The database asked has no entry for it.",
    ],
  };
}

/** The note of what is pointed at: its exact values, in a title and a few lines. */
export function noteOf(life: LifeModel, point: LifePoint["of"]): Note {
  if (point.type === "link") {
    const link = life.links[point.link];
    const from = life.lanes[link?.from ?? -1]?.gene;
    const to = life.lanes[link?.to ?? -1]?.gene;
    if (!link || from === undefined || to === undefined) return NO_NOTE;
    return { title: linkTitle(link), lines: [linkSentence({ ...link, from, to }, life.asked)] };
  }
  const lane = point.type === "added" ? undefined : life.lanes[point.lane];
  if (!lane || point.type === "added") return NO_NOTE;
  if (point.type === "node") {
    const { side, release } = point;
    const link = life.links.find(
      (one) =>
        one.kind === "recorded" &&
        Math.max(one.left, one.entered) === release &&
        life.lanes[(side === "split") === one.entered > one.left ? one.from : one.to] === lane,
    );
    const [from, to] = [life.lanes[link?.from ?? -1]?.gene, life.lanes[link?.to ?? -1]?.gene];
    if (!link || from === undefined || to === undefined) return NO_NOTE;
    return {
      title: side === "split" ? "A split" : "A merge",
      lines: [linkSentence({ ...link, from, to }, life.asked)],
    };
  }
  const note =
    point.type === "read"
      ? readNote(life, lane)
      : point.type === "lane"
        ? laneNote(lane)
        : point.type === "name"
          ? runNote(lane, point.run)
          : endNote(life, lane);
  return { ...note, lines: note.lines.filter(Boolean) };
}

/** The name of an answer's mark: the target as the headline of the answer writes it. */
export function endName(lane: LifeLane): string {
  return lane.aside?.target ?? lane.ends.map((e) => e.target).join(", ");
}
