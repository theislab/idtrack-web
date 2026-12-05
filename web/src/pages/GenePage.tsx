// A gene id's page, at its stable address `/organisms/<organism>/genes/<gene id>` (a version in the address shows the
// same page with that version marked): IDTrack's record of the id over every release of the graph
// (`GET /organisms/{organism}/genes/{gene}`, `API.gene_page`), and nothing the page computes of its own. Its head is
// the id, the organism and the releases it is listed at, in one line; under it the id's life drawn
// (components/GeneLifeFigure.tsx). Under the first screen: its versions and their places, Ensembl's events with other
// gene ids (each a link to its own page), the names external databases attach to it (components/NameMatches.tsx),
// and the ways on: convert it, its names, the organism's page. A name or a transcript id is no gene id: the api's
// refusal is said with the conversion of the string offered instead.
import { useEffect, type ReactNode } from "react";
import { api, ApiError } from "../api/client";
import type { GeneLife, GraphDescription, PathStep } from "../api/types";
import { ErrorPanel } from "../components/ErrorPanel";
import { Exact } from "../components/Exact";
import { GeneLifeFigure } from "../components/GeneLifeFigure";
import { NameMatches } from "../components/NameMatches";
import { Link, Mono, Skeleton, TableFrame } from "../components/ui";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { geneAsked, geneHref, geneSummary, geneView, listedText, rangesText, versionRows } from "../lib/genePage";
import { organismNamed } from "../lib/explore/organismAddress";
import { groupedInteger } from "../lib/numbers";
import { useOrganisms } from "../lib/organisms";
import { organismName } from "../lib/organismNames";
import { assemblyNames } from "../lib/pathReading";
import { href, navigate, useLocation } from "../lib/router";
import { shortScore } from "../lib/resultWords";
import { routeOf } from "../lib/routes";
import { setTitleDetail } from "../lib/title";
import { useRequest } from "../lib/useRequest";
import { capitalized, titleOf } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import "../styles/tables.css";
import "../styles/gene.css";

/** The page's head: the id, and one line of the organism and the releases it is listed at (once the answer is in). */
export function GeneHead({ gene, line }: { gene: string; line?: ReactNode }) {
  return (
    <header className="page-head gene-head">
      <h1 className="gene-head__id">
        <bdi>{gene}</bdi>
      </h1>
      <p className="lede gene-head__line">{line ?? <span aria-hidden="true">&nbsp;</span>}</p>
    </header>
  );
}

export function GenePage() {
  const { organisms, status } = useOrganisms();
  const location = useLocation();
  const route = routeOf(location.path);
  const listed = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  const asked = route.page === "gene" ? route : null;
  const description =
    asked && listed.state === "done"
      ? organisms.find((o) => o.organism === organismNamed(asked.organism, listed.answer.data))
      : undefined;
  // Another name of a graph (`pig`, `Sus scrofa`) shows the page at the graph's own name; a name of no graph, the
  // organism's address, which says so and lists the graphs.
  const target = asked && listed.state === "done" ? (description?.organism ?? null) : undefined;
  useEffect(() => {
    if (!asked || target === undefined) return;
    if (target === null) navigate(href(`/organisms/${encodeURIComponent(asked.organism)}`), { replace: true });
    else if (target !== asked.organism) navigate(geneHref(target, asked.gene), { replace: true });
  }, [asked, target]);
  if (!asked) return null;
  if (status !== "done" || listed.state !== "done" || description?.organism !== asked.organism)
    return (
      <div className="page page--gene" aria-busy="true">
        <GeneHead gene={geneAsked(asked.gene).stable} />
      </div>
    );
  return <GeneOfOrganism key={`${description.organism}|${asked.gene}`} description={description} asked={asked.gene} />;
}

