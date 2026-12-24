// Names: which gene IDs a name has stood for, release by release (`GET …/genes-named`). One field takes a name, or a
// gene ID, which opens the gene's page. An answer is headed by the name and what became of it in one sentence; under the
// field the lives of the genes it named are drawn on the one release rule, a lane a gene (components/life/), so that a
// name that moved is seen to move; under them on the same rule, gene by gene, a row for each database that gave it. Before anything is
// asked the same picture shows an example, recorded when it was checked (lib/recordedAnswers.ts). A name is looked up in
// any letter case, as an answer tells who had it, and what is written otherwise than typed says so.
import { useEffect, useRef, useState } from "react";
import { api, API_BASE, genesNamedQuery, queryString } from "../api/client";
import type { GenesNamedResponse, GraphDescription } from "../api/types";
import { ErrorPanel } from "../components/ErrorPanel";
import { ExampleNotes } from "../components/ExampleNotes";
import { LookUp } from "../components/explore/LookUp";
import { ReleaseRows, type ReleaseGroup } from "../components/explore/ReleaseRows";
import { RecordSignature } from "../components/Signature";
import { PlateWaiting } from "../components/figure/PlateWaiting";
import { Said } from "../components/answer/Said";
import { Fitting } from "../components/Line";
import { LifeFigure, type LifeFigureProps } from "../components/life/LifeFigure";
import { Ways, WaysHead } from "../components/shell/Ways";
import { Button, Link, Mono } from "../components/ui";
import { InfoPanel } from "../components/v2/InfoPanel";
import { announce } from "../lib/announce";
import { coveredBy, nameSaid, recordOfName } from "../lib/answer/record";
import { textOf, type Said as Words } from "../lib/answer/said";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { useExamples } from "../lib/examples";
import { useFocusKept, useFocusMove } from "../lib/focus";
import { geneHref, isGeneId, lookUpHref } from "../lib/genePage";
import { lifeOfName } from "../lib/life/model";
import { attachedLines, marksOfRows, namedGenes } from "../lib/nameRows";
import { groupedInteger } from "../lib/numbers";
import { useOrganisms } from "../lib/organisms";
import { useKept } from "../lib/place";
import { useRecordedName } from "../lib/recordedAnswers";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { nextAskOf } from "../lib/recovery";
import { href, navigate, useLocation } from "../lib/router";
import { setTitleDetail } from "../lib/title";
import { useRequest } from "../lib/useRequest";
import "../styles/gene.css";
import "../styles/names.css";

/** The page's head: before a question what the page is for, over an answer the name and what became of it. */
export function NamesHead({
  name = null,
  said = null,
  organism = null,
}: {
  name?: string | null;
  /** What became of the name, from the fullest to the shortest: what a shorter one leaves out stands on the plate. */
  said?: readonly Words[] | null;
  organism?: string | null;
}) {
  if (name === null) return <WaysHead page="names" />;
  return (
    <>
      <Ways page="names" />
      <header className="page-head">
        <h1 className="gene-head__id">
          <bdi>{name}</bdi>
        </h1>
        <p className="lede">
          {said === null ? (
            <span aria-hidden="true">&nbsp;</span>
          ) : (
            <Fitting texts={said.map(textOf)}>{(at) => <Said said={said[at] ?? []} organism={organism} />}</Fitting>
          )}
        </p>
      </header>
    </>
  );
}

export function NamesPage() {
  const { current } = useOrganisms();
  const asked = useLocation().search.get("name")?.trim() ?? "";
  if (!current)
    return (
      <div className="page page--names">
        <NamesHead name={asked || null} />
      </div>
    );
  return <NamesForOrganism key={current.organism} description={current} asked={asked} />;
}

