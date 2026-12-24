// The rows of two lists joined (DESIGN.md, "Several lists"): each gene on its line, or on a few where one of the lists names
// it more than once, drawn by lib/join/layout.ts and opened by a press anywhere on the line, to how its two identifiers
// belong together and the lives of both. The pairs whose identifiers are equal stand on one line from a dozen on, and
// what is in one list alone under the plate; both open to the identifiers, each a link to its answer.
import { memo, useId, useMemo, type ReactNode } from "react";
import { convertHref } from "../../lib/convertParameters";
import { takeoverOf, type Alone, type Banks, type Bridge, type BridgeRow, type Knot } from "../../lib/join/bridge";
import { layoutFold, layoutKnot, type BridgeLine, type Kinds, type KnotLayout } from "../../lib/join/layout";
import { LIST, type Exact, type JoinFeature, type JoinPair } from "../../lib/join/pairs";
import { alsoWords } from "../../lib/list/words";
import { alsoSaid, cautionsOf, equalWords, moreWords, pairWords } from "../../lib/join/words";
import type { LifeMark } from "../../lib/life/marks";
import { groupedInteger } from "../../lib/numbers";
import type { RuleFrame } from "../figure/ReleaseRule";
import { LifeMarks } from "../life/LifeMarks";
import { Swatch } from "../life/KeySwatches";
import { line, MIDDLE, WIDE } from "../../lib/life/swatches";
import { Link } from "../ui";
import { FoldChevron } from "../v2/fold";
import { Edges } from "./Edges";
import { under } from "./formParts";
import { Lives } from "./Lives";
import { parametersOf, type Setting } from "./setting";
import { useOpenRows, type OpenRows } from "./useOpenRows";

export function BridgeRows({
  bridge: { knots, folded, more },
  banks,
  kinds,
  exact,
  setting,
  frame,
}: {
  bridge: Bridge;
  banks: Banks;
  kinds: Kinds;
  exact: Exact | null;
  setting: Setting;
  frame: RuleFrame;
}) {
  const rows = useOpenRows();
  return (
    <ol className="bridge__knots" data-under={under(frame)}>
      {knots.map((knot) => (
        <KnotRows key={knot.key} knot={knot} banks={banks} kinds={kinds} setting={setting} frame={frame} rows={rows} />
      ))}
      {more ? <li className="bridge__more">{moreWords(more)}</li> : null}
      {folded.length ? (
        <FoldedRow folded={folded} banks={banks} exact={exact} setting={setting} frame={frame} rows={rows} />
      ) : null}
    </ol>
  );
}

/** The lines of a knot and the names at their ends: two drawings, because the lines grow over once and the names stand
 *  from the first moment. The releases that a list fits are washed over both. */
function Drawn({
  layout: { height, marks, texts },
  banks,
  frame,
}: {
  layout: KnotLayout;
  banks: Banks;
  frame: RuleFrame;
}) {
  const { width } = frame;
  return (
    <>
      <svg className="bridge-knot__lines" width={width} height={height} aria-hidden="true">
        <LifeMarks marks={marks} />
      </svg>
      <svg className="bridge-knot__texts" width={width} height={height} aria-hidden="true">
        <LifeMarks marks={texts} />
        <Edges banks={banks} frame={frame} height={height} />
      </svg>
    </>
  );
}

/** The middle of the sign that a line opens, over the base of the words it stands beside. */
const SIGN_OVER = 8;

/** What a finger needs, px. */
const FINGER = 44;

/** One line of the plate, all of it a press; what it says in words is its name. */
function Line({
  line: { top, height, base, reach },
  words,
  open,
  body,
  onPress,
}: {
  line: Pick<BridgeLine, "top" | "height" | "base"> & Partial<Pick<BridgeLine, "reach">>;
  words: string;
  open: boolean;
  body: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="bridge-line"
      style={{ top, height, ...(base === null ? {} : { alignItems: "flex-start", paddingTop: base - SIGN_OVER }) }}
      aria-expanded={open}
      aria-controls={open ? body : undefined}
      aria-label={words}
      onClick={onPress}
    >
      <FoldChevron />
      {reach ? (
        // Its line and its cross lie over other lines, and are pressed as its own.
        <svg className="bridge-line__reach" aria-hidden="true">
          <g transform={`translate(0 ${String(-top)})`}>
            {reach.band.map((d) => (
              <path key={d} d={d} />
            ))}
            {reach.cross ? <circle cx={reach.cross.x} cy={reach.cross.y} r={FINGER / 2} /> : null}
          </g>
        </svg>
      ) : null}
    </button>
  );
}

/** The pairs of a line that are said one by one. */
const SAID = 3;

const inList = (f: JoinFeature) =>
  `${f.query} in ${LIST[f.side]}${f.rows.length > 1 ? `, ${groupedInteger(f.rows.length)} times` : ""}`;

