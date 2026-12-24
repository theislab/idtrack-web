// The Key of a life (DESIGN.md, "The life line"): the marks of the drawing by name, in one order on every figure, a mark
// the drawing does not hold left out. Its swatches are the drawing's own marks. The page shows it (KeySwatches.tsx), and
// a saved picture carries it (picture.ts). Pure.
import { signMarks } from "./sign";
import { KEY_ORDER, type KeyEntry, type LifeMark, type Role } from "./marks";
import { band, line, MIDDLE, notched, step, strip, upright, WIDE, type KeyLine } from "./swatches";

interface Entry {
  swatch: LifeMark[];
  text: string;
  /** What a caption calls the mark (swatches.ts, `KeyLine`). */
  called?: string;
}

/** The square a path ends in. */
const square = (role: "end" | "aside-end", x: number, size: number): LifeMark => ({
  type: "rect",
  role,
  x: x - size / 2,
  y: MIDDLE - size / 2,
  width: size,
  height: size,
});
/** The circle an identifier is read at. */
const circle = (x: number, r = 4): LifeMark => ({ type: "circle", role: "read", cx: x, cy: MIDDLE, r });

const ENTRIES: Record<Exclude<KeyEntry, "link" | "path" | "event">, Entry> = {
  // What a name is of its gene is told by its form, and whose name it is by its ink: one rule on every plate.
  asked: {
    swatch: [band("asked-band"), upright("asked-post", 1)],
    text: "the identifier asked, as the gene\u2019s symbol",
    called: "green band",
  },
  "asked-strip": {
    swatch: [strip("asked-strip")],
    text: "the identifier asked, as a name or an ID, not the symbol",
    called: "green strip",
  },
  "asked-line": {
    swatch: [line("asked-line")],
    text: "the identifier asked, only as a synonym",
    called: "thin green line",
  },
  "asked-id": {
    swatch: [{ type: "text", role: "asked-id", x: 1, y: 12.5, text: "ID", anchor: "start" }],
    text: "the gene ID asked",
  },
  name: {
    swatch: [band("name-band"), upright("name-post", 1)],
    text: "a symbol of the gene",
    called: "grey band",
  },
  "name-second": {
    swatch: [band("name-band"), strip("name-second", 11, WIDE / 3, WIDE / 3)],
    text: "a second symbol, at the same releases",
    called: "short grey strip at the foot of a band",
  },
  "name-strip": {
    swatch: [strip("name-strip")],
    text: "another name or ID of the gene, not the symbol",
    called: "grey strip",
  },
  "name-line": {
    swatch: [line("name-line")],
    text: "only a synonym of the gene",
    called: "thin grey line",
  },
  renamed: {
    swatch: [line("path"), { type: "line", role: "renamed", x1: WIDE / 2, x2: WIDE / 2, y1: 2, y2: 14 }],
    text: "the gene takes another symbol",
    called: "stroke across the blue line",
  },
  gene: { swatch: [line("gene")], text: "a gene ID, where Ensembl lists it" },
  aside: { swatch: [square("aside-end", WIDE / 2, 8)], text: "a candidate not taken" },
  none: { swatch: [square("aside-end", WIDE / 2, 8)], text: "a gene with no entry in the database asked" },
  version: { swatch: notched("gene"), text: "a new version" },
  more: { swatch: signMarks(WIDE / 2, MIDDLE), text: "a press opens more" },
  assembly: { swatch: [upright("assembly", WIDE / 2)], text: "another assembly" },
};

/** The Key's line for what was followed, from the circle it is read in to the square it is answered in, each under the
 *  line of its release; where nothing was followed, for these alone. */
function pathEntry(roles: ReadonlySet<Role>): Entry {
  const [read, end] = [roles.has("read"), roles.has("end")];
  const path = (["path", "path-transcripts", "path-inferred"] as const).find((role) => roles.has(role));
  const post = (x: number): LifeMark => ({ type: "line", role: "post", x1: x, x2: x, y1: 0, y2: MIDDLE });
  const [first, last, middle] = [6, WIDE - 6, WIDE / 2];
  if (path)
    return {
      swatch: [
        line(path, read ? first : 1, end ? last : WIDE - 1),
        ...(read ? [post(first), circle(first)] : []),
        ...(end ? [post(last), square("end", last, 8)] : []),
      ],
      text: `what IDTrack followed${read ? ", from where it is read" : ""}${end ? " to the answer" : ""}`,
    };
  return {
    swatch: [
      upright("post", middle),
      ...(end ? [square("end", middle, 10)] : []),
      ...(read ? [circle(middle, end ? 2.75 : 4)] : []),
    ],
    text:
      end && read
        ? "where it is read and answered"
        : read
          ? "where it is read"
          : end
            ? "the answer"
            : "the release asked",
  };
}