function NamesForOrganism({ description, asked }: { description: GraphDescription; asked: string }) {
  const organism = description.organism;
  const examples = useExamples(description);
  // A gene ID in the address opens the gene's page, as one typed in the field does.
  const isGene = isGeneId(asked.toUpperCase());
  const name = isGene ? "" : asked;
  useEffect(() => {
    const to = isGene ? lookUpHref(organism, asked) : null;
    if (to) navigate(to, { replace: true });
  }, [isGene, organism, asked]);
  const answer = useRequest(name ? `named|${organism}|${name}` : null, (signal, fresh) =>
    api.genesNamed(organism, name, true, null, { signal, fresh }),
  );
  const data = answer.state === "done" ? answer.answer.data : null;
  const { dates } = useReleaseDates();
  const said = data ? nameSaid(recordOfName(name, data, coveredBy(description)), dates) : null;
  const sentence = said?.[0] ? textOf(said[0]) : null;
  useEffect(() => {
    setTitleDetail(name || null);
    return () => {
      setTitleDetail(null);
    };
  }, [name]);
  const page = useRef<HTMLDivElement>(null);
  useSaid(
    name,
    sentence ?? (answer.state === "failed" && !nextAskOf(answer.error) ? "The name could not be looked up." : null),
    page,
  );
  const kept = useFocusKept(page, "h1", answer.state);
  return (
    <div className="page page--names" ref={page} {...kept}>
      <NamesHead name={asked || null} said={said} organism={organism} />
      <LookUp organism={organism} placeholder={examples.placeholders.name} value={name} />
      {isGene ? null : name ? (
        <div className="names-answer" aria-busy={answer.state === "loading"}>
          {answer.state === "failed" ? (
            <ErrorPanel error={answer.error} onRetry={answer.retry} context="The name" level={2} />
          ) : null}
          {answer.state === "loading" ? <PlateWaiting graph={description} opens /> : null}
          {data?.matches.length ? (
            <>
              <NameAnswer key={name} name={name} answer={data} description={description} />
              <RecordSignature description={description} page={{ of: "name", asked: name, found: sentence ?? "" }} />
            </>
          ) : null}
          {data && !data.matches.length ? (
            <p className="names-none">
              If it is the ID of a transcript, a protein or another database,{" "}
              <Link to={convertHref(organism, plainConversion(name))}>
                convert <Mono>{name}</Mono>
              </Link>
              .
            </p>
          ) : null}
        </div>
      ) : (
        <NameExamples description={description} names={examples.names} />
      )}
    </div>
  );
}

/** An answer a person asked for on this page is said, and its heading takes the focus; the one the page opened with is
 *  left where it is. */
function useSaid(name: string, sentence: string | null, page: { readonly current: HTMLElement | null }) {
  const [opened] = useState(name);
  const said = useRef(name);
  const moveFocus = useFocusMove();
  useEffect(() => {
    if (!name || sentence === null || (said.current === name && name === opened)) return;
    if (said.current === name) return;
    said.current = name;
    announce(`${name}. ${sentence}`);
    moveFocus(() => page.current, "h1");
  }, [name, sentence, opened, page, moveFocus]);
}

/** The example drawn before anything is asked, and the others in words. */
function NameExamples({
  description,
  names,
}: {
  description: GraphDescription;
  names: readonly { name: string; text: string }[];
}) {
  const { recorded, waiting } = useRecordedName(description);
  const organism = description.organism;
  const { dates } = useReleaseDates();
  const named = recorded
    ? nameSaid(recordOfName(recorded.arguments.name, recorded, coveredBy(description)), dates)
    : [];
  if (waiting)
    return (
      <div className="names-example">
        <section>
          <p className="names-example__title" aria-hidden="true">
            &nbsp;
          </p>
          <PlateWaiting graph={description} opens />
        </section>
      </div>
    );
  return (
    <div className="names-example">
      {recorded ? (
        <section aria-labelledby="names-example">
          <h2 id="names-example" className="names-example__title">
            For example{" "}
            <Link to={href("/names", { organism, name: recorded.arguments.name })}>
              <Mono>{recorded.arguments.name}</Mono>
            </Link>
            . <Said said={named[0] ?? []} />
          </h2>
          <NameLives name={recorded.arguments.name} answer={recorded} description={description} />
        </section>
      ) : null}
      <ExampleNotes
        title={recorded ? "More examples" : "Examples"}
        notes={names
          .filter(({ name }) => name !== recorded?.arguments.name)
          .map(({ name, text }) => ({
            key: name,
            label: name,
            code: true,
            text,
            href: href("/names", { organism, name }),
          }))}
        onPick={(name) => {
          navigate(href("/names", { organism, name }));
        }}
      />
    </div>
  );
}

