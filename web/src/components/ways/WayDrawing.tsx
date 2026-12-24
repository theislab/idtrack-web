// The drawing of each way of working (DESIGN.md, "The six ways of working"), the same wherever the way is offered: on the keys of
// Convert and Explore, in the masthead's sheet, on a phone, and in the home's rows.
//
//   <WayDrawing way="list" />              fills its box, whatever its width and height; nothing is measured, so it is
//                                          drawn in the page the build sends, and never moves
//   <WayDrawing way="list" at={84} />      as it stands at a release: what is read there, and what follows from it
//   <WayDrawing way="list" rich at={84} /> more rows and larger words, for a row of its own (`HEIGHT.rich`)
//   words={false}                          without words; under 160 px of width they leave by themselves
//
// All six stand on one scale of releases over the whole width of the box (`beginOf`, `middleOf`, `endOf` of
// lib/ways/drawn.ts, as shares of it), so a post at `middleOf(release)` crosses six drawings under each other at one
// release. Each is drawn for a height (`HEIGHT`, there too) at which its rows fall on whole pixels; at half of it they
// still do, the list with every second name.
// The words need the ground they stand on: `--way-ground` (else the paper). It is hidden from a screen reader: what it
// says stands beside it in words, whose counts are in lib/ways/drawn.ts.
import type { ReactNode } from "react";
import {
  beginOf,
  calledAt,
  DRAWN,
  endOf,
  HEIGHT,
  inUseAt,
  LAST,
  LIST_NAMED,
  listRows,
  middleOf,
  pairRows,
  spread,
  wordAt,
  type DrawnGene,
  type Way,
} from "../../lib/ways/drawn";
import { marksFor, pct } from "./marks";
import "../../styles/way-drawing.css";

interface Drawing {
  /** The release it stands at, or null: as its example is. */
  at: number | null;
  rich: boolean;
}

/** One identifier: the gene under its names, read at a release and followed to the last. */
function One({ at, rich }: Drawing) {
  const { read, names } = DRAWN.one;
  const release = at ?? read;
  const asked = calledAt(DRAWN.one, release);
  const [top, high, line, base] = rich ? [4, 50, 65, 39] : [6, 40, 55, 32];
  const m = marksFor(rich ? HEIGHT.rich.one : HEIGHT.key);
  return (
    <>
      {names.map(([name, from, to]) => {
        const own = name === asked;
        const look = own ? "asked" : to === LAST ? "now" : "then";
        return [
          m.band(name, beginOf(from), endOf(to), top, high, own ? "band-asked" : "band"),
          m.upright(`${name}-edge`, beginOf(from), top, top + high, own ? "edge-asked" : "edge"),
          m.say(`${name}-name`, name, [beginOf(from), rich ? 9 : 8, base], `wd-name wd-name--${look}`),
        ];
      })}
      {m.along("before", 0, middleOf(release), line, "gene")}
      {m.along("after", middleOf(release), middleOf(LAST), line, "path")}
      {m.answer("answer", middleOf(LAST), line)}
      {m.read("read", middleOf(release), line)}
    </>
  );
}

/** A list: its names as bars over the releases that have them, the window in which it was written, and the way on from
 *  the end of each to today. */
function List({ at, rich }: Drawing) {
  const { written, years } = DRAWN.list;
  const rows = rich ? LIST_NAMED : listRows(12);
  const [head, pitch, bar] = rich ? [24, 13, 11] : [16, 4, 3];
  const height = rich ? HEIGHT.rich.list : HEIGHT.key;
  const m = marksFor(height);
  const [from, to] = [beginOf(written[0]), endOf(written[1])];
  return (
    <>
      {rows.map((row, i) => {
        const [id, found, now] = row;
        const top = head + i * pitch;
        const last = found.at(-1)?.[1] ?? LAST;
        const used = at === null || inUseAt(row, at);
        const middle = top + bar / 2;
        const beside = Math.max(endOf(last), to);
        const word = rich ? wordAt(row) : null;
        return (
          <g key={id} className={!rich && i % 2 ? "wd-row-between" : undefined}>
            {found.map(([a, b]) => m.band(String(a), beginOf(a), endOf(b), top, bar, used ? "bar-used" : "bar"))}
            {last < LAST ? m.along("on", endOf(last), 1, middle, rich ? "on" : "on-thin") : null}
            {word !== null ? m.say("id", id, [word, 6, top + 9], `wd-id${used ? " wd-id--used" : ""}`) : null}
            {rich && now !== null && last < LAST && beside < 0.88
              ? [m.ground("now", now, [beside, 9, middle]), m.say("now", now, [beside, 9, top + 9], "wd-id wd-id--now")]
              : null}
          </g>
        );
      })}
      {m.band("window", from, to, head - 2, height - head + 2, "window")}
      {m.upright("from", from, head - 2, height, "post")}
      {m.upright("to", to, head - 2, height, "post")}
      {m.along("over", from, to, head - 2, "post")}
      {m.say("years", `${String(years[0])} to ${String(years[1])}`, [from, 0, rich ? 16 : 10], "wd-years")}
    </>
  );
}

