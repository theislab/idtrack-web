// The home: one screen, a display piece. The headline, one sentence of 18 words and two calls to action (Convert, the
// documentation) come first; then the picture of the graph in view (components/hero/HeroField.tsx, its own chunk,
// asked for once the page is idle): the releases as rings, drawn in the room the words leave, with its caption at the foot.
// Nothing in the picture can be focused or pressed; it answers the pointer only as light. The words paint first and
// never wait for the picture. Whatever keeps the picture away (the server unreachable, no graph, an organism the
// server does not hold) is said in the caption's line, on the one screen.
import { Suspense, useEffect, useId, useState } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Link } from "../components/ui";
import { failureWords } from "../lib/hero/failure";
import { nextVisit } from "../lib/hero/visit";
import { lazyPart } from "../lib/lazyPart";
import { docsPage } from "../lib/links";
import { organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { href } from "../lib/router";
import "../styles/hero.css";

const HeroField = lazyPart(() => import("../components/hero/HeroField").then((m) => ({ default: m.HeroField })));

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

/** The caption's line where there is no picture to draw: what keeps it away, in words (null: nothing to say yet). */
function HomeStatement({ words }: { words: string | null }) {
  return (
    <figure className="hero2__figure">
      <figcaption className="hero2__caption">
        <span className="hero2__state" role="status">
          {words}
        </span>
      </figcaption>
    </figure>
  );
}

export function HomePage() {
  const id = useId();
  const { current, status, error, organisms, unknownRequested } = useOrganisms();
  const idle = useIdle();
  // Each time the home is drawn its picture follows another of the showcase's journeys (lib/hero/visit.ts).
  const [visit] = useState(nextVisit);
  const note =
    unknownRequested && current
      ? `No graph named “${unknownRequested}” is held here; the picture shows the ${organismName(current.organism)} graph.`
      : null;
  let picture;
  if (status === "failed" && error)
    picture = (
      <HomeStatement words={`The picture could not be drawn: ${failureWords("GET /api/v1/organisms", error)}`} />
    );
  else if (status === "done" && !organisms.length)
    picture = (
      <HomeStatement words="This server holds no graph yet: it loads its graphs when it starts. Reload the page in a moment." />
    );
  else if (current && idle)
    picture = (
      <ErrorBoundary
        part="The picture of the releases as rings"
        resetKey={current.organism}
        size="inline"
        control={false}
      >
        <Suspense fallback={<HomeStatement words={null} />}>
          <HeroField key={current.organism} description={current} note={note} visit={visit} />
        </Suspense>
      </ErrorBoundary>
    );
  else picture = <HomeStatement words={null} />;
  return (
    <section className="hero2" aria-labelledby={`${id}-title`}>
      <div className="hero2__words">
        <h1 id={`${id}-title`} className="hero2__title">
          Every gene id
          <br /> has a history.
        </h1>
        <p className="hero2__lede">
          IDTrack follows an identifier through Ensembl&apos;s releases to the release and database you ask, and shows
          the path.
        </p>
        <div className="hero2__actions">
          <Link
            to={href("/convert", current ? { organism: current.organism } : {})}
            className="button button--primary hero2__primary"
          >
            {/* The site's one main action, a filled box that leads to its page: its arrow says it leads on. */}
            Convert an identifier<span aria-hidden="true">&nbsp;→</span>
          </Link>
          <a href={docsPage()} className="hero2__secondary">
            Read the documentation
            <span aria-hidden="true"> ↗</span>
            <span className="visually-hidden"> (IDTrack&apos;s documentation, another site)</span>
          </a>
        </div>
      </div>
      <div className="hero2__stage">{picture}</div>
    </section>
  );
}