/** The lives of the genes a name has named, a lane a gene, and what stands under them on their rule. */
function NameLives({
  name,
  answer,
  description,
  anyCase = false,
  under,
}: {
  name: string;
  answer: Pick<GenesNamedResponse, "matches" | "lives" | "last_release">;
  description: GraphDescription;
  anyCase?: boolean;
  under?: LifeFigureProps["under"];
}) {
  const life = lifeOfName(name, answer);
  if (!life) return null;
  const organism = description.organism;
  return (
    <LifeFigure
      life={life}
      description={description}
      request={`${API_BASE}/organisms/${organism}/genes-named${queryString(genesNamedQuery(name, anyCase, null))}`}
      address={href("/names", { organism, name })}
      {...(under ? { under } : {})}
    />
  );
}

/** The genes listed at first, and how many more each press lists. */
const PAGE = 12;
const isCount = (value: unknown): value is number => typeof value === "number";

function NameAnswer({
  name,
  answer,
  description,
}: {
  name: string;
  answer: GenesNamedResponse;
  description: GraphDescription;
}) {
  const [shown, setShown] = useKept(`shown.${name}`, PAGE, isCount);
  const organism = description.organism;
  const genes = namedGenes(answer.matches, answer.lives);
  const written = [...new Set(answer.matches.map((m) => m.name))];
  const groups = genes.slice(0, shown).map((gene): ReleaseGroup => {
    const today = answer.genes.find((g) => g.gene === gene.gene)?.genes ?? [];
    const symbols = [...new Set(today.flatMap((g) => (g.symbol === null ? [] : [g.symbol])))];
    return {
      key: gene.gene,
      head: (
        <h3 className="names-gene">
          <Link to={geneHref(organism, gene.gene)}>
            <Mono>{gene.gene}</Mono>
          </Link>
          <span className="names-gene__now">
            {symbols.length ? (
              <>
                now <Mono>{symbols.join(", ")}</Mono>
              </>
            ) : today.length ? (
              `no symbol at release ${String(answer.last_release)}`
            ) : (
              `no gene at release ${String(answer.last_release)}`
            )}
          </span>
        </h3>
      ),
      rows: gene.rows.map(({ key, attached, names, runs }) => {
        const label = `${databaseLabel(attached.database)}${attached.synonym ? ", a synonym" : ""}`;
        const spelled = names.some((n) => n !== name);
        return {
          key,
          label,
          sub: spelled ? <>as {names.join(", ")}</> : undefined,
          title: `${databaseLabel(attached.database)}: ${names.join(", ")}`,
          runs,
          lines: attachedLines([attached]),
        };
      }),
    };
  });
  return (
    <>
      {written.includes(name) ? null : (
        <p className="names-spelled">
          No gene has the name written so. In any letter case it is <Mono>{written.join(", ")}</Mono>.
        </p>
      )}
      <NameLives
        name={name}
        answer={answer}
        description={description}
        anyCase
        under={{
          marks: marksOfRows(groups.flatMap((g) => g.rows)),
          draw: (frame) => (
            <section className="names-databases" aria-labelledby="names-databases">
              <div className="names-databases__head part-head">
                <h2 id="names-databases">By database</h2>
                <InfoPanel about="names-by-release" name="Names by release" />
              </div>
              <ReleaseRows groups={groups} frame={frame} label={`The databases that gave the name ${name}, by gene`} />
              {shown < genes.length ? (
                <p className="names-more">
                  The first {groupedInteger(shown)} of {groupedInteger(genes.length)} gene IDs.{" "}
                  <Button
                    onClick={() => {
                      setShown((n) => n + PAGE);
                    }}
                  >
                    Show {groupedInteger(Math.min(PAGE, genes.length - shown))} more
                  </Button>
                </p>
              ) : null}
            </section>
          ),
        }}
      />
    </>
  );
}
