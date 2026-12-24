// A gene ID's page, at its stable address `/organisms/<organism>/genes/<gene ID>` (a version in the address shows the
// same page with that version marked): IDTrack's record of the ID over every release of the graph
// (`GET /organisms/{organism}/genes/{gene}`, `API.gene_page`). Its head says in a sentence what became of the gene, one
// plate draws the whole record (components/gene/GenePlate.tsx), and its last lines say where to go on. An ID the data
// does not hold is an answer and no fault: the page says so in a sentence, and offers the ID's page without the
// version, or the conversion of the string (a name, a transcript ID).
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { api, API_BASE, ApiError } from "../api/client";
import type { GraphDescription } from "../api/types";
import { RecordSignature } from "../components/Signature";
import { ErrorPanel } from "../components/ErrorPanel";
import { PlateWaiting } from "../components/figure/PlateWaiting";
import { GenePlate } from "../components/gene/GenePlate";
import { Fitting } from "../components/Line";
import { OtherOrganism } from "../components/OtherOrganism";
import { Ways } from "../components/shell/Ways";
import { Link, Mono, OutLink } from "../components/ui";
import { assemblyBands } from "../lib/assemblyBands";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { organismNamed } from "../lib/explore/organismAddress";
import { geneModel } from "../lib/gene/model";
import { PLACES_HEIGHT } from "../lib/gene/places";
import { useFocusKept } from "../lib/focus";
import { ensemblHistoryHref } from "../lib/ensemblSite";
import { kindsOfDatabases } from "../lib/nameRows";
import { geneAsked, geneHref } from "../lib/genePage";
import { geneFound, geneSentences, lastSymbol, noGeneSentence } from "../lib/geneWords";
import { useOrganisms } from "../lib/organisms";
import { organismName } from "../lib/organismNames";
import { byOrganism, featureOf, spoken } from "../lib/otherOrganism";
import { navigate, useLocation } from "../lib/router";
import { routeOf } from "../lib/routes";
import { setTitleDetail } from "../lib/title";
import { useRequest } from "../lib/useRequest";
import "../styles/gene.css";

