// The home: one sheet. The headline with its sentence, and the question itself (an identifier, the release it was written
// at, Convert), stand in the corners that the picture leaves free: the releases of the graph in view as rings, with one
// gene followed through them under its names (components/hero/Rings.tsx, its own chunk, asked for once the page is
// idle). The words paint first and never wait for the picture; the disc's outline is in the page's frame, at its
// place, so nothing moves when it is drawn. Whatever keeps the picture away is said in its caption's line.
import { Suspense, useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { RingsOutline } from "../components/home/RingsOutline";
import { Ask } from "../components/home/Ask";
import { HeldYears } from "../components/home/HeldYears";
import { NeedsScript } from "../components/NeedsScript";
import { Link } from "../components/ui";
import { convertHref } from "../lib/convertParameters";
import { parametersOf, useExamples, type HomeQuestion } from "../lib/examples";
import { failureSentence } from "../lib/hero/failure";
import { lazyPart } from "../lib/lazyPart";
import { notHeldTitle } from "../lib/notHeld";
import { spoken } from "../lib/otherOrganism";
import { useOrganisms } from "../lib/organisms";
import { dateOf } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { SECTIONS, waysOf } from "../lib/pages";
import { wayHref } from "../lib/ways/address";
import "../styles/hero.css";

const Rings = lazyPart(() => import("../components/hero/Rings").then((m) => ({ default: m.Rings })));

const Years = lazyPart(() => import("../components/home/Years").then((m) => ({ default: m.Years })));

/** True once the page has painted and the browser is idle (the picture never competes with the first paint). */
function useIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const done = () => {
      setIdle(true);
    };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(done, { timeout: 1200 });
      return () => {
        window.cancelIdleCallback(handle);
      };
    }
    const timer = window.setTimeout(done, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  return idle;
}

/** True once the code of what stands under the first screen has come. It is asked for when the picture above `stands`,
 *  with which it never competes, and 3 s after the page is idle where no picture comes. */
function useLater(idle: boolean, stands: boolean): boolean {
  const [later, setLater] = useState(Years.ready);
  useEffect(() => {
    if (!idle) return;
    let current = true;
    const ask = () => {
      void Years.preload().then(() => {
        if (current) setLater(true);
      });
    };
    const timer = window.setTimeout(ask, stands ? 0 : 3000);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [idle, stands]);
  return later;
}

/** The picture's place before there is one, or where there is none: its outline, the room of its caption, and what keeps
 *  it away in words. */
function RingsPlace({ words }: { words: string | null }) {
  return (
    <div className="rings">
      <div className="rings__disc">
        <RingsOutline />
        {words ? (
          <p className="rings__state" role="status">
            {words}
          </p>
        ) : (
          <NeedsScript className="rings__state" />
        )}
      </div>
      <div className="rings__caption">
        <div className="rings__lines" />
      </div>
    </div>
  );
}

/** The other questions: known ones in words, and the five ways of working beside the question itself. */
function MoreQuestions({ organism, examples }: { organism: string | null; examples: readonly HomeQuestion[] }) {
  const { dates } = useReleaseDates();
  /** " (2016)", the year of a release whose date is known. */
  const yearOf = (release: number | null) => {
    const date = release === null ? null : dateOf(dates, release);
    return date ? ` (${String(date.year)})` : "";
  };
  return (
    <div className="hero__more">
      {/* Three lines from the first paint on, so that the examples of the graph in view move nothing when they come. */}
      <ul className="hero__examples" aria-label="Examples" aria-hidden={examples.length ? undefined : true}>
        {organism !== null && examples.length
          ? examples.map((example) => (
              <li key={example.key}>
                <Link to={convertHref(organism, parametersOf(example))} transition className="hero__example">
                  {example.identifier}
                </Link>{" "}
                from release {example.from_release}
                {yearOf(example.from_release)}, {example.shows}
              </li>
            ))
          : [0, 1, 2].map((line) => (
              <li key={line}>
                <span className="hero__example">&nbsp;</span>
              </li>
            ))}
      </ul>
      {SECTIONS.filter((section) => waysOf(section).length).map((section) => (
        <nav key={section.path} className="hero__ways" aria-label={section.label}>
          <span className="hero__section" aria-hidden="true">
            {section.label}
          </span>
          {waysOf(section)
            // The question over them is the first of the ways.
            .filter(({ page }) => page !== "convert")
            .map((way) => (
              <Link key={way.path} to={wayHref(way, organism)} className="button button--secondary">
                {way.name}
              </Link>
            ))}
        </nav>
      ))}
    </div>
  );
}

/** `years`: the second plate as the build draws it into the page the server sends; in the browser its code comes once the
 *  first screen stands, and until then the plate of that page stays (HeldYears). */
export function HomePage({ years }: { years?: ReactNode }) {
  const id = useId();
  const { current, status, error, organisms, unknownRequested } = useOrganisms();
  const examples = useExamples(current);
  const idle = useIdle();
  const [stands, setStands] = useState(false);
  const onStands = useCallback(() => {
    setStands(true);
  }, []);
  const later = useLater(idle, stands);
  const [written, setWritten] = useState<number | null>(null);
  const note =
    unknownRequested && current
      ? `${notHeldTitle(unknownRequested)} This page asks ${spoken(current.organism)} data.`
      : null;
  let picture;
  if (status === "failed" && error) picture = <RingsPlace words={failureSentence(error)} />;
  else if (status === "done" && !organisms.length)
    picture = <RingsPlace words="The server is still loading its data. Reload this page in a minute." />;
  else if (current && idle)
    picture = (
      <ErrorBoundary
        part="The picture of the releases as rings"
        resetKey={current.organism}
        size="inline"
        control={false}
      >
        <Suspense fallback={<RingsPlace words={null} />}>
          <Rings key={current.organism} description={current} held={written} onStands={onStands} />
        </Suspense>
      </ErrorBoundary>
    );
  else picture = <RingsPlace words={null} />;
  return (
    <>
      <section className="hero" aria-labelledby={`${id}-title`}>
        <div className="hero__sheet">
          <div className="hero__words">
            <h1 id={`${id}-title`} className="hero__title">
              Every gene ID
              <br /> has a history.
            </h1>
            <p className="hero__lede">
              Genes are renamed, merged and retired between releases of Ensembl, a public gene catalogue. IDTrack
              follows an identifier to the release and database you need, and shows the evidence.
            </p>
            <div className="hero__question">
              {note ? (
                <p className="hero__note" role="status">
                  {note}
                </p>
              ) : null}
              <Ask
                current={current}
                placeholder={examples.placeholders.identifier || undefined}
                onWritten={setWritten}
              />
            </div>
            <MoreQuestions organism={current?.organism ?? null} examples={examples.home} />
          </div>
          {picture}
        </div>
      </section>
      {years ?? (
        <ErrorBoundary part="The six ways of working at any release" framed>
          <Suspense fallback={<HeldYears />}>{later ? <Years /> : <HeldYears />}</Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