/** The releases at which a gene stops being called what it is at `release`. */
const renamedAfter = (gene: DrawnGene, release: number) =>
  gene.names.find(([, from, to]) => from <= release && release <= to)?.[2] ?? release;

/** Two lists: the same genes as a list of a release names them and as they are named today, each on its line; grey while
 *  equal names still pair the two ends, blue from where only the history does. A pair that equal names make of two genes
 *  is crossed out. Without a release in hand the lines run over the whole box, from the release of the earlier list. */
function Two({ at, rich }: Drawing) {
  const release = at ?? DRAWN.two.read[0];
  const height = rich ? HEIGHT.rich.two : HEIGHT.key;
  const rows = pairRows(rich ? 8 : 4).map((gene, i) => ({
    gene,
    line: rich ? 9 + i * 16 - (i ? 0 : 3) : ([8, 26, 42, 58][i] ?? 0),
    then: calledAt(gene, release),
    now: calledAt(gene, LAST),
  }));
  const m = marksFor(height);
  const start = at === null ? middleOf(release) : 0;
  const place = (share: number) => (share - start) / (1 - start);
  const [from, to] = [place(middleOf(release)), at === null ? 1 : middleOf(LAST)];
  // Before the post where there is room for the longest name, else on the line itself.
  const before = at === null || from > 0.2;
  const both = to - from > 0.12;
  return (
    <>
      {rows.flatMap(({ gene, line, then, now }) => {
        if (then === null || release === LAST) return [];
        const change = place(endOf(Math.min(LAST, renamedAfter(gene, release))));
        return then === now
          ? [m.along(gene.gene, from, to, line, "gene")]
          : [
              m.along(gene.gene, from, change, line, "gene"),
              m.along(`${gene.gene}-on`, change, to, line, "path"),
              m.upright(`${gene.gene}-tick`, change, line - 4.5, line + 4.5, "tick"),
            ];
      })}
      {rows.flatMap((one) =>
        rows
          .filter((other) => other !== one && other.now !== null && other.now === one.then)
          .flatMap((other) => [
            <line
              key={`${one.gene.gene}-wrong`}
              className="wd-wrong"
              x1={pct(from)}
              x2={pct(to)}
              y1={m.y(one.line)}
              y2={m.y(other.line)}
            />,
            m.sign(
              `${one.gene.gene}-cross`,
              (from + to) / 2,
              (one.line + other.line) / 2,
              <path className="wd-cross" d="M-4.5-4.5l9 9m0-9l-9 9" />,
            ),
          ]),
      )}
      {m.upright("then", from, 0, height, "post")}
      {rows.flatMap(({ gene, line, then, now }) => {
        const look = `wd-id${then === now ? "" : " wd-id--now"}`;
        const [left, right] = [`${gene.gene}-then`, `${gene.gene}-now`];
        return [
          then === null || before ? null : m.ground(left, then, [from, 7, line]),
          then === null ? null : m.say(left, then, [from, before ? -8 : 7, line + 4], look, before),
          now === null || !both
            ? null
            : [m.ground(right, now, [1, 0, line], true), m.say(right, now, [1, 0, line + 4], look, true)],
        ];
      })}
    </>
  );
}