/** The page's head: the ID with its symbol, and what became of it in a sentence (once the answer is in). */
export function GeneHead({
  gene,
  symbol = null,
  line,
}: {
  gene: string;
  symbol?: string | null;
  line?: ReactNode | string[];
}) {
  return (
    <header className="page-head gene-head">
      <h1 className="gene-head__id">
        <bdi>{gene}</bdi>
        {symbol === null ? null : (
          <>
            {" "}
            <span className="gene-head__symbol">{symbol}</span>
          </>
        )}
      </h1>
      <p className="lede">
        {Array.isArray(line) ? <Fitting texts={line} /> : (line ?? <span aria-hidden="true">&nbsp;</span>)}
      </p>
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
  // Another name of a graph (`pig`, `Sus scrofa`) shows the page at the graph's own name. A name of no graph has a page
  // of its own (components/OrganismNotHeld.tsx).
  const target = description?.organism;
  useEffect(() => {
    if (asked && target !== undefined && target !== asked.organism)
      navigate(geneHref(target, asked.gene), { replace: true });
  }, [asked, target]);
  if (!asked) return null;
  const ready = status === "done" && description?.organism === asked.organism;
  return <PageOfGene key={asked.gene} description={ready ? description : null} asked={asked.gene} />;
}

/** The gene's plate on its way, with the room of the places on its rule. */
function Waiting({ graph }: { graph: GraphDescription | null }) {
  return <PlateWaiting graph={graph} over={PLACES_HEIGHT} opens />;
}

/** The ways on from an ID the data does not hold: `held` are the versions it has of the gene (none: no such gene ID). */
function Instead({ organism, asked, held }: { organism: string; asked: string; held: readonly string[] }) {
  const { stable } = geneAsked(asked);
  const [other] = byOrganism([asked], organism).others;
  const elsewhere = ensemblHistoryHref(organism, asked);
  return held.length ? (
    <p className="gene-ways__instead">
      <Link to={geneHref(organism, stable)}>
        The page of <Mono>{stable}</Mono>, every version
      </Link>
    </p>
  ) : other ? (
    <OtherOrganism
      id={{ organism: other.organism, feature: featureOf(asked) }}
      identifier={asked}
      className="gene-ways__instead"
    />
  ) : elsewhere ? (
    <p className="gene-ways__instead">
      <OutLink href={elsewhere}>
        Look for <Mono>{asked}</Mono> at Ensembl
      </OutLink>
    </p>
  ) : (
    <p className="gene-ways__instead">
      <Link to={convertHref(organism, plainConversion(asked))}>
        Convert <Mono>{asked}</Mono> instead
      </Link>
    </p>
  );
}

/** The page of one gene ID: one frame and one head from the first moment to the last, whatever comes under them, so that
 *  the title that takes the focus as the page opens is the one that is read. `description` is null until the organisms
 *  are in. */
function PageOfGene({ description, asked }: { description: GraphDescription | null; asked: string }) {
  const organism = description?.organism ?? null;
  const { stable, version } = geneAsked(asked);
  const life = useRequest(organism === null ? null : `gene:${organism}:${asked}`, (signal, fresh) =>
    api.genePage(organism ?? "", asked, { signal, fresh }),
  );
  // Which databases give IDs and which names: the plate sets them apart.
  const databases = useRequest(organism === null ? null : `databases|${organism}`, (signal, fresh) =>
    api.databases(organism ?? "", { signal, fresh }),
  );
  const data = life.state === "done" ? life.answer.data : null;
  const held = databases.state === "done" ? databases.answer.data.databases : null;
  const kinds = useMemo(() => (held ? kindsOfDatabases(held) : null), [held]);
  const model = useMemo(
    () =>
      data && kinds && description
        ? geneModel(data, {
            bands: assemblyBands(description),
            kinds,
            version,
          })
        : null,
    [data, kinds, description, version],
  );
  const symbol = data ? lastSymbol(data.lives[0]) : null;
  useEffect(() => {
    setTitleDetail(symbol);
    return () => {
      setTitleDetail(null);
    };
  }, [symbol]);
  const name = organism === null ? undefined : <em>{organismName(organism)}</em>;
  const failed = [life, databases].find((part) => part.state === "failed");
  const refused = life.state === "failed" && life.error instanceof ApiError ? life.error.body : null;
  let head: Parameters<typeof GeneHead>[0] = { gene: stable, line: name };
  let body = <Waiting graph={description} />;
  let waiting = false;
  if (organism !== null && refused?.code === "unknown_gene") {
    const versions = (refused.allowed ?? []).map(String);
    head = { gene: asked, line: [noGeneSentence(asked, versions, spoken(organism))] };
    body = <Instead organism={organism} asked={asked} held={versions} />;
  } else if (failed?.state === "failed")
    body = <ErrorPanel error={failed.error} onRetry={failed.retry} context="The gene’s page" level={2} />;
  else if (data && kinds && description) {
    head = { gene: stable, symbol, line: geneSentences(data, description.releases, kinds) };
    body = (
      <>
        {model ? (
          <GenePlate
            gene={data}
            model={model}
            description={description}
            version={version}
            request={`${API_BASE}/organisms/${description.organism}/genes/${asked}`}
          />
        ) : null}
        <WaysOn
          gene={version ?? data.gene}
          organism={description.organism}
          ended={data.retired !== null && data.after.length === 0}
        />
        <RecordSignature
          description={description}
          page={{ of: "gene", asked: data.gene, found: geneFound(data, description.releases, kinds) }}
        />
      </>
    );
  } else waiting = true;
  const page = useRef<HTMLDivElement>(null);
  const kept = useFocusKept(page, "h1", waiting ? "loading" : failed ? "failed" : "done");
  return (
    <div className="page page--gene" aria-busy={waiting || undefined} ref={page} {...kept}>
      <Ways page="names" />
      <GeneHead {...head} />
      {body}
    </div>
  );
}

/** Where to go from a gene. `ended`: Ensembl's record names no successor of it, which a conversion looks for further. */
function WaysOn({ gene, organism, ended }: { gene: string; organism: string; ended: boolean }) {
  const history = ensemblHistoryHref(organism, gene);
  return (
    <ul className="gene-ways" aria-label="Where to go on">
      <li>
        <Link to={convertHref(organism, plainConversion(gene))}>
          Convert <Mono>{gene}</Mono>
        </Link>
        {ended ? ", where IDTrack may infer a successor" : null}
      </li>
      <li>
        <Link to={`/organisms/${encodeURIComponent(organism)}`}>Every {spoken(organism)} gene ID</Link>
      </li>
      {history ? (
        <li>
          <OutLink href={history}>Its history on Ensembl’s site</OutLink>
        </li>
      ) : null}
    </ul>
  );
}