const KnotRows = memo(function KnotRows({
  knot,
  banks,
  kinds,
  setting,
  frame,
  rows: { open, toggle },
}: {
  knot: Knot;
  banks: Banks;
  kinds: Kinds;
  setting: Setting;
  frame: RuleFrame;
  rows: OpenRows;
}) {
  const id = useId();
  const layout = useMemo(() => layoutKnot(knot, banks, kinds, frame), [knot, banks, kinds, frame]);
  const to = setting.summary.to_release;
  /** The pairs a line stands for: of a row, those of its identifier in the earlier list or, where that stands on another
   *  line, in the later. */
  const pairsOf = (of: BridgeLine["of"]): readonly JoinPair[] => {
    if ("across" in of) return [of.across];
    const own = knot.partners.get((of.left ?? of.right)?.key ?? "") ?? [];
    // The one drawn level is said first.
    const level = own.filter((p) => p[banks.right].key === of.right?.key);
    return [...level, ...own.filter((p) => !level.includes(p))];
  };
  /** `opened`: the lives under the words say more of the other genes of a name. */
  const wordsOf = (of: BridgeLine["of"], opened = false): string[] => {
    const pairs = pairsOf(of);
    const own = "across" in of ? [of.across.a, of.across.b] : featuresOfRow(of);
    return [
      ...(pairs.length
        ? [
            ...pairs.slice(0, SAID).map((pair) => pairWords(pair, takeoverOf(pair), to)),
            ...(pairs.length > SAID ? [`It pairs with ${groupedInteger(pairs.length - SAID)} more.`] : []),
          ]
        : own.map((f) => `${inList(f)} has no partner of its gene.`)),
      ...cautionsOf(own).map((caution) => `${caution.charAt(0).toUpperCase()}${caution.slice(1)}.`),
      ...(opened ? [] : alsoSaid(own)).map((said) => `${said}.`),
    ];
  };
  const shown = layout.lines.find((one) => open.has(one.key));
  return (
    <li className="bridge-knot" style={{ containIntrinsicBlockSize: `auto ${String(layout.height)}px` }}>
      <div className="bridge-knot__drawing" style={{ height: layout.height }}>
        {layout.lines.map((one) => (
          <Line
            key={one.key}
            line={one}
            words={wordsOf(one.of).join(" ")}
            open={shown === one}
            body={`${id}-body`}
            onPress={() => {
              toggle(one.key, shown?.key);
            }}
          />
        ))}
        <Drawn layout={layout} banks={banks} frame={frame} />
      </div>
      {shown ? (
        <div className="bridge-knot__body" id={`${id}-body`}>
          <p className="bridge-knot__words">{wordsOf(shown.of, true).join(" ")}</p>
          <Lives
            features={
              "across" in shown.of
                ? [shown.of.across[banks.left], shown.of.across[banks.right]]
                : featuresOfRow(shown.of)
            }
            setting={setting}
          />
        </div>
      ) : null}
    </li>
  );
});

const featuresOfRow = ({ left, right }: BridgeRow): JoinFeature[] => [left, right].filter((f) => f !== null);

/** The line of the equal pairs, as the address names it. */
const FOLDED = "equal";

function FoldedRow({
  folded,
  banks,
  exact,
  setting,
  frame,
  rows,
}: {
  folded: readonly JoinPair[];
  banks: Banks;
  exact: Exact | null;
  setting: Setting;
  frame: RuleFrame;
  rows: OpenRows;
}) {
  const id = useId();
  const open = rows.open.has(FOLDED);
  const words = equalWords(folded.length, exact);
  const layout = useMemo(() => layoutFold(words, frame), [words, frame]);
  return (
    <li className="bridge-knot">
      <div className="bridge-knot__drawing" style={{ height: layout.height }}>
        <Line
          line={{ top: 0, height: layout.height, base: layout.base }}
          words={`${words.left}, equal ${words.right}`}
          open={open}
          body={`${id}-body`}
          onPress={() => {
            rows.toggle(FOLDED);
          }}
        />
        <Drawn layout={layout} banks={banks} frame={frame} />
      </div>
      {open ? (
        <div className="bridge-knot__body" id={`${id}-body`}>
          <Names features={folded.map((pair) => pair[banks.left])} setting={setting} />
        </div>
      ) : null}
    </li>
  );
}

/** The most names written side by side: a longer list is read in the file. */
const NAMES = 500;

/** Identifiers side by side, each a link to its answer as the join read it. */
function Names({ features, setting }: { features: readonly JoinFeature[]; setting: Setting }) {
  const more = features.length - NAMES;
  return (
    <ul className="bridge-names">
      {features.slice(0, NAMES).map((f) => (
        <li key={f.key}>
          <Link to={convertHref(setting.description.organism, parametersOf(f, setting))}>
            <bdi className="mono">{f.query}</bdi>
          </Link>
          {f.rows.length > 1 ? <span className="bridge-names__times"> ×{groupedInteger(f.rows.length)}</span> : null}
          {f.also ? <span className="bridge-names__also"> {alsoWords(f)}</span> : null}
        </li>
      ))}
      {more > 0 ? <li>and {groupedInteger(more)} more in the file of pairs</li> : null}
    </ul>
  );
}

/** A line that begins at its list and does not arrive; of an identifier without a gene, no line at all. */
const STUB: LifeMark[] = [line("gene", 1, WIDE / 2)];
const NO_GENE: LifeMark[] = [{ type: "circle", role: "aside-end", cx: 6, cy: MIDDLE, r: 4 }];

/** What stands in one list alone, in parts by why it does. */
export function AlonePart({ alone: { parts }, setting }: { alone: Alone; setting: Setting }): ReactNode {
  return parts.map(({ words, found, features }) => (
    <div key={words} className="bridge-alone">
      <p className="bridge-alone__why">
        <Swatch marks={found ? STUB : NO_GENE} />
        {words}
        {parts.length > 1 ? <span className="bridge-alone__count"> {groupedInteger(features.length)}</span> : null}
      </p>
      <Names features={features} setting={setting} />
    </div>
  ));
}