/** The Key's line for the events: a dot, and a plus where not all of the event is drawn. */
function eventEntry(roles: ReadonlySet<Role>): Entry {
  if (!roles.has("event-open"))
    return {
      swatch: [{ type: "circle", role: "event", cx: WIDE / 2, cy: MIDDLE, r: 4.5 }],
      text: "a split or a merge",
      called: "orange dot",
    };
  const more = (cx: number): LifeMark[] => [
    { type: "circle", role: "event-open", cx, cy: MIDDLE, r: 5 },
    { type: "line", role: "event-more", x1: cx - 2.5, x2: cx + 2.5, y1: MIDDLE, y2: MIDDLE },
    { type: "line", role: "event-more", x1: cx, x2: cx, y1: MIDDLE - 2.5, y2: MIDDLE + 2.5 },
  ];
  return roles.has("event")
    ? {
        swatch: [{ type: "circle", role: "event", cx: WIDE / 4, cy: MIDDLE, r: 4.5 }, ...more((3 * WIDE) / 4)],
        text: "a split or a merge, a plus where not all of it is drawn",
        called: "orange dot",
      }
    : {
        swatch: more(WIDE / 2),
        text: "a split or a merge with gene IDs that are not drawn",
        called: "orange ring with a plus",
      };
}

/** The links of the drawing by name, each stroke as the documentation calls it. */
const LINKS: readonly (Pick<Entry, "text" | "called"> & { role: Role })[] = [
  { role: "record", text: "recorded link", called: "grey line from ID to ID" },
  { role: "path", text: "recorded link", called: "heavy blue line" },
  { role: "path-transcripts", text: "successor by transcripts", called: "dashed blue line" },
  { role: "path-inferred", text: "inferred link", called: "dotted blue line" },
];

const lineOf = (entry: KeyEntry, { swatch, text, called }: Entry, key: string = entry): KeyLine => ({
  key,
  lights: entry,
  marks: swatch,
  text,
  called,
});

/** The Key's line for the assemblies' names and hairlines, on a figure that draws no life. */
export const ASSEMBLY_LINE = lineOf("assembly", ENTRIES.assembly);

/** The Key's lines for a drawing's marks; `said`: what a mark says on this drawing, where that is more. */
export function lifeKeyOf(
  marks: readonly LifeMark[],
  said: Partial<Record<Exclude<KeyEntry, "link">, string>> = {},
): KeyLine[] {
  const held = new Set(marks.flatMap((m) => m.entry ?? []));
  const links = new Set(marks.filter((m) => m.entry?.includes("link")).map((m) => m.role));
  const roles = new Set(marks.map((mark) => mark.role));
  const entryOf = (entry: Exclude<KeyEntry, "link">): Entry =>
    entry === "path" ? pathEntry(roles) : entry === "event" ? eventEntry(roles) : ENTRIES[entry];
  return KEY_ORDER.filter((entry) => held.has(entry)).flatMap((entry): KeyLine[] => {
    if (entry === "link")
      return LINKS.filter(({ role }) => links.has(role)).map(({ role, ...said }) =>
        lineOf(
          entry,
          { swatch: [role === "path" || role === "record" ? step(role) : line(role)], ...said },
          `link ${role}`,
        ),
      );
    const one = entryOf(entry);
    return [lineOf(entry, { ...one, text: said[entry] ?? one.text })];
  });
}

/** The sentence of a caption that names the marks of a picture, each in the words its Key has for it; empty where the
 *  picture has none of them. */
export function captionOf(key: readonly KeyLine[]): string {
  const said = key.flatMap(({ called, text }) => (called === undefined ? [] : [`${called}, ${text}`])).join("; ");
  return said && `${said.charAt(0).toUpperCase()}${said.slice(1)}.`;
}
