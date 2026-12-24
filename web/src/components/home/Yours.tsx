// Under the home's second plate (components/home/Years.tsx), what it shows as one takes it along: the row last touched, at
// the release in hand, as code that runs, with what comes back; and the sentence and the reference for a paper. Its own
// file, asked for when the reader comes near.
import { useEffect, useState } from "react";
import { api, isAbort, send, type Exchange } from "../../api/client";
import { cutAnswer } from "../../lib/api/cut";
import { sentBody, urlOf } from "../../lib/api/request";
import { methodsText } from "../../lib/answer/take";
import { chooseLanguage, useLanguage } from "../../lib/codeLanguage";
import { conversionQuery } from "../../lib/convertParameters";
import { docsPage } from "../../lib/links";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { SECTIONS, waysOf } from "../../lib/pages";
import { dateOf, longMonthYear } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest } from "../../lib/useRequest";
import { useWidth } from "../../lib/useWidth";
import { DRAWN, type Way } from "../../lib/ways/drawn";
import { oneAsked, requestAt, showsAt, yourCode, type YourLanguage } from "../../lib/ways/requests";
import { CutAnswer } from "../api/Answer";
import { Code } from "../api/CodeSample";
import { Cite } from "../Cite";
import { CopyButton, Link, OutLink } from "../ui";
import { Segmented } from "../v2/Segmented";
import "../../styles/code.css";
import "../../styles/api.css";
import "../../styles/yours.css";

/** The release in hand once it has rested there: what is turned past is not asked. */
function useRested(release: number): number {
  const [rested, setRested] = useState(release);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRested(release);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [release]);
  return rested;
}

interface Came {
  way: Way;
  release: number;
  exchange: Exchange | null;
}

/** What the server answers to the request in the code; the answer before it stays until then. */
function useAnswer(way: Way, release: number): Came | null {
  const [came, setCame] = useState<Came | null>(null);
  useEffect(() => {
    const request = requestAt(way, release);
    const controller = new AbortController();
    send(request.method, urlOf("", request), sentBody(request), controller.signal).then(
      (exchange) => {
        setCame({ way, release, exchange });
      },
      (error: unknown) => {
        if (!isAbort(error)) setCame({ way, release, exchange: null });
      },
    );
    return () => {
      controller.abort();
    };
  }, [way, release]);
  return came;
}

/** A letter of the code's face at its size (13 px), in px. */
const LETTER = 7.8;

function ComesBack({ way, release }: { way: Way; release: number }) {
  const came = useAnswer(way, useRested(release));
  const { ref, width } = useWidth<HTMLDivElement>();
  const { exchange } = came ?? {};
  let body = null;
  if (came && !exchange) body = <p className="answer-failed">No answer. The API cannot be reached.</p>;
  else if (came && exchange?.status !== 200) body = <p className="answer-failed">{exchange?.raw}</p>;
  else if (came && exchange) {
    const { raw, contentType } = exchange;
    const shows = showsAt(came.way, came.release, raw);
    // The characters that a line of the frame holds, its margins taken off (styles/yours.css, api.css).
    const room = Math.floor((width - 32) / LETTER);
    body = <CutAnswer shown={cutAnswer({ type: contentType ?? "", text: raw }, shows, room)} />;
  }
  return (
    <div className="yours__back" ref={ref} aria-busy={came?.way !== way || came.release !== release}>
      <p className="yours__label">What comes back</p>
      {body}
    </div>
  );
}

const ROWS = SECTIONS.flatMap(waysOf);

function InYourCode({ way, release, onWay }: { way: Way; release: number; onWay: (way: Way) => void }) {
  const kept = useLanguage();
  // The site's languages are chosen for the whole site; the two that are only here, for here.
  const [here, setHere] = useState<YourLanguage | null>(null);
  const { dates } = useReleaseDates();
  const samples = yourCode(window.location.origin, way, release);
  const shown = samples.find(({ key }) => key === (here ?? kept)) ?? samples[0];
  if (!shown) return null;
  const what = `the request in ${shown.label}`;
  const date = dateOf(dates, release);
  return (
    <section className="yours yours--code" aria-labelledby="yours-code">
      <div className="yours__head">
        <h2 id="yours-code" className="yours__title">
          In your code
        </h2>
        <p className="yours__line">The same answers. No key, no account.</p>
        <ul className="yours__ways" aria-label="The way of working in the code">
          {ROWS.map((row) => (
            <li key={row.page}>
              <button
                type="button"
                aria-pressed={row.way.drawing === way}
                onClick={() => {
                  onWay(row.way.drawing);
                }}
              >
                {row.name}
              </button>
            </li>
          ))}
        </ul>
        <p className="yours__at">
          at release {release}
          {date ? `, ${longMonthYear(date)}` : null}
        </p>
        <p className="yours__links">
          <Link to="/docs/api/reference">The API, every request</Link>
          <OutLink href={docsPage()}>The Python package</OutLink>
        </p>
      </div>
      <div className="code yours__code">
        <div className="code__head">
          <Segmented
            label="The language of the code"
            options={samples.map(({ key, label }) => ({ value: key, label }))}
            value={shown.key}
            onChange={(key) => {
              setHere(key === "nextflow" || key === "package" ? key : null);
              if (key !== "nextflow" && key !== "package") chooseLanguage(key);
            }}
          />
          <CopyButton text={shown.text} what={what} />
        </div>
        <pre role="group" tabIndex={0} aria-label={what}>
          <Code code={shown.text} language={shown.language} />
        </pre>
      </div>
      <ComesBack way={way} release={release} />
    </section>
  );
}

/** `held`: whether the server holds the graph of the examples' organism. */
export function Yours({
  way,
  release,
  held,
  onWay,
}: {
  way: Way;
  release: number;
  held: boolean;
  onWay: (way: Way) => void;
}) {
  return (
    <>
      {held ? <InYourCode way={way} release={release} onWay={onWay} /> : null}
      <section className="yours yours--paper" aria-labelledby="yours-paper">
        <h2 id="yours-paper" className="yours__title">
          In your paper
        </h2>
        <InYourPaper release={release} held={held} />
      </section>
    </>
  );
}

/** The sentence is the one identifier's, at the release in hand, as its answer's page gives it. */
function InYourPaper({ release, held }: { release: number; held: boolean }) {
  const { organisms, version } = useOrganisms();
  const { dates } = useReleaseDates();
  const parameters = oneAsked(useRested(release));
  const query = conversionQuery(parameters);
  const organism = DRAWN.organism_name;
  const description = organisms.find((one) => one.organism === organism);
  const answered = useRequest(
    held && query ? `yours:${String(parameters.fromRelease)}` : null,
    (signal, fresh) => {
      if (!query) throw new Error("The example asks nothing.");
      return api.convert(organism, query, { signal, fresh });
    },
    { faults: 1 },
  );
  const [received] = useState(() => new Date());
  const sentence =
    answered.state === "done" && description
      ? methodsText({
          result: answered.answer.data,
          description,
          parameters,
          version,
          dates,
          received,
          origin: window.location.origin,
        })
      : null;
  // The sentence before it stays until the next one has come, so that nothing under it moves.
  const [last, setLast] = useState(sentence);
  if (sentence && sentence !== last) setLast(sentence);
  return <Cite sentence={sentence ?? last} organism={organismName(organism)} />;
}