function GeneOfOrganism({ description, asked }: { description: GraphDescription; asked: string }) {
  const organism = description.organism;
  const { stable, version } = geneAsked(asked);
  const life = useRequest(`gene:${organism}:${asked}`, (signal, fresh) =>
    api.genePage(organism, asked, { signal, fresh }),
  );
  useEffect(() => {
    setTitleDetail(stable);
    return () => {
      setTitleDetail(null);
    };
  }, [stable]);
  const request = `GET /api/v1/organisms/${organism}/genes/${asked}`;
  const name = <em>{organismName(organism)}</em>;
  if (life.state === "failed") {
    const refused = life.error instanceof ApiError ? life.error.body.code : null;
    return (
      <div className="page page--gene">
        <GeneHead gene={stable} line={name} />
        <ErrorPanel error={life.error} onRetry={life.retry} context="The gene's page" level={2} />
        {refused === "unknown_identifier" ? (
          <p className="gene-ways__instead">
            <Link to={convertHref(organism, plainConversion(asked))}>
              Convert <Mono>{asked}</Mono> instead
            </Link>
          </p>
        ) : refused === "invalid_argument" && version !== null ? (
          <p className="gene-ways__instead">
            <Link to={geneHref(organism, stable)}>
              The page of <Mono>{stable}</Mono>, every version
            </Link>
          </p>
        ) : null}
      </div>
    );
  }
  if (life.state !== "done")
    return (
      <div className="page page--gene" aria-busy="true">
        <GeneHead gene={stable} line={name} />
        <Skeleton width="100%" height={180} />
      </div>
    );
  const data = life.answer.data;
  const last = description.releases[description.releases.length - 1] ?? description.snapshot_release;
  return (
    <div className="page page--gene">
      <GeneHead
        gene={data.gene}
        line={
          <>
            {name}, {listedText(data, last)}
            {version !== null ? (
              <>
                ; <Mono>{version}</Mono> marked
              </>
            ) : null}
          </>
        }
      />
      <GeneLifeFigure
        life={data}
        description={description}
        organism={organism}
        marked={version}
        request={request}
        summary={geneSummary(data, geneView(data))}
      />
      <Versions life={data} description={description} marked={version} />
      <Events life={data} organism={organism} />
      <section className="gene-section" aria-labelledby="gene-names">
        <div className="gene-section__head">
          <h2 id="gene-names">Names</h2>
        </div>
        <NameMatches
          matches={data.names}
          description={description}
          empty={
            <>
              No external database attaches a name to <Mono>{data.gene}</Mono> on the reference sequence.
            </>
          }
          first="name"
          release={null}
          asked={data.gene}
          endpoint={request}
        />
      </section>
      <section className="gene-section" aria-labelledby="gene-ways">
        <div className="gene-section__head">
          <h2 id="gene-ways">Ways on</h2>
        </div>
        <ul className="gene-ways">
          <li>
            <Link to={convertHref(organism, plainConversion(version ?? data.gene))}>
              Convert <Mono>{version ?? data.gene}</Mono>
            </Link>
          </li>
          <li>
            <Link to={href("/names", { organism, gene: version ?? data.gene })}>Its names, release by release</Link>
          </li>
          <li>
            <Link to={href(`/organisms/${encodeURIComponent(organism)}`)}>
              The graph of <em>{organismName(organism)}</em>
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

/** The versions and their places, as a table: a row per place of a version, the version the address names marked. */
function Versions({
  life,
  description,
  marked,
}: {
  life: GeneLife;
  description: GraphDescription;
  marked: string | null;
}) {
  const names = assemblyNames(description.assemblies);
  const rows = versionRows(life);
  return (
    <section className="gene-section" aria-labelledby="gene-versions">
      <div className="gene-section__head">
        <h2 id="gene-versions">Versions</h2>
      </div>
      <TableFrame label="The versions of the gene id and where each lies" className="table-frame--cards">
        <table className="table table--cards gene-table">
          <caption className="visually-hidden">
            Each version of {life.gene} with the releases at which it is listed, those at which it lies outside the
            reference sequence, and its places: the assembly, the sequence region, the first and the last base, the
            strand and the releases.
          </caption>
          <thead>
            <tr>
              <th scope="col">Version</th>
              <th scope="col">Listed at</th>
              <th scope="col">Assembly</th>
              <th scope="col">Region</th>
              <th scope="col" className="num">
                First base
              </th>
              <th scope="col" className="num">
                Last base
              </th>
              <th scope="col">Strand</th>
              <th scope="col">Releases there</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ gene, active, nonReference, place }, i) => (
              <tr
                key={`${gene}|${String(i)}`}
                className={gene === marked ? "is-marked" : undefined}
                aria-current={gene === marked ? "true" : undefined}
              >
                <th scope="row" data-label="Version">
                  <Mono strong={gene === marked}>{gene}</Mono>
                </th>
                <td data-label="Listed at">
                  <Mono>{active}</Mono>
                  {nonReference ? (
                    <span className="muted">
                      {" "}
                      outside the reference sequence at <Mono>{nonReference}</Mono>
                    </span>
                  ) : null}
                </td>
                <td data-label="Assembly">{place ? (names.get(place.assembly) ?? String(place.assembly)) : "—"}</td>
                <td data-label="Region">
                  {place ? <Mono>{place.region}</Mono> : "—"}
                  {place && !place.reference ? <span className="muted"> outside the reference</span> : null}
                </td>
                <td className="num" data-label="First base">
                  {place ? <Mono>{groupedInteger(place.start)}</Mono> : "—"}
                </td>
                <td className="num" data-label="Last base">
                  {place ? <Mono>{groupedInteger(place.end)}</Mono> : "—"}
                </td>
                <td data-label="Strand">
                  {place ? <Mono>{place.strand > 0 ? "+" : place.strand < 0 ? "−" : String(place.strand)}</Mono> : "—"}
                </td>
                <td data-label="Releases there">{place ? <Mono>{rangesText(place.releases)}</Mono> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </section>
  );
}

/** Ensembl's score as a table shows it (cut after its sixth significant digit, the whole value a hint), or a dash
 *  where Ensembl measured none. */
function Score({ weight }: { weight: number | null }) {
  if (weight === null) return <span className="muted">—</span>;
  const score = shortScore(weight);
  return score.text === score.exact ? <Mono>{score.text}</Mono> : <Exact reading={score} />;
}

/** Ensembl's events of the id: within it, from other ids into it and from it to other ids; every other id a link. */
function Events({ life, organism }: { life: GeneLife; organism: string }) {
  const vocabulary = useVocabulary();
  const rows: { side: "within" | "before" | "after"; step: PathStep }[] = [
    ...life.before.map((step) => ({ side: "before" as const, step })),
    ...life.within.map((step) => ({ side: "within" as const, step })),
    ...life.after.map((step) => ({ side: "after" as const, step })),
  ].sort((a, b) => (a.step.new_release ?? 0) - (b.step.new_release ?? 0));
  const id = (gene: string | null, own: boolean) =>
    gene === null ? (
      "—"
    ) : own ? (
      <Mono>{gene}</Mono>
    ) : (
      <Link to={geneHref(organism, gene)}>
        <Mono>{gene}</Mono>
      </Link>
    );
  return (
    <section className="gene-section" aria-labelledby="gene-events">
      <div className="gene-section__head">
        <h2 id="gene-events">Ensembl&rsquo;s events</h2>
      </div>
      {rows.length ? (
        <TableFrame label="Ensembl's events of the gene id" className="table-frame--cards">
          <table className="table table--cards gene-table">
            <caption className="visually-hidden">
              Every event of Ensembl&apos;s gene id history the graph stores of {life.gene}, in the order of releases:
              the releases of the event, the earlier id and the later id (another gene id is a link to its page), its
              reason, Ensembl&apos;s score and where the later gene lies relative to the earlier one.
            </caption>
            <thead>
              <tr>
                <th scope="col">Releases</th>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">Reason</th>
                <th scope="col" className="num">
                  Score
                </th>
                <th scope="col">Places</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ side, step }, i) => (
                <tr key={`${side}|${String(i)}`}>
                  <th scope="row" data-label="Releases">
                    <Mono>
                      {step.old_release ?? "—"} → {step.new_release ?? "—"}
                    </Mono>
                  </th>
                  <td data-label="From">{id(step.source, side !== "before")}</td>
                  <td data-label="To">{id(step.target, side !== "after")}</td>
                  <td data-label="Reason">{capitalized(titleOf(vocabulary, "stepReasons", step.reason))}</td>
                  <td className="num" data-label="Score">
                    <Score weight={step.weight} />
                  </td>
                  <td data-label="Places">
                    {step.places ? capitalized(titleOf(vocabulary, "placeRelations", step.places)) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      ) : (
        <p className="muted">Ensembl&rsquo;s history records no event of {life.gene}.</p>
      )}
    </section>
  );
}
