// What stands under Convert's form before a question (DESIGN.md, "The Convert page"): the form's *Written at* once more, as
// a dial of releases that sets it and follows it; on its scale the example, a gene ID that was replaced, with its way as
// the dial stands; what the other databases hold for its answer; and, to try, three identifiers of other kinds
// and the two hard cases, an ID that split and a name with no gene today.
import { useMemo, useRef } from "react";
import type { GraphDescription } from "../../api/types";
import { convertHref } from "../../lib/convertParameters";
import { parametersOf, type ConvertExample as Shown } from "../../lib/examples";
import { lifeOfAnswer } from "../../lib/life/model";
import { useRecordedAnswers } from "../../lib/recordedAnswers";
import { dateOf, type ReleaseDates } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import type { Written } from "../../lib/writtenAt";
import { readAt, replacedOf, scaleOf, type Replaced, type Row } from "../../lib/ways/replaced";
import { Link, Mono } from "../ui";
import { Dial } from "./Dial";
import { marksFor } from "./marks";
import "../../styles/way-drawing.css";

/** The height it is drawn for (styles/convert.css holds its box to it), and the rows in it (px). */
const HIGH = 160;
const BAND = 38;
const BASE = 28;
const OWN = { top: 12, line: 60 } as const;
const NEXT = { top: 86, line: 134 } as const;

export function ConvertExample({
  shown: { example, beside, toTry },
  description,
  written: { written, words },
  onTurn,
}: {
  shown: Shown;
  description: GraphDescription;
  /** The form's *Written at*, and the words it says it with. */
  written: { written: Written; words: string };
  onTurn: (release: number) => void;
}) {
  const plate = useRef<HTMLDivElement>(null);
  const { dates } = useReleaseDates();
  const { answers } = useRecordedAnswers(description);
  const replaced = useMemo(() => {
    const answer = answers?.[example.key];
    const life = answer ? lifeOfAnswer(answer) : null;
    return life ? replacedOf(life) : null;
  }, [answers, example]);
  const { organism, releases } = description;
  const assemblies = useMemo(
    () =>
      description.assemblies
        .flatMap(({ name, serves }) => (name === null ? [] : [[name, Math.min(...serves)] as const]))
        .sort(([, a], [, b]) => a - b),
    [description],
  );
  const value = written.kind === "release" ? written.release : null;
  // One release is the knob's; of a range it stands dashed at the last, and where nothing is known at the example's own.
  const last = written.kind === "range" ? releases.findLast((one) => one <= written.last) : undefined;
  const rest = last ?? example.from_release ?? releases[0] ?? 0;
  const release = value ?? rest;
  const read = replaced ? readAt(replaced.own.active, release) : release;
  return (
    <section className="convert-example" aria-label="An example">
      <div ref={plate}>
        <Dial
          releases={releases}
          dateOf={(one) => dateOf(dates, one)}
          assemblies={assemblies}
          value={value}
          rest={rest}
          idle={
            <>
              {words}
              {written.kind === "unknown" ? <span className="convert-example__invite">: turn to its year</span> : null}
            </>
          }
          label="Written at"
          onTurn={onTurn}
          plate={plate}
          aside="Written at"
        />
        <div className="convert-example__row">
          <p className="convert-example__words convert-example__words--way">
            <span>The example turns with it</span>{" "}
            <Link to={convertHref(organism, { ...parametersOf(example), fromRelease: release })} transition>
              <Mono>{example.identifier}</Mono>
            </Link>{" "}
            <span>
              written at {release}
              {read === release ? null : `, read at ${String(read)}, its last`}
            </span>
          </p>
          <div className="convert-example__way" data-turns="">
            {replaced ? (
              <Way
                replaced={replaced}
                releases={releases}
                dates={dates}
                chosen={value !== null}
                at={release}
                read={read}
              />
            ) : null}
          </div>
        </div>
      </div>
      <div className="convert-example__row">
        <p className="convert-example__words">And in the other databases</p>
        <dl className="convert-example__columns">
          {beside.map(({ label, id, more }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Mono>{id}</Mono>
                {/* The space stands outside both: neither of them breaks, so a line can break only between them. */}
                {more ? (
                  <>
                    {" "}
                    <span>and {more} more</span>
                  </>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="convert-example__row">
        <p className="convert-example__words">Or try</p>
        <ul className="convert-example__columns convert-example__columns--tries">
          {toTry.map(({ key, says, ...one }) => (
            <li key={key}>
              <span>{says}</span>{" "}
              <Link to={convertHref(organism, parametersOf(one))} transition>
                <Mono>{one.identifier}</Mono>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The two IDs, one under the other, and the way from the release it is read at to the last. */
function Way({
  replaced: { own, next, handed, target, called },
  releases,
  dates,
  chosen,
  at,
  read,
}: {
  replaced: Replaced;
  releases: readonly number[];
  dates: ReleaseDates;
  /** The release the dial stands at, whether it was chosen, and the one the ID is read at for it. */
  chosen: boolean;
  at: number;
  read: number;
}) {
  const m = marksFor(HIGH);
  const { begin, middle, end } = scaleOf(releases);
  const last = releases.at(-1) ?? 0;
  const turn = handed === null ? middle(read) : begin(handed);
  const look = handed === null ? "path-by" : "path";
  const year = handed === null ? null : (dateOf(dates, handed)?.year ?? null);
  const said = handed === null ? "by its transcripts" : year === null ? "replaced" : `replaced in ${String(year)}`;
  const before = turn > 0.6;
  /** An ID's row, its line up to where the way takes it over. */
  const row = ({ gene, active }: Row, { top, line }: typeof OWN | typeof NEXT, until: number) => [
    ...active.map(([from, to]) => m.band(`${gene}-${String(from)}`, begin(from), end(to), top, BAND, "band")),
    ...active.map(([from]) => m.upright(`${gene}-${String(from)}-edge`, begin(from), top, top + BAND, "edge")),
    ...active.flatMap(([from, to]) =>
      begin(from) < until
        ? [m.along(`${gene}-${String(from)}-line`, begin(from), Math.min(end(to), until), line, "gene")]
        : [],
    ),
  ];
  return (
    <span className="way-drawing" data-rich="">
      <svg className="way-drawing__svg" aria-hidden="true" focusable="false">
        {m.upright("post", middle(at), 0, OWN.line, chosen ? "post" : "post-idle")}
        {row(own, OWN, 1)}
        {row(next, NEXT, turn)}
        {own.names.map(({ name, from }) =>
          m.say(`own-${String(from)}`, name, [begin(from), 9, OWN.top + BASE], "wd-name wd-name--then"),
        )}
        {read === at ? null : m.along("back", middle(read), middle(at), OWN.line, "back")}
        {handed === null ? null : m.along("own", middle(read), turn, OWN.line, look)}
        {m.upright("turn", turn, OWN.line, NEXT.line, look)}
        {m.along("next", turn, middle(last), NEXT.line, look)}
        {m.say("said", said, [turn, before ? -10 : 10, OWN.line + 18], "wd-said", before)}
        {called === null
          ? null
          : m.say(
              "called",
              called.name,
              [1, -9, NEXT.top + BASE],
              `wd-name wd-name--last wd-name--${called.now ? "now" : "then"}`,
              true,
            )}
        {m.say("target", target, [1, 0, NEXT.line + 19], "wd-id wd-id--now", true)}
        {m.answer("answer", middle(last), NEXT.line)}
        {m.read("read", middle(read), OWN.line)}
      </svg>
    </span>
  );
}