/** A gene or name: each gene the name has stood for, under the name while it did and under its other symbols. */
function Name({ at, rich }: Drawing) {
  const { name, genes } = DRAWN.name;
  const [pitch, high, base] = rich ? [48, 30, 21] : [32, 22, 16];
  const height = rich ? HEIGHT.rich.name : HEIGHT.key;
  const m = marksFor(height);
  return genes.map(({ gene, active, asked, others, now }, i) => {
    const top = i * pitch + (rich ? 3 : 2);
    const line = top + high + (rich ? 7 : 4);
    const band = (word: string, from: number, to: number, own: boolean) => [
      m.band(`${gene}-${String(from)}`, beginOf(from), endOf(to), top, high, own ? "band-asked" : "band"),
      m.upright(`${gene}-${String(from)}-edge`, beginOf(from), top, top + high, own ? "edge-asked" : "edge"),
      // A name of a few releases has no room for its word.
      to - from > 12
        ? m.say(
            `${gene}-${String(from)}-name`,
            word,
            [beginOf(from), rich ? 8 : 7, top + base],
            `wd-word wd-word--${own ? "asked" : word === now ? "now" : "then"}`,
          )
        : null,
    ];
    return [
      ...others.flatMap(([word, from, to]) => band(word, from, to, false)),
      ...asked.flatMap(([from, to]) => band(name, from, to, true)),
      ...active.map(([from, to]) => m.along(`${gene}-${String(from)}-line`, beginOf(from), endOf(to), line, "gene")),
      rich
        ? m.say(
            `${gene}-id`,
            gene,
            [1, -8, top + base - 1],
            // On the ground of the name asked, or on another's.
            `wd-id wd-id--gene${asked.some(([, to]) => to === LAST) ? " wd-id--on-asked" : ""}`,
            true,
          )
        : null,
      at !== null && asked.some(([from, to]) => from <= at && at <= to)
        ? m.read(`${gene}-read`, middleOf(at), line)
        : null,
    ];
  });
}

const { listed, gone, edges } = DRAWN.organism;
/** The gene IDs an organism's sheet is high, and what one of them is in its units: tenths of a pixel of the larger
 *  drawing, since a finer step is not seen and only makes the page heavier. */
const ALL = Math.max(...listed) + Math.max(...gone);
const TENTHS = (HEIGHT.rich.organism - 4) * 10;
const units = (ids: number) => Math.round((ids / ALL) * TENTHS);

/** A height at every release as the edge of a stair, on a sheet as wide as the releases are many. */
function stair(from: number, heights: readonly number[], close?: number): string {
  let d = "";
  let last: number | null = null;
  heights.forEach((height, i) => {
    const y = units(height);
    if (last === null) d += `M${String(from + i)} ${String(y)}`;
    else if (y !== last) d += `H${String(from + i)}V${String(y)}`;
    last = y;
  });
  d += `H${String(from + heights.length)}`;
  return close === undefined ? d : `${d}V${String(units(close))}H${String(from)}Z`;
}

const GROUND = Math.max(...listed);
const SHEET = `0 0 ${String(listed.length)} ${String(TENTHS)}`;
const over = (heights: readonly number[]) => heights.map((n) => GROUND - n);
const under = (heights: readonly number[]) => heights.map((n) => GROUND + n);
const goneOf = ({ created, listed: held }: (typeof edges)[number]) => held.map((n) => created - n);
/** The layers of an organism's gene IDs, drawn once: nothing in them depends on the release in hand. */
const edgesOf = (some: typeof edges) =>
  some.map((edge) => stair(edge.from, over(edge.listed)) + stair(edge.from, under(goneOf(edge)))).join("");
const LAYERS = {
  first: edges
    .slice(0, 1)
    .map((edge) => stair(0, over(edge.listed), GROUND) + stair(0, under(goneOf(edge)), GROUND))
    .join(""),
  edges: edgesOf(edges),
  few: edgesOf(spread(edges, 9).slice(0, -1)),
  outer: stair(0, over(listed)) + stair(0, under(gone)),
};

/** An organism: every gene ID, layer on layer by the release that listed it first, over the line while it is listed and
 *  under it once it is retired. */
function Organism({ at, rich }: Drawing) {
  const height = rich ? HEIGHT.rich.organism : HEIGHT.key;
  const [top, high] = [2, height - 4];
  const m = marksFor(height);
  const px = (ids: number) => top + (ids / ALL) * high;
  const place = at === null ? null : at - (DRAWN.releases[0] ?? 0);
  return (
    <>
      <svg x="0" y={m.y(top)} width="100%" height={m.y(high)} viewBox={SHEET} preserveAspectRatio="none">
        <path className="wd-first" d={LAYERS.first} />
        <path className="wd-layers" d={rich ? LAYERS.edges : LAYERS.few} />
        <path className="wd-outer" d={LAYERS.outer} />
      </svg>
      {m.along("ground", 0, 1, px(GROUND), "post")}
      {at === null || place === null
        ? null
        : [GROUND - (listed[place] ?? 0), GROUND + (gone[place] ?? 0)].map((ids, i) =>
            m.sign(String(i), middleOf(at), px(ids), <circle className="wd-count" r="3.5" />),
          )}
    </>
  );
}

/** How IDs change: a gene ID that split, and the genes it became, to the release in hand; what comes after is fainter. */
function Change({ at, rich }: Drawing) {
  const [own, ...into] = DRAWN.change.ids;
  const release = at ?? LAST;
  const height = rich ? HEIGHT.rich.change : HEIGHT.key;
  const m = marksFor(height);
  if (!own) return null;
  const pitch = height / into.length;
  const [high, base, under] = rich ? [36, 27, 7] : [22, 17, 4];
  const top = (i: number) => i * pitch + 2;
  const line = (i: number) => top(i) + high + under;
  const root = (line(0) + line(into.length - 1)) / 2;
  const turn = endOf(own.to);
  const parted = release > own.to;
  const look = parted ? "path" : "gene";
  const until = parted ? middleOf(release) : 1;
  const year = DRAWN.dates[own.to + 1 - (DRAWN.releases[0] ?? 0)]?.[0];
  return (
    <>
      {into.map(({ gene, name }, i) => [
        m.band(`${gene}-band`, turn, 1, top(i), high, "band"),
        until < middleOf(LAST) ? m.along(`${gene}-later`, until, 1, line(i), "gene") : null,
        m.along(`${gene}-line`, turn, until, line(i), look),
        name === null
          ? null
          : m.say(`${gene}-name`, name, [turn, 9, top(i) + base], `wd-name wd-name--${parted ? "now" : "then"}`),
      ])}
      {/* The strokes of the lines meet at their corners. */}
      {m.upright("fork", turn, line(0) - 1.5, line(into.length - 1) + 1.5, look)}
      {parted ? null : m.along("own-later", middleOf(release), turn, root, "gene")}
      {m.along("own", middleOf(own.from), parted ? turn : middleOf(release), root, "path")}
      <circle
        className={parted ? "wd-event" : "wd-event wd-event--later"}
        cx={pct(turn)}
        cy={m.y(root)}
        r={rich ? 5.5 : 4.5}
      />
      {rich && year !== undefined
        ? m.say("year", `split in ${String(year)}`, [turn, -12, root + 20], "wd-said", true)
        : null}
      {parted
        ? into.map(({ gene }, i) => m.answer(`${gene}-answer`, middleOf(release), line(i)))
        : m.answer("answer", middleOf(release), root)}
      {m.read("read", middleOf(own.from), root)}
      {m.say("asked", own.gene, [0, 0, root - (rich ? 11 : 9)], "wd-id wd-id--asked")}
    </>
  );
}

const DRAWINGS: Record<Way, (drawing: Drawing) => ReactNode> = {
  one: One,
  list: List,
  two: Two,
  name: Name,
  organism: Organism,
  change: Change,
};

export function WayDrawing({
  way,
  at = null,
  rich = false,
  words = true,
}: {
  way: Way;
  at?: number | null;
  rich?: boolean;
  words?: boolean;
}) {
  const Drawn = DRAWINGS[way];
  return (
    <span className="way-drawing" data-rich={rich || undefined} data-words={words ? undefined : "none"}>
      <svg
        className={way === "two" && at === null ? "way-drawing__svg wd-pairs" : "way-drawing__svg"}
        aria-hidden="true"
        focusable="false"
      >
        <Drawn at={at} rich={rich} />
      </svg>
    </span>
  );
}
